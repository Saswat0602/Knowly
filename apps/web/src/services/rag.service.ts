import type {
  ConversationDTO,
  RagQueryRequestDTO,
  RagQueryResponseDTO,
  RagResumeRequestDTO,
} from '@knowly/shared';
import { apiClient } from './http/axios-client';
import { postSseStream, RagStreamCallbacks } from './http/sse-stream';

export type { RagStreamCallbacks };

export async function queryRag(
  req: RagQueryRequestDTO,
): Promise<RagQueryResponseDTO | null> {
  try {
    const { data } = await apiClient.post<RagQueryResponseDTO>('/rag/query', req);
    return data;
  } catch {
    return null;
  }
}

export async function fetchConversations(kbId: string): Promise<ConversationDTO[]> {
  try {
    const { data } = await apiClient.get<ConversationDTO[]>('/rag/conversations', {
      params: { knowledgeBaseId: kbId },
    });
    return data;
  } catch {
    return [];
  }
}

export async function fetchConversation(id: string): Promise<ConversationDTO | null> {
  try {
    const { data } = await apiClient.get<ConversationDTO>(`/rag/conversations/${id}`);
    return data;
  } catch {
    return null;
  }
}

export async function deleteConversation(id: string): Promise<boolean> {
  try {
    await apiClient.delete(`/rag/conversations/${id}`);
    return true;
  } catch {
    return false;
  }
}

export async function streamRag(
  req: RagQueryRequestDTO,
  callbacks: RagStreamCallbacks,
): Promise<void> {
  await postSseStream('/rag/query/stream', req, callbacks);
}

export async function resumeRagQuery(
  req: RagResumeRequestDTO,
  callbacks: RagStreamCallbacks,
): Promise<void> {
  await postSseStream('/rag/query/resume', req, callbacks);
}

export async function streamWidgetQuery(
  shareToken: string,
  payload: {
    query: string;
    topK?: number;
    history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  },
  callbacks: RagStreamCallbacks,
): Promise<void> {
  await postSseStream(
    `/widget/${encodeURIComponent(shareToken)}/query/stream`,
    payload,
    callbacks,
    { includeAuth: false },
  );
}

