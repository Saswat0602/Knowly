import { RetrievedChunk } from '../retrieval';

export interface SourceCitation {
  citationId: number;
  documentId: string;
  documentTitle: string;
  pageNumber?: number;
  contentExcerpt: string;
  relevanceScore: number;
}

export interface ContextWithCitations {
  contextText: string;
  citations: SourceCitation[];
}

export interface IContextBuilder {
  build(chunks: RetrievedChunk[], maxTokens?: number): ContextWithCitations;
}

export class ContextBuilder implements IContextBuilder {
  build(chunks: RetrievedChunk[], maxTokens = 3000): ContextWithCitations {
    const citations: SourceCitation[] = [];
    const formattedBlocks: string[] = [];
    let accumulatedTokens = 0;

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      if (!chunk) continue;

      const estimatedTokens = Math.ceil(chunk.content.length / 4);
      if (accumulatedTokens + estimatedTokens > maxTokens && citations.length > 0) {
        break;
      }

      const citationId = i + 1;
      const title = chunk.documentTitle ?? 'Document';
      const pageInfo = chunk.metadata.pageNumber ? ` (Page ${chunk.metadata.pageNumber})` : '';

      citations.push({
        citationId,
        documentId: chunk.documentId,
        documentTitle: title,
        pageNumber: chunk.metadata.pageNumber,
        contentExcerpt: chunk.content.slice(0, 150) + '...',
        relevanceScore: chunk.score,
      });

      formattedBlocks.push(`[Source ${citationId} | ${title}${pageInfo}]:\n${chunk.content}`);
      accumulatedTokens += estimatedTokens;
    }

    return {
      contextText: formattedBlocks.join('\n\n---\n\n'),
      citations,
    };
  }
}

