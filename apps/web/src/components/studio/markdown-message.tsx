'use client';

import * as React from 'react';
import { RagCitationDTO } from '@knowly/shared';
import { Alert } from 'oryn-ui/alert';
import { Button } from 'oryn-ui/button';
import { Card } from 'oryn-ui/card';
import { Separator } from 'oryn-ui/separator';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from 'oryn-ui/table';
import { Check, Copy } from 'lucide-react';

interface MarkdownMessageProps {
  content: string;
  citations?: RagCitationDTO[];
  activeCitation?: RagCitationDTO | null;
  onSelectCitation?: (citation: RagCitationDTO) => void;
}

export interface ParsedThinkingContent {
  thinkingText: string;
  answerText: string;
  isThinkingInProgress: boolean;
}

/**
 * Separates `<think>...</think>` reasoning blocks (including unclosed streaming tags)
 * from the clean user-facing answer content.
 */
export function splitThinkingAndContent(raw: string): ParsedThinkingContent {
  if (!raw) {
    return { thinkingText: '', answerText: '', isThinkingInProgress: false };
  }

  const thinkBlocks: string[] = [];
  let answer = raw.replace(/<think>([\s\S]*?)<\/think>/gi, (_full, inner: string) => {
    const cleaned = inner.trim();
    if (cleaned) thinkBlocks.push(cleaned);
    return '';
  });

  const openTagIdx = answer.search(/<think>/i);
  let isThinkingInProgress = false;
  if (openTagIdx >= 0) {
    const partial = answer.slice(openTagIdx).replace(/^<think>/i, '').trim();
    if (partial) thinkBlocks.push(partial);
    answer = answer.slice(0, openTagIdx);
    isThinkingInProgress = true;
  }

  return {
    thinkingText: thinkBlocks.join('\n\n'),
    answerText: answer.trim(),
    isThinkingInProgress,
  };
}

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = React.useState(false);

  const handleCopy = () => {
    void navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <Card className="my-2.5 rounded-lg border-zinc-800 bg-[#07080C] overflow-hidden shadow-none">
      <div className="flex items-center justify-between px-3 py-1.5 bg-zinc-900/80 border-b border-zinc-800 text-[11px] font-mono text-zinc-400">
        <span>{language || 'code'}</span>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={handleCopy}
          className="h-6 px-2 gap-1 text-[11px] text-zinc-400 hover:text-white"
        >
          {copied ? (
            <>
              <Check className="h-3 w-3 text-emerald-400" />
              <span className="text-emerald-400">Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3 w-3" />
              <span>Copy</span>
            </>
          )}
        </Button>
      </div>
      <pre className="p-3 overflow-x-auto text-xs font-mono text-zinc-200 leading-relaxed">
        <code>{code}</code>
      </pre>
    </Card>
  );
}

