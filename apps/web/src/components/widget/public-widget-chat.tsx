'use client';

import * as React from 'react';
import type { PublicWidgetInfoDTO, RagCitationDTO } from '@knowly/shared';
import { Badge } from 'oryn-ui/badge';
import { Button } from 'oryn-ui/button';
import { Card } from 'oryn-ui/card';
import { EmptyState } from 'oryn-ui/empty-state';
import { Input } from 'oryn-ui/input';
import { BookOpen, Send, Sparkles } from 'lucide-react';
import { streamWidgetQuery } from '@/services/rag.service';
import { KnowlyLogo } from '../studio/knowly-logo';
import { MarkdownMessage } from '../studio/markdown-message';

interface WidgetMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: RagCitationDTO[];
  isStreaming?: boolean;
}

interface PublicWidgetChatProps {
  shareToken: string;
  info: PublicWidgetInfoDTO;
}

/**
 * Minimal standalone embeddable chat interface scoped to a shared Knowledge Base.
 */
export function PublicWidgetChat({ shareToken, info }: PublicWidgetChatProps) {
  const [messages, setMessages] = React.useState<WidgetMessage[]>([]);
  const [input, setInput] = React.useState('');
  const [isStreaming, setIsStreaming] = React.useState(false);
  const [activeCitation, setActiveCitation] = React.useState<RagCitationDTO | null>(null);
  const bottomRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;

    const history = messages.slice(-6).map((m) => ({ role: m.role, content: m.content }));
    const userMsg: WidgetMessage = { id: `u-${Date.now()}`, role: 'user', content: trimmed };
    const assistantId = `a-${Date.now()}`;
    const assistantMsg: WidgetMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      isStreaming: true,
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setInput('');
    setIsStreaming(true);

    await streamWidgetQuery(
      shareToken,
      { query: trimmed, history },
      {
        onToken: (token) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + token } : m)),
          );
        },
        onCitations: (citations) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, citations } : m)),
          );
        },
        onDone: () => {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, isStreaming: false } : m)),
          );
          setIsStreaming(false);
        },
        onError: (errMsg) => {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? { ...m, content: `Error: ${errMsg}`, isStreaming: false }
                : m,
            ),
          );
          setIsStreaming(false);
        },
      },
    );
  };

  return (
    <div className="flex flex-col h-screen w-full bg-[#090A0F] text-zinc-100">
      <header className="px-4 py-3 border-b border-white/[0.06] bg-[#0B0C11] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <KnowlyLogo className="h-6 w-6 shrink-0" />
          <div className="min-w-0">
            <h1 className="text-sm font-semibold text-white truncate">{info.name}</h1>
            <p className="text-[11px] text-zinc-400 truncate">
              {info.description || `${info.documentCount} indexed document(s)`}
            </p>
          </div>
        </div>
        <Badge
          variant="success"
          size="sm"
          className="text-[10px] font-mono px-2 py-0.5 bg-emerald-500/10 text-emerald-400 border-emerald-500/20 shrink-0"
        >
          Knowly AI
        </Badge>
      </header>

      <div className="flex-1 overflow-y-auto px-4 py-5 space-y-4">
        {messages.length === 0 ? (
          <EmptyState
            icon={Sparkles}
            title={`Ask ${info.name}`}
            description={`Answers are grounded strictly in ${info.documentCount} indexed document(s) with inline citations.`}
            className="h-full max-w-md mx-auto py-12"
          />
        ) : (
          messages.map((msg) => (
            <div
              key={msg.id}
              className={`max-w-3xl mx-auto ${msg.role === 'user' ? 'flex justify-end' : ''}`}
            >
              {msg.role === 'user' ? (
                <div className="px-3.5 py-2 rounded-2xl bg-white/[0.09] text-xs sm:text-sm text-white max-w-[85%]">
                  {msg.content}
                </div>
              ) : (
                <div className="space-y-2 text-xs sm:text-sm text-zinc-200">
                  {msg.content ? (
                    <MarkdownMessage
                      content={msg.content}
                      citations={msg.citations}
                      activeCitation={activeCitation}
                      onSelectCitation={setActiveCitation}
                    />
                  ) : (
                    <span className="text-xs text-zinc-500 animate-pulse">Searching knowledge base...</span>
                  )}
                </div>
              )}
            </div>
          ))
        )}
        <div ref={bottomRef} />
      </div>

      {activeCitation && (
        <Card className="mx-4 mb-2 p-2.5 rounded-xl bg-[#11131B] border-white/[0.08] text-xs flex items-start justify-between gap-3 shadow-none">
          <div className="space-y-1 min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-emerald-400">
              <BookOpen className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">
                [{activeCitation.citationId}] {activeCitation.documentTitle}
                {activeCitation.pageNumber ? ` · p.${activeCitation.pageNumber}` : ''}
              </span>
            </div>
            <p className="text-[11px] text-zinc-400 line-clamp-2">
              {activeCitation.contentExcerpt}
            </p>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setActiveCitation(null)}
            className="h-6 px-2 text-[11px] text-zinc-500 hover:text-white shrink-0"
          >
            Close
          </Button>
        </Card>
      )}

      <form
        onSubmit={handleSubmit}
        className="p-3 border-t border-white/[0.06] bg-[#0B0C11] shrink-0"
      >
        <div className="max-w-3xl mx-auto flex items-center gap-2">
          <Input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`Ask about ${info.name}...`}
            disabled={isStreaming}
            className="flex-1 h-9 bg-[#12151E] border-zinc-800 text-xs sm:text-sm"
          />
          <Button
            type="submit"
            variant="default"
            size="sm"
            disabled={isStreaming || !input.trim()}
            className="h-9 px-3"
          >
            <Send className="h-3.5 w-3.5" />
          </Button>
        </div>
      </form>
    </div>
  );
}

