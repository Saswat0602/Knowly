'use client';

import * as React from 'react';
import Link from 'next/link';
import type { KnowledgeBaseDTO } from '@knowly/shared';
import { Button } from '@knowly/ui';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'oryn-ui/select';
import {
  CheckCircle2,
  FileText,
  FolderPlus,
  MessageSquare,
  Share2,
  Sliders,
  Trash2,
} from 'lucide-react';
import { useKnowledgeBases } from '@/hooks/use-knowledge-bases';
import { AppShell } from '@/components/layout/app-shell';
import { ConfirmDeleteDialog } from '@/components/studio/confirm-delete-dialog';
import { SourceInspector } from '@/components/studio/source-inspector';
import { DocumentsPanel } from './documents-panel';
import { KbSettingsPanel } from './kb-settings-panel';
import { KbWidgetPanel } from './kb-widget-panel';
import { CreateKbModal } from './create-kb-modal';

interface KnowledgeWorkspaceProps {
  initialKbs: KnowledgeBaseDTO[];
  initialSelectedKbId?: string;
}

type KnowledgeTab = 'documents' | 'settings' | 'widget';

/**
 * Dedicated Knowledge Base & Document management workspace orchestrator
 * composing modular Documents, Persona/Embeddings, Widget Share, and Chunk Inspector panels.
 */
