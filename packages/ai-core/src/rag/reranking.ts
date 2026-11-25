import { RetrievedChunk } from './retrieval.js';

export interface IReranker {
  rerank(query: string, chunks: RetrievedChunk[], topN?: number): Promise<RetrievedChunk[]>;
}

const STOP_WORDS = new Set([
  'a', 'an', 'and', 'are', 'as', 'at', 'be', 'by', 'do', 'does', 'for', 'from',
  'how', 'in', 'is', 'it', 'of', 'on', 'or', 'that', 'the', 'this', 'to', 'what',
  'when', 'where', 'which', 'who', 'why', 'with',
]);

/**
 * Deterministic lexical & phrase-match reranker that boosts chunks containing
 * exact query terms, identifiers, or multi-word phrases alongside neural reranking.
 */
export class LexicalBoostReranker implements IReranker {
  async rerank(
    query: string,
    chunks: RetrievedChunk[],
    topN?: number,
  ): Promise<RetrievedChunk[]> {
    if (chunks.length === 0) return [];

    const normalizedQuery = query.toLowerCase().trim();
    const terms = Array.from(
      new Set(
        normalizedQuery
          .split(/[^a-z0-9_-]+/)
          .filter((t) => t.length >= 2 && !STOP_WORDS.has(t)),
      ),
    );

    const reranked = chunks.map((chunk) => {
      const hay = `${chunk.documentTitle || ''} ${chunk.content}`.toLowerCase();
      let lexicalBoost = 0;

      if (terms.length > 0) {
        let matched = 0;
        for (const term of terms) {
          if (hay.includes(term)) matched++;
        }
        lexicalBoost += (matched / terms.length) * 0.25;
      }

      if (normalizedQuery.length >= 6 && hay.includes(normalizedQuery)) {
        lexicalBoost += 0.15;
      }

      const finalScore = Number(Math.min(1, chunk.score * 0.8 + lexicalBoost).toFixed(4));
      return {
        ...chunk,
        score: finalScore,
      };
    });

    reranked.sort((a, b) => b.score - a.score);
    return topN !== undefined ? reranked.slice(0, topN) : reranked;
  }
}

