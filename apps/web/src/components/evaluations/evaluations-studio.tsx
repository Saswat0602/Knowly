'use client';

import * as React from 'react';
import Link from 'next/link';
import type {
  EvaluationRunDTO,
  EvaluationTestCaseDTO,
  KnowledgeBaseDTO,
  RagExecutionMode,
  UserLLMConfigDTO,
} from '@knowly/shared';
import { Button, Input } from '@knowly/ui';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'oryn-ui/select';
import {
  ArrowLeft,
  CheckCircle2,
  FlaskConical,
  Play,
  Plus,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { fetchEvaluationRuns, runEvaluationSuite } from '@/lib/api-client';
import { KnowlyLogo } from '../studio/knowly-logo';

interface EditableCase {
  id: string;
  query: string;
  keywordsCsv: string;
  docIdsCsv: string;
}

const DEFAULT_CASES: EditableCase[] = [
  {
    id: 'case-1',
    query: 'What vector databases and search methods does Knowly use?',
    keywordsCsv: 'ChromaDB, pgvector, hybrid',
    docIdsCsv: '',
  },
  {
    id: 'case-2',
    query: 'How does document ingestion and chunking work?',
    keywordsCsv: 'chunk, embedding',
    docIdsCsv: '',
  },
];

interface EvaluationsStudioProps {
  initialKbs: KnowledgeBaseDTO[];
  initialRuns: EvaluationRunDTO[];
}

function formatPct(value: number): string {
  return `${Math.round(value * 100)}%`;
}

const UTC_DATETIME_FORMATTER = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
  timeZone: 'UTC',
});

function formatUtcTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return `${UTC_DATETIME_FORMATTER.format(date)} UTC`;
}

function formatDelta(current: number, baseline?: number, isMs = false): string | null {
  if (baseline === undefined) return null;
  const diff = current - baseline;
  if (Math.abs(diff) < (isMs ? 1 : 0.005)) return null;
  if (isMs) {
    return `${diff > 0 ? '+' : ''}${Math.round(diff)}ms`;
  }
  const pct = Math.round(diff * 100);
  return `${pct > 0 ? '+' : ''}${pct}%`;
}

/**
 * Interactive Evaluation Studio supporting bulk JSON test-case import,
 * Standard vs Agentic evaluation execution, and historical run comparisons.
 */
