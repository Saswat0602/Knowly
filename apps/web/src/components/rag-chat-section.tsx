'use client';

import * as React from 'react';
import {
  KnowledgeBaseDTO,
  RagCitationDTO,
  RagQueryRequestDTO,
} from '@knowly/shared';
import { streamRag } from '@/lib/api-client';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Button,
  Badge,
} from '@knowly/ui';
import {
  Sparkles,
  Send,
  BookOpen,
  CheckCircle2,
  AlertCircle,
  Clock,
  Layers,
  X,
  Bot,
  User,
  ChevronRight,
  Database,
  ExternalLink,
} from 'lucide-react';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: RagCitationDTO[];
  latencyMs?: number;
  isStreaming?: boolean;
}

interface RagChatSectionProps {
  knowledgeBases: KnowledgeBaseDTO[];
  initialKbId?: string;
}

const QUICK_PROMPTS = [
  'What database and vector store does Knowly use?',
  'Explain the document ingestion and chunking pipeline',
  'How does the background worker coordinate Redis and BullMQ?',
  'What file formats can be uploaded and extracted?',
];

export function RagChatSection({
  knowledgeBases,
  initialKbId,
}: RagChatSectionProps) {
  const [selectedKbId, setSelectedKbId] = React.useState<string>(
    initialKbId || knowledgeBases[0]?.id || '',
  );
  const [messages, setMessages] = React.useState<ChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      content:
        'Ask any question against your knowledge base. Responses are strictly grounded in your indexed documents and cite exact source evidence.',
    },
  ]);
  const [query, setQuery] = React.useState('');
  const [isGenerating, setIsGenerating] = React.useState(false);
  const [topK, setTopK] = React.useState(5);
  const [selectedCitation, setSelectedCitation] =
    React.useState<RagCitationDTO | null>(null);

  const messagesEndRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const activeKb = knowledgeBases.find((kb) => kb.id === selectedKbId);

  const handleSend = async (userQuestion?: string) => {
    const questionText = (userQuestion ?? query).trim();
    if (!questionText || !selectedKbId || isGenerating) return;

    const userMessageId = `user-${Date.now()}`;
    const assistantMessageId = `asst-${Date.now()}`;

    // Append user message and placeholder assistant message
    setMessages((prev) => [
      ...prev,
      {
        id: userMessageId,
        role: 'user',
        content: questionText,
      },
      {
        id: assistantMessageId,
        role: 'assistant',
        content: '',
        isStreaming: true,
      },
    ]);

    setQuery('');
    setIsGenerating(true);

    const req: RagQueryRequestDTO = {
      knowledgeBaseId: selectedKbId,
      query: questionText,
      topK,
      stream: true,
    };

    let accumulatedContent = '';
    let accumulatedCitations: RagCitationDTO[] = [];

    await streamRag(req, {
      onToken: (token: string) => {
        accumulatedContent += token;
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantMessageId
              ? { ...msg, content: accumulatedContent }
              : msg,
          ),
        );
      },
      onCitations: (citations: RagCitationDTO[]) => {
        accumulatedCitations = citations;
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantMessageId
              ? { ...msg, citations: accumulatedCitations }
              : msg,
          ),
        );
        // Default highlight the first citation if none selected yet
        if (citations.length > 0) {
          setSelectedCitation(citations[0] ?? null);
        }
      },
      onDone: (latencyMs: number) => {
        setIsGenerating(false);
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantMessageId
              ? {
                  ...msg,
                  content: accumulatedContent,
                  citations: accumulatedCitations,
                  latencyMs,
                  isStreaming: false,
                }
              : msg,
          ),
        );
      },
      onError: (err: string) => {
        setIsGenerating(false);
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === assistantMessageId
              ? {
                  ...msg,
                  content: `⚠️ Error during query generation: ${err}`,
                  isStreaming: false,
                }
              : msg,
          ),
        );
      },
    });
  };

  /**
   * Parses markdown text and renders inline [1], [2] citation badges as interactive buttons.
   */
  const renderMessageContent = (
    text: string,
    citations?: RagCitationDTO[],
  ) => {
    if (!citations || citations.length === 0) {
      return <p className="whitespace-pre-wrap leading-relaxed">{text}</p>;
    }

    // Split text by bracketed numbers like [1], [2]
    const parts = text.split(/(\[\d+\])/g);

    return (
      <div className="whitespace-pre-wrap leading-relaxed">
        {parts.map((part, i) => {
          const match = part.match(/^\[(\d+)\]$/);
          if (match) {
            const citeId = parseInt(match[1] ?? '0', 10);
            const foundCitation = citations.find((c) => c.citationId === citeId);

            return (
              <button
                key={i}
                type="button"
                onClick={() => foundCitation && setSelectedCitation(foundCitation)}
                className="inline-flex items-center justify-center px-1.5 py-0.5 mx-0.5 text-xs font-mono font-semibold text-blue-400 bg-blue-950/60 hover:bg-blue-900/80 hover:text-white border border-blue-800/60 rounded transition-all cursor-pointer align-baseline"
                title={
                  foundCitation
                    ? `Source: ${foundCitation.documentTitle}${
                        foundCitation.pageNumber
                          ? ` (Page ${foundCitation.pageNumber})`
                          : ''
                      }`
                    : `Citation [${citeId}]`
                }
              >
                [{citeId}]
              </button>
            );
          }
          return <span key={i}>{part}</span>;
        })}
      </div>
    );
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      {/* Left 2 Cols: Main Search & Conversational Interface */}
      <Card className="lg:col-span-2 flex flex-col h-[740px] overflow-hidden border-zinc-800/80 bg-zinc-900/60 backdrop-blur-md">
        {/* Workspace Controls Header */}
        <div className="border-b border-zinc-800/80 bg-zinc-950/40 p-4 px-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-zinc-800 text-zinc-300">
              <Database className="h-4 w-4" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-white">Active Knowledge Base:</span>
                <select
                  value={selectedKbId}
                  onChange={(e) => setSelectedKbId(e.target.value)}
                  className="bg-zinc-900 border border-zinc-700/80 rounded-md px-2.5 py-1 text-xs text-zinc-100 font-medium focus:outline-none focus:border-blue-500 cursor-pointer"
                >
                  {knowledgeBases.map((kb) => (
                    <option key={kb.id} value={kb.id}>
                      {kb.name} ({kb.documentCount} docs)
                    </option>
                  ))}
                </select>
              </div>
              <p className="text-[11px] text-zinc-400 mt-0.5 font-mono">
                {activeKb ? `${activeKb.documentCount} indexed document(s)` : 'No KB selected'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 text-xs text-zinc-400">
            <div className="flex items-center gap-1.5">
              <label className="text-[11px] font-mono">Chunks:</label>
              <select
                value={topK}
                onChange={(e) => setTopK(Number(e.target.value))}
                className="bg-zinc-900 border border-zinc-700/80 rounded-md px-2 py-0.5 text-xs text-zinc-200 focus:outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value={3}>Top 3</option>
                <option value={5}>Top 5</option>
                <option value={8}>Top 8</option>
              </select>
            </div>
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
            <span className="text-[11px] font-mono text-emerald-400">ChromaDB Online</span>
          </div>
        </div>

        {/* Messages Stream Feed */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {messages.map((msg) => (
            <div
              key={msg.id}
              className={`flex gap-3.5 ${
                msg.role === 'user' ? 'justify-end' : 'justify-start'
              }`}
            >
              {msg.role === 'assistant' && (
                <div className="p-2 h-8 w-8 rounded-lg bg-zinc-800 border border-zinc-700/60 text-zinc-300 shrink-0 flex items-center justify-center">
                  <Bot className="h-4 w-4 text-blue-400" />
                </div>
              )}

              <div
                className={`max-w-[85%] rounded-2xl p-4 text-sm ${
                  msg.role === 'user'
                    ? 'bg-blue-600 text-white rounded-tr-none shadow-sm'
                    : 'bg-zinc-950/70 border border-zinc-800/80 text-zinc-200 rounded-tl-none space-y-3'
                }`}
              >
                {/* Message Body */}
                {msg.role === 'user' ? (
                  <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                ) : (
                  <div>
                    {msg.content === '' && msg.isStreaming ? (
                      <div className="flex items-center gap-2 text-zinc-400 text-xs py-1">
                        <Sparkles className="h-4 w-4 animate-spin text-blue-400" />
                        <span>Searching ChromaDB & synthesizing answer...</span>
                      </div>
                    ) : (
                      renderMessageContent(msg.content, msg.citations)
                    )}
                  </div>
                )}

                {/* Sources & Citations Bar */}
                {msg.role === 'assistant' && msg.citations && msg.citations.length > 0 && (
                  <div className="pt-3 mt-2 border-t border-zinc-800/80 space-y-2">
                    <p className="text-[11px] font-semibold text-zinc-400 flex items-center gap-1.5 uppercase font-mono tracking-wider">
                      <BookOpen className="h-3.5 w-3.5 text-blue-400" />
                      Sources Cited ({msg.citations.length}):
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {msg.citations.map((c) => (
                        <button
                          key={c.citationId}
                          type="button"
                          onClick={() => setSelectedCitation(c)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs bg-zinc-900 border border-zinc-800 hover:border-blue-500/60 hover:bg-blue-950/30 text-zinc-300 transition-colors cursor-pointer"
                        >
                          <span className="font-mono font-semibold text-blue-400">[{c.citationId}]</span>
                          <span className="truncate max-w-[150px]">{c.documentTitle}</span>
                          {c.pageNumber && (
                            <span className="text-[10px] text-zinc-500 font-mono">p.{c.pageNumber}</span>
                          )}
                          <span className="text-[10px] text-emerald-400 font-mono">
                            {Math.round(c.relevanceScore * 100)}%
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Latency & Metadata */}
                {msg.latencyMs !== undefined && (
                  <div className="flex items-center gap-1.5 text-[10px] text-zinc-500 font-mono pt-1">
                    <Clock className="h-3 w-3" />
                    <span>Response synthesized in {msg.latencyMs}ms</span>
                  </div>
                )}
              </div>

              {msg.role === 'user' && (
                <div className="p-2 h-8 w-8 rounded-lg bg-zinc-800 text-zinc-300 shrink-0 flex items-center justify-center">
                  <User className="h-4 w-4" />
                </div>
              )}
            </div>
          ))}
          <div ref={messagesEndRef} />
        </div>

        {/* Input & Quick Prompts Footer */}
        <div className="p-4 border-t border-zinc-800/80 bg-zinc-950/60 space-y-3">
          {/* Quick Prompts */}
          <div className="flex items-center gap-2 overflow-x-auto pb-1 text-xs">
            <span className="text-zinc-500 text-[11px] font-mono shrink-0">Suggestions:</span>
            {QUICK_PROMPTS.map((prompt, i) => (
              <button
                key={i}
                type="button"
                onClick={() => handleSend(prompt)}
                disabled={isGenerating}
                className="whitespace-nowrap px-2.5 py-1 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300 hover:text-white hover:border-zinc-700 transition-colors shrink-0 disabled:opacity-50 cursor-pointer text-xs"
              >
                {prompt}
              </button>
            ))}
          </div>

          {/* Input Box */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                activeKb
                  ? `Ask a question about "${activeKb.name}"...`
                  : 'Select a knowledge base to search...'
              }
              disabled={isGenerating || !selectedKbId}
              className="flex-1 bg-zinc-900/90 border border-zinc-800 rounded-xl px-4 py-2.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition-all disabled:opacity-50"
            />
            <Button
              type="submit"
              variant="primary"
              disabled={!query.trim() || isGenerating || !selectedKbId}
              isLoading={isGenerating}
            >
              <Send className="h-4 w-4 mr-1.5" /> Ask
            </Button>
          </form>
        </div>
      </Card>

      {/* Right 1 Col: Verified Source Citation Inspector */}
      <Card className="h-[740px] overflow-hidden flex flex-col border-zinc-800/80 bg-zinc-900/60 backdrop-blur-md">
        <div className="border-b border-zinc-800/80 bg-zinc-950/40 p-4 px-5 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-blue-400" />
            <h3 className="text-sm font-semibold text-white">Source Inspector</h3>
          </div>
          {selectedCitation && (
            <button
              type="button"
              onClick={() => setSelectedCitation(null)}
              className="p-1 rounded text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {!selectedCitation ? (
            <div className="py-24 text-center space-y-3">
              <Layers className="h-10 w-10 text-zinc-700 mx-auto" />
              <p className="text-sm font-medium text-zinc-300">No Citation Selected</p>
              <p className="text-xs text-zinc-500 max-w-xs mx-auto leading-relaxed">
                Click any citation badge like{' '}
                <span className="text-blue-400 font-mono font-semibold">[1]</span> in the answer to inspect its verified excerpt and relevance score.
              </p>
            </div>
          ) : (
            <div className="space-y-4 animate-in fade-in duration-150">
              {/* Document Header Card */}
              <div className="p-4 rounded-xl bg-zinc-950/80 border border-zinc-800 space-y-2">
                <div className="flex items-center justify-between">
                  <Badge variant="default" className="text-xs font-semibold">
                    Citation [{selectedCitation.citationId}]
                  </Badge>
                  <span className="text-xs font-semibold text-emerald-400 font-mono">
                    {Math.round(selectedCitation.relevanceScore * 100)}% Match
                  </span>
                </div>
                <h4 className="text-sm font-semibold text-white leading-snug">
                  {selectedCitation.documentTitle}
                </h4>
                <div className="flex items-center gap-2 text-[11px] text-zinc-400 font-mono">
                  {selectedCitation.pageNumber && (
                    <span>Page {selectedCitation.pageNumber}</span>
                  )}
                  <span>•</span>
                  <span>Doc ID: {selectedCitation.documentId.slice(0, 8)}...</span>
                </div>
              </div>

              {/* Verbatim Excerpt */}
              <div className="space-y-1.5">
                <label className="text-[11px] font-semibold text-zinc-400 uppercase tracking-wider font-mono">
                  Verified Chunk Excerpt
                </label>
                <div className="p-4 rounded-xl bg-zinc-950 border border-zinc-800/80 text-xs text-zinc-300 font-mono leading-relaxed whitespace-pre-wrap max-h-80 overflow-y-auto">
                  {selectedCitation.contentExcerpt}
                </div>
              </div>

              {/* Retrieval Proof Banner */}
              <div className="p-3.5 rounded-lg bg-blue-950/30 border border-blue-900/40 text-xs text-blue-300 space-y-1">
                <p className="font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="h-3.5 w-3.5 text-blue-400" /> Grounded Evidence
                </p>
                <p className="text-[11px] text-zinc-400 leading-normal">
                  Retrieved via cosine similarity search from collection <code className="text-blue-300">kb_{selectedKbId.slice(0, 8)}</code>.
                </p>
              </div>
            </div>
          )}
        </div>
      </Card>
    </div>
  );
}
