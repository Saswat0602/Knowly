import * as React from 'react';
import { KnowledgeBaseDTO, DocumentDTO, DocumentChunkDTO, DocumentStatus } from '@knowly/shared';
import {
  fetchKnowledgeBases,
  createKnowledgeBase,
  updateKnowledgeBase,
  deleteKnowledgeBase,
  fetchDocuments,
  fetchDocumentChunks,
  uploadDocument,
  retryDocument,
  deleteDocument,
  generateKbShareToken,
  revokeKbShareToken,
} from '@/lib/api-client';

/**
 * Manages Knowledge Base CRUD, document uploads, polling/refreshing, and chunk inspection.
 */
export function useKnowledgeBases(initialKbs: KnowledgeBaseDTO[]) {
  const [kbs, setKbs] = React.useState<KnowledgeBaseDTO[]>(initialKbs);
  const [selectedKbId, setSelectedKbId] = React.useState<string>(initialKbs[0]?.id || '');

  const [documents, setDocuments] = React.useState<DocumentDTO[]>([]);
  const [isLoadingDocs, setIsLoadingDocs] = React.useState(false);

  const [selectedDocId, setSelectedDocId] = React.useState<string | null>(null);
  const [selectedDocChunks, setSelectedDocChunks] = React.useState<DocumentChunkDTO[]>([]);
  const [isLoadingChunks, setIsLoadingChunks] = React.useState(false);

  const [isUploading, setIsUploading] = React.useState(false);
  const [uploadStatus, setUploadStatus] = React.useState<string | null>(null);
  const [scopedDocIds, setScopedDocIds] = React.useState<string[]>([]);

  const loadDocuments = React.useCallback(async (kbId: string) => {
    if (!kbId) {
      setDocuments([]);
      return;
    }
    setIsLoadingDocs(true);
    try {
      const docs = await fetchDocuments(kbId);
      setDocuments(docs);
    } catch (err) {
      console.error('Failed to load documents:', err);
    } finally {
      setIsLoadingDocs(false);
    }
  }, []);

  React.useEffect(() => {
    setScopedDocIds([]);
    if (selectedKbId) {
      loadDocuments(selectedKbId);
    } else {
      setDocuments([]);
    }
  }, [selectedKbId, loadDocuments]);

  // Automatically poll document status while any document is still ingesting
  const hasPendingDocs = documents.some(
    (d) => d.status !== DocumentStatus.INDEXED && d.status !== DocumentStatus.FAILED,
  );

  React.useEffect(() => {
    if (!selectedKbId || !hasPendingDocs) return;

    const timer = setInterval(async () => {
      try {
        const latest = await fetchDocuments(selectedKbId);
        setDocuments(latest);
        const stillPending = latest.some(
          (d) => d.status !== DocumentStatus.INDEXED && d.status !== DocumentStatus.FAILED,
        );
        if (!stillPending) {
          const nextKbs = await fetchKnowledgeBases();
          setKbs(nextKbs);
        }
      } catch {
        // Ignore transient polling errors
      }
    }, 2000);

    return () => clearInterval(timer);
  }, [selectedKbId, hasPendingDocs]);

  const reloadKnowledgeBases = React.useCallback(async () => {
    const nextKbs = await fetchKnowledgeBases();
    setKbs(nextKbs);
    setSelectedKbId(nextKbs[0]?.id || '');
    setDocuments([]);
    setSelectedDocId(null);
    setSelectedDocChunks([]);
  }, []);

  const createKb = React.useCallback(
    async (
      name: string,
      description?: string,
      systemPrompt?: string | null,
      defaultTemperature?: number | null,
    ) => {
      const created = await createKnowledgeBase(
        name.trim(),
        description?.trim() || undefined,
        systemPrompt !== undefined ? systemPrompt?.trim() || null : undefined,
        defaultTemperature,
      );
      if (created) {
        setKbs((prev) => [created, ...prev]);
        setSelectedKbId(created.id);
      }
      return created;
    },
    [],
  );

  const updateKb = React.useCallback(
    async (
      name: string,
      description?: string,
      systemPrompt?: string | null,
      defaultTemperature?: number | null,
    ) => {
      if (!selectedKbId) return null;
      const updated = await updateKnowledgeBase(
        selectedKbId,
        name.trim(),
        description?.trim() || undefined,
        systemPrompt !== undefined ? systemPrompt?.trim() || null : undefined,
        defaultTemperature,
      );
      if (updated) {
        setKbs((prev) => prev.map((kb) => (kb.id === updated.id ? updated : kb)));
      }
      return updated;
    },
    [selectedKbId],
  );

  const removeKb = React.useCallback(async () => {
    if (!selectedKbId) return false;
    const ok = await deleteKnowledgeBase(selectedKbId);
    if (ok) {
      setKbs((prev) => {
        const remaining = prev.filter((k) => k.id !== selectedKbId);
        setSelectedKbId(remaining[0]?.id || '');
        return remaining;
      });
      setDocuments([]);
      setSelectedDocId(null);
      setSelectedDocChunks([]);
    }
    return ok;
  }, [selectedKbId]);

  const uploadFile = React.useCallback(
    async (file: File) => {
      if (!selectedKbId) return null;
      setIsUploading(true);
      setUploadStatus(`Uploading ${file.name}...`);
      try {
        const uploaded = await uploadDocument(file, selectedKbId);
        if (uploaded) {
          setUploadStatus(`Queued: ${file.name} for chunking & embedding`);
          await loadDocuments(selectedKbId);
        } else {
          setUploadStatus(`Failed to upload ${file.name}`);
        }
        setTimeout(() => setUploadStatus(null), 4000);
        return uploaded;
      } catch {
        setUploadStatus(`Error uploading ${file.name}`);
        setTimeout(() => setUploadStatus(null), 4000);
        return null;
      } finally {
        setIsUploading(false);
      }
    },
    [selectedKbId, loadDocuments],
  );

  const retryDoc = React.useCallback(async (docId: string) => {
    const updated = await retryDocument(docId);
    if (updated) {
      setDocuments((prev) => prev.map((d) => (d.id === docId ? updated : d)));
      setUploadStatus(`Re-queued "${updated.title}" for ingestion`);
      setTimeout(() => setUploadStatus(null), 4000);
    }
    return updated;
  }, []);

  const removeDoc = React.useCallback(
    async (docId: string) => {
      const ok = await deleteDocument(docId);
      if (ok) {
        setDocuments((prev) => prev.filter((d) => d.id !== docId));
        setScopedDocIds((prev) => prev.filter((id) => id !== docId));
        if (selectedDocId === docId) {
          setSelectedDocId(null);
          setSelectedDocChunks([]);
        }
      }
      return ok;
    },
    [selectedDocId],
  );

  const toggleDocScope = React.useCallback((docId: string) => {
    setScopedDocIds((prev) =>
      prev.includes(docId) ? prev.filter((id) => id !== docId) : [...prev, docId],
    );
  }, []);

  const clearDocScope = React.useCallback(() => setScopedDocIds([]), []);

  const inspectDoc = React.useCallback(async (docId: string) => {
    setSelectedDocId(docId);
    setIsLoadingChunks(true);
    try {
      const chunks = await fetchDocumentChunks(docId);
      setSelectedDocChunks(chunks);
    } catch (err) {
      console.error('Failed to load chunks:', err);
      setSelectedDocChunks([]);
    } finally {
      setIsLoadingChunks(false);
    }
  }, []);

  const clearInspectedDoc = React.useCallback(() => {
    setSelectedDocId(null);
    setSelectedDocChunks([]);
  }, []);

  const generateShareToken = React.useCallback(async () => {
    if (!selectedKbId) return null;
    const updated = await generateKbShareToken(selectedKbId);
    if (updated) {
      setKbs((prev) => prev.map((kb) => (kb.id === updated.id ? updated : kb)));
    }
    return updated;
  }, [selectedKbId]);

  const revokeShareToken = React.useCallback(async () => {
    if (!selectedKbId) return null;
    const updated = await revokeKbShareToken(selectedKbId);
    if (updated) {
      setKbs((prev) => prev.map((kb) => (kb.id === updated.id ? updated : kb)));
    }
    return updated;
  }, [selectedKbId]);

  return {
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
    scopedDocIds,
    toggleDocScope,
    clearDocScope,
    loadDocuments,
    reloadKnowledgeBases,
    createKb,
    updateKb,
    removeKb,
    uploadFile,
    retryDoc,
    removeDoc,
    inspectDoc,
    clearInspectedDoc,
    generateShareToken,
    revokeShareToken,
  };
}

