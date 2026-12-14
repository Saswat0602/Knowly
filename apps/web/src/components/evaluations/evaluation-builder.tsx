'use client';

import * as React from 'react';
import type {
  EvaluationTestCaseDTO,
  KnowledgeBaseDTO,
  RagExecutionMode,
} from '@knowly/shared';
import { Alert } from 'oryn-ui/alert';
import { Button } from 'oryn-ui/button';
import { Card } from 'oryn-ui/card';
import { Input } from 'oryn-ui/input';
import { Label } from 'oryn-ui/label';
import { Textarea } from 'oryn-ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'oryn-ui/select';
import { Play, Plus, Trash2, Upload } from 'lucide-react';

export interface EditableCase {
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

interface EvaluationBuilderProps {
  kbs: KnowledgeBaseDTO[];
  selectedKbId: string;
  isRunning: boolean;
  statusError: string | null;
  onSelectKb: (kbId: string) => void;
  onError: (msg: string | null) => void;
  onRunSuite: (payload: {
    name: string;
    mode: RagExecutionMode;
    testCases: EvaluationTestCaseDTO[];
  }) => Promise<void>;
}

/** Evaluation suite form with JSON import and dynamic test-case editor. */
export function EvaluationBuilder({
  kbs,
  selectedKbId,
  isRunning,
  statusError,
  onSelectKb,
  onError,
  onRunSuite,
}: EvaluationBuilderProps) {
  const [runName, setRunName] = React.useState('Benchmark Suite');
  const [mode, setMode] = React.useState<RagExecutionMode>('standard');
  const [cases, setCases] = React.useState<EditableCase[]>(DEFAULT_CASES);
  const [showJsonImport, setShowJsonImport] = React.useState(false);
  const [jsonInput, setJsonInput] = React.useState('');
  const [jsonError, setJsonError] = React.useState<string | null>(null);

  const selectedKbLabel =
    kbs.find((k) => k.id === selectedKbId)?.name ?? 'Select Knowledge Base';
  const modeLabel = mode === 'agent' ? 'Agentic CRAG Workflow' : 'Standard Hybrid RAG';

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

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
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
      onError('Add at least one query to run.');
      return;
    }

