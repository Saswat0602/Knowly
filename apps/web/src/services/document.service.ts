import type { DocumentChunkDTO, DocumentDTO, UserRole } from '@knowly/shared';
import { apiClient } from './http/axios-client';

export async function fetchDocuments(kbId: string): Promise<DocumentDTO[]> {
  try {
    const { data } = await apiClient.get<DocumentDTO[]>(
      `/documents/knowledge-base/${kbId}`,
    );
    return data;
  } catch {
    return [];
  }
}

export async function uploadDocument(
  file: File,
  knowledgeBaseId: string,
  title?: string,
): Promise<DocumentDTO | null> {
  try {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('knowledgeBaseId', knowledgeBaseId);
    if (title) formData.append('title', title);
    const { data } = await apiClient.post<DocumentDTO>('/documents/upload', formData);
    return data;
  } catch {
    return null;
  }
}

export async function retryDocument(id: string): Promise<DocumentDTO | null> {
  try {
    const { data } = await apiClient.post<DocumentDTO>(`/documents/${id}/retry`);
    return data;
  } catch {
    return null;
  }
}

export async function deleteDocument(id: string): Promise<boolean> {
  try {
    await apiClient.delete(`/documents/${id}`);
    return true;
  } catch {
    return false;
  }
}

export async function fetchDocumentChunks(documentId: string): Promise<DocumentChunkDTO[]> {
  try {
    const { data } = await apiClient.get<DocumentChunkDTO[]>(
      `/documents/${documentId}/chunks`,
    );
    return data;
  } catch {
    return [];
  }
}

export async function updateDocumentAcl(
  documentId: string,
  allowedRoles: UserRole[],
): Promise<DocumentDTO | null> {
  try {
    const { data } = await apiClient.patch<DocumentDTO>(`/documents/${documentId}/acl`, {
      allowedRoles,
    });
    return data;
  } catch {
    return null;
  }
}

