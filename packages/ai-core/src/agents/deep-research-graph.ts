import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import {
  AgentStepDTO,
  ConversationHistoryTurn,
  DeepResearchContradictionDTO,
  DeepResearchReportDTO,
  DeepResearchSourceDTO,
  RagCitationDTO,
} from '@knowly/shared';
import { ILLMProvider, TokenUsage } from '../interfaces/llm.interface.js';
import { CollectedEvidenceItem, verifyDeepResearchFindings } from '../rag/citation-verifier.js';
import { RetrievedChunk } from '../rag/retrieval.js';
import { WebSearchResponse } from '../tools/web-search.tool.js';
import { createStepEmitter, mergeRetrievedChunks, sortAndRankChunks } from './agent-helpers.js';
import { parseJsonObjectFromModelOutput } from './agent-prompts.js';
import { AgentExecutionCallbacks } from './agent.types.js';
import {
  DEEP_RESEARCH_PLANNER_PROMPT,
  DEEP_RESEARCH_REPORTER_PROMPT,
  DEEP_RESEARCH_REVIEWER_PROMPT,
  deepResearchDraftSchema,
  deepResearchPlanSchema,
  deepResearchReviewSchema,
  formatDeepResearchReporterPrompt,
  formatDeepResearchReviewPrompt,
} from './deep-research-prompts.js';

export interface DeepResearchKbHit {
  chunk: RetrievedChunk;
  sourceUrl?: string;
}

export interface DeepResearchInput {
  query: string;
  history?: ConversationHistoryTurn[];
  systemPrompt?: string;
  maxIterations?: number;
  enableWebSearch?: boolean;
  searchKb: (query: string) => Promise<DeepResearchKbHit[]>;
  webSearch?: (query: string) => Promise<WebSearchResponse>;
  callbacks?: AgentExecutionCallbacks;
}

export interface DeepResearchResult {
  report: DeepResearchReportDTO;
  markdownAnswer: string;
  citations: RagCitationDTO[];
  steps: AgentStepDTO[];
  usage: TokenUsage;
}

const DeepResearchState = Annotation.Root({
  query: Annotation<string>,
  history: Annotation<ConversationHistoryTurn[]>,
  systemPrompt: Annotation<string | undefined>,
  maxIterations: Annotation<number>,
  enableWebSearch: Annotation<boolean>,
  focusAreas: Annotation<string[]>,
  pendingQueries: Annotation<string[]>,
  executedQueries: Annotation<string[]>,
  needsExternalSearch: Annotation<boolean>,
  loopCount: Annotation<number>,
  evidence: Annotation<CollectedEvidenceItem[]>,
  sources: Annotation<DeepResearchSourceDTO[]>,
  kbChunks: Annotation<RetrievedChunk[]>,
  contradictions: Annotation<DeepResearchContradictionDTO[]>,
  steps: Annotation<AgentStepDTO[]>,
  webSearchUsed: Annotation<boolean>,
  report: Annotation<DeepResearchReportDTO | null>,
  markdownAnswer: Annotation<string>,
  citations: Annotation<RagCitationDTO[]>,
  promptTokens: Annotation<number>,
  completionTokens: Annotation<number>,
});

type DeepStateType = typeof DeepResearchState.State;

function dedupeEvidenceAndSources(
  existingEvidence: CollectedEvidenceItem[],
  existingSources: DeepResearchSourceDTO[],
  incoming: Array<CollectedEvidenceItem & { documentId?: string }>,
): { evidence: CollectedEvidenceItem[]; sources: DeepResearchSourceDTO[] } {
  const seenKeys = new Set(
    existingEvidence.map((e) => `${e.sourceUrl.toLowerCase()}::${e.content.slice(0, 80)}`),
  );
  const evidence = [...existingEvidence];
  const sourceMap = new Map(existingSources.map((s) => [s.url.toLowerCase(), s]));

  for (const item of incoming) {
    const dedupeKey = `${item.sourceUrl.toLowerCase()}::${item.content.slice(0, 80)}`;
    if (!seenKeys.has(dedupeKey)) {
      seenKeys.add(dedupeKey);
      evidence.push({
        sourceUrl: item.sourceUrl,
        title: item.title,
        sourceType: item.sourceType,
        content: item.content,
      });
    }

    const urlKey = item.sourceUrl.toLowerCase();
    if (!sourceMap.has(urlKey)) {
      sourceMap.set(urlKey, {
        url: item.sourceUrl,
        title: item.title || item.sourceUrl,
        sourceType: item.sourceType,
        documentId: item.documentId,
        snippet: item.content.slice(0, 180),
      });
    }
  }

  return { evidence, sources: Array.from(sourceMap.values()) };
}

