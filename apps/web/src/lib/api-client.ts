import {
  HealthCheckResponse,
  KnowledgeBaseDTO,
  DocumentDTO,
  DocumentChunkDTO,
} from '@knowly/shared';

const API_BASE_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api/v1';

export async function fetchApiHealth(): Promise<HealthCheckResponse | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/health`, {
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as HealthCheckResponse;
  } catch {
    return null;
  }
}

export async function fetchKnowledgeBases(): Promise<KnowledgeBaseDTO[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/knowledge-bases`, {
      cache: 'no-store',
    });
    if (!res.ok) return [];
    return (await res.json()) as KnowledgeBaseDTO[];
  } catch {
    return [];
  }
}

export async function createKnowledgeBase(
  name: string,
  description?: string,
): Promise<KnowledgeBaseDTO | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/knowledge-bases`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, description }),
    });
    if (!res.ok) return null;
    return (await res.json()) as KnowledgeBaseDTO;
  } catch {
    return null;
  }
}

export async function fetchDocuments(kbId: string): Promise<DocumentDTO[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/documents/knowledge-base/${kbId}`, {
      cache: 'no-store',
    });
    if (!res.ok) return [];
    return (await res.json()) as DocumentDTO[];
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

    const res = await fetch(`${API_BASE_URL}/documents/upload`, {
      method: 'POST',
      body: formData,
    });
    if (!res.ok) return null;
    return (await res.json()) as DocumentDTO;
  } catch {
    return null;
  }
}

export async function deleteDocument(id: string): Promise<boolean> {
  try {
    const res = await fetch(`${API_BASE_URL}/documents/${id}`, {
      method: 'DELETE',
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function fetchDocumentChunks(documentId: string): Promise<DocumentChunkDTO[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/documents/${documentId}/chunks`, {
      cache: 'no-store',
    });
    if (!res.ok) return [];
    return (await res.json()) as DocumentChunkDTO[];
  } catch {
    return [];
  }
}
