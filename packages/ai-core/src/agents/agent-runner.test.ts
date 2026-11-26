import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { MockAIProvider } from '../providers/mock.provider.js';
import { evaluateMathExpression } from './math-evaluator.js';
import { AgentWorkflowRunner } from './agent-runner.js';
import { AgentToolDefinition } from './agent.types.js';

describe('evaluateMathExpression', () => {
  it('evaluates operator precedence and parentheses accurately', () => {
    assert.equal(evaluateMathExpression('2 + 3 * 4'), 14);
    assert.equal(evaluateMathExpression('(2 + 3) * 4 / 2'), 10);
    assert.equal(evaluateMathExpression('2 ^ 8 - 16'), 240);
    assert.equal(evaluateMathExpression('-5 + 12.5'), 7.5);
  });

  it('rejects division by zero and unsafe characters', () => {
    assert.throws(() => evaluateMathExpression('10 / 0'), /Division by zero/);
    assert.throws(
      () => evaluateMathExpression('process.exit(1)'),
      /unsupported characters/,
    );
  });
});

describe('AgentWorkflowRunner', () => {
  it('decomposes multi-part query, calls search + math tools, and streams step events', async () => {
    const provider = new MockAIProvider();
    const runner = new AgentWorkflowRunner(provider);
    const searchCalls: string[] = [];

    const tools: AgentToolDefinition[] = [
      {
        name: 'search_knowledge_base',
        description: 'Search docs',
        parametersDescription: '{ "query": "string" }',
        parameterSchema: z.object({ query: z.string() }) as unknown as z.ZodType<
          Record<string, unknown>
        >,
        execute: async (args) => {
          const q = String(args.query ?? '');
          searchCalls.push(q);
          return {
            summary: `Found 1 hit for "${q}"`,
            chunks: [
              {
                id: `chunk-${searchCalls.length}`,
                documentId: 'doc-1',
                documentTitle: 'Architecture Spec',
                content: `Information about ${q}: Knowly uses ChromaDB and pgvector.`,
                score: 0.91,
                metadata: { chunkIndex: searchCalls.length, pageNumber: 1, tokenCount: 20 },
              },
            ],
          };
        },
      },
      {
        name: 'calculate_expression',
        description: 'Evaluate math',
        parametersDescription: '{ "expression": "string" }',
        parameterSchema: z.object({ expression: z.string() }) as unknown as z.ZodType<
          Record<string, unknown>
        >,
        execute: async (args) => {
          const expr = String(args.expression ?? '');
          const val = evaluateMathExpression(expr);
          return { summary: `${expr} = ${val}`, data: { value: val } };
        },
      },
    ];

    const emittedSteps: string[] = [];
    const result = await runner.run({
      query: 'Explain ChromaDB storage and also compare pgvector indexing and calculate 384 * 4',
      history: [],
      tools,
      maxSteps: 3,
      callbacks: {
        onStep: (step) => emittedSteps.push(`${step.type}:${step.status}`),
      },
    });

    assert.ok(searchCalls.length >= 2, `Expected >=2 searches, got ${searchCalls.length}`);
    assert.ok(result.observations.some((o) => o.toolName === 'calculate_expression' && o.summary.includes('1536')));
    assert.ok(result.citations.length >= 1);
    assert.ok(emittedSteps.includes('plan:completed'));
    assert.ok(emittedSteps.includes('decompose:completed'));
    assert.ok(emittedSteps.includes('evaluate:completed'));
    assert.ok(emittedSteps.includes('synthesize:completed'));
  });

  it('triggers Corrective RAG reformulation when first retrieval returns empty', async () => {
    const provider = new MockAIProvider();
    const runner = new AgentWorkflowRunner(provider);
    let attempts = 0;

    const tools: AgentToolDefinition[] = [
      {
        name: 'search_knowledge_base',
        description: 'Search docs',
        parametersDescription: '{ "query": "string" }',
        parameterSchema: z.object({ query: z.string() }) as unknown as z.ZodType<
          Record<string, unknown>
        >,
        execute: async (args) => {
          attempts += 1;
          if (attempts === 1) {
            return { summary: 'No hits found', chunks: [] };
          }
          return {
            summary: 'Found 1 hit on retry',
            chunks: [
              {
                id: 'chunk-retry',
                documentId: 'doc-2',
                documentTitle: 'Retry Doc',
                content: `Recovered content for ${String(args.query)}`,
                score: 0.85,
                metadata: { chunkIndex: 0, pageNumber: 2, tokenCount: 15 },
              },
            ],
          };
        },
      },
    ];

    const result = await runner.run({
      query: 'What is the BullMQ retry strategy?',
      history: [],
      tools,
      maxSteps: 3,
    });

    assert.equal(attempts, 2);
    assert.ok(result.steps.some((s) => s.type === 'reformulate'));
    assert.equal(result.citations.length, 1);
  });
});