function buildReportMarkdown(report: DeepResearchReportDTO): string {
  const parts: string[] = [];
  parts.push(`### Deep Research Report: ${report.topic}`);
  parts.push(report.summary);

  if (report.keyFindings.length > 0) {
    const findingLines = report.keyFindings.map((f, idx) => {
      const origin = f.sourceTitle ? `${f.sourceTitle} (${f.sourceType.toUpperCase()})` : f.sourceUrl;
      const conflict = f.conflictNote ? ` — _Conflict: ${f.conflictNote}_` : '';
      return `${idx + 1}. **[${f.confidence}]** ${f.claim} — _${origin}_${conflict}`;
    });
    parts.push(`#### Key Verified Findings\n${findingLines.join('\n')}`);
  } else {
    parts.push(
      '#### Key Verified Findings\nNo verified claims passed strict source-URL and snippet verification.',
    );
  }

  if (report.contradictions.length > 0) {
    const conflictLines = report.contradictions.map(
      (c) =>
        `- **${c.topic}**: "${c.claimA}" (${c.sourceA}) vs. "${c.claimB}" (${c.sourceB})`,
    );
    parts.push(`#### Detected Contradictions\n${conflictLines.join('\n')}`);
  }

  parts.push(`#### Conclusion\n${report.conclusion}`);
  return parts.join('\n\n');
}

/**
 * Cyclic LangGraph Deep Research orchestrator:
 * planner -> hybridSearch (KB + optional Web) -> reviewer (loop up to 4x) -> deterministic reporter.
 */
export class DeepResearchGraphRunner {
  constructor(private readonly provider: ILLMProvider) {}

