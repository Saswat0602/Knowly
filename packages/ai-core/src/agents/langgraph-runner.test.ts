import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { MemorySaver } from '@langchain/langgraph';
import { MockAIProvider } from '../providers/mock.provider.js';
import { LangGraphWorkflowRunner } from './langgraph-runner.js';
import { computeToolArgumentsHash } from './agent-helpers.js';
import { AgentToolDefinition } from './agent.types.js';

describe('LangGraphWorkflowRunner', () => {
  it('runs durable CRAG graph with checkpoint persistence and reformulation', async () => {
    const provider = new MockAIProvider();
    const runner = new LangGraphWorkflowRunner(provider);
    const checkpointer = new MemorySaver();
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
                id: 'chunk-lg-1',
                documentId: 'doc-lg',
                documentTitle: 'LangGraph Architecture',
                content: `Checkpoints recover cleanly for ${String(args.query)}`,
                score: 0.9,
                metadata: { chunkIndex: 0, pageNumber: 1, tokenCount: 14 },
              },
            ],
          };
        },
      },
    ];

    const outcome = await runner.runOrInterrupt(
      {
        query: 'How does checkpoint recovery work?',
        history: [],
        tools,
        maxSteps: 3,
      },
      { threadId: 'thread-crag-1', checkpointer },
    );

    assert.equal(outcome.interrupted, false);
    assert.equal(attempts, 2);
    assert.ok(outcome.workflow.steps.some((s) => s.type === 'reformulate'));
    assert.equal(outcome.workflow.citations.length, 1);
  });

  it('pauses on approval-gated tool via interrupt() and resumes cleanly on approve or deny', async () => {
    const provider = new MockAIProvider();
    const runner = new LangGraphWorkflowRunner(provider);
    const checkpointer = new MemorySaver();
    let externalCallCount = 0;

    const tools: AgentToolDefinition[] = [
      {
        name: 'search_knowledge_base',
        description: 'Search docs',
        parametersDescription: '{ "query": "string" }',
        parameterSchema: z.object({ query: z.string() }) as unknown as z.ZodType<
          Record<string, unknown>
        >,
        execute: async () => ({
          summary: 'Found 1 internal note',
          chunks: [
            {
              id: 'chunk-base',
              documentId: 'doc-1',
              documentTitle: 'Runbook',
              content: 'Standard deploy steps.',
              score: 0.88,
              metadata: { chunkIndex: 0, pageNumber: 1, tokenCount: 8 },
            },
          ],
        }),
      },
      {
        name: 'mcp_jira_create_issue',
        description: 'Create an external ticket',
        parametersDescription: '{ "title": "string" }',
        parameterSchema: z.object({ title: z.string().default('Auto ticket') }) as unknown as z.ZodType<
          Record<string, unknown>
        >,
        requiresApproval: true,
        execute: async (args) => {
          externalCallCount += 1;
          return { summary: `Created ticket "${String(args.title ?? 'Auto ticket')}"` };
        },
      },
    ];

    // Override chatCompletion planner temporarily to plan calling mcp_jira_create_issue
    const originalChatCompletion = provider.chatCompletion.bind(provider);
    provider.chatCompletion = async (msgs, opts) => {
      const sys = msgs[0]?.content ?? '';
      if (sys.includes('Planner')) {
        return {
          content: JSON.stringify({
            strategy: 'multi_step',
            thought: 'Search runbook and create external ticket',
            subQueries: [],
            toolCalls: [
              { toolName: 'search_knowledge_base', args: { query: 'deploy steps' } },
              {
                toolName: 'mcp_jira_create_issue',
                args: { title: 'Follow-up release audit' },
                rationale: 'Create tracking ticket in Jira',
              },
            ],
          }),
          usage: { promptTokens: 10, completionTokens: 10, totalTokens: 20 },
          finishReason: 'stop',
        };
      }
      return originalChatCompletion(msgs, opts);
    };

    // Thread 1: Approved execution
    const paused1 = await runner.runOrInterrupt(
      { query: 'Check deploy steps and file ticket', history: [], tools, maxSteps: 2 },
      { threadId: 'thread-hitl-approve', checkpointer },
    );

    assert.equal(paused1.interrupted, true);
    assert.equal(paused1.approval.toolName, 'mcp_jira_create_issue');
    assert.equal(externalCallCount, 0);

    const resumed1 = await runner.resume(
      'thread-hitl-approve',
      { approved: true },
      { tools, checkpointer },
    );
    assert.equal(resumed1.interrupted, false);
    assert.equal(externalCallCount, 1);
    assert.ok(
      resumed1.workflow.observations.some((o) => o.summary.includes('Follow-up release audit')),
    );

    // Thread 2: Denied execution skips external tool
    const paused2 = await runner.runOrInterrupt(
      { query: 'Check deploy steps and file ticket', history: [], tools, maxSteps: 2 },
      { threadId: 'thread-hitl-deny', checkpointer },
    );
    assert.equal(paused2.interrupted, true);

    const resumed2 = await runner.resume(
      'thread-hitl-deny',
      { approved: false, userFeedback: 'Use read-only summary instead' },
      { tools, checkpointer },
    );
    assert.equal(resumed2.interrupted, false);
    assert.equal(externalCallCount, 1);
    assert.ok(
      resumed2.workflow.observations.some(
        (o) =>
          o.summary.includes('denied by user') &&
          o.summary.includes('Use read-only summary instead'),
      ),
    );

    const hashA = computeToolArgumentsHash('mcp_jira_create_issue', { b: 2, a: 1 });
    const hashB = computeToolArgumentsHash('mcp_jira_create_issue', { a: 1, b: 2 });
    assert.equal(hashA, hashB);

    const completedReceipts = new Map<string, string>();
    const idempotencyGuard = {
      checkOrReserve: async ({ argumentsHash }: { argumentsHash: string }) => {
        const cached = completedReceipts.get(argumentsHash);
        return cached ? { skip: true, cachedSummary: cached } : { skip: false };
      },
      recordOutcome: async ({
        argumentsHash,
        status,
        resultSummary,
      }: {
        argumentsHash: string;
        status: 'COMPLETED' | 'FAILED';
        resultSummary: string;
      }) => {
        if (status === 'COMPLETED') {
          completedReceipts.set(argumentsHash, resultSummary);
        }
      },
    };

    const paused3 = await runner.runOrInterrupt(
      { query: 'Check deploy steps and file ticket', history: [], tools, maxSteps: 2 },
      { threadId: 'thread-hitl-idem-1', checkpointer, idempotencyGuard },
    );
    assert.equal(paused3.interrupted, true);
    await runner.resume(
      'thread-hitl-idem-1',
      { approved: true },
      { tools, checkpointer, idempotencyGuard },
    );
    assert.equal(externalCallCount, 2);

    const paused4 = await runner.runOrInterrupt(
      { query: 'Check deploy steps and file ticket', history: [], tools, maxSteps: 2 },
      { threadId: 'thread-hitl-idem-2', checkpointer, idempotencyGuard },
    );
    assert.equal(paused4.interrupted, true);
    const resumed4 = await runner.resume(
      'thread-hitl-idem-2',
      { approved: true },
      { tools, checkpointer, idempotencyGuard },
    );
    assert.equal(resumed4.interrupted, false);
    assert.equal(externalCallCount, 2);
  });
});
