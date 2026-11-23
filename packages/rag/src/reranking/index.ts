import { RetrievedChunk } from '../retrieval';

export interface IReranker {
  rerank(query: string, chunks: RetrievedChunk[], topN?: number): Promise<RetrievedChunk[]>;
}

export class PassThroughReranker implements IReranker {
  async rerank(
    _query: string,
    chunks: RetrievedChunk[],
    topN?: number,
  ): Promise<RetrievedChunk[]> {
    const sorted = [...chunks].sort((a, b) => b.score - a.score);
    return topN !== undefined ? sorted.slice(0, topN) : sorted;
  }
}