function renderInlineWithCitations(
  text: string,
  citations?: RagCitationDTO[],
  activeCitation?: RagCitationDTO | null,
  onSelectCitation?: (citation: RagCitationDTO) => void,
): React.ReactNode[] {
  const tokenRegex =
    /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*|\[[^\]]+\]\(https?:\/\/[^)]+\)|\[\d+(?:,\s*\d+)*\])/g;
  const parts = text.split(tokenRegex);

  return parts.map((part, idx) => {
    if (!part) return null;

    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {renderInlineWithCitations(part.slice(2, -2), citations, activeCitation, onSelectCitation)}
        </strong>
      );
    }

    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={idx} className="italic text-zinc-200">
          {part.slice(1, -1)}
        </em>
      );
    }

    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 mx-0.5 rounded bg-zinc-800/90 border border-zinc-700/70 font-mono text-[12px] text-amber-200"
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    const linkMatch = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
    if (linkMatch?.[1] && linkMatch?.[2]) {
      return (
        <a
          key={idx}
          href={linkMatch[2]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-sky-400 underline underline-offset-2 hover:text-sky-300"
        >
          {linkMatch[1]}
        </a>
      );
    }

    const citeMatch = part.match(/^\[([\d,\s]+)\]$/);
    if (citeMatch?.[1] && citations && citations.length > 0) {
      const ids = citeMatch[1].split(',').map((s) => parseInt(s.trim(), 10));
      return (
        <span key={idx} className="inline-flex items-center gap-1 mx-0.5 align-baseline">
          {ids.map((id) => {
            const citation = citations.find((c) => c.citationId === id);
            const isSelected = activeCitation?.citationId === id;
            return (
              <Button
                key={id}
                type="button"
                variant={isSelected ? 'default' : 'outline'}
                size="sm"
                onClick={() => citation && onSelectCitation?.(citation)}
                title={citation ? `Source: ${citation.documentTitle}` : `Citation [${id}]`}
                className={`h-auto px-1.5 py-0.5 rounded text-[11px] font-mono ${
                  isSelected
                    ? 'bg-white text-zinc-950 font-semibold shadow-xs'
                    : 'bg-zinc-800 text-zinc-300 border-zinc-700 hover:bg-zinc-700 hover:text-white'
                }`}
              >
                [{id}]
              </Button>
            );
          })}
        </span>
      );
    }

    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function renderMarkdownBlocks(
  markdown: string,
  citations?: RagCitationDTO[],
  activeCitation?: RagCitationDTO | null,
  onSelectCitation?: (citation: RagCitationDTO) => void,
): React.ReactNode[] {
  const lines = markdown.split('\n');
  const nodes: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith('```')) {
      const lang = trimmed.slice(3).trim();
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? '').trim().startsWith('```')) {
        codeLines.push(lines[i] ?? '');
        i += 1;
      }
      i += 1;
      nodes.push(<CodeBlock key={`code-${i}`} language={lang} code={codeLines.join('\n')} />);
      continue;
    }

    if (/^---+$/.test(trimmed)) {
      nodes.push(<Separator key={`hr-${i}`} className="my-3 bg-zinc-800" />);
      i += 1;
      continue;
    }

    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch?.[1] && headingMatch?.[2]) {
      const level = headingMatch[1].length;
      const cls =
        level === 1
          ? 'text-base font-semibold text-white mt-3 mb-1.5'
          : level === 2
            ? 'text-[15px] font-semibold text-white mt-2.5 mb-1'
            : 'text-sm font-semibold text-zinc-100 mt-2 mb-1';
      nodes.push(
        <div key={`h-${i}`} className={cls}>
          {renderInlineWithCitations(headingMatch[2], citations, activeCitation, onSelectCitation)}
        </div>,
      );
      i += 1;
      continue;
    }

    if (trimmed.startsWith('> ')) {
      const quoteLines: string[] = [];
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('> ')) {
        quoteLines.push((lines[i] ?? '').trim().slice(2));
        i += 1;
      }
      const alertMatch = quoteLines[0]?.match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]$/i);
      if (alertMatch?.[1]) {
        const kind = alertMatch[1].toUpperCase();
        const body = quoteLines.slice(1).join(' ');
        const alertVariant =
          kind === 'TIP'
            ? 'success'
            : kind === 'IMPORTANT'
              ? 'info'
              : kind === 'WARNING' || kind === 'CAUTION'
                ? 'warning'
                : 'default';
        nodes.push(
          <Alert
            key={`alert-${i}`}
            variant={alertVariant}
            size="sm"
            category={kind}
            className="my-2.5 rounded-xl text-sm"
          >
            <div className="leading-relaxed">
              {renderInlineWithCitations(body, citations, activeCitation, onSelectCitation)}
            </div>
          </Alert>,
        );
        continue;
      }
      nodes.push(
        <blockquote
          key={`q-${i}`}
          className="my-2 pl-3 border-l-2 border-zinc-600 text-sm text-zinc-300 italic space-y-1"
        >
          {renderInlineWithCitations(quoteLines.join(' '), citations, activeCitation, onSelectCitation)}
        </blockquote>,
      );
      continue;
    }

    if (trimmed.startsWith('|') && trimmed.endsWith('|') && (lines[i + 1] ?? '').includes('---')) {
      const parseRow = (row: string) =>
        row
          .trim()
          .slice(1, -1)
          .split('|')
          .map((cell) => cell.trim());

      const headers = parseRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length && (lines[i] ?? '').trim().startsWith('|')) {
        rows.push(parseRow(lines[i] ?? ''));
        i += 1;
      }

      nodes.push(
        <Table key={`tbl-${i}`} className="my-2.5 rounded-lg border-zinc-800 bg-zinc-950/40">
          <TableHeader className="bg-zinc-900/90 border-zinc-800">
            <TableRow className="border-zinc-800 hover:bg-transparent">
              {headers.map((h, hIdx) => (
                <TableHead
                  key={hIdx}
                  className="h-auto px-3 py-2 text-xs font-semibold normal-case tracking-normal text-zinc-200"
                >
                  {renderInlineWithCitations(h, citations, activeCitation, onSelectCitation)}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody className="divide-zinc-800/70">
            {rows.map((r, rIdx) => (
              <TableRow key={rIdx} className="border-zinc-800/70 hover:bg-zinc-900/40">
                {r.map((cell, cIdx) => (
                  <TableCell key={cIdx} className="px-3 py-2 text-xs align-top text-zinc-300">
                    {renderInlineWithCitations(cell, citations, activeCitation, onSelectCitation)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>,
      );
      continue;
    }

    if (/^(?:•|-|\*)\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^(?:•|-|\*)\s+/.test((lines[i] ?? '').trim())) {
        items.push((lines[i] ?? '').trim().replace(/^(?:•|-|\*)\s+/, ''));
        i += 1;
      }
      nodes.push(
        <ul key={`ul-${i}`} className="my-2 space-y-1.5 pl-4 list-disc marker:text-zinc-500">
          {items.map((item, itemIdx) => (
            <li key={itemIdx} className="text-sm text-zinc-200 leading-relaxed">
              {renderInlineWithCitations(item, citations, activeCitation, onSelectCitation)}
            </li>
          ))}
        </ul>,
      );
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test((lines[i] ?? '').trim())) {
        items.push((lines[i] ?? '').trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      nodes.push(
        <ol key={`ol-${i}`} className="my-2 space-y-1.5 pl-5 list-decimal marker:text-zinc-400">
          {items.map((item, itemIdx) => (
            <li key={itemIdx} className="text-sm text-zinc-200 leading-relaxed">
              {renderInlineWithCitations(item, citations, activeCitation, onSelectCitation)}
            </li>
          ))}
        </ol>,
      );
      continue;
    }

    const paraLines: string[] = [];
    while (
      i < lines.length &&
      (lines[i] ?? '').trim() !== '' &&
      !/^(#{1,3}\s+|```|---\s*$|>\s+|(?:•|-|\*)\s+|\d+\.\s+|\|)/.test((lines[i] ?? '').trim())
    ) {
      paraLines.push(lines[i] ?? '');
      i += 1;
    }

    nodes.push(
      <p key={`p-${i}`} className="text-sm text-zinc-200 leading-relaxed">
        {renderInlineWithCitations(paraLines.join('\n'), citations, activeCitation, onSelectCitation)}
      </p>,
    );
  }

  return nodes;
}

/**
 * Clean Markdown renderer supporting headings, lists, tables, fenced code blocks,
 * bold/italic/inline-code, links, and interactive inline RAG citation pills.
 */
export function MarkdownMessage({
  content,
  citations,
  activeCitation,
  onSelectCitation,
}: MarkdownMessageProps) {
  return (
    <div className="space-y-2 break-words">
      {renderMarkdownBlocks(content, citations, activeCitation, onSelectCitation)}
    </div>
  );
}

