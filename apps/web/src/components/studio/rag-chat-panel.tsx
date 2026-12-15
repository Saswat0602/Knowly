'use client';

import * as React from 'react';
import {
  KnowledgeBaseDTO,
  RagCitationDTO,
  RagExecutionMode,
  UserLLMConfigDTO,
} from '@knowly/shared';
import { Button } from 'oryn-ui/button';
import { Badge } from 'oryn-ui/badge';
import { Card } from 'oryn-ui/card';
import { Textarea } from 'oryn-ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'oryn-ui/select';
import {
  ArrowRight,
  Bot,
  ChevronDown,
  Globe,
  Send,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import {
  AGENT_QUICK_PROMPTS,
  DEEP_RESEARCH_QUICK_PROMPTS,
  formatActiveModelDisplay,
  formatRecordedModelLabel,
  QUICK_PROMPTS,
  StudioChatMessage,
} from './studio-config';
import { AgentTracePanel } from './agent-trace-panel';
import { DeepResearchReportCard } from './deep-research-report-card';
import { KnowlyLogo } from './knowly-logo';
import { MarkdownMessage, splitThinkingAndContent } from './markdown-message';

interface RagChatPanelProps {
  activeKb?: KnowledgeBaseDTO;
  selectedKbId: string;
  scopedDocCount: number;
  messages: StudioChatMessage[];
  isStreaming: boolean;
  executionMode: RagExecutionMode;
  durableAgent: boolean;
  topK: number;
  enableHybrid: boolean;
  enableWebSearch: boolean;
  llmConfig: UserLLMConfigDTO;
  activeCitation: RagCitationDTO | null;
  onToggleDurableAgent: () => void;
  onChangeTopK: (k: number) => void;
  onToggleHybrid: () => void;
  onToggleWebSearch: () => void;
  onClearDocScope: () => void;
  onOpenSettings: () => void;
  onSendQuery: (query: string) => Promise<void>;
  onResolveApproval: (
    messageId: string,
    approved: boolean,
    feedback?: string,
  ) => Promise<void>;
  onSelectCitation: (citation: RagCitationDTO) => void;
}

/**
 * Focused conversational canvas with editorial markdown answers, collapsible reasoning
 * traces, clickable ground-truth citations, and a clean tonal composer.
 */
export function RagChatPanel({
  activeKb,
  selectedKbId,
  scopedDocCount,
  messages,
  isStreaming,
  executionMode,
  durableAgent,
  topK,
  enableHybrid,
  llmConfig,
  activeCitation,
  onToggleDurableAgent,
  onChangeTopK,
  onToggleHybrid,
  enableWebSearch,
  onToggleWebSearch,
  onClearDocScope,
  onOpenSettings,
  onSendQuery,
  onResolveApproval,
  onSelectCitation,
}: RagChatPanelProps) {
  const [inputQuery, setInputQuery] = React.useState('');
  const messagesEndRef = React.useRef<HTMLDivElement | null>(null);
  const activeModel = formatActiveModelDisplay(llmConfig);

  React.useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isStreaming]);

  const handleSubmit = async (queryOverride?: string) => {
    const q = (queryOverride ?? inputQuery).trim();
    if (!q || !selectedKbId || isStreaming) return;
    if (!queryOverride) setInputQuery('');
    await onSendQuery(q);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSubmit();
    }
  };

  return (
    <main className="flex-1 min-w-0 flex flex-col bg-[#090A0F]">
      <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-6">
        <div className="max-w-3xl mx-auto w-full space-y-6">
          {scopedDocCount > 0 && (
            <div className="flex items-center justify-center">
              <Badge
                variant="success"
                size="sm"
                onClick={onClearDocScope}
                className="gap-2 px-3 py-1.5 text-xs bg-emerald-500/12 text-emerald-300 border-emerald-500/20 hover:bg-emerald-500/20"
                title="Click to search all documents in this Knowledge Base"
              >
                <span>
                  Scoped to {scopedDocCount} {scopedDocCount === 1 ? 'document' : 'documents'}
                </span>
                <X className="h-3.5 w-3.5" />
              </Badge>
            </div>
          )}

          {messages.length === 0 ? (
            <div className="py-10 sm:py-16 space-y-8">
              <div className="text-center space-y-3">
                <KnowlyLogo className="h-11 w-11 mx-auto" />
                <h2 className="text-xl sm:text-2xl font-semibold text-white tracking-tight">
                  {executionMode === 'deep_research'
                    ? 'Deep Research Mode'
                    : executionMode === 'agent'
                      ? 'Agentic Research Workspace'
                      : activeKb
                        ? `Ask ${activeKb.name}`
                        : 'Ask your Knowledge Base'}
                </h2>
                <p className="text-sm text-zinc-400 max-w-lg mx-auto leading-relaxed">
                  {executionMode === 'deep_research'
                    ? 'Runs multi-loop KB + optional live web investigation, flags cross-source contradictions, and deterministically verifies every finding.'
                    : executionMode === 'agent'
                      ? 'Plans multi-step tool workflows, grades evidence with Corrective RAG, and pauses for human approval on external MCP calls.'
                      : 'Multi-turn hybrid retrieval with contextual query rewriting, neural cross-encoder reranking, and verified inline citations.'}
                </p>
              </div>

              <div className="space-y-3">
                <div className="text-xs font-medium text-zinc-500 text-center">
                  {executionMode === 'deep_research'
                    ? 'Try a deep research investigation'
                    : executionMode === 'agent'
                      ? 'Try a multi-step agent workflow'
                      : 'Try a suggested question'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {(executionMode === 'deep_research'
                    ? DEEP_RESEARCH_QUICK_PROMPTS
                    : executionMode === 'agent'
                      ? AGENT_QUICK_PROMPTS
                      : QUICK_PROMPTS
                  ).map(
                    (prompt, idx) => (
                      <Card
                        key={idx}
                        clickable
                        onClick={() => void handleSubmit(prompt)}
                        className="flex items-center justify-between gap-3 p-4 rounded-xl border-white/[0.06] bg-[#11141D] hover:bg-[#171B26] text-left text-xs sm:text-[13px] text-zinc-200 hover:text-white leading-relaxed transition-colors group"
                      >
                        <span>{prompt}</span>
                        <ArrowRight className="h-4 w-4 text-zinc-500 group-hover:text-emerald-400 shrink-0 transition-transform group-hover:translate-x-0.5" />
                      </Card>
                    ),
                  )}
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <div
                key={msg.id}
                className={`flex gap-3.5 ${
                  msg.role === 'user' ? 'justify-end' : 'justify-start w-full'
                }`}
              >
                {msg.role === 'assistant' && (
                  <div className="h-8 w-8 rounded-xl bg-[#131722] flex items-center justify-center text-emerald-400 shrink-0 mt-0.5">
                    <Bot className="h-4 w-4" />
                  </div>
                )}

                <div
                  className={`space-y-2.5 min-w-0 ${
                    msg.role === 'user'
                      ? 'max-w-[82%] rounded-2xl px-4 py-3 bg-[#151823] text-zinc-100'
                      : 'flex-1 pt-0.5 text-zinc-200'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <div className="space-y-1.5">
                      <div className="text-sm font-medium whitespace-pre-wrap leading-relaxed">
                        {msg.content}
                      </div>
                      {msg.rewrittenQuery && (
                        <div className="text-[11px] font-mono text-zinc-400 border-t border-white/[0.06] pt-1.5">
                          Searched: {msg.rewrittenQuery}
                        </div>
                      )}
                    </div>
                  ) : (
                    (() => {
                      const parsed = splitThinkingAndContent(msg.content);
                      const recordedModel = formatRecordedModelLabel(msg.modelUsed);

                      return (
                        <>
                          <AgentTracePanel
                            steps={msg.agentSteps}
                            thinkingText={parsed.thinkingText}
                            isThinkingInProgress={parsed.isThinkingInProgress}
                            isStreaming={msg.isStreaming}
                            latencyMs={msg.latencyMs}
                            pendingApproval={msg.pendingApproval}
                            onResolveApproval={(approved, feedback) =>
                              void onResolveApproval(msg.id, approved, feedback)
                            }
                          />

                          {msg.researchReport ? (
                            <DeepResearchReportCard report={msg.researchReport} />
                          ) : (
                            parsed.answerText && (
                              <MarkdownMessage
                                content={parsed.answerText}
                                citations={msg.citations}
                                activeCitation={activeCitation}
                                onSelectCitation={onSelectCitation}
                              />
                            )
                          )}

                          {msg.isStreaming && (
                            <span className="inline-block h-3.5 w-1.5 ml-1 bg-emerald-400 animate-cursor align-middle" />
                          )}

                          {msg.citations && msg.citations.length > 0 && (
                            <div className="pt-3 mt-2 border-t border-white/[0.05] flex flex-wrap items-center gap-2 text-xs">
                              <span className="text-[11px] text-zinc-500">Sources:</span>
                              {msg.citations.map((c) => (
                                <Button
                                  key={c.citationId}
                                  type="button"
                                  variant={
                                    activeCitation?.citationId === c.citationId ? 'default' : 'ghost'
                                  }
                                  size="sm"
                                  onClick={() => onSelectCitation(c)}
                                  className={`h-7 px-2.5 rounded-md text-[11px] font-mono ${
                                    activeCitation?.citationId === c.citationId
                                      ? 'bg-white text-zinc-950 font-semibold'
                                      : 'bg-white/[0.06] hover:bg-white/[0.11] text-zinc-300'
                                  }`}
                                >
                                  [{c.citationId}] {c.documentTitle}
                                </Button>
                              ))}
                            </div>
                          )}

                          {msg.latencyMs !== undefined && (
                            <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-zinc-500 font-mono">
                              {recordedModel && (
                                <Badge
                                  variant="secondary"
                                  size="sm"
                                  className="px-2 py-0.5 rounded-md text-[11px] bg-white/[0.05] text-zinc-300"
                                >
                                  {recordedModel}
                                </Badge>
                              )}
                              {msg.executionMode === 'deep_research' ? (
                                <Badge
                                  variant="secondary"
                                  size="sm"
                                  className="px-2 py-0.5 rounded-md text-[11px] border-0 bg-violet-500/15 text-violet-300"
                                >
                                  Deep Research
                                </Badge>
                              ) : (
                                (msg.executionMode === 'agent' ||
                                  (msg.agentSteps && msg.agentSteps.length > 0)) && (
                                  <Badge
                                    variant="success"
                                    size="sm"
                                    className="px-2 py-0.5 rounded-md text-[11px] border-0 bg-emerald-500/12 text-emerald-300"
                                  >
                                    Agentic
                                  </Badge>
                                )
                              )}
                              {msg.cacheHit && (
                                <Badge
                                  variant="info"
                                  size="sm"
                                  className="px-2 py-0.5 rounded-md text-[11px] bg-sky-500/12 text-sky-300"
                                >
                                  Cached ({msg.cacheHit})
                                </Badge>
                              )}
                              <span>{msg.latencyMs}ms</span>
                              {msg.stageLatencies && (
                                <span title="Stage latency breakdown">
                                  (
                                  {[
                                    msg.stageLatencies.queryRewriteMs !== undefined
                                      ? `rw ${msg.stageLatencies.queryRewriteMs}ms`
                                      : null,
                                    msg.stageLatencies.retrievalMs !== undefined
                                      ? `ret ${msg.stageLatencies.retrievalMs}ms`
                                      : null,
                                    msg.stageLatencies.rerankMs !== undefined
                                      ? `rr ${msg.stageLatencies.rerankMs}ms`
                                      : null,
                                    msg.stageLatencies.llmMs !== undefined
                                      ? `llm ${msg.stageLatencies.llmMs}ms`
                                      : null,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                  )
                                </span>
                              )}
                              {msg.tokensUsed && msg.tokensUsed.totalTokens > 0 && (
                                <span
                                  className="text-zinc-400"
                                  title={`${msg.tokensUsed.promptTokens} prompt + ${msg.tokensUsed.completionTokens} completion`}
                                >
                                  · {msg.tokensUsed.totalTokens.toLocaleString('en-US')} tok
                                  {(msg.estimatedCostUsd ?? msg.tokensUsed.estimatedCostUsd ?? 0) > 0
                                    ? ` ($${(
                                        msg.estimatedCostUsd ??
                                        msg.tokensUsed.estimatedCostUsd ??
                                        0
                                      ).toFixed(4)})`
                                    : ''}
                                </span>
                              )}
                              <span>·</span>
                              <span
                                className={
                                  (msg.groundednessScore ?? 1) >= 0.7
                                    ? 'text-emerald-400'
                                    : 'text-amber-400'
                                }
                              >
                                {msg.groundednessScore !== undefined
                                  ? `${Math.round(msg.groundednessScore * 100)}% Grounded`
                                  : 'Grounded'}
                              </span>
                            </div>
                          )}
                        </>
                      );
                    })()
                  )}
                </div>

                {msg.role === 'user' && (
                  <div className="h-8 w-8 rounded-xl bg-white/[0.08] flex items-center justify-center text-zinc-200 shrink-0 mt-0.5">
                    <User className="h-4 w-4" />
                  </div>
                )}
              </div>
            ))
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      <div className="px-4 sm:px-8 pb-5 pt-2 bg-[#090A0F] shrink-0">
        <div className="max-w-3xl mx-auto w-full">
          <div className="rounded-2xl bg-[#12151E] ring-1 ring-white/[0.06] focus-within:ring-white/[0.16] transition-shadow shadow-xl">
            <Textarea
              id="studio-query-input"
              aria-label="Ask a question"
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={`Ask about ${
                scopedDocCount > 0
                  ? `${scopedDocCount} selected document(s)`
                  : activeKb
                    ? activeKb.name
                    : 'your documents'
              }...`}
              rows={2}
              resize="none"
              disabled={isStreaming || !selectedKbId}
              className="min-h-0 border-0 bg-transparent px-4 pt-3.5 pb-2 text-sm text-zinc-100 placeholder:text-zinc-500 shadow-none focus-visible:ring-0 leading-relaxed"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 px-3 pb-3 pt-1">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <Button
                  type="button"
                  variant="ghost"
                  size="default"
                  onClick={onOpenSettings}
                  className="h-9 px-3 bg-white/[0.05] hover:bg-white/[0.09] text-xs text-zinc-200 max-w-[220px]"
                  title="Switch AI Model or Provider"
                >
                  <Sparkles className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                  <span className="font-medium truncate">{activeModel.modelLabel}</span>
                  <ChevronDown className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="default"
                  onClick={onToggleHybrid}
                  className={`h-9 px-3 text-xs font-medium ${
                    enableHybrid
                      ? 'bg-white/[0.07] text-zinc-100'
                      : 'bg-white/[0.03] text-zinc-400 hover:text-zinc-200'
                  }`}
                  title={
                    enableHybrid
                      ? 'Hybrid Search: Semantic Vector + PostgreSQL Full-Text RRF + Cross-Encoder'
                      : 'Vector-Only Semantic Search + Cross-Encoder'
                  }
                >
                  {enableHybrid ? 'Hybrid RRF' : 'Vector Only'}
                </Button>

                {executionMode === 'agent' && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="default"
                    onClick={onToggleDurableAgent}
                    className={`h-9 px-3 text-xs font-medium ${
                      durableAgent
                        ? 'bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/20'
                        : 'bg-white/[0.03] text-zinc-400 hover:text-zinc-200'
                    }`}
                    title={
                      durableAgent
                        ? 'LangGraph PostgresSaver checkpoints & Human-in-the-Loop approvals enabled'
                        : 'Stateless fast single-turn agent runner'
                    }
                  >
                    {durableAgent ? 'LangGraph HITL' : 'Stateless'}
                  </Button>
                )}

                {executionMode === 'deep_research' && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="default"
                    onClick={onToggleWebSearch}
                    className={`h-9 px-3 text-xs font-medium gap-1.5 ${
                      enableWebSearch
                        ? 'bg-violet-500/15 text-violet-300 hover:bg-violet-500/20'
                        : 'bg-white/[0.03] text-zinc-400 hover:text-zinc-200'
                    }`}
                    title={
                      enableWebSearch
                        ? 'Opt-in live web search enabled (requires TAVILY_API_KEY on API server)'
                        : 'Restrict deep research strictly to indexed Knowledge Base sources'
                    }
                  >
                    <Globe className="h-3.5 w-3.5" />
                    <span>{enableWebSearch ? 'KB + Web' : 'KB Only'}</span>
                  </Button>
                )}

                <Select value={String(topK)} onValueChange={(v) => onChangeTopK(Number(v))}>
                  <SelectTrigger
                    className="h-9 w-[124px] bg-white/[0.05] border-0 text-zinc-200 text-xs rounded-lg px-3 hover:bg-white/[0.08]"
                    aria-label="Top K chunks"
                  >
                    <SelectValue>{`Top ${topK} chunks`}</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="bg-[#151823] border-white/[0.08] text-zinc-100">
                    <SelectItem value="3" className="text-xs focus:bg-white/[0.08] focus:text-white">
                      Top 3 chunks
                    </SelectItem>
                    <SelectItem value="5" className="text-xs focus:bg-white/[0.08] focus:text-white">
                      Top 5 chunks
                    </SelectItem>
                    <SelectItem value="8" className="text-xs focus:bg-white/[0.08] focus:text-white">
                      Top 8 chunks
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <Button
                type="button"
                variant="default"
                size="default"
                onClick={() => void handleSubmit()}
                disabled={isStreaming || !inputQuery.trim() || !selectedKbId}
                className="h-9 px-4 text-xs font-semibold shrink-0"
              >
                <span>Send</span>
                <Send className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
