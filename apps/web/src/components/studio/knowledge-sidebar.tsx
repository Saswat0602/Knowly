'use client';

import * as React from 'react';
import { DocumentDTO, DocumentStatus, KnowledgeBaseDTO } from '@knowly/shared';
import { Button, Input } from '@knowly/ui';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'oryn-ui/select';
import { Modal } from 'oryn-ui/modal';
import { ConfirmDeleteDialog } from './confirm-delete-dialog';
import {
  Check,
  Copy,
  ExternalLink,
  FileText,
  FolderPlus,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  UploadCloud,
} from 'lucide-react';

interface KnowledgeSidebarProps {
  kbs: KnowledgeBaseDTO[];
  selectedKbId: string;
  activeKb?: KnowledgeBaseDTO;
  documents: DocumentDTO[];
  isLoadingDocs: boolean;
  selectedDocId: string | null;
  scopedDocIds: string[];
  isUploading: boolean;
  uploadStatus: string | null;
  onSelectKb: (kbId: string) => void;
  onCreateKb: (
    name: string,
    description?: string,
    systemPrompt?: string | null,
    defaultTemperature?: number | null,
  ) => Promise<KnowledgeBaseDTO | null>;
  onUpdateKb: (
    name: string,
    description?: string,
    systemPrompt?: string | null,
    defaultTemperature?: number | null,
  ) => Promise<KnowledgeBaseDTO | null>;
  onDeleteKb: () => Promise<boolean>;
  onUploadFile: (file: File) => Promise<DocumentDTO | null>;
  onRefreshDocs: () => void;
  onInspectDoc: (docId: string) => void;
  onToggleDocScope: (docId: string) => void;
  onClearDocScope: () => void;
  onRetryDoc: (docId: string) => void;
  onDeleteDoc: (docId: string) => Promise<boolean>;
  onGenerateShareToken: () => Promise<KnowledgeBaseDTO | null>;
  onRevokeShareToken: () => Promise<KnowledgeBaseDTO | null>;
}

function renderFormatBadge(format: string) {
  switch (format?.toUpperCase()) {
    case 'PDF':
      return (
        <span className="flex items-center gap-1 text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-rose-500/15 text-rose-400 border border-rose-500/30">
          PDF
        </span>
      );
    case 'MARKDOWN':
      return (
        <span className="flex items-center gap-1 text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-400 border border-cyan-500/30">
          MD
        </span>
      );
    default:
      return (
        <span className="flex items-center gap-1 text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-zinc-800 text-zinc-400 border border-zinc-700">
          TXT
        </span>
      );
  }
}

function renderDocStatus(status: DocumentStatus, chunkCount: number) {
  switch (status) {
    case DocumentStatus.INDEXED:
      return (
        <span className="text-[11px] text-zinc-400 font-mono">
          {chunkCount} {chunkCount === 1 ? 'chunk' : 'chunks'}
        </span>
      );
    case DocumentStatus.EXTRACTING:
    case DocumentStatus.CHUNKING:
    case DocumentStatus.EMBEDDING:
      return <span className="text-[11px] text-amber-400">{status.toLowerCase()}...</span>;
    case DocumentStatus.FAILED:
      return <span className="text-[11px] text-rose-400">Failed</span>;
    default:
      return <span className="text-[11px] text-zinc-500 font-mono">Queued</span>;
  }
}

/**
 * Left column managing Knowledge Base selection/CRUD, drag-and-drop uploads,
 * and document listing with retry/delete/inspection actions.
 */
