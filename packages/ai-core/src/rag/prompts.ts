import { ConversationHistoryTurn, RagCitationDTO } from '@knowly/shared';
import {
  CitationVerificationResult,
  PROMPT_INJECTION_DEFENSE_RULE,
  verifyInlineCitations,
} from './citation-verifier.js';

export const RAG_SYSTEM_PROMPT = `You are Knowly AI, an expert enterprise research and knowledge assistant.

Your task is to answer user questions accurately, concisely, and objectively using ONLY the context provided below.

CRITICAL INSTRUCTIONS:
1. GROUNDING: Base your answer exclusively on the provided context. Do NOT use outside knowledge, speculate, or fabricate details.
2. CITATIONS: Attribute every claim or fact using bracketed numerical citations corresponding to the sources in the context, e.g., [1], [2], or [1][2]. Place citations immediately after the relevant sentence or clause.
3. INSUFFICIENT CONTEXT: If the provided context does not contain enough information to answer the question, state: "Based on the provided documents, I do not have sufficient information to answer this question." Do not attempt to guess.
4. STRUCTURE: Use clear formatting, bullet points, or code blocks where appropriate for readability.
5. NEUTRALITY: Maintain a professional, objective tone without unnecessary conversational filler.
6. ${PROMPT_INJECTION_DEFENSE_RULE}`;

export const QUERY_REWRITE_SYSTEM_PROMPT = `You rewrite follow-up questions into standalone search queries for vector and keyword retrieval.
Given the recent conversation history and the latest user question:
- Resolve pronouns ("it", "that", "they", "the second one") using the conversation context.
- Preserve specific technical terms, product names, and identifiers.
- If the latest question is already completely standalone, return it unchanged.
- Output ONLY the rewritten search query text, with no quotes, markdown, or explanation.`;

export function formatRagUserMessage(query: string, contextText: string): string {
  if (!contextText.trim()) {
    return `QUESTION: ${query}\n\n[NOTE: No relevant documents were found in the knowledge base for this question.]`;
  }

  return `CONTEXT DOCUMENTS:
${contextText}

----------------------------------------
USER QUESTION:
${query}

Answer the question strictly using the context documents above with inline bracketed citations [1], [2].`;
}

export function formatQueryRewritePrompt(
  history: ConversationHistoryTurn[],
  latestQuery: string,
): string {
  const recent = history
    .slice(-4)
    .map((t) => `${t.role === 'user' ? 'User' : 'Assistant'}: ${t.content.slice(0, 350)}`)
    .join('\n');

  return `CONVERSATION HISTORY:\n${recent}\n\nLATEST FOLLOW-UP QUESTION:\n${latestQuery}\n\nSTANDALONE SEARCH QUERY:`;
}

const FOLLOWUP_HINT_REGEX =
  /\b(it|its|that|this|they|them|those|these|above|previous|more details|explain further|second|first|last)\b/i;

export function rewriteQueryWithHistoryFallback(
  history: ConversationHistoryTurn[],
  latestQuery: string,
): string {
  const trimmed = latestQuery.trim();
  if (!history.length) return trimmed;

  const isFollowUp = trimmed.split(/\s+/).length <= 8 || FOLLOWUP_HINT_REGEX.test(trimmed);
  if (!isFollowUp) return trimmed;

  const prevUserTurn = [...history].reverse().find((t) => t.role === 'user');
  if (!prevUserTurn) return trimmed;

  const topicSnippet = prevUserTurn.content.trim().slice(0, 120);
  if (trimmed.toLowerCase().includes(topicSnippet.toLowerCase())) return trimmed;
  return `${trimmed} (context: ${topicSnippet})`;
}

export function computeGroundednessScore(
  answer: string,
  citations: RagCitationDTO[],
): number {
  const trimmed = answer.trim();
  if (!trimmed) return 0;

  if (
    trimmed.toLowerCase().includes('do not have sufficient information to answer') ||
    trimmed.toLowerCase().includes('no relevant documents were found')
  ) {
    return 1.0;
  }

  if (!citations.length) return 0.25;

  const citedIds = new Set<number>();
  const matches = trimmed.matchAll(/\[([\d,\s]+)\]/g);
  for (const m of matches) {
    if (!m[1]) continue;
    for (const part of m[1].split(',')) {
      const n = parseInt(part.trim(), 10);
      if (!Number.isNaN(n)) citedIds.add(n);
    }
  }

  const validCited = Array.from(citedIds).filter((id) =>
    citations.some((c) => c.citationId === id),
  );
  const citationPresenceScore =
    citedIds.size > 0 ? validCited.length / Math.max(1, citedIds.size) : 0.3;

  const evidenceCorpus = (
    validCited.length > 0
      ? citations.filter((c) => validCited.includes(c.citationId))
      : citations
  )
    .map((c) => c.contentExcerpt.toLowerCase())
    .join(' ');

  const answerTokens = Array.from(
    new Set(
      trimmed
        .toLowerCase()
        .replace(/\[\d+\]/g, ' ')
        .split(/[^a-z0-9_-]+/)
        .filter((w) => w.length >= 4),
    ),
  );

  const overlapRatio =
    answerTokens.length > 0
      ? answerTokens.filter((w) => evidenceCorpus.includes(w)).length / answerTokens.length
      : 0.5;

  const combined = citationPresenceScore * 0.45 + Math.min(1, overlapRatio * 1.35) * 0.55;
  return Number(Math.max(0.1, Math.min(1, combined)).toFixed(2));
}

export interface GroundedEvaluationResult extends CitationVerificationResult {
  groundednessScore: number;
}

/**
 * Verifies inline [n] citations, strips orphaned references, and computes
 * a composite groundedness score combining lexical evidence overlap and citation validity.
 */
export function evaluateGroundedResponse(
  rawAnswer: string,
  citations: RagCitationDTO[],
): GroundedEvaluationResult {
  const verification = verifyInlineCitations(rawAnswer, citations);
  const lexicalScore = computeGroundednessScore(verification.cleanedAnswer, citations);
  const groundednessScore = Number(
    Math.max(
      0,
      Math.min(1, lexicalScore * 0.65 + verification.verificationScore * 0.35),
    ).toFixed(2),
  );

  return {
    ...verification,
    groundednessScore,
  };
}

