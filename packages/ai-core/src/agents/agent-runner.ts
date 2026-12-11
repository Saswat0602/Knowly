import { AgentStepDTO, RagCitationDTO } from '@knowly/shared';
import { ILLMProvider } from '../interfaces/llm.interface.js';
import { ContextBuilder } from '../rag/context.js';
import { RetrievedChunk } from '../rag/retrieval.js';
import {
  buildSynthesisPromptMessages,
  createStepEmitter,
  executeSingleToolCall,
  gradeEvidenceWithProvider,
  planQueryWithProvider,
  sortAndRankChunks,
} from './agent-helpers.js';
import {
  AgentToolObservation,
  AgentWorkflowInput,
  AgentWorkflowResult,
} from './agent.types.js';

/**
 * Bounded TypeScript Agent State Machine implementing:
 * Plan & Decompose -> Parallel Tool Execution -> Corrective RAG Grading -> Reformulation Loop -> Grounded Synthesis.
 */
export class AgentWorkflowRunner {
  private readonly contextBuilder = new ContextBuilder();

  constructor(private readonly provider: ILLMProvider) {}

  async run(input: AgentWorkflowInput): Promise<AgentWorkflowResult> {
    const maxIterations = Math.min(Math.max(input.maxSteps ?? 3, 1), 6);
    const topK = input.topK ?? 6;
    const steps: AgentStepDTO[] = [];
    const observations: AgentToolObservation[] = [];
    const chunkMap = new Map<string, RetrievedChunk>();
    const toolMap = new Map(input.tools.map((t) => [t.name, t]));
    const emitStep = createStepEmitter(steps, input.callbacks?.onStep);

    // 1. Plan & Decompose
    const planStart = Date.now();
    const planStep = emitStep(undefined, 'plan', 'Planning research strategy', 'running');
    const plan = await planQueryWithProvider(this.provider, input.query, input.history, input.tools);
    emitStep(planStep.id, 'plan', 'Research plan ready', 'completed', {
      stepNumber: planStep.stepNumber,
      detail: plan.thought,
      durationMs: Date.now() - planStart,
    });

    if (plan.subQueries.length > 1) {
      emitStep(undefined, 'decompose', `Decomposed into ${plan.subQueries.length} sub-queries`, 'completed', {
        detail: plan.subQueries.join(' • '),
      });
    }

    // 2. Execute Initial Tool Calls in parallel
    await Promise.all(
      plan.toolCalls.map((call) =>
        executeSingleToolCall(call, toolMap, chunkMap, observations, emitStep),
      ),
    );

    // 3. Corrective RAG Grading & Reformulation Loop
    const executedQueries = new Set<string>(
      plan.toolCalls
        .filter((c) => c.toolName === 'search_knowledge_base')
        .map((c) => String(c.args.query ?? '').toLowerCase()),
    );

    for (let iter = 1; iter < maxIterations; iter++) {
      const gradeStart = Date.now();
      const gradeStep = emitStep(undefined, 'evaluate', 'Evaluating evidence sufficiency', 'running');
      const currentChunks = sortAndRankChunks(chunkMap.values(), topK * 2);
      const grade = await gradeEvidenceWithProvider(
        this.provider,
        input.query,
        currentChunks,
        observations,
      );

      emitStep(
        gradeStep.id,
        'evaluate',
        grade.sufficient
          ? `Evidence verified (${Math.round(grade.confidence * 100)}% confidence)`
          : 'Evidence incomplete — refining search',
        'completed',
        {
          stepNumber: gradeStep.stepNumber,
          detail: grade.reason,
          durationMs: Date.now() - gradeStart,
        },
      );

      if (grade.sufficient || !grade.refinedQuery?.trim()) {
        break;
      }

      const refined = grade.refinedQuery.trim();
      if (executedQueries.has(refined.toLowerCase())) {
        break;
      }
      executedQueries.add(refined.toLowerCase());

      emitStep(undefined, 'reformulate', 'Reformulating retrieval query', 'completed', {
        detail: refined,
      });

      await executeSingleToolCall(
        { toolName: 'search_knowledge_base', args: { query: refined, topK } },
        toolMap,
        chunkMap,
        observations,
        emitStep,
      );
    }

    // 4. Build Deduplicated Context & Final Synthesis Prompt
    emitStep(undefined, 'synthesize', 'Synthesizing grounded response', 'completed', {
      detail: `Using ${chunkMap.size} unique chunk(s) and ${observations.length} tool observation(s)`,
    });

    const finalChunks = sortAndRankChunks(chunkMap.values(), Math.max(topK, 8));
    const { contextText, citations } = this.contextBuilder.build(finalChunks, 3600);
    const synthesisMessages = buildSynthesisPromptMessages(
      input.query,
      input.history,
      contextText,
      observations,
      input.systemPrompt,
    );

    return {
      steps,
      citations: citations as RagCitationDTO[],
      synthesisMessages,
      observations,
    };
  }
}
