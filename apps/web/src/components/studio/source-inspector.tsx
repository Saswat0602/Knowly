'use client';

import * as React from 'react';
import { DocumentChunkDTO, RagCitationDTO } from '@knowly/shared';
import { BookOpen, Check, Copy, FileText, RefreshCw, X } from 'lucide-react';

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
    <aside className="w-80 lg:w-96 shrink-0 border-l border-white/[0.06] bg-[#0B0C11] flex flex-col overflow-hidden">
      <div className="p-3 border-b border-white/[0.06] flex items-center justify-between">
        <div className="flex items-center gap-2">
          <BookOpen className="h-4 w-4 text-zinc-400" />
          <span className="text-xs font-semibold text-white tracking-tight">Source Inspector</span>
        </div>
        <button
          type="button"
          onClick={onCollapse}
          className="text-zinc-500 hover:text-zinc-300 transition-colors p-1 rounded cursor-pointer"
          title="Collapse inspector"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {activeCitation ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="px-2 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-mono font-medium">
                Citation [{activeCitation.citationId}]
              </span>
              <span className="text-zinc-400 font-mono text-[11px]">
                {Math.round(activeCitation.relevanceScore * 100)}% Match
              </span>
            </div>

            <div className="p-3 rounded-lg bg-zinc-900 border border-zinc-800 space-y-2">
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
                  Page: {activeCitation.pageNumber}
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-zinc-400">
                <span className="font-semibold uppercase tracking-wider text-zinc-500">
                  Verbatim Ground Truth Excerpt
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(activeCitation.contentExcerpt)}
                  className="flex items-center gap-1 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                >
                  {copiedText === activeCitation.contentExcerpt ? (
                    <>
                      <Check className="h-3 w-3 text-emerald-400" />
                      <span className="text-emerald-400 text-[10px]">Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3 w-3" />
                      <span className="text-[10px]">Copy</span>
                    </>
                  )}
                </button>
              </div>

              <div className="p-3 rounded-lg bg-zinc-950 border border-zinc-800/80 font-mono text-xs text-zinc-300 leading-relaxed whitespace-pre-wrap selection:bg-zinc-700">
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
              <button
                type="button"
                onClick={onClearDoc}
                className="text-[11px] text-zinc-500 hover:text-zinc-300 cursor-pointer"
              >
                Clear
              </button>
            </div>

            {isLoadingChunks ? (
              <div className="py-8 text-center text-xs text-zinc-500 space-y-2">
                <RefreshCw className="h-4 w-4 animate-spin mx-auto text-zinc-400" />
                <div>Retrieving chunks from vector store...</div>
              </div>
            ) : selectedDocChunks.length === 0 ? (
              <div className="p-4 text-center text-xs text-zinc-500">
                No chunks indexed for this document yet.
              </div>
            ) : (
              selectedDocChunks.map((chunk, idx) => (
                <div
                  key={chunk.id}
                  className="p-3 rounded-lg bg-zinc-900/60 border border-zinc-800 space-y-2"
                >
                  <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
                    <span>Chunk #{idx + 1}</span>
                    <span>{chunk.metadata?.tokenCount || 0} tokens</span>
                  </div>
                  <div className="p-2 rounded bg-zinc-950 font-mono text-xs text-zinc-300 leading-relaxed max-h-40 overflow-y-auto">
                    {chunk.content}
                  </div>
                </div>
              ))
            )}
          </div>
        ) : (
          <div className="py-12 px-4 text-center space-y-3 text-zinc-500">
            <div className="h-10 w-10 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center mx-auto text-zinc-600">
              <BookOpen className="h-5 w-5" />
            </div>
            <div>
              <h4 className="text-xs font-semibold text-zinc-300">No Source Selected</h4>
              <p className="text-[11px] text-zinc-500 mt-1 leading-relaxed">
                Click any citation pill like{' '}
                <span className="text-zinc-200 font-mono font-semibold">[1]</span> in the AI
                response or select a document in the left sidebar to inspect its verified vector
                excerpts.
              </p>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}

