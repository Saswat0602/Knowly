import { z } from 'zod';
import { PROMPT_INJECTION_DEFENSE_RULE, wrapUntrustedToolData } from '../rag/citation-verifier.js';
import type { CollectedEvidenceItem } from '../rag/citation-verifier.js';
import type { DeepResearchContradictionDTO } from '@knowly/shared';

export const deepResearchPlanSchema = z.object({
  focusAreas: z.array(z.string().min(1)).min(1).max(5),
  initialQueries: z.array(z.string().min(1)).min(1).max(4),
  needsExternalSearch: z.boolean().default(false),
});

export type DeepResearchPlan = z.infer<typeof deepResearchPlanSchema>;

export const deepResearchContradictionSchema = z.object({
  topic: z.string().min(1),
  claimA: z.string().min(1),
  sourceA: z.string().min(1),
  claimB: z.string().min(1),
  sourceB: z.string().min(1),
});

export const deepResearchReviewSchema = z.object({
  sufficient: z.boolean(),
  missingAngles: z.array(z.string()).default([]),
  followUpQueries: z.array(z.string()).max(3).default([]),
  potentialContradictions: z.array(deepResearchContradictionSchema).default([]),
});

export type DeepResearchReview = z.infer<typeof deepResearchReviewSchema>;

export const deepResearchDraftSchema = z.object({
  summary: z.string().min(1),
  keyFindings: z
    .array(
      z.object({
        claim: z.string().min(1),
        sourceUrl: z.string().min(1),
        sourceTitle: z.string().optional(),
        sourceType: z.enum(['kb', 'web']),
        evidenceSnippet: z.string().min(1),
        confidence: z.enum(['HIGH', 'MEDIUM', 'LOW']).default('MEDIUM'),
        conflictNote: z.string().optional(),
      }),
    )
    .default([]),
  contradictions: z.array(deepResearchContradictionSchema).default([]),
  conclusion: z.string().min(1),
});

export type DeepResearchDraft = z.infer<typeof deepResearchDraftSchema>;

export const DEEP_RESEARCH_PLANNER_PROMPT = `You are Knowly Deep Research Planner.
Decompose the user's research question into focused sub-queries for Knowledge Base retrieval and optional external web search.

Output ONLY valid JSON matching:
{
  "focusAreas": ["1-4 concrete aspects to investigate"],
  "initialQueries": ["2-3 specific search queries"],
  "needsExternalSearch": true | false
}

Set needsExternalSearch=true when the question asks for industry benchmarks, public standards, latest ecosystem updates, or external comparison alongside internal docs.`;

export const DEEP_RESEARCH_REVIEWER_PROMPT = `You are Knowly Deep Research Evidence Reviewer.
Evaluate whether the collected evidence sufficiently answers the research question and identify any contradictions across sources.
${PROMPT_INJECTION_DEFENSE_RULE}

Output ONLY valid JSON matching:
{
  "sufficient": true | false,
  "missingAngles": ["remaining gaps if any"],
  "followUpQueries": ["up to 2 sharper queries if sufficient is false"],
  "potentialContradictions": [
    { "topic": "...", "claimA": "...", "sourceA": "...", "claimB": "...", "sourceB": "..." }
  ]
}`;

export const DEEP_RESEARCH_REPORTER_PROMPT = `You are Knowly Deep Research Report Synthesizer.
Synthesize an objective, evidence-grounded research report from ONLY the verified evidence blocks below.
CRITICAL RULES:
1. Every item in keyFindings MUST use an exact sourceUrl from the provided evidence blocks.
2. Every evidenceSnippet MUST be copied or closely quoted verbatim from that exact source's text.
3. Explicitly record any conflicting claims across sources in contradictions.
4. ${PROMPT_INJECTION_DEFENSE_RULE}

Output ONLY valid JSON matching:
{
  "summary": "Executive summary paragraph",
  "keyFindings": [
    {
      "claim": "Specific grounded finding",
      "sourceUrl": "exact URL or kb://... from evidence",
      "sourceTitle": "Source title",
      "sourceType": "kb" | "web",
      "evidenceSnippet": "Exact quote or close excerpt from the evidence block",
      "confidence": "HIGH" | "MEDIUM" | "LOW",
      "conflictNote": "Optional conflict explanation"
    }
  ],
  "contradictions": [
    { "topic": "...", "claimA": "...", "sourceA": "...", "claimB": "...", "sourceB": "..." }
  ],
  "conclusion": "Concise synthesis and next-step takeaway"
}`;

export function formatEvidenceBlocks(evidence: CollectedEvidenceItem[], limit = 16): string {
  if (evidence.length === 0) {
    return 'No evidence collected yet.';
  }

  return evidence
    .slice(0, limit)
    .map((item, idx) => {
      const label = item.title ? `${item.title} (${item.sourceType})` : item.sourceType;
      const body = wrapUntrustedToolData(`evidence-${idx + 1}`, item.content.slice(0, 750));
      return `[Evidence ${idx + 1}] sourceUrl=${item.sourceUrl} | sourceType=${item.sourceType} | title=${label}\n${body}`;
    })
    .join('\n\n');
}

export function formatDeepResearchReviewPrompt(
  query: string,
  focusAreas: string[],
  evidence: CollectedEvidenceItem[],
): string {
  return `RESEARCH QUESTION:\n${query}\n\nFOCUS AREAS:\n${focusAreas.map((f) => `- ${f}`).join('\n')}\n\nEVIDENCE COUNT: ${evidence.length}\n\nCOLLECTED EVIDENCE:\n${formatEvidenceBlocks(evidence, 12)}\n\nJSON REVIEW:`;
}

export function formatDeepResearchReporterPrompt(
  query: string,
  focusAreas: string[],
  evidence: CollectedEvidenceItem[],
  priorContradictions: DeepResearchContradictionDTO[],
  customSystemPrompt?: string,
): string {
  const persona = customSystemPrompt?.trim() ? `WORKSPACE CONTEXT:\n${customSystemPrompt.trim()}\n\n` : '';
  const conflictHints =
    priorContradictions.length > 0
      ? `POTENTIAL CONTRADICTIONS NOTED DURING REVIEW:\n${JSON.stringify(priorContradictions, null, 2)}\n\n`
      : '';

  return `${persona}RESEARCH QUESTION:\n${query}\n\nFOCUS AREAS:\n${focusAreas.map((f) => `- ${f}`).join('\n')}\n\n${conflictHints}EVIDENCE COUNT: ${evidence.length}\n\nVERIFIED EVIDENCE SOURCES:\n${formatEvidenceBlocks(evidence, 18)}\n\nJSON REPORT:`;
}