export function KnowledgeWorkspace({
  initialKbs,
  initialSelectedKbId,
}: KnowledgeWorkspaceProps) {
  const {
    kbs,
    selectedKbId,
    setSelectedKbId,
    documents,
    isLoadingDocs,
    selectedDocId,
    selectedDocChunks,
    isLoadingChunks,
    isUploading,
    uploadStatus,
    loadDocuments,
    reloadKnowledgeBases,
    createKb,
    updateKb,
    removeKb,
    uploadFile,
    retryDoc,
    removeDoc,
    setDocAcl,
    inspectDoc,
    clearInspectedDoc,
    generateShareToken,
    revokeShareToken,
  } = useKnowledgeBases(initialKbs, initialSelectedKbId);

  const activeKb = kbs.find((k) => k.id === selectedKbId);
  const activeKbLabel = activeKb
    ? `${activeKb.name} (${activeKb.documentCount ?? documents.length} docs)`
    : 'Select Knowledge Base';

  const [tab, setTab] = React.useState<KnowledgeTab>('documents');
  const [createModalOpen, setCreateModalOpen] = React.useState(false);
  const [toastMessage, setToastMessage] = React.useState<string | null>(null);
  const [confirmTarget, setConfirmTarget] = React.useState<
    | { kind: 'kb'; name: string }
    | { kind: 'doc'; id: string; title: string }
    | null
  >(null);

  const showToast = React.useCallback((message: string) => {
    setToastMessage(message);
    setTimeout(() => setToastMessage(null), 3000);
  }, []);

  const headerRight = (
    <>
      <Select value={selectedKbId} onValueChange={setSelectedKbId}>
        <SelectTrigger
          className="h-9 min-w-[200px] max-w-[260px] bg-white/[0.05] border-0 text-zinc-100 text-xs font-medium rounded-lg px-3 hover:bg-white/[0.08]"
          aria-label="Knowledge Base"
        >
          <SelectValue placeholder="Select Knowledge Base">{activeKbLabel}</SelectValue>
        </SelectTrigger>
        <SelectContent className="bg-[#151823] border-white/[0.08] text-zinc-100">
          {kbs.map((kb) => (
            <SelectItem key={kb.id} value={kb.id} className="text-xs">
              {kb.name} ({kb.documentCount} docs)
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Button
        type="button"
        variant="secondary"
        size="md"
        className="h-9 text-xs bg-white/[0.06] hover:bg-white/[0.1] border-0 whitespace-nowrap shrink-0"
        onClick={() => setCreateModalOpen(true)}
      >
        <FolderPlus className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
        <span>New KB</span>
      </Button>

      {selectedKbId && (
        <Link
          href={`/?kbId=${encodeURIComponent(selectedKbId)}`}
          className="h-9 inline-flex items-center gap-2 px-3.5 rounded-lg bg-white text-zinc-950 hover:bg-zinc-200 text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
        >
          <MessageSquare className="h-3.5 w-3.5 shrink-0" />
          <span>Chat with KB</span>
        </Link>
      )}
    </>
  );

  return (
    <>
      <AppShell
        title="Knowledge Bases"
        subtitle="Documents, access permissions, assistant personas, embeddings, and public widgets"
        headerRight={headerRight}
        onWorkspaceChanged={() => void reloadKnowledgeBases()}
      >
        <div className="flex-1 flex min-w-0">
          <div className="flex-1 min-w-0 max-w-5xl mx-auto w-full p-5 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-3">
              <div className="flex flex-wrap items-center gap-1.5 bg-white/[0.03] p-1 rounded-xl">
                {[
                  { id: 'documents' as const, label: `Documents (${documents.length})`, icon: FileText },
                  { id: 'settings' as const, label: 'Persona & Embeddings', icon: Sliders },
                  { id: 'widget' as const, label: 'Public Widget', icon: Share2 },
                ].map((item) => {
                  const Icon = item.icon;
                  const active = tab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setTab(item.id)}
                      className={`h-9 inline-flex items-center gap-2 px-3.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        active ? 'bg-white/[0.1] text-white' : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" />
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              {activeKb && (
                <button
                  type="button"
                  onClick={() => setConfirmTarget({ kind: 'kb', name: activeKb.name })}
                  className="h-9 inline-flex items-center gap-1.5 px-3 rounded-lg text-xs text-zinc-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Delete KB</span>
                </button>
              )}
            </div>

            {tab === 'documents' && (
              <DocumentsPanel
                selectedKbId={selectedKbId}
                documents={documents}
                isLoadingDocs={isLoadingDocs}
                selectedDocId={selectedDocId}
                isUploading={isUploading}
                uploadStatus={uploadStatus}
                onUploadFile={uploadFile}
                onRefresh={() => selectedKbId && void loadDocuments(selectedKbId)}
                onInspectDoc={(docId) => void inspectDoc(docId)}
                onRetryDoc={(docId) => void retryDoc(docId)}
                onAclChange={async (docId, roles, label) => {
                  if (await setDocAcl(docId, roles)) {
                    showToast(`Document access set to ${label}`);
                  }
                }}
                onRequestDeleteDoc={(doc) =>
                  setConfirmTarget({ kind: 'doc', id: doc.id, title: doc.title })
                }
              />
            )}

            {tab === 'settings' && activeKb && (
              <KbSettingsPanel
                activeKb={activeKb}
                onSave={async (payload) => {
                  const updated = await updateKb(
                    payload.name,
                    payload.description,
                    payload.systemPrompt,
                    payload.defaultTemperature,
                    payload.embeddingProvider,
                    payload.embeddingModel,
                  );
                  if (updated) showToast('Knowledge Base settings saved');
                }}
              />
            )}

            {tab === 'widget' && activeKb && (
              <KbWidgetPanel
                activeKb={activeKb}
                onGenerateToken={generateShareToken}
                onRevokeToken={revokeShareToken}
                onToast={showToast}
              />
            )}
          </div>

          {selectedDocId && (
            <SourceInspector
              activeCitation={null}
              selectedDocId={selectedDocId}
              selectedDocChunks={selectedDocChunks}
              isLoadingChunks={isLoadingChunks}
              onClearDoc={clearInspectedDoc}
              onCollapse={clearInspectedDoc}
            />
          )}
        </div>
      </AppShell>

      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#151823] text-xs text-white shadow-2xl ring-1 ring-white/[0.1]">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      <CreateKbModal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        onCreate={createKb}
        onCreated={(created) => showToast(`Created "${created.name}"`)}
      />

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
            await removeKb();
          } else {
            await removeDoc(confirmTarget.id);
          }
        }}
      />
    </>
  );
}
