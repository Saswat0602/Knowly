import * as net from 'node:net';
import { wrapUntrustedToolData } from '../rag/citation-verifier.js';

export interface WebSearchResultItem {
  url: string;
  title: string;
  snippet: string;
  score?: number;
  safeContent: string;
}

export interface WebSearchResponse {
  configured: boolean;
  query: string;
  results: WebSearchResultItem[];
  notice?: string;
}

export interface WebSearchOptions {
  apiKey?: string;
  maxResults?: number;
  searchDepth?: 'basic' | 'advanced';
  includeDomains?: string[];
  fetchFn?: typeof fetch;
  timeoutMs?: number;
}

const BLOCKED_HOSTS = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata.goog',
  'instance-data',
]);

function isPrivateIpv4(ip: string): boolean {
  const parts = ip.split('.').map(Number);
  if (parts.length !== 4 || parts.some((p) => Number.isNaN(p) || p < 0 || p > 255)) return true;
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b !== undefined && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b !== undefined && b >= 64 && b <= 127) return true;
  if (a !== undefined && a >= 224) return true;
  return false;
}

/**
 * Validates that a web result URL targets a public HTTP(S) host and not localhost,
 * internal suffixes, cloud metadata, or private IPv4/IPv6 ranges.
 */
export function isSafePublicHttpUrl(rawUrl: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
  const host = parsed.hostname.replace(/^\[|\]$/g, '').split('%')[0]?.toLowerCase() ?? '';
  if (!host || BLOCKED_HOSTS.has(host)) return false;
  if (host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    return false;
  }

  if (net.isIPv4(host)) {
    return !isPrivateIpv4(host);
  }
  if (net.isIPv6(host)) {
    if (host === '::' || host === '::1' || host.startsWith('fc') || host.startsWith('fd') || host.startsWith('fe80')) {
      return false;
    }
    if (host.startsWith('::ffff:')) {
      const mapped = host.slice('::ffff:'.length);
      if (net.isIPv4(mapped)) return !isPrivateIpv4(mapped);
    }
  }

  return true;
}

function cleanSnippet(raw: string, maxLen = 800): string {
  return raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

/**
 * Live web search client backed by Tavily Search API with SSRF result URL filtering
 * and <untrusted_tool_data> prompt-injection isolation. Returns an explicit unavailable
 * notice when TAVILY_API_KEY is unconfigured (never fabricates fallback results).
 */
export class TavilyWebSearchClient {
  async search(query: string, options: WebSearchOptions = {}): Promise<WebSearchResponse> {
    const trimmedQuery = query.trim();
    const apiKey = (options.apiKey ?? process.env.TAVILY_API_KEY ?? '').trim();

    if (!apiKey || apiKey.includes('placeholder')) {
      return {
        configured: false,
        query: trimmedQuery,
        results: [],
        notice: 'Live web search skipped (TAVILY_API_KEY is not configured).',
      };
    }

    const fetchImpl = options.fetchFn ?? fetch;
    const maxResults = Math.min(Math.max(options.maxResults ?? 5, 1), 10);
    const timeoutMs = options.timeoutMs ?? 15_000;

    const response = await fetchImpl('https://api.tavily.com/search', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        api_key: apiKey,
        query: trimmedQuery,
        search_depth: options.searchDepth ?? 'basic',
        max_results: maxResults,
        include_answer: false,
        include_raw_content: false,
        ...(options.includeDomains && options.includeDomains.length > 0
          ? { include_domains: options.includeDomains }
          : {}),
      }),
      signal: AbortSignal.timeout(timeoutMs),
    });

    if (!response.ok) {
      throw new Error(`Tavily web search returned HTTP ${response.status}`);
    }

    const data = (await response.json()) as {
      results?: Array<{ url?: string; title?: string; content?: string; score?: number }>;
    };

    const results: WebSearchResultItem[] = [];
    for (const item of data.results ?? []) {
      const rawUrl = typeof item.url === 'string' ? item.url.trim() : '';
      if (!rawUrl || !isSafePublicHttpUrl(rawUrl)) continue;

      const title = cleanSnippet(typeof item.title === 'string' ? item.title : rawUrl, 160);
      const snippet = cleanSnippet(typeof item.content === 'string' ? item.content : '', 850);
      if (!snippet) continue;

      results.push({
        url: rawUrl,
        title: title || rawUrl,
        snippet,
        score: typeof item.score === 'number' ? item.score : undefined,
        safeContent: wrapUntrustedToolData(`web:${rawUrl}`, `${title}\n${snippet}`),
      });
    }

    return {
      configured: true,
      query: trimmedQuery,
      results,
    };
  }
}

