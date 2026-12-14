import { RetrievedChunk } from './retrieval.js';
import { wrapUntrustedToolData } from './citation-verifier.js';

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

export class ContextBuilder {
  build(chunks: RetrievedChunk[], maxTokens = 3000): ContextWithCitations {
    const citations: SourceCitation[] = [];
    const formattedBlocks: string[] = [];
    let accumulatedTokens = 0;

    for (let i = 0; i < chunks.length; i++) {
      const chunk = chunks[i];
      if (!chunk) continue;

      const contextBody = chunk.parentContent?.trim() || chunk.content;
      const estimatedTokens = Math.ceil(contextBody.length / 4);
      if (accumulatedTokens + estimatedTokens > maxTokens && citations.length > 0) {
        break;
      }

      const citationId = i + 1;
      const title = chunk.documentTitle ?? 'Document';
      const pageInfo = chunk.metadata.pageNumber ? ` (Page ${chunk.metadata.pageNumber})` : '';
      const headingInfo =
        chunk.metadata.headingPath && chunk.metadata.headingPath.length > 0
          ? ` | ${chunk.metadata.headingPath.join(' > ')}`
          : '';

      citations.push({
        citationId,
        documentId: chunk.documentId,
        documentTitle: title,
        pageNumber: chunk.metadata.pageNumber,
        contentExcerpt: chunk.content.slice(0, 150) + '...',
        relevanceScore: chunk.score,
      });

      formattedBlocks.push(
        `[Source ${citationId} | ${title}${pageInfo}${headingInfo}]:\n${wrapUntrustedToolData(`source-${citationId}`, contextBody)}`,
      );
      accumulatedTokens += estimatedTokens;
    }

    return {
      contextText: formattedBlocks.join('\n\n---\n\n'),
      citations,
    };
  }
}

