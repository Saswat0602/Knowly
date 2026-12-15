import { z } from 'zod';
import {
  ChatMessage,
  ChatCompletionOptions,
  ChatCompletionResult,
  ILLMProvider,
  IEmbeddingProvider,
} from '../interfaces/llm.interface';

export class MockAIProvider implements ILLMProvider, IEmbeddingProvider {
  readonly providerName = 'mock';
  readonly modelName = 'mock-synthesizer';
  readonly dimensions: number;

  constructor(dimensions = 1536) {
    this.dimensions = dimensions;
  }

  private extractUserQuestion(userPrompt: string): string {
    const marker = 'USER QUESTION:\n';
    const idx = userPrompt.indexOf(marker);
    if (idx >= 0) {
      return userPrompt.slice(idx + marker.length).split('\n\n')[0]?.trim() ?? '';
    }
    return userPrompt.trim();
  }

  private findMatchingExternalMcpTool(userPrompt: string, query: string): string | null {
    const toolsSection = userPrompt.split('RECENT HISTORY:')[0] ?? '';
    const matches = [...toolsSection.matchAll(/^- (mcp_[a-z0-9_]+)\s*:/gim)];
    if (matches.length === 0) return null;

    const lowerQuery = query.toLowerCase();
    for (const m of matches) {
      const fullTool = m[1];
      if (!fullTool) continue;
      const suffix = fullTool.split('__')[1] ?? fullTool;
      if (lowerQuery.includes(fullTool.toLowerCase()) || lowerQuery.includes(suffix.toLowerCase())) {
        return fullTool;
      }
    }

    if (/\b(?:mcp|external tool|approval)\b/i.test(query)) {
      return matches[0]?.[1] ?? null;
    }

    return null;
  }

  private synthesizeAgentPlannerJson(userPrompt: string): string {
    const query = this.extractUserQuestion(userPrompt);
    const toolCalls: Array<{ toolName: string; args: Record<string, unknown>; rationale: string }> = [];

    const matchedMcpTool = this.findMatchingExternalMcpTool(userPrompt, query);
    if (matchedMcpTool) {
      toolCalls.push({
        toolName: matchedMcpTool,
        args: { query, input: query },
        rationale: `Execute requested external MCP tool ${matchedMcpTool}`,
      });
    }

    if (/\b(list|what documents|which files|inventory|catalog)\b/i.test(query)) {
      toolCalls.push({
        toolName: 'list_knowledge_documents',
        args: {},
        rationale: 'Inspect available documents in the knowledge base',
      });
    }

    const mathMatch = query.match(
      /(\d+(?:\.\d+)?\s*[+\-*/%^]\s*\d+(?:\.\d+)?(?:\s*[+\-*/%^]\s*\d+(?:\.\d+)?)*)/,
    );
    if (mathMatch?.[1]) {
      toolCalls.push({
        toolName: 'calculate_expression',
        args: { expression: mathMatch[1] },
        rationale: 'Compute exact numerical result deterministically',
      });
    }

    const subQueries = query
      .split(/\b(?:and also|and compare|compared to|versus|vs\.?|,\s*and)\b/i)
      .map((s) => s.trim())
      .filter((s) => s.length >= 8 && !/^\d+\s*[+\-*/%^]/.test(s))
      .slice(0, 3);

    if (subQueries.length > 1) {
      for (const sq of subQueries) {
        toolCalls.push({
          toolName: 'search_knowledge_base',
          args: { query: sq },
          rationale: `Retrieve context for sub-query: ${sq}`,
        });
      }
      return JSON.stringify({
        strategy: 'multi_step',
        thought: `Breaking complex request into ${subQueries.length} targeted sub-queries and deterministic tool checks.`,
        subQueries,
        toolCalls,
      });
    }

    toolCalls.push({
      toolName: 'search_knowledge_base',
      args: { query: query || 'overview' },
      rationale: 'Search knowledge base for grounded evidence',
    });

    return JSON.stringify({
      strategy: toolCalls.length > 1 ? 'multi_step' : 'direct',
      thought: 'Planning knowledge base retrieval and supporting tool execution.',
      subQueries: [],
      toolCalls,
    });
  }

