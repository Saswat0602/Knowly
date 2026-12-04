export const SUPPORTED_MIME_TYPES: Record<string, string> = {
  'application/pdf': 'PDF',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'DOCX',
  'text/plain': 'TXT',
  'text/markdown': 'MARKDOWN',
  'text/x-markdown': 'MARKDOWN',
  'text/mdx': 'MARKDOWN',
};

export const MAX_UPLOAD_FILE_SIZE_BYTES = 50 * 1024 * 1024; // 50MB

export const DEFAULT_CHUNK_SIZE = 500; // tokens or chars depending on strategy
export const DEFAULT_CHUNK_OVERLAP = 50;

export const DEFAULT_TOP_K = 5;
export const MAX_TOP_K = 50;

export const EMBEDDING_VECTOR_DIMENSIONS = 384; // Local all-MiniLM-L6-v2 & pgvector standard

export const DEFAULT_WORKSPACE_ORG_ID = '00000000-0000-0000-0000-000000000001';

