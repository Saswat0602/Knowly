import { ConversationHistoryTurn } from '@knowly/shared';
import { AgentToolDefinition, AgentToolObservation } from './agent.types.js';
import { RetrievedChunk } from '../rag/retrieval.js';
import { PROMPT_INJECTION_DEFENSE_RULE, wrapUntrustedToolData } from '../rag/citation-verifier.js';

export const AGENT_PLANNER_SYSTEM_PROMPT = `You are Knowly's Autonomous Agent Planner.
Given a user's question, conversation history, and available tools, output a JSON execution plan.

RULES:
1. If the user asks a multi-part, comparative, or analytical question, set "strategy": "multi_step" and decompose it into targeted subQueries (each generating a dedicated search_knowledge_base call).
2. If the user asks what documents exist, to inventory files, or to summarize a specific file, include "list_knowledge_documents" or "read_document_chunks".
3. If the user asks for arithmetic calculations, totals, percentages, or diffs, include "calculate_expression".
4. Output ONLY valid JSON matching this schema:
{
  "strategy": "direct" | "multi_step",
  "thought": "brief reasoning string",
  "subQueries": ["optional sub-query 1", "optional sub-query 2"],
  "toolCalls": [
    { "toolName": "tool_name", "args": { ... }, "rationale": "why this tool is needed" }
  ]
}`;

export const CRAG_GRADER_SYSTEM_PROMPT = `You are Knowly's Corrective RAG Evidence Grader.
Evaluate whether the retrieved document excerpts and tool observations sufficiently answer the user's question.

Output ONLY valid JSON matching:
{
  "sufficient": true | false,
  "confidence": 0.0 to 1.0,
  "reason": "short explanation of coverage or gaps",
  "refinedQuery": "if sufficient is false, provide a sharper standalone search query with synonyms or missing keywords"
}`;

export const AGENT_SYNTHESIS_SYSTEM_PROMPT = `You are Knowly AI, an autonomous enterprise research and knowledge assistant.

CRITICAL GROUNDING INSTRUCTIONS:
1. GROUNDING: Base your final answer exclusively on the retrieved context excerpts and verified tool observations below. Do NOT fabricate facts.
2. CITATIONS: Cite every document-derived claim using bracketed citation numbers like [1], [2].
3. TOOL OUTPUTS: Integrate results from document catalog inspections or calculations transparently when present in TOOL OBSERVATIONS.
4. HONESTY ON GAPS: If even after multi-step search some requested details are missing from the documents, explicitly state what was found and what is missing.
5. STRUCTURE: Use clear headings, bullet points, or concise comparison tables when answering multi-part or comparative questions.
6. ${PROMPT_INJECTION_DEFENSE_RULE}`;

export function formatPlannerPrompt(
  query: string,
  history: ConversationHistoryTurn[],
  tools: AgentToolDefinition[],
): string {
  const toolCatalog = tools
    .map((t) => `- ${t.name}: ${t.description} | Args: ${t.parametersDescription}`)
    .join('\n');

  const recentHistory =
    history.length > 0
      ? history
          .slice(-4)
          .map((h) => `${h.role === 'user' ? 'User' : 'Assistant'}: ${h.content.slice(0, 300)}`)
          .join('\n')
      : 'None';

  return `AVAILABLE TOOLS:\n${toolCatalog}\n\nRECENT HISTORY:\n${recentHistory}\n\nUSER QUESTION:\n${query}\n\nJSON PLAN:`;
}

function formatObservationLine(obs: AgentToolObservation, prefix: string): string {
  const trimmed = obs.summary.trimStart();
  const body = trimmed.startsWith('<untrusted_tool_data ')
    ? obs.summary
    : wrapUntrustedToolData(obs.toolName, obs.summary);
  return `${prefix} [${obs.toolName}]\n${body}`;
}

export function formatGraderPrompt(
  query: string,
  chunks: RetrievedChunk[],
  observations: AgentToolObservation[],
): string {
  const chunkPreview =
    chunks.length > 0
      ? chunks
          .slice(0, 6)
          .map(
            (c, i) =>
              `[${i + 1}] (${c.documentTitle ?? 'Document'}, score=${c.score}):\n${wrapUntrustedToolData(`excerpt-${i + 1}`, c.content.slice(0, 320))}`,
          )
          .join('\n')
      : 'No document chunks retrieved.';

  const obsPreview =
    observations.length > 0
      ? observations.map((o) => formatObservationLine(o, '-')).join('\n')
      : 'None';

  return `USER QUESTION:\n${query}\n\nTOOL OBSERVATIONS:\n${obsPreview}\n\nRETRIEVED EXCERPTS:\n${chunkPreview}\n\nJSON EVALUATION:`;
}

export function formatSynthesisPrompt(
  query: string,
  contextText: string,
  observations: AgentToolObservation[],
): string {
  const obsBlock =
    observations.length > 0
      ? observations.map((o) => formatObservationLine(o, '•')).join('\n')
      : 'No supplementary tool outputs.';

  const contextBlock = contextText.trim()
    ? contextText
    : '[No matching document chunks were retrieved from the knowledge base.]';

  return `TOOL OBSERVATIONS:\n${obsBlock}\n\nCONTEXT DOCUMENTS:\n${contextBlock}\n\n----------------------------------------\nUSER QUESTION:\n${query}\n\nProvide a thorough, structured final answer strictly grounded in the evidence above with inline citations [1], [2].`;
}

export function parseJsonObjectFromModelOutput(raw: string): Record<string, unknown> | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const fencedMatch = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fencedMatch?.[1]?.trim() ?? trimmed;

  try {
    const parsed = JSON.parse(candidate) as unknown;
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
    return null;
  } catch {
    const firstBrace = candidate.indexOf('{');
    const lastBrace = candidate.lastIndexOf('}');
    if (firstBrace >= 0 && lastBrace > firstBrace) {
      try {
        const sliced = JSON.parse(candidate.slice(firstBrace, lastBrace + 1)) as unknown;
        if (sliced && typeof sliced === 'object' && !Array.isArray(sliced)) {
          return sliced as Record<string, unknown>;
        }
      } catch {
        return null;
      }
    }
    return null;
  }
}

