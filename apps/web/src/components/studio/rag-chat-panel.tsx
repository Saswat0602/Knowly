'use client';

import * as React from 'react';
import {
  ConversationDTO,
  KnowledgeBaseDTO,
  RagCitationDTO,
  RagExecutionMode,
  UserLLMConfigDTO,
} from '@knowly/shared';
import { Button } from '@knowly/ui';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'oryn-ui/select';
import { ConfirmDeleteDialog } from './confirm-delete-dialog';
import {
  ArrowRight,
  Bot,
  ChevronDown,
  Cpu,
  MessageSquarePlus,
  Send,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import {
  AGENT_QUICK_PROMPTS,
  formatActiveModelDisplay,
  formatRecordedModelLabel,
  QUICK_PROMPTS,
  StudioChatMessage,
} from './studio-config';
import { AgentTracePanel } from './agent-trace-panel';
import { KnowlyLogo } from './knowly-logo';
import { MarkdownMessage, splitThinkingAndContent } from './markdown-message';

interface RagChatPanelProps {
  activeKb?: KnowledgeBaseDTO;
  selectedKbId: string;
  scopedDocCount: number;
  messages: StudioChatMessage[];
  conversations: ConversationDTO[];
  activeConversationId?: string;
  isStreaming: boolean;
  executionMode: RagExecutionMode;
  durableAgent: boolean;
  topK: number;
  enableHybrid: boolean;
  llmConfig: UserLLMConfigDTO;
  activeCitation: RagCitationDTO | null;
  onChangeExecutionMode: (mode: RagExecutionMode) => void;
  onToggleDurableAgent: () => void;
  onChangeTopK: (k: number) => void;
  onToggleHybrid: () => void;
  onClearDocScope: () => void;
  onSelectConversation: (conversationId: string) => void;
  onDeleteConversation: (conversationId: string) => void;
  onNewChat: () => void;
  onOpenSettings: () => void;
  onSendQuery: (query: string) => Promise<void>;
  onResolveApproval: (messageId: string, approved: boolean) => Promise<void>;
  onSelectCitation: (citation: RagCitationDTO) => void;
}

/**
 * Center column containing persisted conversation switcher, document-scope indicator,
 * Hybrid/Top-K retrieval controls, streaming RAG feed with query-rewrite & groundedness
 * metadata, and prompt composer.
 */
export function RagChatPanel({
  activeKb,
  selectedKbId,
  scopedDocCount,
  messages,
  conversations,
  activeConversationId,
  isStreaming,
  executionMode,
  durableAgent,
  topK,
  enableHybrid,
  llmConfig,
  activeCitation,
  onChangeExecutionMode,
  onToggleDurableAgent,
  onChangeTopK,
  onToggleHybrid,
  onClearDocScope,
  onSelectConversation,
  onDeleteConversation,
  onNewChat,
  onOpenSettings,
  onSendQuery,
  onResolveApproval,
  onSelectCitation,
}: RagChatPanelProps) {
  const [inputQuery, setInputQuery] = React.useState('');
  const [confirmDeleteConvId, setConfirmDeleteConvId] = React.useState<string | null>(null);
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
      <div className="px-4 sm:px-6 py-2 border-b border-white/[0.06] bg-[#0B0C11]/70 flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-xs min-w-0">
          <span className="text-zinc-500 font-medium shrink-0">Scope:</span>
          <span className="text-zinc-200 font-medium truncate max-w-[180px]">
            {activeKb ? activeKb.name : 'Knowledge Base'}
          </span>
          {scopedDocCount > 0 && (
            <button
              type="button"
              onClick={onClearDocScope}
              className="px-2 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-[10px] font-mono text-emerald-400 hover:text-emerald-200 cursor-pointer shrink-0"
              title="Click to reset to all documents"
            >
              {scopedDocCount} {scopedDocCount === 1 ? 'doc' : 'docs'} selected ×
            </button>
          )}
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {conversations.length > 0 && (
            <div className="flex items-center gap-1">
              <Select
                value={activeConversationId || '__new__'}
                onValueChange={(val) => onSelectConversation(val === '__new__' ? '' : val)}
              >
                <SelectTrigger
                  className="h-7 w-[175px] bg-zinc-900 border-zinc-700/80 text-zinc-200 text-[11px] rounded-md px-2"
                  aria-label="Conversation history"
                >
                  <SelectValue placeholder="New Chat" />
                </SelectTrigger>
                <SelectContent className="bg-[#12151E] border-zinc-700/80 text-zinc-100 max-w-[280px]">
                  <SelectItem value="__new__" className="text-xs focus:bg-zinc-800 focus:text-white">
                    New Chat
                  </SelectItem>
                  {conversations.map((c) => (
                    <SelectItem
                      key={c.id}
                      value={c.id}
                      className="text-xs focus:bg-zinc-800 focus:text-white"
                    >
                      {c.title} ({c.messageCount})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {activeConversationId && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteConvId(activeConversationId)}
                  className="p-1 text-zinc-500 hover:text-rose-400 cursor-pointer"
                  title="Delete current conversation"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              )}
            </div>
          )}

          <div
            className="inline-flex items-center rounded-md border border-zinc-800 bg-zinc-900 p-0.5"
            role="group"
            aria-label="Execution mode"
          >
            <button
              type="button"
              onClick={() => onChangeExecutionMode('standard')}
              className={`px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                executionMode === 'standard'
                  ? 'bg-zinc-800 text-white shadow-xs'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
              title="Fast single-pass Hybrid RAG"
            >
              Standard
            </button>
            <button
              type="button"
              onClick={() => onChangeExecutionMode('agent')}
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-medium transition-colors cursor-pointer ${
                executionMode === 'agent'
                  ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 shadow-xs'
                  : 'text-zinc-500 hover:text-zinc-300'
              }`}
              title="Multi-step Autonomous Agent with Query Decomposition, Tools, and CRAG Verification"
            >
              <Cpu className="h-3 w-3" />
              <span>Agentic</span>
            </button>
          </div>

          {executionMode === 'agent' && (
            <button
              type="button"
              onClick={onToggleDurableAgent}
              className={`px-2 py-0.5 rounded border text-[11px] font-mono transition-colors cursor-pointer ${
                durableAgent
                  ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                  : 'bg-zinc-900 border-zinc-800 text-zinc-500 hover:text-zinc-300'
              }`}
              title="Enable LangGraph PostgresSaver checkpoints & Human-in-the-Loop approvals"
            >
              {durableAgent ? 'LangGraph HITL' : 'Stateless'}
            </button>
          )}

          <button
            type="button"
            onClick={onToggleHybrid}
            className={`px-2 py-0.5 rounded border text-[11px] font-mono transition-colors cursor-pointer ${
              enableHybrid
                ? 'bg-zinc-800 border-zinc-700 text-zinc-200'
                : 'bg-zinc-900 border-zinc-800 text-zinc-500 hover:text-zinc-300'
            }`}
            title={
              enableHybrid
                ? 'Hybrid Search: Semantic Vector + PostgreSQL Full-Text RRF + Cross-Encoder'
                : 'Vector-Only Semantic Search + Cross-Encoder'
            }
          >
            {enableHybrid ? 'Hybrid RRF' : 'Vector Only'}
          </button>

          <Select value={String(topK)} onValueChange={(v) => onChangeTopK(Number(v))}>
            <SelectTrigger
              className="h-7 w-[112px] bg-zinc-900 border-zinc-700/80 text-zinc-200 text-[11px] rounded-md px-2"
              aria-label="Top K chunks"
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-[#12151E] border-zinc-700/80 text-zinc-100">
              <SelectItem value="3" className="text-xs focus:bg-zinc-800 focus:text-white">
                Top 3 chunks
              </SelectItem>
              <SelectItem value="5" className="text-xs focus:bg-zinc-800 focus:text-white">
                Top 5 chunks
              </SelectItem>
              <SelectItem value="8" className="text-xs focus:bg-zinc-800 focus:text-white">
                Top 8 chunks
              </SelectItem>
            </SelectContent>
          </Select>

          {(messages.length > 0 || activeConversationId) && (
            <button
              type="button"
              onClick={onNewChat}
              className="flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white transition-colors cursor-pointer"
              title="Start new conversation"
            >
              <MessageSquarePlus className="h-3 w-3" />
              <span>New</span>
            </button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-4 sm:px-6 md:px-8 py-6 space-y-6">
        <div className="max-w-4xl mx-auto w-full space-y-6">
          {messages.length === 0 ? (
            <div className="py-10 space-y-6">
              <div className="text-center space-y-2">
                <KnowlyLogo className="h-10 w-10 mx-auto" />
                <h3 className="text-base sm:text-lg font-semibold text-white tracking-tight">
                  {executionMode === 'agent'
                    ? 'Autonomous Agentic Research across your Knowledge Base'
                    : 'Ask anything across your Knowledge Base'}
                </h3>
                <p className="text-xs text-zinc-400 max-w-lg mx-auto leading-relaxed">
                  {executionMode === 'agent'
                    ? 'Decomposes complex questions, invokes search, catalog, and math tools, grades evidence via Corrective RAG, and streams a grounded synthesis.'
                    : 'Multi-turn retrieval with contextual query rewriting, hybrid RRF search, neural cross-encoder reranking, and strict grounded citations.'}
                </p>
              </div>

              <div className="space-y-2 pt-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 text-center">
                  {executionMode === 'agent'
                    ? 'Suggested Multi-Step Agent Queries'
                    : 'Suggested Technical Queries'}
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {(executionMode === 'agent' ? AGENT_QUICK_PROMPTS : QUICK_PROMPTS).map(
                    (prompt, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => void handleSubmit(prompt)}
                      className="flex items-center justify-between p-3.5 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.06] text-left text-xs text-zinc-300 hover:text-white transition-all cursor-pointer group"
                    >
                      <span className="truncate pr-2">{prompt}</span>
                      <ArrowRight className="h-3.5 w-3.5 text-zinc-500 group-hover:text-zinc-300 shrink-0 transition-transform group-hover:translate-x-0.5" />
                    </button>
                  ))}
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
                  <div className="h-7 w-7 rounded-lg bg-white/[0.06] flex items-center justify-center text-zinc-300 shrink-0 mt-0.5">
                    <Bot className="h-4 w-4" />
                  </div>
                )}

                <div
                  className={`space-y-2 ${
                    msg.role === 'user'
                      ? 'max-w-[80%] rounded-2xl px-4 py-3 bg-white/[0.07] text-zinc-100'
                      : 'flex-1 pt-0.5 text-zinc-200'
                  }`}
                >
                  {msg.role === 'user' ? (
                    <div className="space-y-1.5">
                      <div className="text-sm font-medium whitespace-pre-wrap leading-relaxed">
                        {msg.content}
                      </div>
                      {msg.rewrittenQuery && (
                        <div className="text-[10px] font-mono text-zinc-400 border-t border-zinc-700/60 pt-1">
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
                            onResolveApproval={(approved) =>
                              void onResolveApproval(msg.id, approved)
                            }
                          />

                          {parsed.answerText && (
                            <MarkdownMessage
                              content={parsed.answerText}
                              citations={msg.citations}
                              activeCitation={activeCitation}
                              onSelectCitation={onSelectCitation}
                            />
                          )}

                          {msg.isStreaming && (
                            <span className="inline-block h-3 w-1.5 ml-1 bg-zinc-400 animate-cursor align-middle" />
                          )}

                          {msg.citations && msg.citations.length > 0 && (
                            <div className="pt-2.5 mt-2.5 border-t border-zinc-800/80 flex flex-wrap items-center gap-1.5 text-xs">
                              <span className="text-[11px] text-zinc-500 font-mono">
                                Verified Evidence:
                              </span>
                              {msg.citations.map((c) => (
                                <button
                                  key={c.citationId}
                                  type="button"
                                  onClick={() => onSelectCitation(c)}
                                  className={`px-2 py-0.5 rounded text-[10px] font-mono transition-all cursor-pointer ${
                                    activeCitation?.citationId === c.citationId
                                      ? 'bg-zinc-100 text-zinc-950 font-semibold'
                                      : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700/80'
                                  }`}
                                >
                                  [{c.citationId}] {c.documentTitle}
                                </button>
                              ))}
                            </div>
                          )}

                          {msg.latencyMs !== undefined && (
                            <div className="flex flex-wrap items-center gap-2 pt-1 text-[10px] text-zinc-500 font-mono">
                              {recordedModel && (
                                <>
                                  <span className="px-1.5 py-0.5 rounded bg-zinc-800/90 border border-zinc-700/80 text-zinc-300">
                                    {recordedModel}
                                  </span>
                                  <span>·</span>
                                </>
                              )}
                              {(msg.executionMode === 'agent' ||
                                (msg.agentSteps && msg.agentSteps.length > 0)) && (
                                <>
                                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">
                                    Agentic
                                  </span>
                                  <span>·</span>
                                </>
                              )}
                              {msg.cacheHit && (
                                <>
                                  <span className="px-1.5 py-0.5 rounded bg-sky-500/10 border border-sky-500/30 text-sky-300">
                                    Cached ({msg.cacheHit})
                                  </span>
                                  <span>·</span>
                                </>
                              )}
                              <span>Synthesized in {msg.latencyMs}ms</span>
                              {msg.stageLatencies && (
                                <span
                                  className="text-zinc-500/90"
                                  title="Stage latency breakdown"
                                >
                                  ({[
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
                                    .join(' · ')})
                                </span>
                              )}
                              {msg.tokensUsed && msg.tokensUsed.totalTokens > 0 && (
                                <>
                                  <span>·</span>
                                  <span
                                    className="text-zinc-400"
                                    title={`${msg.tokensUsed.promptTokens} prompt + ${msg.tokensUsed.completionTokens} completion`}
                                  >
                                    {msg.tokensUsed.totalTokens.toLocaleString()} tok
                                    {(msg.estimatedCostUsd ?? msg.tokensUsed.estimatedCostUsd ?? 0) > 0
                                      ? ` ($${(
                                          msg.estimatedCostUsd ??
                                          msg.tokensUsed.estimatedCostUsd ??
                                          0
                                        ).toFixed(4)})`
                                      : ''}
                                  </span>
                                </>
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
                                  : 'Strictly grounded'}
                              </span>
                            </div>
                          )}
                        </>
                      );
                    })()
                  )}
                </div>

                {msg.role === 'user' && (
                  <div className="h-7 w-7 rounded-lg bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-300 shrink-0 mt-0.5">
                    <User className="h-4 w-4" />
                  </div>
                )}
              </div>
            ))
          )}
          <div ref={messagesEndRef} />
        </div>
      </div>

      <div className="px-4 sm:px-6 pb-4 pt-2 bg-[#090A0F]">
        <div className="max-w-4xl mx-auto w-full">
          <div className="relative rounded-2xl border border-white/[0.08] bg-[#11131B] focus-within:border-white/20 transition-all shadow-xl">
            <textarea
              value={inputQuery}
              onChange={(e) => setInputQuery(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={`Ask a question about ${
                scopedDocCount > 0
                  ? `${scopedDocCount} selected document(s)`
                  : activeKb
                    ? `"${activeKb.name}"`
                    : 'your documents'
              }...`}
              rows={2}
              disabled={isStreaming || !selectedKbId}
              className="w-full bg-transparent px-4 py-3 text-sm text-zinc-100 placeholder-zinc-500 resize-none focus:outline-none"
            />

            <div className="flex items-center justify-between gap-2 px-3 pb-2.5 pt-1">
              <div className="flex items-center gap-2.5 min-w-0">
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-800/80 hover:bg-zinc-800 border border-zinc-700/80 text-[11px] text-zinc-200 transition-colors cursor-pointer truncate max-w-[230px]"
                  title="Switch AI Model or Provider"
                >
                  <Sparkles className="h-3 w-3 text-emerald-400 shrink-0" />
                  <span className="font-medium truncate">{activeModel.modelLabel}</span>
                  <span className="text-zinc-500 hidden sm:inline">· {activeModel.providerLabel}</span>
                  <ChevronDown className="h-3 w-3 text-zinc-400 shrink-0" />
                </button>

                <div className="text-[11px] text-zinc-500 hidden md:flex items-center gap-1.5">
                  <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-[10px] text-zinc-400 font-mono">
                    Enter
                  </kbd>
                  <span>to send</span>
                </div>
              </div>

              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={() => void handleSubmit()}
                disabled={isStreaming || !inputQuery.trim() || !selectedKbId}
                className="h-8 px-3.5 text-xs font-semibold shrink-0"
              >
                <span>Send</span>
                <Send className="h-3 w-3" />
              </Button>
            </div>
          </div>
        </div>
      </div>
      <ConfirmDeleteDialog
        open={confirmDeleteConvId !== null}
        title="Delete this conversation?"
        description="This will permanently remove all messages and agent trace history in this conversation."
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteConvId(null);
        }}
        onConfirm={() => {
          if (confirmDeleteConvId) {
            onDeleteConversation(confirmDeleteConvId);
          }
        }}
      />
    </main>
  );
}
