import { ChunkMetadata } from '@knowly/shared';

export interface RawChunk {
  content: string;
  chunkIndex: number;
  tokenCount: number;
  metadata: ChunkMetadata;
}

export interface ChunkerOptions {
  chunkSize?: number;
  chunkOverlap?: number;
  separators?: string[];
}

export interface IChunker {
  splitText(text: string, baseMetadata?: Partial<ChunkMetadata>): Promise<RawChunk[]>;
}

export class RecursiveCharacterChunker implements IChunker {
  private readonly chunkSize: number;
  private readonly chunkOverlap: number;
  private readonly separators: string[];

  constructor(options?: ChunkerOptions) {
    this.chunkSize = options?.chunkSize ?? 1000;
    this.chunkOverlap = options?.chunkOverlap ?? 100;
    this.separators = options?.separators ?? ['\n\n', '\n', '. ', ' ', ''];
  }

  async splitText(text: string, baseMetadata?: Partial<ChunkMetadata>): Promise<RawChunk[]> {
    const pieces = this.splitRecursively(text, this.separators);
    const chunks: RawChunk[] = [];
    let currentChunk = '';
    let currentStart = 0;
    let chunkIndex = 0;

    for (const piece of pieces) {
      if ((currentChunk + piece).length <= this.chunkSize) {
        currentChunk += piece;
      } else {
        if (currentChunk.trim().length > 0) {
          const estimatedTokens = Math.ceil(currentChunk.length / 4);
          chunks.push({
            content: currentChunk.trim(),
            chunkIndex,
            tokenCount: estimatedTokens,
            metadata: {
              chunkIndex,
              startChar: currentStart,
              endChar: currentStart + currentChunk.length,
              tokenCount: estimatedTokens,
              pageNumber: baseMetadata?.pageNumber,
              ...baseMetadata,
            },
          });
          chunkIndex++;
          currentStart += currentChunk.length - this.chunkOverlap;
        }

        // Maintain overlap
        const overlapStart = Math.max(0, currentChunk.length - this.chunkOverlap);
        currentChunk = currentChunk.slice(overlapStart) + piece;
      }
    }

    if (currentChunk.trim().length > 0) {
      const estimatedTokens = Math.ceil(currentChunk.length / 4);
      chunks.push({
        content: currentChunk.trim(),
        chunkIndex,
        tokenCount: estimatedTokens,
        metadata: {
          chunkIndex,
          startChar: currentStart,
          endChar: currentStart + currentChunk.length,
          tokenCount: estimatedTokens,
          pageNumber: baseMetadata?.pageNumber,
          ...baseMetadata,
        },
      });
    }

    return chunks;
  }

  private splitRecursively(text: string, separators: string[]): string[] {
    if (separators.length === 0 || text.length <= this.chunkSize) {
      return [text];
    }

    const separator = separators[0] ?? '';
    const nextSeparators = separators.slice(1);

    if (separator === '') {
      return text.split('');
    }

    const splits = text.split(separator);
    const result: string[] = [];

    for (let i = 0; i < splits.length; i++) {
      const part = splits[i] ?? '';
      const textToAppend = i < splits.length - 1 ? part + separator : part;
      if (textToAppend.length > this.chunkSize) {
        result.push(...this.splitRecursively(textToAppend, nextSeparators));
      } else {
        result.push(textToAppend);
      }
    }

    return result;
  }
}

