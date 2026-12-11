import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { NotFoundException } from '@nestjs/common';
import type { Response } from 'express';
import { WidgetController } from './widget.controller';
import type { PrismaService } from '../prisma/prisma.service';
import type { RagService } from './rag.service';

describe('WidgetController', () => {
  it('throws NotFoundException when shareToken is invalid or revoked', async () => {
    const mockPrisma = {
      knowledgeBase: {
        findFirst: async () => null,
      },
    } as unknown as PrismaService;
    const mockRag = {} as RagService;

    const controller = new WidgetController(mockPrisma, mockRag);
    await assert.rejects(
      () => controller.getPublicInfo('kbs_revoked_token'),
      (err: unknown) => err instanceof NotFoundException,
    );
  });

  it('streams read-only answers with persistConversation disabled for valid shareToken', async () => {
    let capturedDto: Record<string, unknown> | undefined;
    let capturedOrg: string | undefined;

    const mockPrisma = {
      knowledgeBase: {
        findFirst: async () => ({
          id: 'kb-public-1',
          name: 'Product Help Docs',
          description: 'Customer help center',
          organizationId: 'org-1',
          _count: { documents: 4 },
        }),
      },
    } as unknown as PrismaService;

    const mockRag = {
      streamQuery: async function* (dto: Record<string, unknown>, orgId?: string) {
        capturedDto = dto;
        capturedOrg = orgId;
        yield { type: 'meta', executionMode: 'standard', modelUsed: 'mock/mock-synthesizer' };
        yield { type: 'token', token: 'Verified widget answer [1].' };
        yield { type: 'done', latencyMs: 12 };
      },
    } as unknown as RagService;

    const writes: string[] = [];
    let ended = false;
    const mockRes = {
      setHeader: () => undefined,
      write: (chunk: string) => {
        writes.push(chunk);
        return true;
      },
      end: () => {
        ended = true;
      },
    } as unknown as Response;

    const controller = new WidgetController(mockPrisma, mockRag);
    const info = await controller.getPublicInfo('kbs_valid_123');
    assert.equal(info.knowledgeBaseId, 'kb-public-1');
    assert.equal(info.name, 'Product Help Docs');
    assert.equal(info.documentCount, 4);

    await controller.streamWidgetQuery('kbs_valid_123', { query: 'How do I reset my key?' }, mockRes);

    assert.equal(ended, true);
    assert.equal(capturedOrg, 'org-1');
    assert.equal(capturedDto?.knowledgeBaseId, 'kb-public-1');
    assert.equal(capturedDto?.persistConversation, false);
    assert.equal(writes.length, 3);
    assert.ok(writes[1]?.includes('Verified widget answer'));
  });
});

