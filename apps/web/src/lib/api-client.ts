import {
  HealthCheckResponse,
  KnowledgeBaseDTO,
  DocumentDTO,
  DocumentChunkDTO,
  RagQueryRequestDTO,
  RagQueryResponseDTO,
  RagCitationDTO,
  RagStreamEvent,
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

export async function queryRag(req: RagQueryRequestDTO): Promise<RagQueryResponseDTO | null> {
  try {
    const res = await fetch(`${API_BASE_URL}/rag/query`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });
    if (!res.ok) return null;
    return (await res.json()) as RagQueryResponseDTO;
  } catch {
    return null;
  }
}

export async function streamRag(
  req: RagQueryRequestDTO,
  callbacks: {
    onToken: (token: string) => void;
    onCitations: (citations: RagCitationDTO[]) => void;
    onDone: (latencyMs: number) => void;
    onError: (err: string) => void;
  },
): Promise<void> {
  try {
    const res = await fetch(`${API_BASE_URL}/rag/query/stream`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    });

    if (!res.ok || !res.body) {
      callbacks.onError(`RAG service responded with status ${res.status}`);
      return;
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n\n');
      buffer = lines.pop() ?? '';

      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const jsonStr = trimmed.replace(/^data:\s*/, '');
        try {
          const event = JSON.parse(jsonStr) as RagStreamEvent;
          if (event.type === 'token') {
            callbacks.onToken(event.token);
          } else if (event.type === 'citations') {
            callbacks.onCitations(event.citations);
          } else if (event.type === 'done') {
            callbacks.onDone(event.latencyMs);
          } else if (event.type === 'error') {
            callbacks.onError(event.message);
          }
        } catch {
          // Ignore malformed chunk
        }
      }
    }
  } catch (err) {
    callbacks.onError(err instanceof Error ? err.message : 'Connection failed');
  }
}

