import * as React from 'react';
import { RagCitationDTO, RagQueryRequestDTO, UserLLMConfigDTO } from '@knowly/shared';
import { streamRag } from '@/lib/api-client';
import { StudioChatMessage } from '@/components/studio/studio-config';

const LLM_STORAGE_KEY = 'knowly_user_llm_config';

const DEFAULT_LLM_CONFIG: UserLLMConfigDTO = {
  provider: 'groq',
  apiKey: '',
  model: 'llama-3.3-70b-versatile',
};

/**
 * Manages RAG query streaming, hybrid/topK parameters, and client-side LLM provider settings.
 */
export function useRagChat(onCitationsReceived?: (citations: RagCitationDTO[]) => void) {
  const [messages, setMessages] = React.useState<StudioChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = React.useState(false);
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
    async (knowledgeBaseId: string, rawQuery: string) => {
      const query = rawQuery.trim();
      if (!query || !knowledgeBaseId || isStreaming) return;

      const userMsgId = `user-${Date.now()}`;
      const botMsgId = `bot-${Date.now()}`;

      setMessages((prev) => [
        ...prev,
        { id: userMsgId, role: 'user', content: query },
        { id: botMsgId, role: 'assistant', content: '', isStreaming: true },
      ]);
      setIsStreaming(true);

      const shouldAttachConfig =
        Boolean(llmConfig.apiKey?.trim()) ||
        llmConfig.provider === 'mock' ||
        (llmConfig.provider === 'custom' && Boolean(llmConfig.baseURL?.trim()));

      const req: RagQueryRequestDTO = {
        knowledgeBaseId,
        query,
        topK,
        stream: true,
        enableHybrid,
        enableReranking: true,
        llmConfig: shouldAttachConfig ? llmConfig : undefined,
      };

      await streamRag(req, {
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
        onDone: (latencyMs: number) => {
          setMessages((prev) =>
            prev.map((msg) =>
              msg.id === botMsgId ? { ...msg, latencyMs, isStreaming: false } : msg,
            ),
          );
          setIsStreaming(false);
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
    [isStreaming, llmConfig, topK, enableHybrid, onCitationsReceived],
  );

  const clearChat = React.useCallback(() => setMessages([]), []);

  return {
    messages,
    isStreaming,
    topK,
    setTopK,
    enableHybrid,
    setEnableHybrid,
    llmConfig,
    setLlmConfig,
    saveLlmConfig,
    resetLlmConfig,
    sendQuery,
    clearChat,
  };
}

