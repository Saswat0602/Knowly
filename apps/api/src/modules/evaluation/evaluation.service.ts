import { Injectable, Logger } from '@nestjs/common';
import { RagService } from '../rag/rag.service';
import type { RunEvaluationDto, TestCaseDto } from './evaluation.controller';

export interface TestCaseResult {
  query: string;
  answer: string;
  citationDocumentIds: string[];
  contextRecall: number;
  citationAccuracy: number;
  groundednessScore: number;
  latencyMs: number;
  passed: boolean;
}

export interface EvaluationReport {
  knowledgeBaseId: string;
  organizationId: string;
  totalCases: number;
  passed: number;
  failed: number;
  avgContextRecall: number;
  avgCitationAccuracy: number;
  avgGroundednessScore: number;
  avgLatencyMs: number;
  results: TestCaseResult[];
  createdAt: string;
}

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

  constructor(private readonly ragService: RagService) {}

  async runSuite(
    dto: RunEvaluationDto,
    organizationId: string,
    userId?: string,
  ): Promise<EvaluationReport> {
    const results: TestCaseResult[] = [];

    for (const tc of dto.testCases) {
      results.push(await this.runSingleCase(tc, dto.knowledgeBaseId, organizationId, userId));
    }

    const avg = (arr: number[]) =>
      arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : 0;

    const passed = results.filter((r) => r.passed).length;

    return {
      knowledgeBaseId: dto.knowledgeBaseId,
      organizationId,
      totalCases: results.length,
      passed,
      failed: results.length - passed,
      avgContextRecall: parseFloat(avg(results.map((r) => r.contextRecall)).toFixed(3)),
      avgCitationAccuracy: parseFloat(avg(results.map((r) => r.citationAccuracy)).toFixed(3)),
      avgGroundednessScore: parseFloat(avg(results.map((r) => r.groundednessScore)).toFixed(3)),
      avgLatencyMs: parseFloat(avg(results.map((r) => r.latencyMs)).toFixed(0)),
      results,
      createdAt: new Date().toISOString(),
    };
  }

  private async runSingleCase(
    tc: TestCaseDto,
    knowledgeBaseId: string,
    organizationId: string,
    userId?: string,
  ): Promise<TestCaseResult> {
    const start = Date.now();

    try {
      const response = await this.ragService.query(
        {
          knowledgeBaseId,
          query: tc.query,
          topK: 5,
          minScore: 0,
          enableHybrid: true,
          enableReranking: true,
          enableQueryRewrite: false,
          persistConversation: false,
        } as Parameters<RagService['query']>[0],
        organizationId,
        userId,
      );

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
        query: tc.query,
        answer: response.answer,
        citationDocumentIds: citedIds,
        contextRecall,
        citationAccuracy,
        groundednessScore,
        latencyMs,
        passed,
      };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.warn(`Evaluation case failed for query "${tc.query}": ${message}`);
      return {
        query: tc.query,
        answer: '',
        citationDocumentIds: [],
        contextRecall: 0,
        citationAccuracy: 0,
        groundednessScore: 0,
        latencyMs: Date.now() - start,
        passed: false,
      };
    }
  }
}