  async run(input: DeepResearchInput): Promise<DeepResearchResult> {
    const maxIterations = Math.min(Math.max(input.maxIterations ?? 3, 1), 4);
    const enableWebSearch = input.enableWebSearch ?? Boolean(input.webSearch);
    const callbacks = input.callbacks;

    const graph = new StateGraph(DeepResearchState)
      .addNode('planner', async (state: DeepStateType) => {
        const steps = [...(state.steps ?? [])];
        const emitStep = createStepEmitter(steps, callbacks?.onStep);
        const start = Date.now();
        const planStep = emitStep(undefined, 'plan', 'Planning deep research strategy', 'running');

        let focusAreas = [state.query];
        let initialQueries = [state.query];
        let needsExternalSearch = state.enableWebSearch;
        let promptTokens = state.promptTokens ?? 0;
        let completionTokens = state.completionTokens ?? 0;

        try {
          const historySnippet = (state.history ?? [])
            .slice(-3)
            .map((h) => `${h.role}: ${h.content.slice(0, 200)}`)
            .join('\n');
          const userPrompt = `${historySnippet ? `HISTORY:\n${historySnippet}\n\n` : ''}RESEARCH TOPIC:\n${state.query}\n\nJSON PLAN:`;
          const res = await this.provider.chatCompletion(
            [
              { role: 'system', content: DEEP_RESEARCH_PLANNER_PROMPT },
              { role: 'user', content: userPrompt },
            ],
            { temperature: 0.1, maxTokens: 450 },
          );
          promptTokens += res.usage.promptTokens;
          completionTokens += res.usage.completionTokens;

          const parsedObj = parseJsonObjectFromModelOutput(res.content);
          const validated = parsedObj ? deepResearchPlanSchema.safeParse(parsedObj) : null;
          if (validated?.success) {
            focusAreas = validated.data.focusAreas;
            initialQueries = validated.data.initialQueries;
            needsExternalSearch = state.enableWebSearch && validated.data.needsExternalSearch;
          }
        } catch {
          // Graceful fallback to original query
        }

        emitStep(planStep.id, 'plan', 'Research plan ready', 'completed', {
          stepNumber: planStep.stepNumber,
          detail: `Focus areas: ${focusAreas.join(' • ')}`,
          durationMs: Date.now() - start,
        });
        emitStep(
          undefined,
          'decompose',
          `Prepared ${initialQueries.length} research query thread(s)`,
          'completed',
          { detail: initialQueries.join(' | ') },
        );

        return {
          focusAreas,
          pendingQueries: initialQueries,
          needsExternalSearch,
          steps,
          promptTokens,
          completionTokens,
        };
      })
      .addNode('hybridSearch', async (state: DeepStateType) => {
        const steps = [...(state.steps ?? [])];
        const emitStep = createStepEmitter(steps, callbacks?.onStep);
        const start = Date.now();

        const executed = new Set((state.executedQueries ?? []).map((q) => q.toLowerCase()));
        const queriesToRun = (state.pendingQueries ?? [])
          .filter((q) => q.trim().length > 0 && !executed.has(q.trim().toLowerCase()))
          .slice(0, 3);

        if (queriesToRun.length === 0) {
          return { steps, pendingQueries: [] };
        }

        for (const q of queriesToRun) executed.add(q.trim().toLowerCase());

        const searchStep = emitStep(
          undefined,
          'tool_call',
          `Searching KB${state.needsExternalSearch && input.webSearch ? ' + Web' : ''} (${queriesToRun.length} queries)`,
          'running',
          { detail: queriesToRun.join(' | ') },
        );

        const chunkMap = new Map<string, RetrievedChunk>();
        mergeRetrievedChunks(chunkMap, state.kbChunks ?? []);

        const incomingEvidence: Array<CollectedEvidenceItem & { documentId?: string }> = [];
        let webSearchUsed = state.webSearchUsed ?? false;

        await Promise.all(
          queriesToRun.map(async (q) => {
            const [kbHits, webRes] = await Promise.all([
              input.searchKb(q).catch(() => [] as DeepResearchKbHit[]),
              state.needsExternalSearch && input.webSearch
                ? input.webSearch(q).catch(() => ({ configured: false, query: q, results: [] }))
                : Promise.resolve(null),
            ]);

            mergeRetrievedChunks(
              chunkMap,
              kbHits.map((h) => h.chunk),
            );

            for (const hit of kbHits) {
              const sourceUrl = hit.sourceUrl?.trim() || `kb://${hit.chunk.documentId}`;
              incomingEvidence.push({
                sourceUrl,
                title: hit.chunk.documentTitle || `Document ${hit.chunk.documentId}`,
                sourceType: 'kb',
                documentId: hit.chunk.documentId,
                content: hit.chunk.parentContent?.trim() || hit.chunk.content,
              });
            }

            if (webRes && webRes.configured && webRes.results.length > 0) {
              webSearchUsed = true;
              for (const item of webRes.results) {
                incomingEvidence.push({
                  sourceUrl: item.url,
                  title: item.title,
                  sourceType: 'web',
                  content: item.snippet,
                });
              }
            }
          }),
        );

        const merged = dedupeEvidenceAndSources(
          state.evidence ?? [],
          state.sources ?? [],
          incomingEvidence,
        );

        emitStep(
          searchStep.id,
          'tool_call',
          `Collected ${merged.evidence.length} total evidence excerpt(s)`,
          'completed',
          {
            stepNumber: searchStep.stepNumber,
            resultSummary: `${merged.sources.length} unique source(s) gathered`,
            durationMs: Date.now() - start,
          },
        );

        return {
          steps,
          executedQueries: Array.from(executed),
          pendingQueries: [],
          kbChunks: sortAndRankChunks(chunkMap.values(), 14),
          evidence: merged.evidence,
          sources: merged.sources,
          webSearchUsed,
        };
      })
      .addNode('reviewer', async (state: DeepStateType) => {
        const steps = [...(state.steps ?? [])];
        const emitStep = createStepEmitter(steps, callbacks?.onStep);
        const start = Date.now();
        const nextLoop = (state.loopCount ?? 0) + 1;
        const evalStep = emitStep(
          undefined,
          'evaluate',
          `Reviewing research depth (loop ${nextLoop}/${state.maxIterations})`,
          'running',
        );

        let sufficient = (state.evidence ?? []).length > 0;
        let followUpQueries: string[] = [];
        let contradictions = [...(state.contradictions ?? [])];
        let promptTokens = state.promptTokens ?? 0;
        let completionTokens = state.completionTokens ?? 0;

        try {
          const prompt = formatDeepResearchReviewPrompt(
            state.query,
            state.focusAreas ?? [state.query],
            state.evidence ?? [],
          );
          const res = await this.provider.chatCompletion(
            [
              { role: 'system', content: DEEP_RESEARCH_REVIEWER_PROMPT },
              { role: 'user', content: prompt },
            ],
            { temperature: 0, maxTokens: 550 },
          );
          promptTokens += res.usage.promptTokens;
          completionTokens += res.usage.completionTokens;

          const parsedObj = parseJsonObjectFromModelOutput(res.content);
          const validated = parsedObj ? deepResearchReviewSchema.safeParse(parsedObj) : null;
          if (validated?.success) {
            sufficient = validated.data.sufficient;
            followUpQueries = validated.data.followUpQueries;
            if (validated.data.potentialContradictions.length > 0) {
              contradictions = [...contradictions, ...validated.data.potentialContradictions];
            }
          }
        } catch {
          sufficient = true;
        }

        const executed = new Set((state.executedQueries ?? []).map((q) => q.toLowerCase()));
        const unseenFollowUps = followUpQueries.filter(
          (q) => q.trim().length > 0 && !executed.has(q.trim().toLowerCase()),
        );
        const willLoop = !sufficient && unseenFollowUps.length > 0 && nextLoop < state.maxIterations;

        emitStep(
          evalStep.id,
          'evaluate',
          willLoop ? `Refining search (${unseenFollowUps.length} follow-up query)` : 'Evidence review complete',
          'completed',
          {
            stepNumber: evalStep.stepNumber,
            detail: willLoop ? unseenFollowUps.join(' | ') : `Sufficiency confirmed after ${nextLoop} loop(s)`,
            durationMs: Date.now() - start,
          },
        );

        if (willLoop) {
          emitStep(
            undefined,
            'reformulate',
            'Expanding research scope',
            'completed',
            { detail: unseenFollowUps.join(' • ') },
          );
        }

        return {
          steps,
          loopCount: nextLoop,
          pendingQueries: willLoop ? unseenFollowUps : [],
          contradictions,
          promptTokens,
          completionTokens,
        };
      })
      .addNode('reporter', async (state: DeepStateType) => {
        const steps = [...(state.steps ?? [])];
        const emitStep = createStepEmitter(steps, callbacks?.onStep);
        const start = Date.now();
        const synthStep = emitStep(
          undefined,
          'synthesize',
          'Synthesizing and verifying structured research report',
          'running',
        );

        let promptTokens = state.promptTokens ?? 0;
        let completionTokens = state.completionTokens ?? 0;
        const evidence = state.evidence ?? [];
        const sources = state.sources ?? [];

        let draft = {
          summary:
            evidence.length > 0
              ? `Synthesized findings for "${state.query}" across ${sources.length} source(s).`
              : `No sufficient evidence was found in the workspace or web sources for "${state.query}".`,
          keyFindings: [] as DeepResearchReportDTO['keyFindings'],
          contradictions: state.contradictions ?? [],
          conclusion:
            evidence.length > 0
              ? 'Review the verified findings and linked sources above for full context.'
              : 'Add relevant documents or enable external search to investigate further.',
        };

        try {
          const prompt = formatDeepResearchReporterPrompt(
            state.query,
            state.focusAreas ?? [state.query],
            evidence,
            state.contradictions ?? [],
            state.systemPrompt,
          );
          const res = await this.provider.chatCompletion(
            [
              { role: 'system', content: DEEP_RESEARCH_REPORTER_PROMPT },
              { role: 'user', content: prompt },
            ],
            { temperature: 0.15, maxTokens: 1600 },
          );
          promptTokens += res.usage.promptTokens;
          completionTokens += res.usage.completionTokens;

          const parsedObj = parseJsonObjectFromModelOutput(res.content);
          const validated = parsedObj ? deepResearchDraftSchema.safeParse(parsedObj) : null;
          if (validated?.success) {
            draft = validated.data;
          }
        } catch {
          // Retain safe fallback draft above
        }

        const verification = verifyDeepResearchFindings(draft.keyFindings, evidence);
        const mergedContradictions =
          draft.contradictions.length > 0 ? draft.contradictions : state.contradictions ?? [];

        const report: DeepResearchReportDTO = {
          topic: state.query,
          summary: draft.summary,
          keyFindings: verification.verifiedFindings,
          contradictions: mergedContradictions,
          sources,
          conclusion: draft.conclusion,
          loopsUsed: Math.max(1, state.loopCount ?? 1),
          verificationScore: verification.verificationScore,
          rejectedClaimsCount: verification.rejectedClaims.length,
          webSearchUsed: state.webSearchUsed ?? false,
        };

        const citations: RagCitationDTO[] = (state.kbChunks ?? []).slice(0, 8).map((c, idx) => ({
          citationId: idx + 1,
          documentId: c.documentId,
          documentTitle: c.documentTitle ?? 'Document',
          pageNumber: c.metadata.pageNumber,
          contentExcerpt: c.content.slice(0, 220),
          relevanceScore: c.score,
        }));

        const markdownAnswer = buildReportMarkdown(report);

        emitStep(
          synthStep.id,
          'synthesize',
          `Verified ${report.keyFindings.length} finding(s) (${Math.round(report.verificationScore * 100)}% grounded)`,
          'completed',
          {
            stepNumber: synthStep.stepNumber,
            detail:
              verification.rejectedClaims.length > 0
                ? `Pruned ${verification.rejectedClaims.length} unverified claim(s)`
                : 'All claims passed source & snippet verification',
            durationMs: Date.now() - start,
          },
        );

        return {
          steps,
          report,
          markdownAnswer,
          citations,
          promptTokens,
          completionTokens,
        };
      })
      .addEdge(START, 'planner')
      .addEdge('planner', 'hybridSearch')
      .addEdge('hybridSearch', 'reviewer')
      .addConditionalEdges(
        'reviewer',
        (state: DeepStateType) =>
          (state.pendingQueries ?? []).length > 0 && (state.loopCount ?? 0) < state.maxIterations
            ? 'hybridSearch'
            : 'reporter',
        { hybridSearch: 'hybridSearch', reporter: 'reporter' },
      )
      .addEdge('reporter', END)
      .compile();

    const finalState = (await graph.invoke({
      query: input.query,
      history: input.history ?? [],
      systemPrompt: input.systemPrompt,
      maxIterations,
      enableWebSearch,
      focusAreas: [],
      pendingQueries: [],
      executedQueries: [],
      needsExternalSearch: false,
      loopCount: 0,
      evidence: [],
      sources: [],
      kbChunks: [],
      contradictions: [],
      steps: [],
      webSearchUsed: false,
      report: null,
      markdownAnswer: '',
      citations: [],
      promptTokens: 0,
      completionTokens: 0,
    })) as DeepStateType;

    const fallbackReport: DeepResearchReportDTO = {
      topic: input.query,
      summary: 'Deep research finished with empty output.',
      keyFindings: [],
      contradictions: [],
      sources: [],
      conclusion: 'No findings verified.',
      loopsUsed: Math.max(1, finalState.loopCount ?? 1),
      verificationScore: 0,
      rejectedClaimsCount: 0,
      webSearchUsed: false,
    };

    const report = finalState.report ?? fallbackReport;
    const promptTokens = finalState.promptTokens ?? 0;
    const completionTokens = finalState.completionTokens ?? 0;

    return {
      report,
      markdownAnswer: finalState.markdownAnswer || buildReportMarkdown(report),
      citations: finalState.citations ?? [],
      steps: finalState.steps ?? [],
      usage: {
        promptTokens,
        completionTokens,
        totalTokens: promptTokens + completionTokens,
      },
    };
  }
}