    await onRunSuite({
      name: runName.trim() || 'Evaluation Suite',
      mode,
      testCases: validCases,
    });
  };

  return (
    <Card className="lg:col-span-5 rounded-2xl border-white/[0.06] bg-[#10131C] p-5 sm:p-6 space-y-5 h-fit shadow-none">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-white">Run Benchmark Suite</h2>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setShowJsonImport((v) => !v)}
          className="h-8 gap-1.5 px-2.5 text-xs text-zinc-300 hover:text-white hover:bg-white/[0.06]"
        >
          <Upload className="h-3.5 w-3.5" />
          <span>{showJsonImport ? 'Hide JSON' : 'Import JSON'}</span>
        </Button>
      </div>

      {showJsonImport && (
        <div className="p-3.5 rounded-xl bg-[#090A0F] space-y-2.5">
          <Textarea
            rows={4}
            value={jsonInput}
            onChange={(e) => setJsonInput(e.target.value)}
            placeholder={`[{"query":"How does hybrid search work?","expectedAnswerKeywords":["RRF","pgvector"]}]`}
            className="rounded-lg bg-[#10131C] border-white/[0.08] p-2.5 text-xs font-mono text-zinc-200"
          />
          {jsonError && (
            <Alert variant="destructive" size="sm" className="text-xs">
              {jsonError}
            </Alert>
          )}
          <div className="flex justify-end">
            <Button type="button" size="sm" variant="secondary" className="h-8" onClick={handleImportJson}>
              Load Cases
            </Button>
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <Label htmlFor="eval-kb-select" className="text-xs font-medium text-zinc-300">
              Knowledge Base
            </Label>
            <Select value={selectedKbId} onValueChange={onSelectKb}>
              <SelectTrigger
                id="eval-kb-select"
                className="h-10 bg-[#090A0F] border-white/[0.08] text-xs text-zinc-100"
              >
                <SelectValue placeholder="Select Knowledge Base">{selectedKbLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent className="bg-[#151823] border-white/[0.08] text-zinc-100">
                {kbs.map((kb) => (
                  <SelectItem key={kb.id} value={kb.id} className="text-xs">
                    {kb.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="eval-mode-select" className="text-xs font-medium text-zinc-300">
              Execution Mode
            </Label>
            <Select
              value={mode}
              onValueChange={(v) => setMode(v === 'agent' ? 'agent' : 'standard')}
            >
              <SelectTrigger
                id="eval-mode-select"
                className="h-10 bg-[#090A0F] border-white/[0.08] text-xs text-zinc-100"
              >
                <SelectValue>{modeLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent className="bg-[#151823] border-white/[0.08] text-zinc-100">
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

        <div className="space-y-1.5">
          <Label htmlFor="eval-suite-name" className="text-xs font-medium text-zinc-300">
            Suite Name
          </Label>
          <Input
            id="eval-suite-name"
            name="suiteName"
            value={runName}
            onChange={(e) => setRunName(e.target.value)}
            placeholder="e.g. Hybrid Retrieval Regression"
            className="bg-[#090A0F] border-white/[0.08] text-xs"
          />
        </div>

        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-300">Test Cases ({cases.length})</span>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() =>
                setCases((prev) => [
                  ...prev,
                  { id: `case-${Date.now()}`, query: '', keywordsCsv: '', docIdsCsv: '' },
                ])
              }
              className="h-8 gap-1 px-2.5 text-xs text-emerald-400 hover:bg-emerald-500/10 hover:text-emerald-300"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add Case</span>
            </Button>
          </div>

          <div className="space-y-3 max-h-[380px] overflow-y-auto pr-1">
            {cases.map((item, idx) => (
              <Card
                key={item.id}
                className="p-3.5 rounded-xl border-white/[0.06] bg-[#090A0F] space-y-2.5 shadow-none"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-mono text-zinc-500">Case #{idx + 1}</span>
                  {cases.length > 1 && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => setCases((prev) => prev.filter((c) => c.id !== item.id))}
                      className="h-6 w-6 text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10"
                      aria-label={`Remove case ${idx + 1}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  )}
                </div>
                <Input
                  id={`eval-case-query-${idx}`}
                  name={`caseQuery_${idx}`}
                  placeholder="Question / test prompt"
                  value={item.query}
                  onChange={(e) =>
                    setCases((prev) =>
                      prev.map((c) => (c.id === item.id ? { ...c, query: e.target.value } : c)),
                    )
                  }
                  className="bg-[#10131C] border-white/[0.08] text-xs"
                />
                <Input
                  id={`eval-case-keywords-${idx}`}
                  name={`caseKeywords_${idx}`}
                  placeholder="Expected keywords (comma-separated)"
                  value={item.keywordsCsv}
                  onChange={(e) =>
                    setCases((prev) =>
                      prev.map((c) =>
                        c.id === item.id ? { ...c, keywordsCsv: e.target.value } : c,
                      ),
                    )
                  }
                  className="bg-[#10131C] border-white/[0.08] text-xs"
                />
              </Card>
            ))}
          </div>
        </div>

        {statusError && (
          <Alert variant="destructive" size="sm" className="text-xs">
            {statusError}
          </Alert>
        )}

        <Button
          type="submit"
          variant="default"
          size="default"
          loading={isRunning}
          disabled={!selectedKbId}
          className="w-full h-10 text-xs font-semibold gap-2"
        >
          {!isRunning && <Play className="h-3.5 w-3.5" />}
          <span>{isRunning ? 'Running & Scoring Suite...' : 'Run & Persist Evaluation'}</span>
        </Button>
      </form>
    </Card>
  );
}

