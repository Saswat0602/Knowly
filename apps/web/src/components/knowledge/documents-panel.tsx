'use client';

import * as React from 'react';
import type { DocumentDTO, DocumentStatus, UserRole } from '@knowly/shared';
import { Button, Input } from '@knowly/ui';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'oryn-ui/select';
import {
  Eye,
  FileText,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { DocumentStatus as DocStatusEnum, UserRole as RoleEnum } from '@knowly/shared';

const ACL_PRESETS: Array<{ value: string; label: string; roles: UserRole[] }> = [
  { value: 'all', label: 'All Members', roles: [] },
  {
    value: 'member',
    label: 'Members+',
    roles: [RoleEnum.MEMBER, RoleEnum.ADMIN, RoleEnum.OWNER],
  },
  { value: 'admin', label: 'Admins+', roles: [RoleEnum.ADMIN, RoleEnum.OWNER] },
  { value: 'owner', label: 'Owner Only', roles: [RoleEnum.OWNER] },
];

function getAclPresetValue(roles?: UserRole[]): string {
  if (!roles || roles.length === 0 || roles.includes(RoleEnum.VIEWER)) return 'all';
  if (roles.includes(RoleEnum.MEMBER)) return 'member';
  if (roles.includes(RoleEnum.ADMIN)) return 'admin';
  return 'owner';
}

function getFormatStyle(format: string) {
  switch (format?.toUpperCase()) {
    case 'PDF':
      return 'bg-rose-500/15 text-rose-300';
    case 'MARKDOWN':
      return 'bg-cyan-500/15 text-cyan-300';
    default:
      return 'bg-white/[0.07] text-zinc-300';
  }
}

function StatusBadge({ status, chunkCount }: { status: DocumentStatus; chunkCount: number }) {
  switch (status) {
    case DocStatusEnum.INDEXED:
      return (
        <span className="inline-flex items-center text-xs font-mono text-emerald-300 bg-emerald-500/12 px-2.5 py-1 rounded-md">
          {chunkCount} {chunkCount === 1 ? 'chunk' : 'chunks'}
        </span>
      );
    case DocStatusEnum.EXTRACTING:
    case DocStatusEnum.CHUNKING:
    case DocStatusEnum.EMBEDDING:
      return (
        <span className="inline-flex items-center text-xs text-amber-300 bg-amber-500/12 px-2.5 py-1 rounded-md">
          {status.toLowerCase()}...
        </span>
      );
    case DocStatusEnum.FAILED:
      return (
        <span className="inline-flex items-center text-xs text-rose-300 bg-rose-500/12 px-2.5 py-1 rounded-md">
          Failed
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center text-xs font-mono text-zinc-400 bg-white/[0.06] px-2.5 py-1 rounded-md">
          Queued
        </span>
      );
  }
}

interface DocumentsPanelProps {
  selectedKbId: string;
  documents: DocumentDTO[];
  isLoadingDocs: boolean;
  selectedDocId: string | null;
  isUploading: boolean;
  uploadStatus: string | null;
  onUploadFile: (file: File) => Promise<DocumentDTO | null>;
  onRefresh: () => void;
  onInspectDoc: (docId: string) => void;
  onRetryDoc: (docId: string) => void;
  onAclChange: (docId: string, roles: UserRole[], label: string) => Promise<void>;
  onRequestDeleteDoc: (doc: { id: string; title: string }) => void;
}

/** Upload dropzone, filter bar, ACL preset control, and divided document table. */
export function DocumentsPanel({
  selectedKbId,
  documents,
  isLoadingDocs,
  selectedDocId,
  isUploading,
  uploadStatus,
  onUploadFile,
  onRefresh,
  onInspectDoc,
  onRetryDoc,
  onAclChange,
  onRequestDeleteDoc,
}: DocumentsPanelProps) {
  const [searchQuery, setSearchQuery] = React.useState('');
  const [isDragging, setIsDragging] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  const filteredDocs = React.useMemo(() => {
    if (!searchQuery.trim()) return documents;
    const q = searchQuery.toLowerCase();
    return documents.filter((d) => d.title.toLowerCase().includes(q));
  }, [documents, searchQuery]);

  const handleFileSelection = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    await onUploadFile(files[0]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  return (
    <div className="space-y-5">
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
        className={`rounded-2xl p-6 text-center cursor-pointer transition-colors border border-dashed ${
          isDragging
            ? 'border-emerald-400/50 bg-emerald-500/[0.06]'
            : 'border-white/[0.1] hover:border-white/[0.2] bg-[#10131C] hover:bg-[#141824]'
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
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-white/[0.06] flex items-center justify-center text-emerald-400 shrink-0">
            <UploadCloud className="h-5 w-5" />
          </div>
          <div className="sm:text-left">
            <div className="text-sm font-medium text-white">
              {isUploading
                ? 'Uploading & queueing for chunking...'
                : 'Drop a document or click to browse'}
            </div>
            <div className="text-xs text-zinc-400 mt-0.5">
              Supports PDF, DOCX, Markdown / MDX, and TXT up to 50MB
            </div>
          </div>
        </div>
      </div>

      {uploadStatus && (
        <div className="px-4 py-2.5 rounded-xl bg-[#141722] text-xs text-zinc-200 flex items-center gap-2.5">
          <RefreshCw className="h-3.5 w-3.5 animate-spin text-emerald-400 shrink-0" />
          <span>{uploadStatus}</span>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="w-full sm:w-72">
          <Input
            id="knowledge-doc-filter"
            name="docFilter"
            type="text"
            inputSize="sm"
            placeholder="Filter documents..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            startAdornment={<Search className="h-3.5 w-3.5" />}
            className="h-9 bg-[#11141D] border-0"
          />
        </div>
        <Button
          type="button"
          variant="ghost"
          size="md"
          className="h-9 text-xs bg-white/[0.04] hover:bg-white/[0.08]"
          onClick={onRefresh}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoadingDocs ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </Button>
      </div>

      <div className="rounded-2xl bg-[#10131C] divide-y divide-white/[0.05] overflow-hidden">
        {isLoadingDocs ? (
          <div className="py-12 text-center text-xs text-zinc-400 space-y-2">
            <RefreshCw className="h-5 w-5 animate-spin mx-auto text-emerald-400" />
            <div>Loading documents...</div>
          </div>
        ) : filteredDocs.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <FileText className="h-8 w-8 mx-auto text-zinc-600" />
            <div className="text-sm font-medium text-zinc-300">No documents found</div>
            <p className="text-xs text-zinc-500">
              Upload files above or connect a Notion/GitHub/Web source in Integrations.
            </p>
          </div>
        ) : (
          filteredDocs.map((doc) => {
            const aclValue = getAclPresetValue(doc.allowedRoles);
            const aclLabel = ACL_PRESETS.find((p) => p.value === aclValue)?.label ?? 'All Members';
            const isInspecting = selectedDocId === doc.id;
            return (
              <div
                key={doc.id}
                className={`p-4 flex flex-col md:flex-row md:items-center justify-between gap-3 transition-colors ${
                  isInspecting ? 'bg-white/[0.05]' : 'hover:bg-white/[0.02]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span
                    className={`text-[11px] font-mono font-semibold px-2 py-1 rounded-md shrink-0 ${getFormatStyle(
                      doc.format,
                    )}`}
                  >
                    {doc.format === 'MARKDOWN' ? 'MD' : doc.format}
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-white truncate">{doc.title}</div>
                    <div className="text-xs text-zinc-500 font-mono mt-0.5">
                      {Math.max(1, Math.round((doc.metadata?.fileSizeBytes ?? 0) / 1024))} KB
                      {doc.errorMessage ? ` · ${doc.errorMessage}` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <StatusBadge status={doc.status} chunkCount={doc.chunkCount} />

                  <Select
                    value={aclValue}
                    onValueChange={(v) => {
                      const preset = ACL_PRESETS.find((p) => p.value === v);
                      if (preset) void onAclChange(doc.id, preset.roles, preset.label);
                    }}
                  >
                    <SelectTrigger
                      className="h-9 w-[130px] bg-white/[0.05] border-0 text-xs text-zinc-200 rounded-lg px-2.5 hover:bg-white/[0.08]"
                      aria-label={`Access level for ${doc.title}`}
                    >
                      <SelectValue>{aclLabel}</SelectValue>
                    </SelectTrigger>
                    <SelectContent className="bg-[#151823] border-white/[0.08] text-zinc-100">
                      {ACL_PRESETS.map((preset) => (
                        <SelectItem key={preset.value} value={preset.value} className="text-xs">
                          {preset.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>

                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-9 px-3 text-xs bg-white/[0.04] hover:bg-white/[0.08]"
                    onClick={() => onInspectDoc(doc.id)}
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>Chunks</span>
                  </Button>

                  {(doc.status === DocStatusEnum.FAILED ||
                    doc.status === DocStatusEnum.PENDING) && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-9 px-3 text-xs text-amber-300 bg-amber-500/10 hover:bg-amber-500/20"
                      onClick={() => onRetryDoc(doc.id)}
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Retry</span>
                    </Button>
                  )}

                  <button
                    type="button"
                    onClick={() => onRequestDeleteDoc({ id: doc.id, title: doc.title })}
                    className="h-9 w-9 inline-flex items-center justify-center rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                    title="Delete document"
                    aria-label={`Delete ${doc.title}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}

