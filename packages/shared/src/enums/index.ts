export enum DocumentStatus {
  PENDING = 'PENDING',
  EXTRACTING = 'EXTRACTING',
  CHUNKING = 'CHUNKING',
  EMBEDDING = 'EMBEDDING',
  INDEXED = 'INDEXED',
  FAILED = 'FAILED',
}

export enum DocumentFormat {
  PDF = 'PDF',
  DOCX = 'DOCX',
  TXT = 'TXT',
  MARKDOWN = 'MARKDOWN',
}

export enum UserRole {
  OWNER = 'OWNER',
  ADMIN = 'ADMIN',
  MEMBER = 'MEMBER',
  VIEWER = 'VIEWER',
}

export enum QueueName {
  DOCUMENT_INGESTION = 'document-ingestion',
  EMBEDDING_GENERATION = 'embedding-generation',
  VECTOR_INDEXING = 'vector-indexing',
  RAG_EVALUATION = 'rag-evaluation',
  CONNECTOR_SYNC = 'connector-sync',
}

export enum ConnectorType {
  WEB_URL = 'WEB_URL',
  SITEMAP = 'SITEMAP',
  GITHUB = 'GITHUB',
  NOTION = 'NOTION',
  GOOGLE_DRIVE = 'GOOGLE_DRIVE',
}

export enum JobPriority {
  LOW = 1,
  NORMAL = 5,
  HIGH = 10,
  CRITICAL = 20,
}

