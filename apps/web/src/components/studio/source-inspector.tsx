'use client';

import * as React from 'react';
import { DocumentChunkDTO, RagCitationDTO } from '@knowly/shared';
import { Badge } from 'oryn-ui/badge';
import { Button } from 'oryn-ui/button';
import { Card } from 'oryn-ui/card';
import { EmptyState } from 'oryn-ui/empty-state';
import { ScrollArea } from 'oryn-ui/scroll-area';
import { Spinner } from 'oryn-ui/spinner';
import { BookOpen, Check, Copy, FileText, X } from 'lucide-react';

interface SourceInspectorProps {
  activeCitation: RagCitationDTO | null;
  selectedDocId: string | null;
  selectedDocChunks: DocumentChunkDTO[];
  isLoadingChunks: boolean;
  onClearDoc: () => void;
  onCollapse: () => void;
}

/**
 * Right collapsible panel inspecting either a clicked RAG citation excerpt
 * or all indexed chunks of a selected document.
 */
export function SourceInspector({
  activeCitation,
  selectedDocId,
  selectedDocChunks,
  isLoadingChunks,
  onClearDoc,
  onCollapse,
}: SourceInspectorProps) {
  const [copiedText, setCopiedText] = React.useState<string | null>(null);

  const handleCopy = (text: string) => {
    void navigator.clipboard.writeText(text);
    setCopiedText(text);
    setTimeout(() => setCopiedText(null), 2000);
  };

  return (
    <aside className="w-full sm:w-80 lg:w-96 shrink-0 border-l border-white/[0.05] bg-[#0C0E14] flex flex-col overflow-hidden">
      <div className="h-14 px-4 border-b border-white/[0.05] flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-emerald-400" />
          <span className="text-xs font-semibold text-white tracking-tight">Source Inspector</span>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={onCollapse}
          className="h-8 w-8 text-zinc-400 hover:text-white hover:bg-white/[0.06]"
          title="Close inspector"
          aria-label="Close source inspector"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      <ScrollArea className="flex-1 min-h-0" scrollbarVariant="subtle" scrollbarSize="sm">
        <div className="p-4 space-y-4">
          {activeCitation ? (
            <div className="space-y-3.5">
              <div className="flex items-center justify-between">
                <Badge
                  variant="secondary"
                  size="sm"
                  className="px-2.5 py-1 rounded-md bg-white/[0.08] text-zinc-200 text-xs font-mono font-medium"
                >
                  Citation [{activeCitation.citationId}]
                </Badge>
                <span className="text-emerald-400 font-mono text-[11px]">
                  {Math.round(activeCitation.relevanceScore * 100)}% Match
                </span>
              </div>

              <Card className="p-3.5 rounded-xl border-white/[0.06] bg-[#141722] space-y-1.5 shadow-none">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-zinc-400 shrink-0" />
                  <div
                    className="text-xs font-medium text-white truncate"
                    title={activeCitation.documentTitle}
                  >
                    {activeCitation.documentTitle}
                  </div>
                </div>
                {activeCitation.pageNumber && (
                  <div className="text-[11px] text-zinc-400 font-mono">
                    Page {activeCitation.pageNumber}
                  </div>
                )}
              </Card>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] text-zinc-400">
                  <span className="font-semibold uppercase tracking-wider text-zinc-500">
                    Ground Truth Excerpt
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => handleCopy(activeCitation.contentExcerpt)}
                    className="h-7 gap-1.5 px-2 rounded-md hover:bg-white/[0.06] text-zinc-400 hover:text-white"
                  >
                    {copiedText === activeCitation.contentExcerpt ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-400" />
                        <span className="text-emerald-400 text-[11px]">Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span className="text-[11px]">Copy</span>
                      </>
                    )}
                  </Button>
                </div>

                <div className="p-3.5 rounded-xl bg-[#080A0E] font-mono text-xs text-zinc-300 leading-relaxed whitespace-pre-wrap selection:bg-zinc-700">
                  {activeCitation.contentExcerpt}
                </div>
              </div>
            </div>
          ) : selectedDocId ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white">
                  Document Chunks ({selectedDocChunks.length})
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={onClearDoc}
                  className="h-7 px-2 text-xs text-zinc-400 hover:text-white"
                >
                  Clear
                </Button>
              </div>

              {isLoadingChunks ? (
                <div className="py-8 text-center text-xs text-zinc-500 space-y-2">
                  <Spinner size="sm" className="mx-auto text-zinc-400" label="Retrieving chunks" />
                  <div>Retrieving chunks from vector store...</div>
                </div>
              ) : selectedDocChunks.length === 0 ? (
                <EmptyState
                  icon={FileText}
                  title="No chunks indexed"
                  description="No chunks indexed for this document yet."
                  className="p-6"
                />
              ) : (
                selectedDocChunks.map((chunk, idx) => (
                  <Card
                    key={chunk.id}
                    className="p-3.5 rounded-xl border-white/[0.06] bg-[#141722] space-y-2 shadow-none"
                  >
                    <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
                      <span>Chunk #{idx + 1}</span>
                      <span>{chunk.metadata?.tokenCount || 0} tokens</span>
                    </div>
                    <div className="p-2.5 rounded-lg bg-[#080A0E] font-mono text-xs text-zinc-300 leading-relaxed max-h-44 overflow-y-auto">
                      {chunk.content}
                    </div>
                  </Card>
                ))
              )}
            </div>
          ) : (
            <EmptyState
              icon={BookOpen}
              title="No Source Selected"
              description="Click any citation pill like [1] in the AI response or select a document to inspect its verified vector excerpts."
              className="py-12 px-4"
            />
          )}
        </div>
      </ScrollArea>
    </aside>
  );
}

