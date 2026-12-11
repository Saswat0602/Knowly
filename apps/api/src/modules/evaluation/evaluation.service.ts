import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@knowly/database';
import type {
  EvaluationRunDTO,
  EvaluationTestCaseResultDTO,
  RagExecutionMode,
  UserLLMConfigDTO,
} from '@knowly/shared';
import { PrismaService } from '../prisma/prisma.service';
import { RagService } from '../rag/rag.service';
import { AgentWorkflowService } from '../rag/agent-workflow.service';
import type { RunEvaluationDto, TestCaseDto } from './evaluation.controller';

export type TestCaseResult = EvaluationTestCaseResultDTO;
export type EvaluationReport = EvaluationRunDTO;

/** Keyword hit-rate: fraction of expected keywords present in the answer */
function computeContextRecall(answer: string, keywords: string[]): number {
  if (!keywords.length) return 1;
  const lower = answer.toLowerCase();
  const hits = keywords.filter((kw) => lower.includes(kw.toLowerCase())).length;
  return hits / keywords.length;
}

/** Citation accuracy: fraction of expected doc IDs that appear in the retrieved citations */
function computeCitationAccuracy(citedIds: string[], expectedIds: string[]): number {
  if (!expectedIds.length) return 1;
  const citedSet = new Set(citedIds);
  const hits = expectedIds.filter((id) => citedSet.has(id)).length;
  return hits / expectedIds.length;
}

/** Arbitrary pass threshold */
const PASS_THRESHOLD = 0.5;

@Injectable()
export class EvaluationService {
  private readonly logger = new Logger(EvaluationService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly ragService: RagService,
    private readonly agentWorkflow: AgentWorkflowService,
  ) {}

  private mapRecordToDTO(record: {
    id: string;
    knowledgeBaseId: string;
    organizationId: string;
    name: string;
    executionMode: string;
    modelUsed: string | null;
    totalCases: number;
    passed: number;
    failed: number;
    avgContextRecall: number;
    avgCitationAccuracy: number;
    avgGroundednessScore: number;
    avgLatencyMs: number;
    resultsJson: unknown;
    createdAt: Date;
  }): EvaluationRunDTO {
    return {
      id: record.id,
      knowledgeBaseId: record.knowledgeBaseId,
      organizationId: record.organizationId,
      name: record.name,
      executionMode: (record.executionMode === 'agent' ? 'agent' : 'standard') as RagExecutionMode,
      modelUsed: record.modelUsed ?? undefined,
      totalCases: record.totalCases,
      passed: record.passed,
      failed: record.failed,
      avgContextRecall: record.avgContextRecall,
      avgCitationAccuracy: record.avgCitationAccuracy,
      avgGroundednessScore: record.avgGroundednessScore,
      avgLatencyMs: record.avgLatencyMs,
      results: Array.isArray(record.resultsJson)
        ? (record.resultsJson as EvaluationTestCaseResultDTO[])
        : [],
      createdAt: record.createdAt.toISOString(),
    };
  }

  async runSuite(
    dto: RunEvaluationDto,
    organizationId: string,
    userId?: string,
  ): Promise<EvaluationRunDTO> {
    await this.ragService.verifyKnowledgeBaseAccess(dto.knowledgeBaseId, organizationId);

    const executionMode: RagExecutionMode = dto.mode === 'agent' ? 'agent' : 'standard';
    const results: EvaluationTestCaseResultDTO[] = [];
    let modelUsed: string | undefined;

    for (const tc of dto.testCases) {
      const outcome = await this.runSingleCase(
        tc,
        dto.knowledgeBaseId,
        organizationId,
        executionMode,
        dto.llmConfig,
        userId,
      );
      if (!modelUsed && outcome.modelUsed) {
        modelUsed = outcome.modelUsed;
      }
      results.push(outcome.result);
    }

    const avg = (arr: number[]) =>
      arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;

    const passed = results.filter((r) => r.passed).length;
    const failed = results.length - passed;
    const avgContextRecall = parseFloat(avg(results.map((r) => r.contextRecall)).toFixed(3));
    const avgCitationAccuracy = parseFloat(avg(results.map((r) => r.citationAccuracy)).toFixed(3));
    const avgGroundednessScore = parseFloat(
      avg(results.map((r) => r.groundednessScore)).toFixed(3),
    );
    const avgLatencyMs = parseFloat(avg(results.map((r) => r.latencyMs)).toFixed(0));

    const persisted = await this.prisma.evaluationRun.create({
      data: {
        knowledgeBaseId: dto.knowledgeBaseId,
        organizationId,
        name: dto.name?.trim() || `Evaluation (${executionMode})`,
        executionMode,
        modelUsed: modelUsed ?? null,
        totalCases: results.length,
        passed,
        failed,
        avgContextRecall,
        avgCitationAccuracy,
        avgGroundednessScore,
        avgLatencyMs,
        resultsJson: results as unknown as Prisma.InputJsonValue,
      },
    });

    return this.mapRecordToDTO(persisted);
  }

  async listRuns(organizationId: string, knowledgeBaseId?: string): Promise<EvaluationRunDTO[]> {
    const runs = await this.prisma.evaluationRun.findMany({
      where: {
        organizationId,
        ...(knowledgeBaseId ? { knowledgeBaseId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });
    return runs.map((r) => this.mapRecordToDTO(r));
  }

  async getRunById(id: string, organizationId: string): Promise<EvaluationRunDTO> {
    const run = await this.prisma.evaluationRun.findFirst({
      where: { id, organizationId },
    });
    if (!run) {
      throw new NotFoundException(`Evaluation run ${id} not found`);
    }
    return this.mapRecordToDTO(run);
  }

  private async runSingleCase(
    tc: TestCaseDto,
    knowledgeBaseId: string,
    organizationId: string,
    mode: RagExecutionMode,
    llmConfig?: UserLLMConfigDTO,
    userId?: string,
  ): Promise<{ result: EvaluationTestCaseResultDTO; modelUsed?: string }> {
    const start = Date.now();

    try {
      const payload = {
        knowledgeBaseId,
        query: tc.query,
        mode,
        topK: 5,
        minScore: 0,
        enableHybrid: true,
        enableReranking: true,
        enableQueryRewrite: false,
        persistConversation: false,
        llmConfig,
      };

      const response =
        mode === 'agent'
          ? await this.agentWorkflow.executeQuery(payload, organizationId, userId)
          : await this.ragService.query(payload, organizationId, userId);

      const latencyMs = Date.now() - start;
      const citedIds = response.citations.map((c) => c.documentId);
      const contextRecall = computeContextRecall(
        response.answer,
        tc.expectedAnswerKeywords ?? [],
      );
      const citationAccuracy = computeCitationAccuracy(
        citedIds,
        tc.expectedCitationDocumentIds ?? [],
      );
      const groundednessScore = response.groundednessScore ?? 0;
      const passed =
        contextRecall >= PASS_THRESHOLD &&
        citationAccuracy >= PASS_THRESHOLD &&
        groundednessScore >= PASS_THRESHOLD;

      return {
        modelUsed: response.modelUsed,
        result: {
          query: tc.query,
          answer: response.answer,
          citationDocumentIds: citedIds,
          contextRecall,
          citationAccuracy,
          groundednessScore,
          latencyMs,
          passed,
        },
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Evaluation case failed for query "${tc.query}": ${message}`);
      return {
        result: {
          query: tc.query,
          answer: '',
          citationDocumentIds: [],
          contextRecall: 0,
          citationAccuracy: 0,
          groundednessScore: 0,
          latencyMs: Date.now() - start,
          passed: false,
        },
      };
    }
  }
}