  private synthesizeGraderJson(userPrompt: string): string {
    const hasChunks = !userPrompt.includes('No document chunks retrieved.');
    const hasToolOutputs = !userPrompt.includes('TOOL OBSERVATIONS:\nNone');

    if (hasChunks || hasToolOutputs) {
      return JSON.stringify({
        sufficient: true,
        confidence: hasChunks ? 0.88 : 0.72,
        reason: 'Retrieved verified document excerpts and tool observations covering the query.',
      });
    }

    const query = this.extractUserQuestion(userPrompt);
    const stripped = query
      .replace(/^(what|how|why|explain|describe|compare|list|summarize)\s+/i, '')
      .trim();

    return JSON.stringify({
      sufficient: false,
      confidence: 0.2,
      reason: 'Initial retrieval returned empty results; retrying with focused keywords.',
      refinedQuery: stripped || query,
    });
  }

  private synthesizeDeepResearchPlannerJson(userPrompt: string): string {
    const topicMarker = 'RESEARCH TOPIC:\n';
    const idx = userPrompt.indexOf(topicMarker);
    const topic =
      idx >= 0
        ? userPrompt.slice(idx + topicMarker.length).split('\n\n')[0]?.trim() ?? 'Research topic'
        : 'Research topic';

    return JSON.stringify({
      focusAreas: [topic, 'Technical architecture & evidence comparison'],
      initialQueries: [topic, `${topic} architecture trade-offs`],
      needsExternalSearch: true,
    });
  }

  private synthesizeDeepResearchReviewerJson(userPrompt: string): string {
    const countMatch = userPrompt.match(/EVIDENCE COUNT:\s*(\d+)/);
    const count = countMatch?.[1] ? parseInt(countMatch[1], 10) : 0;
    if (count > 0) {
      return JSON.stringify({
        sufficient: true,
        missingAngles: [],
        followUpQueries: [],
        potentialContradictions: [],
      });
    }

    const q = this.extractUserQuestion(userPrompt) || 'overview';
    return JSON.stringify({
      sufficient: false,
      missingAngles: ['Primary source evidence missing'],
      followUpQueries: [`${q} specifications`],
      potentialContradictions: [],
    });
  }

  private synthesizeDeepResearchReportJson(userPrompt: string): string {
    const evidenceMatches = [
      ...userPrompt.matchAll(
        /\[Evidence \d+\] sourceUrl=([^\s|]+)\s*\|\s*sourceType=(kb|web)\s*\|\s*title=([^\n]+)\n<untrusted_tool_data[^>]*>\n([\s\S]*?)\n<\/untrusted_tool_data>/g,
      ),
    ];

    const keyFindings = evidenceMatches.slice(0, 5).map((m) => {
      const sourceUrl = m[1] || 'kb://unknown';
      const sourceType = m[2] === 'web' ? 'web' : 'kb';
      const sourceTitle = (m[3] || sourceUrl).trim();
      const body = (m[4] || '').trim().split('\n')[0]?.trim().slice(0, 220) || 'Verified evidence';
      return {
        claim: body,
        sourceUrl,
        sourceTitle,
        sourceType,
        evidenceSnippet: body,
        confidence: 'HIGH',
      };
    });

    return JSON.stringify({
      summary:
        keyFindings.length > 0
          ? `Collected and deterministically verified ${keyFindings.length} evidence finding(s) across workspace and research sources.`
          : 'No matching evidence chunks were found for the research topic.',
      keyFindings,
      contradictions: [],
      conclusion:
        keyFindings.length > 0
          ? 'All reported findings above match verified source URLs and text excerpts.'
          : 'Upload supporting documentation or enable Tavily live search to enrich results.',
    });
  }