export function KnowledgeSidebar({
  kbs,
  selectedKbId,
  activeKb,
  documents,
  isLoadingDocs,
  selectedDocId,
  scopedDocIds,
  isUploading,
  uploadStatus,
  onSelectKb,
  onCreateKb,
  onUpdateKb,
  onDeleteKb,
  onUploadFile,
  onRefreshDocs,
  onInspectDoc,
  onToggleDocScope,
  onClearDocScope,
  onRetryDoc,
  onDeleteDoc,
  onGenerateShareToken,
  onRevokeShareToken,
}: KnowledgeSidebarProps) {
  const [formMode, setFormMode] = React.useState<'create' | 'edit' | null>(null);
  const [kbNameInput, setKbNameInput] = React.useState('');
  const [kbDescInput, setKbDescInput] = React.useState('');
  const [kbSystemPromptInput, setKbSystemPromptInput] = React.useState('');
  const [kbTempInput, setKbTempInput] = React.useState<number>(0.2);
  const [isSavingKb, setIsSavingKb] = React.useState(false);
  const [shareModalOpen, setShareModalOpen] = React.useState(false);
  const [isMutatingShare, setIsMutatingShare] = React.useState(false);
  const [copiedKey, setCopiedKey] = React.useState<'url' | 'iframe' | null>(null);
  const [confirmTarget, setConfirmTarget] = React.useState<
    | { kind: 'kb'; name: string }
    | { kind: 'doc'; id: string; title: string }
    | null
  >(null);

  const [docSearchQuery, setDocSearchQuery] = React.useState('');
  const [isDragging, setIsDragging] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const filteredDocs = React.useMemo(() => {
    if (!docSearchQuery.trim()) return documents;
    const q = docSearchQuery.toLowerCase();
    return documents.filter((d) => d.title.toLowerCase().includes(q));
  }, [documents, docSearchQuery]);

  const handleSubmitKbForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!kbNameInput.trim()) return;
    setIsSavingKb(true);
    try {
      const ok =
        formMode === 'edit'
          ? await onUpdateKb(kbNameInput, kbDescInput, kbSystemPromptInput, kbTempInput)
          : await onCreateKb(kbNameInput, kbDescInput, kbSystemPromptInput, kbTempInput);
      if (ok) {
        setFormMode(null);
        setKbNameInput('');
        setKbDescInput('');
        setKbSystemPromptInput('');
        setKbTempInput(0.2);
      }
    } finally {
      setIsSavingKb(false);
    }
  };

  const handleFileSelection = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    await onUploadFile(files[0]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <aside className="w-72 lg:w-80 shrink-0 border-r border-white/[0.06] bg-[#0B0C11] flex flex-col overflow-hidden">
      <div className="p-3 border-b border-white/[0.06] space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Knowledge Base
          </span>
          <div className="flex items-center gap-2">
            {activeKb && (
              <>
                <button
                  type="button"
                  onClick={() => setShareModalOpen(true)}
                  className={`cursor-pointer transition-colors ${
                    activeKb.publicShareToken
                      ? 'text-emerald-400 hover:text-emerald-300'
                      : 'text-zinc-500 hover:text-zinc-200'
                  }`}
                  title="Public chat widget & embed link"
                >
                  <Share2 className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (formMode === 'edit') {
                      setFormMode(null);
                    } else {
                      setKbNameInput(activeKb.name);
                      setKbDescInput(activeKb.description || '');
                      setKbSystemPromptInput(activeKb.systemPrompt || '');
                      setKbTempInput(activeKb.defaultTemperature ?? 0.2);
                      setFormMode('edit');
                    }
                  }}
                  className="text-zinc-500 hover:text-zinc-200 cursor-pointer transition-colors"
                  title="Rename knowledge base"
                >
                  <Pencil className="h-3 w-3" />
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmTarget({ kind: 'kb', name: activeKb.name })}
                  className="text-zinc-500 hover:text-rose-400 cursor-pointer transition-colors"
                  title="Delete knowledge base"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => {
                if (formMode === 'create') {
                  setFormMode(null);
                } else {
                  setKbNameInput('');
                  setKbDescInput('');
                  setKbSystemPromptInput('');
                  setKbTempInput(0.2);
                  setFormMode('create');
                }
              }}
              className="flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white font-medium cursor-pointer transition-colors"
            >
              <FolderPlus className="h-3 w-3" />
              <span>New</span>
            </button>
          </div>
        </div>

        <Select value={selectedKbId} onValueChange={onSelectKb}>
          <SelectTrigger className="h-9 bg-[#0A0C12] border-zinc-700/80 text-zinc-100 text-xs font-medium rounded-lg">
            <SelectValue placeholder="Select Knowledge Base" />
          </SelectTrigger>
          <SelectContent className="bg-[#12151E] border-zinc-700/80 text-zinc-100">
            {kbs.length === 0 ? (
              <SelectItem value="__empty__" disabled>
                No Knowledge Bases yet
              </SelectItem>
            ) : (
              kbs.map((kb) => (
                <SelectItem
                  key={kb.id}
                  value={kb.id}
                  className="text-xs focus:bg-zinc-800 focus:text-white"
                >
                  {kb.name} ({kb.documentCount} docs)
                </SelectItem>
              ))
            )}
          </SelectContent>
        </Select>

        {formMode && (
          <form
            onSubmit={handleSubmitKbForm}
            className="p-2.5 rounded-lg bg-zinc-900 border border-zinc-800 space-y-2 mt-2"
          >
            <div className="text-xs font-medium text-white">
              {formMode === 'edit' ? 'Edit Knowledge Base' : 'Create Knowledge Base'}
            </div>
            <Input
              type="text"
              inputSize="sm"
              placeholder={
                formMode === 'edit' ? 'Knowledge Base Name' : 'e.g. Legal Compliance Docs'
              }
              value={kbNameInput}
              onChange={(e) => setKbNameInput(e.target.value)}
              required
            />
            <Input
              type="text"
              inputSize="sm"
              placeholder="Description (optional)"
              value={kbDescInput}
              onChange={(e) => setKbDescInput(e.target.value)}
            />
            <div className="space-y-1">
              <label className="block text-[10px] uppercase tracking-wider text-zinc-400">
                Assistant Persona Prompt (optional)
              </label>
              <textarea
                rows={3}
                placeholder="e.g. Respond concisely as a senior security architect..."
                value={kbSystemPromptInput}
                onChange={(e) => setKbSystemPromptInput(e.target.value)}
                className="w-full rounded-md bg-zinc-950 border border-zinc-800 px-2.5 py-1.5 text-xs text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-zinc-600 resize-y"
              />
            </div>
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] text-zinc-400">
                <span className="uppercase tracking-wider">Default Temperature</span>
                <span className="font-mono text-zinc-200">{kbTempInput.toFixed(1)}</span>
              </div>
              <input
                type="range"
                min={0}
                max={1}
                step={0.1}
                value={kbTempInput}
                onChange={(e) => setKbTempInput(Number(e.target.value))}
                className="w-full accent-emerald-500 cursor-pointer"
              />
            </div>
            <div className="flex items-center justify-end gap-1.5 pt-1">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="text-xs h-7 px-2"
                onClick={() => setFormMode(null)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                variant="primary"
                size="sm"
                className="text-xs h-7 px-3"
                disabled={isSavingKb || !kbNameInput.trim()}
              >
                {isSavingKb ? 'Saving...' : formMode === 'edit' ? 'Save' : 'Create'}
              </Button>
            </div>
          </form>
        )}
      </div>

      <div className="p-3 border-b border-white/[0.06]">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setIsDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            void handleFileSelection(e.dataTransfer.files);
          }}
          onClick={() => fileInputRef.current?.click()}
          className={`border border-dashed rounded-xl p-3 text-center cursor-pointer transition-all ${
            isDragging
              ? 'border-white/30 bg-white/[0.06]'
              : 'border-white/10 hover:border-white/20 bg-white/[0.02] hover:bg-white/[0.04]'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.docx,.txt,.md,.markdown,.mdx"
            className="hidden"
            onChange={(e) => void handleFileSelection(e.target.files)}
            disabled={isUploading || !selectedKbId}
          />
          <div className="flex flex-col items-center gap-1">
            <div className="h-7 w-7 rounded-lg bg-white/[0.06] flex items-center justify-center text-zinc-300">
              <UploadCloud className="h-3.5 w-3.5" />
            </div>
            <div className="text-xs font-medium text-zinc-200">
              {isUploading ? 'Uploading & Processing...' : 'Upload or Drop Documents'}
            </div>
            <div className="text-[11px] text-zinc-500 mt-0.5">
              PDF, DOCX, Markdown / MDX, TXT (up to 50MB)
            </div>
          </div>
        </div>

        {uploadStatus && (
          <div className="mt-2 px-2.5 py-1.5 rounded-lg bg-white/[0.04] text-[11px] text-zinc-300 flex items-center gap-2">
            <RefreshCw className="h-3 w-3 animate-spin shrink-0 text-zinc-400" />
            <span className="truncate">{uploadStatus}</span>
          </div>
        )}
      </div>

      <div className="p-2.5 px-3 border-b border-white/[0.05] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
            Documents ({filteredDocs.length})
          </span>
          {scopedDocIds.length > 0 && (
            <button
              type="button"
              onClick={onClearDocScope}
              className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-zinc-800 text-emerald-400 border border-zinc-700 hover:text-white cursor-pointer"
              title="Clear document filter"
            >
              {scopedDocIds.length} scoped ×
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={onRefreshDocs}
          className="text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
          title="Refresh documents"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoadingDocs ? 'animate-spin' : ''}`} />
        </button>
      </div>

      {documents.length > 2 && (
        <div className="px-3 pt-2">
          <Input
            type="text"
            inputSize="sm"
            placeholder="Filter documents..."
            value={docSearchQuery}
            onChange={(e) => setDocSearchQuery(e.target.value)}
            startAdornment={<Search className="h-3 w-3" />}
            className="bg-zinc-900 text-[11px]"
          />
        </div>
      )}

      <div className="flex-1 overflow-y-auto p-2 space-y-1.5">
        {isLoadingDocs ? (
          <div className="py-8 text-center text-xs text-zinc-500 space-y-2">
            <RefreshCw className="h-4 w-4 animate-spin mx-auto text-zinc-400" />
            <div>Loading knowledge base documents...</div>
          </div>
        ) : filteredDocs.length === 0 ? (
          <div className="py-8 px-4 text-center text-xs text-zinc-500 space-y-2">
            <FileText className="h-6 w-6 mx-auto text-zinc-600" />
            <p>No documents uploaded yet.</p>
            <p className="text-[11px] text-zinc-600">
              Drop a PDF, DOCX, or text file above to index it into ChromaDB &amp; pgvector.
            </p>
          </div>
        ) : (
          filteredDocs.map((doc) => {
            const isSelected = selectedDocId === doc.id;
            const isScoped = scopedDocIds.includes(doc.id);
            return (
              <div
                key={doc.id}
                onClick={() => onInspectDoc(doc.id)}
                className={`group p-2.5 rounded-lg transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-white/[0.08]'
                    : isScoped
                      ? 'bg-emerald-500/[0.08]'
                      : 'hover:bg-white/[0.04]'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    <input
                      type="checkbox"
                      checked={isScoped}
                      onClick={(e) => e.stopPropagation()}
                      onChange={() => onToggleDocScope(doc.id)}
                      title="Scope RAG search to selected document(s)"
                      className="mt-1 h-3 w-3 rounded border-zinc-700 bg-zinc-950 accent-emerald-500 cursor-pointer shrink-0"
                    />
                    <div className="mt-0.5 shrink-0">{renderFormatBadge(doc.format)}</div>
                    <div className="min-w-0">
                      <h4
                        className="text-xs font-medium text-zinc-200 truncate group-hover:text-white"
                        title={doc.title}
                      >
                        {doc.title}
                      </h4>
                      <div className="mt-1 flex items-center gap-2">
                        {renderDocStatus(doc.status, doc.chunkCount)}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-0.5 shrink-0">
                    {(doc.status === DocumentStatus.FAILED ||
                      doc.status === DocumentStatus.PENDING) && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onRetryDoc(doc.id);
                        }}
                        className="opacity-0 group-hover:opacity-100 p-1 text-zinc-500 hover:text-amber-400 transition-all rounded hover:bg-amber-500/10 cursor-pointer"
                        title="Retry ingestion"
                      >
                        <RotateCcw className="h-3 w-3" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmTarget({ kind: 'doc', id: doc.id, title: doc.title });
                      }}
                      className="opacity-0 group-hover:opacity-100 p-1 text-zinc-500 hover:text-rose-400 transition-all rounded hover:bg-rose-500/10 cursor-pointer"
                      title="Delete document"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="p-2.5 border-t border-white/[0.06] bg-[#0B0C11] text-[11px] text-zinc-500 space-y-1">
        <div className="flex items-center justify-between">
          <span>Embedding Model</span>
          <span className="font-mono text-zinc-400">all-MiniLM-L6-v2</span>
        </div>
        <div className="flex items-center justify-between">
          <span>Vector Store</span>
          <span className="font-mono text-zinc-400">Chroma + pgvector</span>
        </div>
      </div>

      <ConfirmDeleteDialog
        open={confirmTarget !== null}
        title={
          confirmTarget?.kind === 'kb'
            ? `Delete Knowledge Base "${confirmTarget.name}"?`
            : `Delete Document "${confirmTarget?.title ?? ''}"?`
        }
        description={
          confirmTarget?.kind === 'kb'
            ? 'This will permanently delete the knowledge base, all uploaded files, PostgreSQL chunks, and ChromaDB vectors.'
            : 'This will permanently remove the document file, indexed chunks, and vector embeddings.'
        }
        onOpenChange={(open) => {
          if (!open) setConfirmTarget(null);
        }}
        onConfirm={async () => {
          if (!confirmTarget) return;
          if (confirmTarget.kind === 'kb') {
            await onDeleteKb();
          } else {
            await onDeleteDoc(confirmTarget.id);
          }
        }}
      />

      <Modal
        isOpen={shareModalOpen && Boolean(activeKb)}
        onClose={() => setShareModalOpen(false)}
        title={`Embeddable Chat Widget — ${activeKb?.name ?? ''}`}
        size="lg"
        backgroundColor="#12151E"
        borderColor="#27272A"
        textColor="#F4F4F5"
        overlayBlur
        className="rounded-2xl"
      >
        {activeKb && (
          <div className="space-y-4 text-xs text-zinc-300">
            <p className="text-zinc-400 leading-relaxed">
              Generate a read-only public widget link for this Knowledge Base. Visitors can ask
              grounded questions without workspace login; rate limits apply and private conversations
              are never persisted.
            </p>

            {activeKb.publicShareToken ? (
              (() => {
                const origin =
                  typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
                const widgetUrl = `${origin}/widget/${activeKb.publicShareToken}`;
                const iframeCode = `<iframe src="${widgetUrl}" width="420" height="620" style="border:0;border-radius:14px;" title="${activeKb.name} Assistant"></iframe>`;
                return (
                  <div className="space-y-3">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between text-[11px] uppercase tracking-wider text-zinc-400">
                        <span>Public Widget URL</span>
                        <a
                          href={`/widget/${activeKb.publicShareToken}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-emerald-400 hover:text-emerald-300 normal-case"
                        >
                          <span>Open Widget</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                      <div className="flex items-center gap-2">
                        <code className="flex-1 px-2.5 py-2 rounded-lg bg-[#0B0D13] border border-zinc-800 font-mono text-[11px] text-zinc-200 truncate">
                          {widgetUrl}
                        </code>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            void navigator.clipboard.writeText(widgetUrl);
                            setCopiedKey('url');
                            setTimeout(() => setCopiedKey(null), 1800);
                          }}
                        >
                          {copiedKey === 'url' ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>{copiedKey === 'url' ? 'Copied' : 'Copy'}</span>
                        </Button>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <div className="text-[11px] uppercase tracking-wider text-zinc-400">
                        Embed Iframe Snippet
                      </div>
                      <pre className="p-2.5 rounded-lg bg-[#0B0D13] border border-zinc-800 font-mono text-[11px] text-zinc-300 overflow-x-auto whitespace-pre-wrap break-all">
                        {iframeCode}
                      </pre>
                      <div className="flex items-center justify-between pt-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => {
                            void navigator.clipboard.writeText(iframeCode);
                            setCopiedKey('iframe');
                            setTimeout(() => setCopiedKey(null), 1800);
                          }}
                        >
                          {copiedKey === 'iframe' ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" />
                          )}
                          <span>{copiedKey === 'iframe' ? 'Snippet Copied' : 'Copy Embed Code'}</span>
                        </Button>

                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="ghost"
                            disabled={isMutatingShare}
                            onClick={async () => {
                              setIsMutatingShare(true);
                              try {
                                await onGenerateShareToken();
                              } finally {
                                setIsMutatingShare(false);
                              }
                            }}
                          >
                            Rotate Link
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="danger"
                            disabled={isMutatingShare}
                            onClick={async () => {
                              setIsMutatingShare(true);
                              try {
                                await onRevokeShareToken();
                              } finally {
                                setIsMutatingShare(false);
                              }
                            }}
                          >
                            Revoke Public Access
                          </Button>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              })()
            ) : (
              <div className="pt-1 flex justify-end">
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  disabled={isMutatingShare}
                  onClick={async () => {
                    setIsMutatingShare(true);
                    try {
                      await onGenerateShareToken();
                    } finally {
                      setIsMutatingShare(false);
                    }
                  }}
                >
                  {isMutatingShare ? 'Generating...' : 'Enable Public Chat Widget'}
                </Button>
              </div>
            )}
          </div>
        )}
      </Modal>
    </aside>
  );
}

