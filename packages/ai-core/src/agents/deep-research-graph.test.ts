import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ChatMessage, ChatCompletionOptions, ChatCompletionResult, ILLMProvider } from '../interfaces/llm.interface.js';
import { MockAIProvider } from '../providers/mock.provider.js';
import { DeepResearchGraphRunner } from './deep-research-graph.js';

describe('DeepResearchGraphRunner', () => {
  it('runs planner -> hybridSearch -> reviewer loop -> reporter out-of-the-box with MockAIProvider', async () => {
    const provider = new MockAIProvider();
    const runner = new DeepResearchGraphRunner(provider);
    const seenSteps: string[] = [];

    const result = await runner.run({
      query: 'Compare pgvector and ChromaDB indexing',
      enableWebSearch: true,
      searchKb: async () => [
        {
          sourceUrl: 'kb://doc-arch',
          chunk: {
            id: 'c1',
            documentId: 'doc-arch',
            documentTitle: 'Vector Spec',
            content: 'pgvector HNSW handles hybrid metadata and FTS queries inside PostgreSQL.',
            score: 0.91,
            metadata: { chunkIndex: 0, pageNumber: 1, tokenCount: 14 },
          },
        },
      ],
      webSearch: async (q) => ({
        configured: true,
        query: q,
        results: [
          {
            url: 'https://docs.trychroma.com/overview',
            title: 'ChromaDB Docs',
            snippet: 'ChromaDB provides dedicated embedded dense vector HNSW collections.',
            safeContent: '<untrusted_tool_data source="web">...</untrusted_tool_data>',
          },
        ],
      }),
      callbacks: {
        onStep: (s) => {
          if (s.status === 'completed') seenSteps.push(s.type);
        },
      },
    });

    assert.ok(result.report.keyFindings.length >= 2);
    assert.equal(result.report.verificationScore, 1);
    assert.equal(result.report.webSearchUsed, true);
    assert.equal(result.report.rejectedClaimsCount, 0);
    assert.ok(result.citations.length >= 1);
    assert.ok(seenSteps.includes('plan'));
    assert.ok(seenSteps.includes('tool_call'));
    assert.ok(seenSteps.includes('evaluate'));
    assert.ok(seenSteps.includes('synthesize'));
  });

  it('loops back to hybridSearch on insufficient evidence and purges hallucinated report claims', async () => {
    let kbCalls = 0;
    const scriptedProvider: ILLMProvider = {
      providerName: 'scripted',
      modelName: 'test-model',
      chatCompletion: async (msgs: ChatMessage[], _opts?: ChatCompletionOptions): Promise<ChatCompletionResult> => {
        const sys = msgs[0]?.content ?? '';
        const makeRes = (content: string): ChatCompletionResult => ({
          content,
          usage: { promptTokens: 20, completionTokens: 20, totalTokens: 40 },
          finishReason: 'stop',
        });

        if (sys.includes('Deep Research Planner')) {
          return makeRes(
            JSON.stringify({
              focusAreas: ['Token security', 'Rotation policy'],
              initialQueries: ['initial query'],
              needsExternalSearch: false,
            }),
          );
        }

        if (sys.includes('Evidence Reviewer')) {
          if (kbCalls === 1) {
            return makeRes(
              JSON.stringify({
                sufficient: false,
                missingAngles: ['Rotation SLA'],
                followUpQueries: ['key rotation sla'],
                potentialContradictions: [],
              }),
            );
          }
          return makeRes(
            JSON.stringify({
              sufficient: true,
              missingAngles: [],
              followUpQueries: [],
              potentialContradictions: [
                {
                  topic: 'Key rotation',
                  claimA: 'Rotate keys every 90 days',
                  sourceA: 'kb://doc-sec',
                  claimB: 'Rotate keys every 30 days',
                  sourceB: 'kb://doc-audit',
                },
              ],
            }),
          );
        }

        return makeRes(
          JSON.stringify({
            summary: 'Security policy defines key rotation timelines.',
            keyFindings: [
              {
                claim: 'Vault encrypts keys using AES-256-GCM',
                sourceUrl: 'kb://doc-sec',
                sourceType: 'kb',
                evidenceSnippet: 'AES-256-GCM encrypts workspace API keys cleanly.',
                confidence: 'HIGH',
              },
              {
                claim: 'Invented URL fabrication',
                sourceUrl: 'https://fabricated.example.com/nope',
                sourceType: 'web',
                evidenceSnippet: 'Completely made up fact',
                confidence: 'LOW',
              },
            ],
            contradictions: [
              {
                topic: 'Key rotation',
                claimA: 'Rotate keys every 90 days',
                sourceA: 'kb://doc-sec',
                claimB: 'Rotate keys every 30 days',
                sourceB: 'kb://doc-audit',
              },
            ],
            conclusion: 'Review rotation schedule conflict.',
          }),
        );
      },
      streamChatCompletion: async function* () {
        yield 'unused';
      },
      structuredOutput: async <T>(_m: ChatMessage[], schema: { parse: (v: unknown) => T }) =>
        schema.parse({}),
    };

    const runner = new DeepResearchGraphRunner(scriptedProvider);
    const result = await runner.run({
      query: 'Audit key rotation policy',
      maxIterations: 3,
      enableWebSearch: false,
      searchKb: async () => {
        kbCalls += 1;
        return [
          {
            sourceUrl: 'kb://doc-sec',
            chunk: {
              id: `c-${kbCalls}`,
              documentId: 'doc-sec',
              documentTitle: 'Security Policy',
              content: 'AES-256-GCM encrypts workspace API keys cleanly. Rotate keys every 90 days.',
              score: 0.94,
              metadata: { chunkIndex: kbCalls, pageNumber: 1, tokenCount: 15 },
            },
          },
        ];
      },
    });

    assert.equal(kbCalls, 2);
    assert.equal(result.report.loopsUsed, 2);
    assert.equal(result.report.keyFindings.length, 1);
    assert.equal(result.report.rejectedClaimsCount, 1);
    assert.equal(result.report.verificationScore, 0.5);
    assert.equal(result.report.contradictions.length, 1);
    assert.ok(result.markdownAnswer.includes('Detected Contradictions'));
  });
});