  private synthesizeRagResponse(userPrompt: string, systemPrompt = ''): string {
    if (systemPrompt.includes('Knowly Deep Research Planner')) {
      return this.synthesizeDeepResearchPlannerJson(userPrompt);
    }

    if (systemPrompt.includes('Knowly Deep Research Evidence Reviewer')) {
      return this.synthesizeDeepResearchReviewerJson(userPrompt);
    }

    if (systemPrompt.includes('Knowly Deep Research Report Synthesizer')) {
      return this.synthesizeDeepResearchReportJson(userPrompt);
    }

    if (systemPrompt.includes('Autonomous Agent Planner')) {
      return this.synthesizeAgentPlannerJson(userPrompt);
    }

    if (systemPrompt.includes('Corrective RAG Evidence Grader')) {
      return this.synthesizeGraderJson(userPrompt);
    }

    if (userPrompt.includes('No relevant documents were found')) {
      return 'Based on the provided documents, I do not have sufficient information in this knowledge base to answer your question.';
    }

    const sections: string[] = [];

    if (userPrompt.includes('TOOL OBSERVATIONS:')) {
      const obsSection = userPrompt
        .split('TOOL OBSERVATIONS:\n')[1]
        ?.split('\n\nCONTEXT DOCUMENTS:')[0]
        ?.trim();
      if (obsSection && !obsSection.includes('No supplementary tool outputs')) {
        const toolLines = obsSection
          .split('\n')
          .filter(
            (l) =>
              l.includes('[calculate_expression]') ||
              l.includes('[list_knowledge_documents]') ||
              l.includes('[mcp_'),
          );
        if (toolLines.length > 0) {
          sections.push(`**Tool Results:**\n${toolLines.join('\n')}`);
        }
      }
    }

    if (userPrompt.includes('[Source 1')) {
      const sourceMatches = [...userPrompt.matchAll(/\[Source (\d+) \| ([^\]]+)\]:\n([^\n\r]+)/g)];
      if (sourceMatches.length > 0) {
        const points = sourceMatches.slice(0, 4).map((m) => {
          const num = m[1];
          const excerpt = (m[3] || '').trim().replace(/^#+\s*/, '').slice(0, 140);
          return `• ${excerpt} [${num}]`;
        });
        sections.push(`**Grounded Findings:**\n${points.join('\n\n')}`);
      }
    }

    if (sections.length > 0) {
      return `${sections.join('\n\n')}\n\nAll facts above are attributed to verified workspace tools and indexed documents.`;
    }

    if (userPrompt.includes('[No matching document chunks were retrieved')) {
      return 'Based on the provided documents, I do not have sufficient information in this knowledge base to answer your question.';
    }

    return `[Mock AI] Analysis of query: "${userPrompt.slice(0, 80)}"`;
  }

  async chatCompletion(
    messages: ChatMessage[],
    _options?: ChatCompletionOptions,
  ): Promise<ChatCompletionResult> {
    const systemPrompt = messages.find((m) => m.role === 'system')?.content ?? '';
    const lastMessage = messages[messages.length - 1];
    const userPrompt = lastMessage?.content ?? '';
    const content = this.synthesizeRagResponse(userPrompt, systemPrompt);

    return {
      content,
      usage: {
        promptTokens: Math.ceil(userPrompt.length / 4),
        completionTokens: Math.ceil(content.length / 4),
        totalTokens: Math.ceil((userPrompt.length + content.length) / 4),
      },
      finishReason: 'stop',
    };
  }

  async *streamChatCompletion(
    messages: ChatMessage[],
    options?: ChatCompletionOptions,
  ): AsyncIterable<string> {
    const systemPrompt = messages.find((m) => m.role === 'system')?.content ?? '';
    const lastMessage = messages[messages.length - 1];
    const userPrompt = lastMessage?.content ?? '';
    const content = this.synthesizeRagResponse(userPrompt, systemPrompt);

    const words = content.split(' ');
    for (let i = 0; i < words.length; i++) {
      const space = i < words.length - 1 ? ' ' : '';
      yield `${words[i]}${space}`;
    }

    if (options?.onUsage) {
      const promptChars = messages.reduce((sum, m) => sum + m.content.length, 0);
      const promptTokens = Math.max(1, Math.ceil(promptChars / 4));
      const completionTokens = Math.max(1, Math.ceil(content.length / 4));
      options.onUsage({
        promptTokens,
        completionTokens,
        totalTokens: promptTokens + completionTokens,
      });
    }
  }

  async structuredOutput<T>(
    _messages: ChatMessage[],
    schema: z.ZodSchema<T>,
    _options?: ChatCompletionOptions,
  ): Promise<T> {
    const emptyObject = {} as unknown;
    return schema.parse(emptyObject);
  }

  async embedQuery(_text: string): Promise<number[]> {
    return Array.from({ length: this.dimensions }, (_, i) => Math.sin(i * 0.1));
  }

  async embedDocuments(texts: string[]): Promise<number[][]> {
    return Promise.all(texts.map(() => this.embedQuery('')));
  }
}