export function EvaluationsStudio({ initialKbs, initialRuns }: EvaluationsStudioProps) {
  const [selectedKbId, setSelectedKbId] = React.useState(initialKbs[0]?.id || '');
  const [runName, setRunName] = React.useState('Benchmark Suite');
  const [mode, setMode] = React.useState<RagExecutionMode>('standard');
  const [cases, setCases] = React.useState<EditableCase[]>(DEFAULT_CASES);
  const [showJsonImport, setShowJsonImport] = React.useState(false);
  const [jsonInput, setJsonInput] = React.useState('');
  const [jsonError, setJsonError] = React.useState<string | null>(null);

  const [runs, setRuns] = React.useState<EvaluationRunDTO[]>(initialRuns);
  const [activeRunId, setActiveRunId] = React.useState<string | null>(initialRuns[0]?.id ?? null);
  const [baselineRunId, setBaselineRunId] = React.useState<string>('none');
  const [isRunning, setIsRunning] = React.useState(false);
  const [statusError, setStatusError] = React.useState<string | null>(null);

  const refreshRuns = React.useCallback(async (kbId?: string) => {
    const nextRuns = await fetchEvaluationRuns(kbId || undefined);
    setRuns(nextRuns);
    if (nextRuns.length > 0) {
      setActiveRunId((prev) => (prev && nextRuns.some((r) => r.id === prev) ? prev : nextRuns[0].id));
    }
  }, []);

  React.useEffect(() => {
    void refreshRuns(selectedKbId || undefined);
  }, [selectedKbId, refreshRuns]);

  const activeRun = runs.find((r) => r.id === activeRunId) ?? runs[0] ?? null;
  const baselineRun =
    baselineRunId !== 'none' ? runs.find((r) => r.id === baselineRunId) : undefined;

  const handleImportJson = () => {
    setJsonError(null);
    try {
      const parsed = JSON.parse(jsonInput) as EvaluationTestCaseDTO[];
      if (!Array.isArray(parsed) || parsed.length === 0) {
        setJsonError('Expected a non-empty JSON array of test cases.');
        return;
      }
      const nextCases: EditableCase[] = parsed
        .filter((item) => typeof item?.query === 'string' && item.query.trim())
        .map((item, idx) => ({
          id: `imp-${Date.now()}-${idx}`,
          query: item.query.trim(),
          keywordsCsv: (item.expectedAnswerKeywords ?? []).join(', '),
          docIdsCsv: (item.expectedCitationDocumentIds ?? []).join(', '),
        }));
      if (nextCases.length === 0) {
        setJsonError('No valid test cases found (each item needs a "query" string).');
        return;
      }
      setCases(nextCases);
      setShowJsonImport(false);
      setJsonInput('');
    } catch {
      setJsonError('Invalid JSON syntax.');
    }
  };

  const handleRunEvaluation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedKbId) {
      setStatusError('Select a Knowledge Base first.');
      return;
    }

    const validCases: EvaluationTestCaseDTO[] = cases
      .filter((c) => c.query.trim().length > 0)
      .map((c) => ({
        query: c.query.trim(),
        expectedAnswerKeywords: c.keywordsCsv
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        expectedCitationDocumentIds: c.docIdsCsv
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
      }));

    if (validCases.length === 0) {
      setStatusError('Add at least one query to run.');
      return;
    }

    setStatusError(null);
    setIsRunning(true);
    try {
      let llmConfig: UserLLMConfigDTO | undefined;
      try {
        const stored = localStorage.getItem('knowly_user_llm_config');
        if (stored) llmConfig = JSON.parse(stored) as UserLLMConfigDTO;
      } catch {
        // Ignore storage errors
      }

      const created = await runEvaluationSuite({
        knowledgeBaseId: selectedKbId,
        name: runName.trim() || 'Evaluation Suite',
        mode,
        llmConfig,
        testCases: validCases,
      });

      if (!created) {
        setStatusError('Evaluation run failed. Check API connectivity and model configuration.');
        return;
      }

      setRuns((prev) => [created, ...prev]);
      setActiveRunId(created.id);
    } finally {
      setIsRunning(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#090A0F] text-zinc-100 flex flex-col">
      <header className="h-12 px-5 border-b border-white/[0.06] bg-[#0B0C11] flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Studio</span>
          </Link>
          <span className="text-zinc-700">/</span>
          <div className="flex items-center gap-2">
            <KnowlyLogo className="h-5 w-5" />
            <h1 className="text-sm font-semibold text-white">Evaluation Studio</h1>
          </div>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <Link href="/analytics" className="text-zinc-400 hover:text-white transition-colors">
            Analytics
          </Link>
          <Link href="/docs" className="text-zinc-400 hover:text-white transition-colors">
            Docs
          </Link>
        </div>
      </header>

      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 max-w-[1440px] w-full mx-auto">
        {/* Left: Test Suite Builder */}
        <section className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-white/[0.06] p-5 space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <FlaskConical className="h-4 w-4 text-emerald-400" />
              <h2 className="text-sm font-semibold text-white">Run Benchmark Suite</h2>
            </div>
            <button
              type="button"
              onClick={() => setShowJsonImport((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs text-zinc-400 hover:text-white cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>{showJsonImport ? 'Hide JSON Import' : 'Import JSON'}</span>
            </button>
          </div>

          {showJsonImport && (
            <div className="p-3 rounded-xl bg-[#11131B] border border-white/[0.08] space-y-2.5">
              <textarea
                rows={5}
                value={jsonInput}
                onChange={(e) => setJsonInput(e.target.value)}
                placeholder={`[{"query":"How does hybrid search work?","expectedAnswerKeywords":["RRF","pgvector"]}]`}
                className="w-full rounded-lg bg-[#090A0F] border border-zinc-800 p-2.5 text-xs font-mono text-zinc-200 focus:outline-none focus:border-zinc-600"
              />
              {jsonError && <p className="text-xs text-rose-400">{jsonError}</p>}
              <div className="flex justify-end">
                <Button type="button" size="sm" variant="secondary" onClick={handleImportJson}>
                  Load Cases
                </Button>
              </div>
            </div>
          )}

          <form onSubmit={handleRunEvaluation} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] uppercase tracking-wider text-zinc-400">
                  Knowledge Base
                </label>
                <Select value={selectedKbId} onValueChange={setSelectedKbId}>
                  <SelectTrigger className="h-9 bg-[#0B0C11] border-zinc-800 text-xs text-zinc-100">
                    <SelectValue placeholder="Select Knowledge Base" />
                  </SelectTrigger>
                  <SelectContent className="bg-[#12151E] border-zinc-800 text-zinc-100">
                    {initialKbs.map((kb) => (
                      <SelectItem key={kb.id} value={kb.id} className="text-xs">
                        {kb.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] uppercase tracking-wider text-zinc-400">
                  Execution Mode
                </label>
                <Select
                  value={mode}
                  onValueChange={(v) => setMode(v === 'agent' ? 'agent' : 'standard')}
                >
                  <SelectTrigger className="h-9 bg-[#0B0C11] border-zinc-800 text-xs text-zinc-100">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-[#12151E] border-zinc-800 text-zinc-100">
                    <SelectItem value="standard" className="text-xs">
                      Standard Hybrid RAG
                    </SelectItem>
                    <SelectItem value="agent" className="text-xs">
                      Agentic CRAG Workflow
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] uppercase tracking-wider text-zinc-400">
                Suite Name
              </label>
              <Input
                value={runName}
                onChange={(e) => setRunName(e.target.value)}
                placeholder="e.g. Hybrid Retrieval Regression"
                inputSize="sm"
              />
            </div>

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] uppercase tracking-wider text-zinc-400">
                  Test Cases ({cases.length})
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setCases((prev) => [
                      ...prev,
                      { id: `case-${Date.now()}`, query: '', keywordsCsv: '', docIdsCsv: '' },
                    ])
                  }
                  className="inline-flex items-center gap-1 text-xs text-emerald-400 hover:text-emerald-300 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  <span>Add Case</span>
                </button>
              </div>

              <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
                {cases.map((item, idx) => (
                  <div
                    key={item.id}
                    className="p-3 rounded-xl bg-[#0B0C11] border border-white/[0.06] space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-mono text-zinc-500">Case #{idx + 1}</span>
                      {cases.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setCases((prev) => prev.filter((c) => c.id !== item.id))}
                          className="text-zinc-500 hover:text-rose-400 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    <Input
                      inputSize="sm"
                      placeholder="Question / test prompt"
                      value={item.query}
                      onChange={(e) =>
                        setCases((prev) =>
                          prev.map((c) => (c.id === item.id ? { ...c, query: e.target.value } : c)),
                        )
                      }
                    />
                    <Input
                      inputSize="sm"
                      placeholder="Expected keywords (comma-separated)"
                      value={item.keywordsCsv}
                      onChange={(e) =>
                        setCases((prev) =>
                          prev.map((c) =>
                            c.id === item.id ? { ...c, keywordsCsv: e.target.value } : c,
                          ),
                        )
                      }
                    />
                  </div>
                ))}
              </div>
            </div>

            {statusError && <p className="text-xs text-rose-400">{statusError}</p>}

            <Button
              type="submit"
              variant="primary"
              disabled={isRunning || !selectedKbId}
              className="w-full h-9 text-xs gap-2"
            >
              <Play className="h-3.5 w-3.5" />
              <span>{isRunning ? 'Running & Scoring Suite...' : 'Run & Persist Evaluation'}</span>
            </Button>
          </form>
        </section>

        {/* Right: Run History & Detailed Comparison */}
        <section className="lg:col-span-7 p-5 space-y-5 overflow-y-auto">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-semibold text-white">Persisted Evaluation Runs</h2>
              <p className="text-xs text-zinc-400">
                Compare Context Recall, Citation Accuracy, Groundedness, and Latency over time.
              </p>
            </div>
            {runs.length > 1 && (
              <div className="flex items-center gap-2 text-xs">
                <span className="text-zinc-400">Compare vs:</span>
                <Select value={baselineRunId} onValueChange={setBaselineRunId}>
                  <SelectTrigger className="h-8 w-48 bg-[#0B0C11] border-zinc-800 text-xs text-zinc-200">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-[#12151E] border-zinc-800 text-zinc-100">
                    <SelectItem value="none" className="text-xs">
                      No baseline
                    </SelectItem>
                    {runs
                      .filter((r) => r.id !== activeRun?.id)
                      .map((r) => (
                        <SelectItem key={r.id} value={r.id} className="text-xs">
                          {r.name} ({formatPct(r.avgGroundednessScore)})
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          {runs.length > 0 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {runs.map((r) => {
                const isActive = activeRun?.id === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setActiveRunId(r.id)}
                    className={`px-3 py-2 rounded-lg text-left shrink-0 transition-colors cursor-pointer ${
                      isActive
                        ? 'bg-white/[0.09] text-white'
                        : 'bg-[#0B0C11] text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    <div className="text-xs font-medium truncate max-w-[160px]">{r.name}</div>
                    <div className="text-[10px] font-mono text-zinc-500 mt-0.5">
                      {r.passed}/{r.totalCases} pass · {r.executionMode}
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          {!activeRun ? (
            <div className="py-16 text-center text-xs text-zinc-500 border border-dashed border-white/[0.08] rounded-xl">
              No evaluation runs recorded yet. Run your first benchmark suite on the left.
            </div>
          ) : (
            <div className="space-y-5">
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  {
                    label: 'Context Recall',
                    value: formatPct(activeRun.avgContextRecall),
                    delta: formatDelta(activeRun.avgContextRecall, baselineRun?.avgContextRecall),
                  },
                  {
                    label: 'Citation Accuracy',
                    value: formatPct(activeRun.avgCitationAccuracy),
                    delta: formatDelta(
                      activeRun.avgCitationAccuracy,
                      baselineRun?.avgCitationAccuracy,
                    ),
                  },
                  {
                    label: 'Groundedness',
                    value: formatPct(activeRun.avgGroundednessScore),
                    delta: formatDelta(
                      activeRun.avgGroundednessScore,
                      baselineRun?.avgGroundednessScore,
                    ),
                  },
                  {
                    label: 'Avg Latency',
                    value: `${activeRun.avgLatencyMs}ms`,
                    delta: formatDelta(activeRun.avgLatencyMs, baselineRun?.avgLatencyMs, true),
                  },
                ].map((metric) => (
                  <div
                    key={metric.label}
                    className="p-3.5 rounded-xl bg-[#0B0C11] border border-white/[0.06]"
                  >
                    <div className="text-[11px] text-zinc-400">{metric.label}</div>
                    <div className="mt-1 flex items-baseline gap-2">
                      <span className="text-lg font-semibold font-mono text-white">
                        {metric.value}
                      </span>
                      {metric.delta && (
                        <span className="text-[11px] font-mono text-emerald-400">
                          {metric.delta}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>

              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span>
                    Per-Case Results ({activeRun.passed} passed / {activeRun.failed} failed)
                  </span>
                  <span className="font-mono text-[11px]">
                    {activeRun.modelUsed || 'mock'} ·{' '}
                    {formatUtcTimestamp(activeRun.createdAt)}
                  </span>
                </div>

                {activeRun.results.map((tc, index) => (
                  <div
                    key={`${tc.query}-${index}`}
                    className="p-3.5 rounded-xl bg-[#0B0C11] border border-white/[0.06] space-y-2"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="text-xs font-medium text-white">{tc.query}</div>
                      {tc.passed ? (
                        <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400 font-mono shrink-0">
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          PASS
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] text-rose-400 font-mono shrink-0">
                          <XCircle className="h-3.5 w-3.5" />
                          FAIL
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-400 line-clamp-3">
                      {tc.answer || '(No answer returned)'}
                    </p>
                    <div className="flex flex-wrap gap-3 text-[11px] font-mono text-zinc-500">
                      <span>Recall: {formatPct(tc.contextRecall)}</span>
                      <span>Citations: {formatPct(tc.citationAccuracy)}</span>
                      <span>Grounded: {formatPct(tc.groundednessScore)}</span>
                      <span>{tc.latencyMs}ms</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

