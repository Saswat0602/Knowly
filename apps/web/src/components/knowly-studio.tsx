'use client';

import * as React from 'react';
import Link from 'next/link';
import { KnowledgeBaseDTO, RagCitationDTO, UserLLMConfigDTO } from '@knowly/shared';
import { Button, buttonVariants } from 'oryn-ui/button';
import { ButtonGroup, ButtonGroupItem } from 'oryn-ui/button-group';
import { cn } from 'oryn-ui/core';
import { ScrollArea } from 'oryn-ui/scroll-area';
import { toast } from 'oryn-ui/sonner';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'oryn-ui/select';
import {
  BookOpen,
  Compass,
  Cpu,
  FolderOpen,
  MessageSquare,
  MessageSquarePlus,
  Trash2,
} from 'lucide-react';
import { useKnowledgeBases } from '@/hooks/use-knowledge-bases';
import { useWorkspaceAuth } from '@/hooks/use-workspace-auth';
import { useRagChat } from '@/hooks/use-rag-chat';
import { AppShell } from './layout/app-shell';
import { RagChatPanel } from './studio/rag-chat-panel';
import { SourceInspector } from './studio/source-inspector';
import { LlmSettingsModal } from './studio/llm-settings-modal';
import { WorkspaceAuthModal } from './studio/workspace-auth-modal';
import { ConfirmDeleteDialog } from './studio/confirm-delete-dialog';

interface KnowlyStudioProps {
  initialKbs: KnowledgeBaseDTO[];
  initialSelectedKbId?: string;
}

/**
 * Focused conversational workspace combining unified AppShell navigation,
 * active KB selection, recent threads, streaming RAG/Agent chat, and on-demand source inspection.
 */
