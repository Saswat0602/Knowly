import { ChunkMetadata } from '@knowly/shared';

export interface RetrievedChunk {
  id: string;
  documentId: string;
  documentTitle?: string;
  content: string;
  score: number;
  metadata: ChunkMetadata;
}

export interface RetrievalOptions {
  knowledgeBaseId: string;
  topK?: number;
  minScore?: number;
  filterMetadata?: Record<string, string | number | boolean>;
  enableHybrid?: boolean;
}

export interface IRetriever {
  retrieve(query: string, options: RetrievalOptions): Promise<RetrievedChunk[]>;
}

export interface HybridFusionOptions {
  k?: number;
  vectorWeight?: number;
  keywordWeight?: number;
}

function getChunkDedupeKey(chunk: RetrievedChunk): string {
  if (chunk.documentId && chunk.metadata?.chunkIndex !== undefined) {
    return `${chunk.documentId}:${chunk.metadata.chunkIndex}`;
  }
  return chunk.id;
}

/**
 * Combines ranked semantic vector hits and PostgreSQL full-text keyword hits
 * using weighted Reciprocal Rank Fusion (RRF), returning normalized 0..1 scores.
 */
export function fuseHybridResults(
  vectorResults: RetrievedChunk[],
  keywordResults: RetrievedChunk[],
  options?: HybridFusionOptions,
): RetrievedChunk[] {
  const k = options?.k ?? 60;
  const vectorWeight = options?.vectorWeight ?? 0.65;
  const keywordWeight = options?.keywordWeight ?? 0.35;

  const fusedMap = new Map<
    string,
    { chunk: RetrievedChunk; rrfScore: number; vectorScore: number; keywordScore: number }
  >();

  vectorResults.forEach((chunk, rank) => {
    const key = getChunkDedupeKey(chunk);
    const contribution = vectorWeight / (k + rank + 1);
    const existing = fusedMap.get(key);
    if (existing) {
      existing.rrfScore += contribution;
      existing.vectorScore = Math.max(existing.vectorScore, chunk.score);
    } else {
      fusedMap.set(key, {
        chunk,
        rrfScore: contribution,
        vectorScore: chunk.score,
        keywordScore: 0,
      });
    }
  });

  keywordResults.forEach((chunk, rank) => {
    const key = getChunkDedupeKey(chunk);
    const contribution = keywordWeight / (k + rank + 1);
    const existing = fusedMap.get(key);
    if (existing) {
      existing.rrfScore += contribution;
      existing.keywordScore = Math.max(existing.keywordScore, chunk.score);
    } else {
      fusedMap.set(key, {
        chunk,
        rrfScore: contribution,
        vectorScore: 0,
        keywordScore: chunk.score,
      });
    }
  });

  if (fusedMap.size === 0) return [];

  const maxPossibleRrf = (vectorWeight + keywordWeight) / (k + 1);

  return Array.from(fusedMap.values())
    .map((entry) => {
      const normalizedRrf = Math.min(1, entry.rrfScore / maxPossibleRrf);
      const rawPeak = Math.max(entry.vectorScore, entry.keywordScore * 0.85);
      const combinedScore = Number(
        Math.min(1, Math.max(normalizedRrf, normalizedRrf * 0.6 + rawPeak * 0.4)).toFixed(4),
      );
      return {
        ...entry.chunk,
        score: combinedScore,
      };
    })
    .sort((a, b) => b.score - a.score);
}

