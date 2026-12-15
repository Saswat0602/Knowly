import * as React from 'react';
import {
  AgentStepDTO,
  ConversationDTO,
  RagCitationDTO,
  RagExecutionMode,
  RagQueryRequestDTO,
  UserLLMConfigDTO,
} from '@knowly/shared';
import {
  deleteConversation,
  fetchConversation,
  fetchConversations,
  RagStreamCallbacks,
  resumeRagQuery,
  streamRag,
} from '@/services/rag.service';
import { StudioChatMessage } from '@/components/studio/studio-config';

const LLM_STORAGE_KEY = 'knowly_user_llm_config';

const DEFAULT_LLM_CONFIG: UserLLMConfigDTO = {
  provider: 'mock',
  apiKey: '',
  model: 'mock',
};

/**
 * Manages persisted multi-turn RAG conversations, streaming queries,
 * hybrid/topK parameters, and client-side LLM provider settings.
 */
export function useRagChat(onCitationsReceived?: (citations: RagCitationDTO[]) => void) {
  const [messages, setMessages] = React.useState<StudioChatMessage[]>([]);
  const [conversations, setConversations] = React.useState<ConversationDTO[]>([]);
  const [activeConversationId, setActiveConversationId] = React.useState<string | undefined>(
    undefined,
  );
  const [isStreaming, setIsStreaming] = React.useState(false);
  const [executionMode, setExecutionMode] = React.useState<RagExecutionMode>('standard');
  const [durableAgent, setDurableAgent] = React.useState<boolean>(true);
  const [topK, setTopK] = React.useState<number>(5);
  const [enableHybrid, setEnableHybrid] = React.useState<boolean>(true);
  const [enableWebSearch, setEnableWebSearch] = React.useState<boolean>(true);
  const [llmConfig, setLlmConfig] = React.useState<UserLLMConfigDTO>(DEFAULT_LLM_CONFIG);

  React.useEffect(() => {
    try {
      const saved = localStorage.getItem(LLM_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as UserLLMConfigDTO;
        if (parsed?.provider) {
          setLlmConfig(parsed);
        }
      }
    } catch {
      // Ignore localStorage errors
    }
  }, []);

  const loadConversations = React.useCallback(async (knowledgeBaseId: string) => {
    if (!knowledgeBaseId) {
      setConversations([]);
      return;
    }
    const list = await fetchConversations(knowledgeBaseId);
    setConversations(list);
  }, []);

  const selectConversation = React.useCallback(async (conversationId: string) => {
    if (!conversationId) {
      setActiveConversationId(undefined);
      setMessages([]);
      return;
    }
    const conv = await fetchConversation(conversationId);
    if (!conv) return;
    setActiveConversationId(conv.id);
    setMessages(
      (conv.messages ?? []).map((m) => ({
        id: m.id,
        role: m.role,
        content: m.content,
        executionMode: m.executionMode,
        modelUsed: m.modelUsed,
        rewrittenQuery: m.rewrittenQuery,
        citations: m.citations,
        agentSteps: m.agentSteps,
        researchReport: m.researchReport,
        groundednessScore: m.groundednessScore,
        latencyMs: m.latencyMs,
        tokensUsed: m.tokensUsed,
        estimatedCostUsd: m.estimatedCostUsd,
        stageLatencies: m.stageLatencies,
        isStreaming: false,
      })),
    );
  }, []);

  const removeConversation = React.useCallback(
    async (conversationId: string) => {
      const ok = await deleteConversation(conversationId);
      if (ok) {
        setConversations((prev) => prev.filter((c) => c.id !== conversationId));
        if (activeConversationId === conversationId) {
          setActiveConversationId(undefined);
          setMessages([]);
        }
      }
      return ok;
    },
    [activeConversationId],
  );

  const startNewChat = React.useCallback(() => {
    setActiveConversationId(undefined);
    setMessages([]);
  }, []);

  const saveLlmConfig = React.useCallback((nextConfig: UserLLMConfigDTO): boolean => {
    try {
      localStorage.setItem(LLM_STORAGE_KEY, JSON.stringify(nextConfig));
      setLlmConfig(nextConfig);
      return true;
    } catch {
      return false;
    }
  }, []);

  const resetLlmConfig = React.useCallback(() => {
    const mockConfig: UserLLMConfigDTO = {
      provider: 'mock',
      apiKey: '',
      model: 'mock',
    };
    setLlmConfig(mockConfig);
    try {
      localStorage.removeItem(LLM_STORAGE_KEY);
    } catch {
      // Ignore localStorage errors
    }
  }, []);

  const buildStreamCallbacks = React.useCallback(
    (
      knowledgeBaseId: string,
      botMsgId: string,
      originalQuery: string,
      userMsgId?: string,
    ): RagStreamCallbacks => ({
      onMeta: (meta) => {
        if (meta.conversationId) {
          setActiveConversationId(meta.conversationId);
        }
        if (meta.modelUsed) {
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === botMsgId ? { ...msg, modelUsed: meta.modelUsed } : msg,
            ),
          );
        }
        if (meta.rewrittenQuery && userMsgId) {
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === userMsgId ? { ...msg, rewrittenQuery: meta.rewrittenQuery } : msg,
            ),
          );
        }
      },
      onAgentStep: (step: AgentStepDTO) => {
        setMessages((prev) =>
          prev.map((msg) => {
            if (msg.id !== botMsgId) return msg;
            const existing = msg.agentSteps ?? [];
            const idx = existing.findIndex((s) => s.id === step.id);
            const nextSteps =
              idx >= 0
                ? existing.map((s, i) => (i === idx ? step : s))
                : [...existing, step];
            return { ...msg, agentSteps: nextSteps };
          }),
        );
      },
      onResearchReport: (report) => {
        setMessages((prev) =>
          prev.map((msg) => (msg.id === botMsgId ? { ...msg, researchReport: report } : msg)),
        );
      },
      onApprovalRequired: (approval) => {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === botMsgId
              ? {
                  ...msg,
                  pendingApproval: {
                    ...approval,
                    query: originalQuery,
                  },
                  isStreaming: false,
                }
              : msg,
          ),
        );
        setIsStreaming(false);
      },
      onToken: (token: string) => {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === botMsgId ? { ...msg, content: msg.content + token } : msg,
          ),
        );
      },
      onCitations: (citations: RagCitationDTO[]) => {
        setMessages((prev) =>
          prev.map((msg) => (msg.id === botMsgId ? { ...msg, citations } : msg)),
        );
        if (citations.length > 0 && onCitationsReceived) {
          onCitationsReceived(citations);
        }
      },
      onDone: (latencyMs: number, meta) => {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === botMsgId
              ? {
                  ...msg,
                  pendingApproval: undefined,
                  latencyMs,
                  groundednessScore: meta?.groundednessScore,
                  modelUsed: meta?.modelUsed ?? msg.modelUsed,
                  tokensUsed: meta?.tokensUsed,
                  estimatedCostUsd: meta?.estimatedCostUsd,
                  stageLatencies: meta?.stageLatencies,
                  cacheHit: meta?.cacheHit,
                  researchReport: meta?.researchReport ?? msg.researchReport,
                  isStreaming: false,
                }
              : msg,
          ),
        );
        setIsStreaming(false);
        void loadConversations(knowledgeBaseId);
      },
      onError: (err: string) => {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === botMsgId
              ? {
                  ...msg,
                  pendingApproval: undefined,
                  content:
                    msg.content || `An error occurred while querying the knowledge base: ${err}`,
                  isStreaming: false,
                }
              : msg,
          ),
        );
        setIsStreaming(false);
      },
    }),
    [loadConversations, onCitationsReceived],
  );

  const attachableLlmConfig = React.useMemo(() => {
    const shouldAttach =
      Boolean(llmConfig.apiKey?.trim()) ||
      (llmConfig.provider === 'custom' && Boolean(llmConfig.baseURL?.trim()));
    return shouldAttach ? llmConfig : undefined;
  }, [llmConfig]);

  const sendQuery = React.useCallback(
    async (knowledgeBaseId: string, rawQuery: string, documentIds?: string[]) => {
      const query = rawQuery.trim();
      if (!query || !knowledgeBaseId || isStreaming) return;

      const userMsgId = `user-${Date.now()}`;
      const botMsgId = `bot-${Date.now()}`;

      setMessages((prev) => [
        ...prev,
        { id: userMsgId, role: 'user', content: query, executionMode },
        {
          id: botMsgId,
          role: 'assistant',
          content: '',
          executionMode,
          agentSteps:
            executionMode === 'agent' || executionMode === 'deep_research' ? [] : undefined,
          isStreaming: true,
        },
      ]);
      setIsStreaming(true);

      const req: RagQueryRequestDTO = {
        knowledgeBaseId,
        query,
        mode: executionMode,
        durable: executionMode === 'agent' ? durableAgent : false,
        maxAgentSteps: 3,
        topK,
        stream: true,
        enableHybrid,
        enableReranking: true,
        enableQueryRewrite: true,
        ...(executionMode === 'deep_research' ? { enableWebSearch } : {}),
        conversationId: activeConversationId,
        persistConversation: true,
        ...(documentIds && documentIds.length > 0 ? { documentIds } : {}),
        llmConfig: attachableLlmConfig,
      };

      await streamRag(req, buildStreamCallbacks(knowledgeBaseId, botMsgId, query, userMsgId));
    },
    [
      isStreaming,
      executionMode,
      durableAgent,
      topK,
      enableHybrid,
      enableWebSearch,
      activeConversationId,
      attachableLlmConfig,
      buildStreamCallbacks,
    ],
  );

  const resolveToolApproval = React.useCallback(
    async (
      knowledgeBaseId: string,
      messageId: string,
      approved: boolean,
      feedback?: string,
    ) => {
      const target = messages.find((m) => m.id === messageId);
      const pending = target?.pendingApproval;
      if (!pending || !knowledgeBaseId || isStreaming) return;

      setMessages((prev) =>
        prev.map((msg) =>
          msg.id === messageId
            ? { ...msg, pendingApproval: undefined, isStreaming: true }
            : msg,
        ),
      );
      setIsStreaming(true);

      await resumeRagQuery(
        {
          knowledgeBaseId,
          threadId: pending.threadId,
          approvalId: pending.approvalId,
          conversationId: pending.conversationId ?? activeConversationId,
          query: pending.query,
          approved,
          ...(feedback?.trim() ? { feedback: feedback.trim() } : {}),
          llmConfig: attachableLlmConfig,
        },
        buildStreamCallbacks(knowledgeBaseId, messageId, pending.query),
      );
    },
    [messages, isStreaming, activeConversationId, attachableLlmConfig, buildStreamCallbacks],
  );

  return {
    messages,
    conversations,
    activeConversationId,
    isStreaming,
    executionMode,
    setExecutionMode,
    durableAgent,
    setDurableAgent,
    topK,
    setTopK,
    enableHybrid,
    setEnableHybrid,
    enableWebSearch,
    setEnableWebSearch,
    llmConfig,
    setLlmConfig,
    loadConversations,
    selectConversation,
    removeConversation,
    startNewChat,
    saveLlmConfig,
    resetLlmConfig,
    sendQuery,
    resolveToolApproval,
  };
}
