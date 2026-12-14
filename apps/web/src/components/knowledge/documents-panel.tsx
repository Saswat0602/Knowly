'use client';

import * as React from 'react';
import type { DocumentDTO, DocumentStatus, UserRole } from '@knowly/shared';
import { Alert } from 'oryn-ui/alert';
import { Badge } from 'oryn-ui/badge';
import { Button } from 'oryn-ui/button';
import { Card } from 'oryn-ui/card';
import { EmptyState } from 'oryn-ui/empty-state';
import { FileUpload } from 'oryn-ui/file-upload';
import { Input } from 'oryn-ui/input';
import { Spinner } from 'oryn-ui/spinner';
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
        <Badge
          variant="success"
          size="sm"
          className="text-xs font-mono bg-emerald-500/12 text-emerald-300 border-0 px-2.5 py-1 rounded-md"
        >
          {chunkCount} {chunkCount === 1 ? 'chunk' : 'chunks'}
        </Badge>
      );
    case DocStatusEnum.EXTRACTING:
    case DocStatusEnum.CHUNKING:
    case DocStatusEnum.EMBEDDING:
      return (
        <Badge
          variant="warning"
          size="sm"
          className="text-xs bg-amber-500/12 text-amber-300 border-0 px-2.5 py-1 rounded-md"
        >
          {status.toLowerCase()}...
        </Badge>
      );
    case DocStatusEnum.FAILED:
      return (
        <Badge
          variant="destructive"
          size="sm"
          className="text-xs bg-rose-500/12 text-rose-300 border-0 px-2.5 py-1 rounded-md"
        >
          Failed
        </Badge>
      );
    default:
      return (
        <Badge
          variant="secondary"
          size="sm"
          className="text-xs font-mono text-zinc-400 bg-white/[0.06] px-2.5 py-1 rounded-md"
        >
          Queued
        </Badge>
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

  const filteredDocs = React.useMemo(() => {
    if (!searchQuery.trim()) return documents;
    const q = searchQuery.toLowerCase();
    return documents.filter((d) => d.title.toLowerCase().includes(q));
  }, [documents, searchQuery]);

  return (
    <div className="space-y-5">
      <FileUpload
        accept=".pdf,.docx,.txt,.md,.markdown,.mdx"
        multiple={false}
        maxSize={50 * 1024 * 1024}
        value={[]}
        disabled={isUploading || !selectedKbId}
        variant="compact"
        title={
          isUploading
            ? 'Uploading & queueing for chunking...'
            : 'Drop a document or click to browse'
        }
        description="Supports PDF, DOCX, Markdown / MDX, and TXT up to 50MB"
        onChange={(files) => {
          if (files[0]) void onUploadFile(files[0]);
        }}
      />

      {uploadStatus && (
        <Alert
          variant="default"
          size="sm"
          loading
          className="rounded-xl bg-[#141722] border-white/[0.06] text-xs text-zinc-200"
        >
          {uploadStatus}
        </Alert>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="w-full sm:w-72">
          <Input
            id="knowledge-doc-filter"
            name="docFilter"
            type="text"
            placeholder="Filter documents..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            leftIcon={<Search className="h-3.5 w-3.5" />}
            className="h-9 bg-[#11141D] border-0 text-xs"
          />
        </div>
        <Button
          type="button"
          variant="ghost"
          size="default"
          className="h-9 text-xs bg-white/[0.04] hover:bg-white/[0.08]"
          onClick={onRefresh}
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoadingDocs ? 'animate-spin' : ''}`} />
          <span>Refresh</span>
        </Button>
      </div>

      <Card className="rounded-2xl border-white/[0.06] bg-[#10131C] divide-y divide-white/[0.05] overflow-hidden shadow-none">
        {isLoadingDocs ? (
          <div className="py-12 text-center text-xs text-zinc-400 space-y-2">
            <Spinner size="md" className="mx-auto text-emerald-400" label="Loading documents" />
            <div>Loading documents...</div>
          </div>
        ) : filteredDocs.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="No documents found"
            description="Upload files above or connect a Notion/GitHub/Web source in Integrations."
            className="py-14 px-6"
          />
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
                  <Badge
                    variant="secondary"
                    size="sm"
                    className={`text-[11px] font-mono font-semibold px-2 py-1 rounded-md shrink-0 ${getFormatStyle(
                      doc.format,
                    )}`}
                  >
                    {doc.format === 'MARKDOWN' ? 'MD' : doc.format}
                  </Badge>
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

                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => onRequestDeleteDoc({ id: doc.id, title: doc.title })}
                    className="h-9 w-9 text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10"
                    title="Delete document"
                    aria-label={`Delete ${doc.title}`}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            );
          })
        )}
      </Card>
    </div>
  );
}

