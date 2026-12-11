import type {
  EmbeddingProviderType,
  KnowledgeBaseDTO,
  PublicWidgetInfoDTO,
} from '@knowly/shared';
import { apiClient } from './http/axios-client';

export async function fetchKnowledgeBases(): Promise<KnowledgeBaseDTO[]> {
  try {
    const { data } = await apiClient.get<KnowledgeBaseDTO[]>('/knowledge-bases');
    return data;
  } catch {
    return [];
  }
}

export async function createKnowledgeBase(
  name: string,
  description?: string,
  systemPrompt?: string | null,
  defaultTemperature?: number | null,
  embeddingProvider?: EmbeddingProviderType,
  embeddingModel?: string,
): Promise<KnowledgeBaseDTO | null> {
  try {
    const { data } = await apiClient.post<KnowledgeBaseDTO>('/knowledge-bases', {
      name,
      description,
      ...(systemPrompt !== undefined ? { systemPrompt } : {}),
      ...(defaultTemperature !== undefined ? { defaultTemperature } : {}),
      ...(embeddingProvider ? { embeddingProvider } : {}),
      ...(embeddingModel ? { embeddingModel } : {}),
    });
    return data;
  } catch {
    return null;
  }
}

export async function updateKnowledgeBase(
  id: string,
  name: string,
  description?: string,
  systemPrompt?: string | null,
  defaultTemperature?: number | null,
  embeddingProvider?: EmbeddingProviderType,
  embeddingModel?: string,
): Promise<KnowledgeBaseDTO | null> {
  try {
    const { data } = await apiClient.patch<KnowledgeBaseDTO>(`/knowledge-bases/${id}`, {
      name,
      description,
      ...(systemPrompt !== undefined ? { systemPrompt } : {}),
      ...(defaultTemperature !== undefined ? { defaultTemperature } : {}),
      ...(embeddingProvider ? { embeddingProvider } : {}),
      ...(embeddingModel ? { embeddingModel } : {}),
    });
    return data;
  } catch {
    return null;
  }
}

export async function deleteKnowledgeBase(id: string): Promise<boolean> {
  try {
    await apiClient.delete(`/knowledge-bases/${id}`);
    return true;
  } catch {
    return false;
  }
}

export async function generateKbShareToken(id: string): Promise<KnowledgeBaseDTO | null> {
  try {
    const { data } = await apiClient.post<KnowledgeBaseDTO>(
      `/knowledge-bases/${id}/share-token`,
    );
    return data;
  } catch {
    return null;
  }
}

export async function revokeKbShareToken(id: string): Promise<KnowledgeBaseDTO | null> {
  try {
    const { data } = await apiClient.delete<KnowledgeBaseDTO>(
      `/knowledge-bases/${id}/share-token`,
    );
    return data;
  } catch {
    return null;
  }
}

export async function fetchPublicWidgetInfo(
  shareToken: string,
): Promise<PublicWidgetInfoDTO | null> {
  try {
    const { data } = await apiClient.get<PublicWidgetInfoDTO>(
      `/widget/${encodeURIComponent(shareToken)}`,
    );
    return data;
  } catch {
    return null;
  }
}

