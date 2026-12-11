import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NotFoundException } from '@nestjs/common';
import { EvaluationService } from './evaluation.service';
import type { PrismaService } from '../prisma/prisma.service';
import type { RagService } from '../rag/rag.service';
import type { AgentWorkflowService } from '../rag/agent-workflow.service';

describe('EvaluationService', () => {
  it('runSuite executes cases, computes averages, and persists EvaluationRun to PostgreSQL', async () => {
    let savedData: Record<string, unknown> | undefined;

    const mockPrisma = {
      evaluationRun: {
        create: async ({ data }: { data: Record<string, unknown> }) => {
          savedData = data;
          return {
            id: 'eval-run-1',
            ...data,
            createdAt: new Date('2026-12-11T10:00:00Z'),
          };
        },
        findMany: async () => [],
        findFirst: async () => null,
      },
    } as unknown as PrismaService;

    const mockRag = {
      verifyKnowledgeBaseAccess: async () => ({ id: 'kb-1' }),
      query: async () => ({
        answer: 'Knowly uses ChromaDB and pgvector for retrieval [1].',
        citations: [
          {
            citationId: 1,
            documentId: 'doc-1',
            documentTitle: 'Architecture Spec',
            contentExcerpt: 'ChromaDB + pgvector',
            relevanceScore: 0.92,
          },
        ],
        groundednessScore: 0.94,
        latencyMs: 55,
        modelUsed: 'mock/mock-synthesizer',
        knowledgeBaseId: 'kb-1',
      }),
    } as unknown as RagService;

    const mockAgent = {} as AgentWorkflowService;

    const service = new EvaluationService(mockPrisma, mockRag, mockAgent);
    const run = await service.runSuite(
      {
        knowledgeBaseId: 'kb-1',
        name: 'Smoke Suite',
        mode: 'standard',
        testCases: [
          {
            query: 'What vector stores does Knowly use?',
            expectedAnswerKeywords: ['ChromaDB', 'pgvector'],
            expectedCitationDocumentIds: ['doc-1'],
          },
        ],
      },
      'org-1',
      'user-1',
    );

    assert.equal(run.id, 'eval-run-1');
    assert.equal(run.name, 'Smoke Suite');
    assert.equal(run.totalCases, 1);
    assert.equal(run.passed, 1);
    assert.equal(run.avgContextRecall, 1);
    assert.equal(run.avgCitationAccuracy, 1);
    assert.equal(run.avgGroundednessScore, 0.94);
    assert.equal(savedData?.modelUsed, 'mock/mock-synthesizer');
  });

  it('getRunById enforces organization isolation and throws NotFoundException when absent', async () => {
    const mockPrisma = {
      evaluationRun: {
        findFirst: async () => null,
      },
    } as unknown as PrismaService;

    const service = new EvaluationService(
      mockPrisma,
      {} as RagService,
      {} as AgentWorkflowService,
    );

    await assert.rejects(
      () => service.getRunById('eval-missing', 'org-1'),
      (err: unknown) => err instanceof NotFoundException,
    );
  });
});

