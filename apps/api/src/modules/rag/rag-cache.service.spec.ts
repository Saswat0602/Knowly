import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { cosineSimilarity } from './rag-cache.service';

describe('RagCacheService helpers', () => {
  it('cosineSimilarity computes 1.0 for identical vectors and < 0.96 for orthogonal vectors', () => {
    const a = [0.6, 0.8, 0.0];
    const identical = [0.6, 0.8, 0.0];
    const similar = [0.62, 0.785, 0.01];
    const orthogonal = [0.0, 0.0, 1.0];

    assert.ok(Math.abs(cosineSimilarity(a, identical) - 1.0) < 1e-6);
    assert.ok(cosineSimilarity(a, similar) >= 0.99);
    assert.equal(cosineSimilarity(a, orthogonal), 0);
    assert.equal(cosineSimilarity([], [1, 2]), 0);
  });
});

