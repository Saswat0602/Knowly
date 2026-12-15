import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import {
  AgentStepDTO,
  ConversationDTO,
  ConversationHistoryTurn,
  ConversationMessageDTO,
  DEFAULT_WORKSPACE_ORG_ID,
  DeepResearchReportDTO,
  RagCitationDTO,
  RagExecutionMode,
  StageLatenciesDTO,
  TokenUsageDTO,
} from '@knowly/shared';

/**
 * Manages persisted multi-turn RAG conversations and message history in PostgreSQL.
 */
@Injectable()
export class ConversationService {
  constructor(private readonly prisma: PrismaService) {}

  async listByKnowledgeBase(
    knowledgeBaseId: string,
    organizationId?: string,
  ): Promise<ConversationDTO[]> {
    const orgId = organizationId || DEFAULT_WORKSPACE_ORG_ID;
    const rows = await this.prisma.conversation.findMany({
      where: { knowledgeBaseId, organizationId: orgId },
      include: { _count: { select: { messages: true } } },
      orderBy: { updatedAt: 'desc' },
      take: 30,
    });

    return rows.map((c) => ({
      id: c.id,
      title: c.title,
      knowledgeBaseId: c.knowledgeBaseId,
      organizationId: c.organizationId,
      messageCount: c._count.messages,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    }));
  }

  async getById(id: string, organizationId?: string): Promise<ConversationDTO> {
    const conv = await this.prisma.conversation.findFirst({
      where: organizationId ? { id, organizationId } : { id },
      include: {
        messages: { orderBy: { createdAt: 'asc' } },
        _count: { select: { messages: true } },
      },
    });

    if (!conv) {
      throw new NotFoundException(`Conversation with ID ${id} not found`);
    }

    const messages: ConversationMessageDTO[] = conv.messages.map((m) => ({
      id: m.id,
      conversationId: m.conversationId,
      role: m.role as 'user' | 'assistant',
      content: m.content,
      executionMode: (m.executionMode as RagExecutionMode | null) ?? undefined,
      modelUsed: m.modelUsed ?? undefined,
      rewrittenQuery: m.rewrittenQuery ?? undefined,
      citations: (m.citations as unknown as RagCitationDTO[]) ?? undefined,
      agentSteps: (m.agentSteps as unknown as AgentStepDTO[]) ?? undefined,
      researchReport:
        ((m as { researchReport?: unknown }).researchReport as DeepResearchReportDTO | undefined) ??
        undefined,
      groundednessScore: m.groundednessScore ?? undefined,
      latencyMs: m.latencyMs ?? undefined,
      tokensUsed:
        m.totalTokens !== null && m.totalTokens !== undefined
          ? {
              promptTokens: m.promptTokens ?? 0,
              completionTokens: m.completionTokens ?? 0,
              totalTokens: m.totalTokens,
              estimatedCostUsd: m.estimatedCostUsd ?? undefined,
            }
          : undefined,
      estimatedCostUsd: m.estimatedCostUsd ?? undefined,
      stageLatencies:
        m.queryRewriteMs !== null || m.retrievalMs !== null || m.rerankMs !== null
          ? {
              queryRewriteMs: m.queryRewriteMs ?? undefined,
              retrievalMs: m.retrievalMs ?? undefined,
              rerankMs: m.rerankMs ?? undefined,
            }
          : undefined,
      createdAt: m.createdAt.toISOString(),
    }));

    return {
      id: conv.id,
      title: conv.title,
      knowledgeBaseId: conv.knowledgeBaseId,
      organizationId: conv.organizationId,
      messageCount: conv._count.messages,
      createdAt: conv.createdAt.toISOString(),
      updatedAt: conv.updatedAt.toISOString(),
      messages,
    };
  }