export function KnowlyStudio({ initialKbs, initialSelectedKbId }: KnowlyStudioProps) {
  const [showInspector, setShowInspector] = React.useState(false);
  const [activeCitation, setActiveCitation] = React.useState<RagCitationDTO | null>(null);
  const [showSettingsModal, setShowSettingsModal] = React.useState(false);
  const [showAuthModal, setShowAuthModal] = React.useState(false);
  const [confirmDeleteConvId, setConfirmDeleteConvId] = React.useState<string | null>(null);

  const kbState = useKnowledgeBases(initialKbs, initialSelectedKbId);
  const {
    kbs,
    selectedKbId,
    setSelectedKbId,
    documents,
    selectedDocId,
    selectedDocChunks,
    isLoadingChunks,
    scopedDocIds,
    clearDocScope,
    clearInspectedDoc,
    reloadKnowledgeBases,
  } = kbState;

  const handleCitationsReceived = React.useCallback(
    (citations: RagCitationDTO[]) => {
      setActiveCitation(citations[0] ?? null);
      clearInspectedDoc();
    },
    [clearInspectedDoc],
  );

  const ragState = useRagChat(handleCitationsReceived);
  const {
    messages,
    conversations,
    activeConversationId,
    isStreaming,
    executionMode,
    durableAgent,
    topK,
    enableHybrid,
    enableWebSearch,
    llmConfig,
    setExecutionMode,
    setDurableAgent,
    setTopK,
    setEnableHybrid,
    setEnableWebSearch,
    loadConversations,
    selectConversation,
    removeConversation,
    startNewChat,
    saveLlmConfig,
    resetLlmConfig,
    sendQuery,
    resolveToolApproval,
  } = ragState;

  React.useEffect(() => {
    startNewChat();
    setActiveCitation(null);
    if (selectedKbId) {
      void loadConversations(selectedKbId);
    }
  }, [selectedKbId, loadConversations, startNewChat]);

  const handleSessionChange = React.useCallback(async () => {
    await reloadKnowledgeBases();
    startNewChat();
    setActiveCitation(null);
  }, [reloadKnowledgeBases, startNewChat]);

  const authState = useWorkspaceAuth(handleSessionChange);

  const activeKb = kbs.find((k) => k.id === selectedKbId);
  const activeKbLabel = activeKb
    ? `${activeKb.name} (${activeKb.documentCount ?? documents.length} docs)`
    : 'Select Knowledge Base';

  const handleSaveLlmConfig = (nextConfig: UserLLMConfigDTO) => {
    const saved = saveLlmConfig(nextConfig);
    if (saved) {
      toast.success(`Saved: ${nextConfig.provider.toUpperCase()} (${nextConfig.model || 'default'})`);
    } else {
      toast.error('Failed to save settings');
    }
    setShowSettingsModal(false);
  };

  const handleResetLlmConfig = () => {
    resetLlmConfig();
    toast.success('Reset to Local Mock Synthesizer');
    setShowSettingsModal(false);
  };

  const handleSelectCitation = (citation: RagCitationDTO) => {
    setActiveCitation(citation);
    clearInspectedDoc();
    setShowInspector(true);
  };

  const conversationSidebar = (
    <div className="flex flex-col flex-1 min-h-0 px-3 py-3 space-y-2.5">
      <Button
        type="button"
        variant="secondary"
        size="default"
        className="w-full h-9 justify-start gap-2 bg-white/[0.06] hover:bg-white/[0.1] border-0 text-xs font-medium text-white shrink-0"
        onClick={() => {
          startNewChat();
          setActiveCitation(null);
        }}
      >
        <MessageSquarePlus className="h-3.5 w-3.5 text-emerald-400" />
        <span>New Chat</span>
      </Button>

      <div className="text-[11px] font-medium text-zinc-500 px-1 pt-1">
        Recent Conversations
      </div>

      <ScrollArea className="flex-1 pr-0.5" scrollbarVariant="subtle" scrollbarSize="sm">
        <div className="space-y-1">
          {conversations.length === 0 ? (
            <p className="text-[11px] text-zinc-500 px-2 py-2">
              No saved threads in this Knowledge Base yet.
            </p>
          ) : (
            conversations.map((conv) => {
              const isActive = activeConversationId === conv.id;
              return (
                <div
                  key={conv.id}
                  className={`group flex items-center justify-between gap-1.5 rounded-lg px-2 py-1 text-xs transition-colors ${
                    isActive
                      ? 'bg-white/[0.09] text-white'
                      : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100'
                  }`}
                >
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => void selectConversation(conv.id)}
                    className="h-7 px-1 flex-1 min-w-0 justify-start gap-2 text-xs font-normal hover:bg-transparent text-inherit"
                  >
                    <MessageSquare className="h-3.5 w-3.5 shrink-0 text-zinc-500" />
                    <span className="truncate">{conv.title}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    onClick={() => setConfirmDeleteConvId(conv.id)}
                    className="h-6 w-6 opacity-0 group-hover:opacity-100 text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-opacity shrink-0"
                    aria-label={`Delete ${conv.title}`}
                    title="Delete conversation"
                  >
                    <Trash2 className="h-3 w-3" />
                  </Button>
                </div>
              );
            })
          )}
        </div>
      </ScrollArea>
    </div>
  );

  const headerLeft = (
    <div className="flex items-center gap-2 ml-1">
      <Select value={selectedKbId} onValueChange={setSelectedKbId}>
        <SelectTrigger
          className="h-9 min-w-[200px] max-w-[260px] bg-white/[0.05] border-0 text-zinc-100 text-xs font-medium rounded-lg px-3 hover:bg-white/[0.08]"
          aria-label="Active Knowledge Base"
        >
          <SelectValue placeholder="Select Knowledge Base">{activeKbLabel}</SelectValue>
        </SelectTrigger>
        <SelectContent className="bg-[#151823] border-white/[0.08] text-zinc-100">
          {kbs.length === 0 ? (
            <SelectItem value="__empty__" disabled>
              No Knowledge Bases yet
            </SelectItem>
          ) : (
            kbs.map((kb) => (
              <SelectItem
                key={kb.id}
                value={kb.id}
                className="text-xs focus:bg-white/[0.08] focus:text-white"
              >
                {kb.name} ({kb.documentCount} docs)
              </SelectItem>
            ))
          )}
        </SelectContent>
      </Select>

      <Link
        href={selectedKbId ? `/knowledge?kbId=${encodeURIComponent(selectedKbId)}` : '/knowledge'}
        className={cn(
          buttonVariants({ variant: 'ghost', size: 'default' }),
          'hidden sm:inline-flex h-9 gap-1.5 px-3 bg-white/[0.04] hover:bg-white/[0.08] text-xs text-zinc-300 hover:text-white shrink-0',
        )}
        title="Upload documents, edit persona, or manage sharing"
      >
        <FolderOpen className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
        <span>Manage Docs</span>
      </Link>
    </div>
  );

  const headerRight = (
    <>
      <ButtonGroup
        segmented
        size="sm"
        value={executionMode}
        onValueChange={(val) => {
          if (val === 'standard' || val === 'agent' || val === 'deep_research') {
            setExecutionMode(val);
          }
        }}
        aria-label="Execution mode"
        className="bg-white/[0.04] border-0 p-1 gap-1"
      >
        <ButtonGroupItem
          value="standard"
          className={cn(
            'h-7 px-3 rounded-md text-xs font-medium',
            executionMode === 'standard'
              ? 'bg-white/[0.12] text-white'
              : 'text-zinc-400 hover:text-zinc-200 hover:bg-transparent',
          )}
        >
          Standard
        </ButtonGroupItem>
        <ButtonGroupItem
          value="agent"
          className={cn(
            'h-7 gap-1.5 px-3 rounded-md text-xs font-medium',
            executionMode === 'agent'
              ? 'bg-emerald-500/20 text-emerald-300'
              : 'text-zinc-400 hover:text-zinc-200 hover:bg-transparent',
          )}
        >
          <Cpu className="h-3.5 w-3.5" />
          <span>Agentic</span>
        </ButtonGroupItem>
        <ButtonGroupItem
          value="deep_research"
          className={cn(
            'h-7 gap-1.5 px-3 rounded-md text-xs font-medium',
            executionMode === 'deep_research'
              ? 'bg-violet-500/20 text-violet-300'
              : 'text-zinc-400 hover:text-zinc-200 hover:bg-transparent',
          )}
        >
          <Compass className="h-3.5 w-3.5" />
          <span>Deep Research</span>
        </ButtonGroupItem>
      </ButtonGroup>

      <Button
        type="button"
        variant="ghost"
        size="default"
        onClick={() => setShowInspector((prev) => !prev)}
        className={`h-9 px-3 text-xs gap-2 ${
          showInspector
            ? 'bg-white/[0.1] text-white'
            : 'bg-white/[0.04] text-zinc-300 hover:text-white hover:bg-white/[0.08]'
        }`}
      >
        <BookOpen className="h-3.5 w-3.5 text-zinc-400" />
        <span>Sources</span>
        {activeCitation && (
          <span className="h-2 w-2 rounded-full bg-emerald-400 shrink-0" />
        )}
      </Button>
    </>
  );

  return (
    <>
      <AppShell
        title="Chat"
        fullHeight
        headerLeft={headerLeft}
        headerRight={headerRight}
        sidebarSlot={conversationSidebar}
        authProfile={authState.authProfile}
        llmConfig={llmConfig}
        onOpenAuth={() => {
          authState.setAuthError(null);
          setShowAuthModal(true);
        }}
        onOpenSettings={() => setShowSettingsModal(true)}
      >
        <RagChatPanel
          activeKb={activeKb}
          selectedKbId={selectedKbId}
          scopedDocCount={scopedDocIds.length}
          messages={messages}
          isStreaming={isStreaming}
          executionMode={executionMode}
          durableAgent={durableAgent}
          topK={topK}
          enableHybrid={enableHybrid}
          enableWebSearch={enableWebSearch}
          llmConfig={llmConfig}
          activeCitation={activeCitation}
          onToggleDurableAgent={() => setDurableAgent(!durableAgent)}
          onChangeTopK={setTopK}
          onToggleHybrid={() => setEnableHybrid(!enableHybrid)}
          onToggleWebSearch={() => setEnableWebSearch(!enableWebSearch)}
          onClearDocScope={clearDocScope}
          onOpenSettings={() => setShowSettingsModal(true)}
          onSendQuery={(q) => sendQuery(selectedKbId, q, scopedDocIds)}
          onResolveApproval={(messageId, approved, feedback) =>
            resolveToolApproval(selectedKbId, messageId, approved, feedback)
          }
          onSelectCitation={handleSelectCitation}
        />

        {showInspector && (
          <SourceInspector
            activeCitation={activeCitation}
            selectedDocId={selectedDocId}
            selectedDocChunks={selectedDocChunks}
            isLoadingChunks={isLoadingChunks}
            onClearDoc={clearInspectedDoc}
            onCollapse={() => setShowInspector(false)}
          />
        )}
      </AppShell>

      <LlmSettingsModal
        isOpen={showSettingsModal}
        config={llmConfig}
        onClose={() => setShowSettingsModal(false)}
        onSave={handleSaveLlmConfig}
        onReset={handleResetLlmConfig}
      />

      <WorkspaceAuthModal
        isOpen={showAuthModal}
        authProfile={authState.authProfile}
        authError={authState.authError}
        isSubmitting={authState.isSubmitting}
        onClearError={() => authState.setAuthError(null)}
        onClose={() => setShowAuthModal(false)}
        onAuthenticate={async (mode, payload) => {
          const profile = await authState.authenticate(mode, payload);
          if (profile) toast.success(`Signed in to ${profile.organization.name}`);
          return profile;
        }}
        onLogout={async () => {
          await authState.logout();
          toast.success('Switched to Demo Workspace');
        }}
      />

      <ConfirmDeleteDialog
        open={confirmDeleteConvId !== null}
        title="Delete this conversation?"
        description="This will permanently remove all messages and agent trace history in this conversation."
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteConvId(null);
        }}
        onConfirm={() => {
          if (confirmDeleteConvId) {
            void removeConversation(confirmDeleteConvId);
          }
        }}
      />
    </>
  );
}
