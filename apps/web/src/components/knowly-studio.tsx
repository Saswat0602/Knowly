'use client';

import * as React from 'react';
import { KnowledgeBaseDTO, RagCitationDTO, UserLLMConfigDTO } from '@knowly/shared';
import { CheckCircle2 } from 'lucide-react';
import { useKnowledgeBases } from '@/hooks/use-knowledge-bases';
import { useWorkspaceAuth } from '@/hooks/use-workspace-auth';
import { useRagChat } from '@/hooks/use-rag-chat';
import { StudioHeader } from './studio/studio-header';
import { KnowledgeSidebar } from './studio/knowledge-sidebar';
import { RagChatPanel } from './studio/rag-chat-panel';
import { SourceInspector } from './studio/source-inspector';
import { LlmSettingsModal } from './studio/llm-settings-modal';
import { WorkspaceAuthModal } from './studio/workspace-auth-modal';

interface KnowlyStudioProps {
  initialKbs: KnowledgeBaseDTO[];
  apiOnline?: boolean;
}

/**
 * Top-level Knowly Studio orchestrator composing workspace auth,
 * knowledge base management, hybrid RAG chat, and source citation inspection.
 */
export function KnowlyStudio({ initialKbs }: KnowlyStudioProps) {
  const [showInspector, setShowInspector] = React.useState(true);
  const [activeCitation, setActiveCitation] = React.useState<RagCitationDTO | null>(null);
  const [showSettingsModal, setShowSettingsModal] = React.useState(false);
  const [showAuthModal, setShowAuthModal] = React.useState(false);
  const [toastMessage, setToastMessage] = React.useState<string | null>(null);

  const showToast = React.useCallback((message: string) => {
    setToastMessage(message);
    setTimeout(() => setToastMessage(null), 3000);
  }, []);

  const kbState = useKnowledgeBases(initialKbs);

  const handleCitationsReceived = React.useCallback(
    (citations: RagCitationDTO[]) => {
      setActiveCitation(citations[0]);
      kbState.clearInspectedDoc();
      setShowInspector(true);
    },
    [kbState.clearInspectedDoc],
  );

  const ragState = useRagChat(handleCitationsReceived);

  const handleSessionChange = React.useCallback(async () => {
    await kbState.reloadKnowledgeBases();
    ragState.clearChat();
    setActiveCitation(null);
  }, [kbState.reloadKnowledgeBases, ragState.clearChat]);

  const authState = useWorkspaceAuth(handleSessionChange);

  const activeKb = kbState.kbs.find((k) => k.id === kbState.selectedKbId);
  const totalChunks = kbState.documents.reduce((acc, d) => acc + (d.chunkCount || 0), 0);

  const handleSaveLlmConfig = (nextConfig: UserLLMConfigDTO) => {
    const saved = ragState.saveLlmConfig(nextConfig);
    showToast(
      saved
        ? `Saved: ${nextConfig.provider.toUpperCase()} (${nextConfig.model || 'default'})`
        : 'Failed to save settings',
    );
    setShowSettingsModal(false);
  };

  const handleResetLlmConfig = () => {
    ragState.resetLlmConfig();
    showToast('Reset to Local Mock Synthesizer');
    setShowSettingsModal(false);
  };

  const handleDeleteKb = async () => {
    const ok = await kbState.removeKb();
    if (ok) {
      ragState.clearChat();
      setActiveCitation(null);
    }
    return ok;
  };

  const handleInspectDoc = (docId: string) => {
    setActiveCitation(null);
    setShowInspector(true);
    void kbState.inspectDoc(docId);
  };

  const handleSelectCitation = (citation: RagCitationDTO) => {
    setActiveCitation(citation);
    kbState.clearInspectedDoc();
    setShowInspector(true);
  };

  return (
    <div className="flex flex-col h-screen w-full bg-[#090A0F] overflow-hidden">
      <StudioHeader
        activeKb={activeKb}
        documentCount={kbState.documents.length}
        totalChunks={totalChunks}
        authProfile={authState.authProfile}
        llmConfig={ragState.llmConfig}
        showInspector={showInspector}
        activeCitation={activeCitation}
        onOpenAuth={() => {
          authState.setAuthError(null);
          setShowAuthModal(true);
        }}
        onOpenSettings={() => setShowSettingsModal(true)}
        onToggleInspector={() => setShowInspector(!showInspector)}
      />

      <div className="flex-1 flex overflow-hidden">
        <KnowledgeSidebar
          kbs={kbState.kbs}
          selectedKbId={kbState.selectedKbId}
          activeKb={activeKb}
          documents={kbState.documents}
          isLoadingDocs={kbState.isLoadingDocs}
          selectedDocId={kbState.selectedDocId}
          isUploading={kbState.isUploading}
          uploadStatus={kbState.uploadStatus}
          onSelectKb={kbState.setSelectedKbId}
          onCreateKb={kbState.createKb}
          onUpdateKb={kbState.updateKb}
          onDeleteKb={handleDeleteKb}
          onUploadFile={kbState.uploadFile}
          onRefreshDocs={() => kbState.selectedKbId && void kbState.loadDocuments(kbState.selectedKbId)}
          onInspectDoc={handleInspectDoc}
          onRetryDoc={(docId) => void kbState.retryDoc(docId)}
          onDeleteDoc={kbState.removeDoc}
        />

        <RagChatPanel
          activeKb={activeKb}
          selectedKbId={kbState.selectedKbId}
          messages={ragState.messages}
          isStreaming={ragState.isStreaming}
          topK={ragState.topK}
          enableHybrid={ragState.enableHybrid}
          activeCitation={activeCitation}
          onChangeTopK={ragState.setTopK}
          onToggleHybrid={() => ragState.setEnableHybrid(!ragState.enableHybrid)}
          onClearChat={ragState.clearChat}
          onSendQuery={(q) => ragState.sendQuery(kbState.selectedKbId, q)}
          onSelectCitation={handleSelectCitation}
        />

        {showInspector && (
          <SourceInspector
            activeCitation={activeCitation}
            selectedDocId={kbState.selectedDocId}
            selectedDocChunks={kbState.selectedDocChunks}
            isLoadingChunks={kbState.isLoadingChunks}
            onClearDoc={kbState.clearInspectedDoc}
            onCollapse={() => setShowInspector(false)}
          />
        )}
      </div>

      {toastMessage && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 px-4 py-2.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-white shadow-xl">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      <LlmSettingsModal
        isOpen={showSettingsModal}
        config={ragState.llmConfig}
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
          if (profile) showToast(`Signed in to ${profile.organization.name}`);
          return profile;
        }}
        onLogout={async () => {
          await authState.logout();
          showToast('Switched to Demo Workspace');
        }}
      />
    </div>
  );
}