  async delete(id: string, organizationId?: string): Promise<{ success: boolean; id: string }> {
    const existing = await this.prisma.conversation.findFirst({
      where: organizationId ? { id, organizationId } : { id },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundException(`Conversation with ID ${id} not found`);
    }
    await this.prisma.conversation.delete({ where: { id } });
    return { success: true, id };
  }

  async resolveOrCreate(params: {
    conversationId?: string;
    persistConversation?: boolean;
    knowledgeBaseId: string;
    organizationId?: string;
    userId?: string;
    initialQuery: string;
    inlineHistory?: ConversationHistoryTurn[];
  }): Promise<{ conversationId?: string; history: ConversationHistoryTurn[] }> {
    const orgId = params.organizationId || DEFAULT_WORKSPACE_ORG_ID;

    if (params.conversationId) {
      const conv = await this.prisma.conversation.findFirst({
        where: {
          id: params.conversationId,
          organizationId: orgId,
          knowledgeBaseId: params.knowledgeBaseId,
        },
        include: {
          messages: {
            orderBy: { createdAt: 'desc' },
            take: 8,
            select: { role: true, content: true },
          },
        },
      });
      if (!conv) {
        throw new NotFoundException(`Conversation with ID ${params.conversationId} not found`);
      }

      const dbHistory: ConversationHistoryTurn[] = [...conv.messages]
        .reverse()
        .map((m) => ({
          role: m.role as 'user' | 'assistant',
          content: m.content,
        }));

      return {
        conversationId: conv.id,
        history: dbHistory.length > 0 ? dbHistory : (params.inlineHistory ?? []),
      };
    }

    if (params.persistConversation === false) {
      return { conversationId: undefined, history: params.inlineHistory ?? [] };
    }

    const title = params.initialQuery.trim().slice(0, 64) || 'New Conversation';
    const created = await this.prisma.conversation.create({
      data: {
        title,
        knowledgeBaseId: params.knowledgeBaseId,
        organizationId: orgId,
        userId: params.userId ?? null,
      },
    });

    return {
      conversationId: created.id,
      history: params.inlineHistory ?? [],
    };
  }

  async appendTurn(params: {
    conversationId?: string;
    userQuery: string;
    rewrittenQuery?: string;
    assistantAnswer: string;
    citations: RagCitationDTO[];
    agentSteps?: AgentStepDTO[];
    researchReport?: DeepResearchReportDTO;
    executionMode?: RagExecutionMode;
    modelUsed?: string;
    groundednessScore: number;
    latencyMs: number;
    tokensUsed?: TokenUsageDTO;
    estimatedCostUsd?: number;
    stageLatencies?: StageLatenciesDTO;
  }): Promise<void> {
    if (!params.conversationId) return;

    await this.prisma.$transaction([
      this.prisma.chatMessage.create({
        data: {
          conversationId: params.conversationId,
          role: 'user',
          content: params.userQuery,
          executionMode: params.executionMode ?? 'standard',
          rewrittenQuery: params.rewrittenQuery ?? null,
        },
      }),
      this.prisma.chatMessage.create({
        data: {
          conversationId: params.conversationId,
          role: 'assistant',
          content: params.assistantAnswer,
          executionMode: params.executionMode ?? 'standard',
          modelUsed: params.modelUsed ?? null,
          citations: params.citations as unknown as object,
          agentSteps: params.agentSteps ? (params.agentSteps as unknown as object) : undefined,
          researchReport: params.researchReport
            ? (params.researchReport as unknown as object)
            : undefined,
          groundednessScore: params.groundednessScore,
          latencyMs: params.latencyMs,
          promptTokens: params.tokensUsed?.promptTokens ?? null,
          completionTokens: params.tokensUsed?.completionTokens ?? null,
          totalTokens: params.tokensUsed?.totalTokens ?? null,
          estimatedCostUsd: params.estimatedCostUsd ?? params.tokensUsed?.estimatedCostUsd ?? null,
          queryRewriteMs: params.stageLatencies?.queryRewriteMs ?? null,
          retrievalMs: params.stageLatencies?.retrievalMs ?? null,
          rerankMs: params.stageLatencies?.rerankMs ?? null,
        },
      }),
      this.prisma.conversation.update({
        where: { id: params.conversationId },
        data: { updatedAt: new Date() },
      }),
    ]);
  }
}

