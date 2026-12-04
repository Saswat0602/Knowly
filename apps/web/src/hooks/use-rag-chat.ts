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
  streamRag,
} from '@/lib/api-client';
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
  const [topK, setTopK] = React.useState<number>(5);
  const [enableHybrid, setEnableHybrid] = React.useState<boolean>(true);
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
          agentSteps: executionMode === 'agent' ? [] : undefined,
          isStreaming: true,
        },
      ]);
      setIsStreaming(true);

      const shouldAttachConfig =
        Boolean(llmConfig.apiKey?.trim()) ||
        llmConfig.provider === 'mock' ||
        (llmConfig.provider === 'custom' && Boolean(llmConfig.baseURL?.trim()));

      const req: RagQueryRequestDTO = {
        knowledgeBaseId,
        query,
        mode: executionMode,
        maxAgentSteps: 3,
        topK,
        stream: true,
        enableHybrid,
        enableReranking: true,
        enableQueryRewrite: true,
        conversationId: activeConversationId,
        persistConversation: true,
        ...(documentIds && documentIds.length > 0 ? { documentIds } : {}),
        llmConfig: shouldAttachConfig ? llmConfig : undefined,
      };

      await streamRag(req, {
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
          if (meta.rewrittenQuery) {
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
                    latencyMs,
                    groundednessScore: meta?.groundednessScore,
                    modelUsed: meta?.modelUsed ?? msg.modelUsed,
                    tokensUsed: meta?.tokensUsed,
                    estimatedCostUsd: meta?.estimatedCostUsd,
                    stageLatencies: meta?.stageLatencies,
                    cacheHit: meta?.cacheHit,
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
                    content:
                      msg.content || `An error occurred while querying the knowledge base: ${err}`,
                    isStreaming: false,
                  }
                : msg,
            ),
          );
          setIsStreaming(false);
        },
      });
    },
    [
      isStreaming,
      executionMode,
      llmConfig,
      topK,
      enableHybrid,
      activeConversationId,
      onCitationsReceived,
      loadConversations,
    ],
  );

  return {
    messages,
    conversations,
    activeConversationId,
    isStreaming,
    executionMode,
    setExecutionMode,
    topK,
    setTopK,
    enableHybrid,
    setEnableHybrid,
    llmConfig,
    setLlmConfig,
    loadConversations,
    selectConversation,
    removeConversation,
    startNewChat,
    saveLlmConfig,
    resetLlmConfig,
    sendQuery,
  };
}
