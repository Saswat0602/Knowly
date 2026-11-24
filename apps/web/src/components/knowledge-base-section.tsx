'use client';

import * as React from 'react';
import {
  KnowledgeBaseDTO,
  DocumentDTO,
  DocumentChunkDTO,
  DocumentStatus,
} from '@knowly/shared';
import {
  createKnowledgeBase,
  fetchDocuments,
  fetchDocumentChunks,
  uploadDocument,
  deleteDocument,
} from '@/lib/api-client';
import {
  Card,
  CardHeader,
  CardTitle,
  CardDescription,
  CardContent,
  Button,
  Badge,
  StatusIndicator,
} from '@knowly/ui';
import {
  UploadCloud,
  FileText,
  Trash2,
  FolderPlus,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Layers,
  X,
} from 'lucide-react';

interface KnowledgeBaseManagerProps {
  initialKbs: KnowledgeBaseDTO[];
}

export function KnowledgeBaseManager({ initialKbs }: KnowledgeBaseManagerProps) {
  const [kbs, setKbs] = React.useState<KnowledgeBaseDTO[]>(initialKbs);
  const [selectedKbId, setSelectedKbId] = React.useState<string>(
    initialKbs[0]?.id || '',
  );
  const [documents, setDocuments] = React.useState<DocumentDTO[]>([]);
  const [isLoadingDocs, setIsLoadingDocs] = React.useState(false);

  // New KB Modal / Form State
  const [newKbName, setNewKbName] = React.useState('');
  const [newKbDesc, setNewKbDesc] = React.useState('');
  const [isCreatingKb, setIsCreatingKb] = React.useState(false);

  // Upload State
  const [uploadFile, setUploadFile] = React.useState<File | null>(null);
  const [customTitle, setCustomTitle] = React.useState('');
  const [isUploading, setIsUploading] = React.useState(false);
  const [uploadMessage, setUploadMessage] = React.useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Chunk Viewer Drawer State (Step 6 & 7)
  const [selectedDocForChunks, setSelectedDocForChunks] = React.useState<DocumentDTO | null>(null);
  const [chunks, setChunks] = React.useState<DocumentChunkDTO[]>([]);
  const [isLoadingChunks, setIsLoadingChunks] = React.useState(false);

  const fileInputRef = React.useRef<HTMLInputElement>(null);

  // Load documents when selected KB changes
  const loadDocuments = React.useCallback(async (kbId: string) => {
    if (!kbId) return;
    setIsLoadingDocs(true);
    const docs = await fetchDocuments(kbId);
    setDocuments(docs);
    setIsLoadingDocs(false);
  }, []);

  const handleViewChunks = async (doc: DocumentDTO) => {
    setSelectedDocForChunks(doc);
    setIsLoadingChunks(true);
    const docChunks = await fetchDocumentChunks(doc.id);
    setChunks(docChunks);
    setIsLoadingChunks(false);
  };

  React.useEffect(() => {
    if (selectedKbId) {
      loadDocuments(selectedKbId);
    }
  }, [selectedKbId, loadDocuments]);

  // Handle KB creation
  const handleCreateKb = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKbName.trim()) return;
    setIsCreatingKb(true);
    const created = await createKnowledgeBase(newKbName.trim(), newKbDesc.trim() || undefined);
    setIsCreatingKb(false);
    if (created) {
      setKbs((prev) => [created, ...prev]);
      setSelectedKbId(created.id);
      setNewKbName('');
      setNewKbDesc('');
    }
  };

  // Handle File Selection
  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setUploadFile(file);
      setCustomTitle(file.name);
      setUploadMessage(null);
    }
  };

  // Handle File Upload
  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile || !selectedKbId) return;

    setIsUploading(true);
    setUploadMessage(null);

    const result = await uploadDocument(uploadFile, selectedKbId, customTitle.trim() || undefined);
    setIsUploading(false);

    if (result) {
      setUploadMessage({
        type: 'success',
        text: `Successfully uploaded "${result.title}"! Stored safely in local storage (Status: PENDING).`,
      });
      setUploadFile(null);
      setCustomTitle('');
      if (fileInputRef.current) fileInputRef.current.value = '';
      loadDocuments(selectedKbId);
    } else {
      setUploadMessage({
        type: 'error',
        text: 'Failed to upload document. Please ensure NestJS API is running.',
      });
    }
  };

  // Handle Document Delete
  const handleDeleteDoc = async (id: string) => {
    const confirmed = window.confirm('Are you sure you want to delete this document and its file?');
    if (!confirmed) return;
    const ok = await deleteDocument(id);
    if (ok) {
      setDocuments((prev) => prev.filter((d) => d.id !== id));
    }
  };

  const formatFileSize = (bytes: number) => {
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  };

  const getStatusVariant = (status: DocumentStatus) => {
    switch (status) {
      case DocumentStatus.INDEXED:
        return 'online';
      case DocumentStatus.EXTRACTING:
      case DocumentStatus.CHUNKING:
      case DocumentStatus.EMBEDDING:
        return 'processing';
      case DocumentStatus.FAILED:
        return 'error';
      default:
        return 'pending';
    }
  };

  return (
    <div className="space-y-6">
      {/* Knowledge Base Selector & Creator */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left: KB Selection & Quick Stats */}
        <Card className="lg:col-span-2 border-zinc-800/80 bg-zinc-900/60 backdrop-blur-md shadow-sm">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-white font-semibold">Active Knowledge Bases</CardTitle>
                <CardDescription className="text-zinc-400 text-xs">
                  Select a target retrieval domain to ingest and index documents
                </CardDescription>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => selectedKbId && loadDocuments(selectedKbId)}
                isLoading={isLoadingDocs}
              >
                <RefreshCw className="h-3.5 w-3.5 mr-1" /> Refresh
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            {kbs.length === 0 ? (
              <div className="text-center py-8 text-zinc-500 font-mono text-xs">
                No knowledge bases created yet. Create your first workspace on the right.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {kbs.map((kb) => (
                  <button
                    key={kb.id}
                    onClick={() => setSelectedKbId(kb.id)}
                    className={`text-left p-4 rounded-xl border transition-all cursor-pointer ${
                      selectedKbId === kb.id
                        ? 'border-blue-500 bg-blue-950/20 ring-1 ring-blue-500 shadow-sm'
                        : 'border-zinc-800 bg-zinc-950/50 hover:bg-zinc-900/60'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1">
                      <span className="font-semibold text-white text-sm truncate">{kb.name}</span>
                      <Badge variant={selectedKbId === kb.id ? 'default' : 'outline'}>
                        {kb.documentCount} docs
                      </Badge>
                    </div>
                    {kb.description && (
                      <p className="text-xs text-zinc-400 line-clamp-2">{kb.description}</p>
                    )}
                  </button>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Right: Create Knowledge Base */}
        <Card className="border-zinc-800/80 bg-zinc-900/60 backdrop-blur-md shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-white font-semibold text-sm">
              <FolderPlus className="h-4 w-4 text-blue-400" /> New Knowledge Base
            </CardTitle>
            <CardDescription className="text-zinc-400 text-xs">
              Provision an isolated vector collection (kb_&lt;id&gt;)
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreateKb} className="space-y-3">
              <div>
                <label className="text-xs font-medium text-zinc-300 block mb-1">Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. System Engineering Specs"
                  value={newKbName}
                  onChange={(e) => setNewKbName(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-zinc-300 block mb-1">Description (optional)</label>
                <textarea
                  rows={2}
                  placeholder="Scope or documentation domain..."
                  value={newKbDesc}
                  onChange={(e) => setNewKbDesc(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-sm text-white placeholder-zinc-500 focus:outline-none focus:border-blue-500"
                />
              </div>
              <Button type="submit" variant="primary" size="sm" className="w-full" isLoading={isCreatingKb}>
                Create Knowledge Base
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>

      {/* Document Ingestion & Storage Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Upload Form */}
        <Card className="border-zinc-800/80 bg-zinc-900/60 backdrop-blur-md shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-white font-semibold text-sm">
              <UploadCloud className="h-4 w-4 text-emerald-400" /> Ingest New Document
            </CardTitle>
            <CardDescription className="text-zinc-400 text-xs">
              Direct upload to local storage (<code className="text-zinc-300 font-mono">data/uploads</code>)
            </CardDescription>
          </CardHeader>
          <CardContent>
            {!selectedKbId ? (
              <p className="text-xs text-amber-400 font-mono">Please select or create a Knowledge Base first.</p>
            ) : (
              <form onSubmit={handleUpload} className="space-y-4">
                {/* Drag-and-drop / file selector */}
                <div
                  onClick={() => fileInputRef.current?.click()}
                  className="border-2 border-dashed border-zinc-800 hover:border-blue-500/60 hover:bg-zinc-900/40 rounded-xl p-6 text-center cursor-pointer transition-all bg-zinc-950/40"
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.docx,.txt,.md,text/plain,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <UploadCloud className="h-7 w-7 text-zinc-400 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-zinc-200">
                    {uploadFile ? uploadFile.name : 'Select or drop document'}
                  </p>
                  <p className="text-xs text-zinc-500 mt-1 font-mono">PDF, DOCX, TXT, MD (Max 50MB)</p>
                </div>

                {uploadFile && (
                  <div className="space-y-2">
                    <div>
                      <label className="text-xs font-medium text-zinc-300 block mb-1">Document Title</label>
                      <input
                        type="text"
                        value={customTitle}
                        onChange={(e) => setCustomTitle(e.target.value)}
                        placeholder="Custom title"
                        className="w-full bg-zinc-950 border border-zinc-800 rounded-lg px-3 py-1.5 text-sm text-white focus:outline-none focus:border-blue-500"
                      />
                    </div>
                    <div className="text-xs text-zinc-400 font-mono flex items-center justify-between">
                      <span>Size: {formatFileSize(uploadFile.size)}</span>
                      <span>Format: {uploadFile.name.split('.').pop()?.toUpperCase()}</span>
                    </div>
                  </div>
                )}

                {uploadMessage && (
                  <div
                    className={`p-3 rounded-lg text-xs flex items-start gap-2 ${
                      uploadMessage.type === 'success'
                        ? 'bg-emerald-950/40 border border-emerald-800/40 text-emerald-300'
                        : 'bg-rose-950/40 border border-rose-800/40 text-rose-300'
                    }`}
                  >
                    {uploadMessage.type === 'success' ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-400" />
                    ) : (
                      <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" />
                    )}
                    <span>{uploadMessage.text}</span>
                  </div>
                )}

                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  className="w-full"
                  disabled={!uploadFile}
                  isLoading={isUploading}
                >
                  Upload & Queue Ingestion
                </Button>
              </form>
            )}
          </CardContent>
        </Card>

        {/* Documents Table */}
        <Card className="lg:col-span-2 border-zinc-800/80 bg-zinc-900/60 backdrop-blur-md shadow-sm">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-white font-semibold">Documents in Knowledge Base</CardTitle>
                <CardDescription className="text-zinc-400 text-xs">
                  {documents.length} document{documents.length === 1 ? '' : 's'} stored in local disk & ChromaDB
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {documents.length === 0 ? (
              <div className="text-center py-12 text-zinc-500 font-mono text-xs">
                No documents uploaded yet. Ingest your first PDF, DOCX, or TXT file using the form.
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm text-zinc-300">
                  <thead className="text-[11px] font-mono uppercase bg-zinc-950/80 text-zinc-400 border-b border-zinc-800">
                    <tr>
                      <th className="px-4 py-3 font-semibold">Title</th>
                      <th className="px-3 py-3 font-semibold">Format</th>
                      <th className="px-3 py-3 font-semibold">Size</th>
                      <th className="px-3 py-3 font-semibold">Status</th>
                      <th className="px-3 py-3 font-semibold">Chunks</th>
                      <th className="px-4 py-3 font-semibold text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800/60">
                    {documents.map((doc) => (
                      <tr key={doc.id} className="hover:bg-zinc-800/30 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            <FileText className="h-4 w-4 text-blue-400 shrink-0" />
                            <div className="truncate max-w-[200px]">
                              <p className="font-medium text-white truncate">{doc.title}</p>
                              <p className="text-[10px] font-mono text-zinc-500 truncate">{doc.fileKey}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <Badge variant="outline">{doc.format}</Badge>
                        </td>
                        <td className="px-3 py-3 text-xs font-mono text-zinc-400">
                          {formatFileSize(doc.metadata.fileSizeBytes)}
                        </td>
                        <td className="px-3 py-3">
                          <StatusIndicator
                            status={getStatusVariant(doc.status)}
                            label={doc.status}
                          />
                        </td>
                        <td className="px-3 py-3">
                          <button
                            onClick={() => handleViewChunks(doc)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-mono font-medium bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 transition-colors cursor-pointer"
                            title="Click to inspect chunks"
                          >
                            <Layers className="h-3 w-3 text-blue-400" />
                            <span>{doc.chunkCount} chunks</span>
                          </button>
                        </td>
                        <td className="px-4 py-3 text-right">
                          <div className="flex items-center justify-end gap-1">
                            <button
                              onClick={() => handleViewChunks(doc)}
                              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
                              title="Inspect Chunks"
                            >
                              <Layers className="h-4 w-4" />
                            </button>
                            <button
                              onClick={() => handleDeleteDoc(doc.id)}
                              className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-rose-950/30 transition-colors cursor-pointer"
                              title="Delete Document"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Chunks Inspection Drawer / Modal */}
      {selectedDocForChunks && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
          <div className="relative w-full max-w-3xl max-h-[85vh] bg-zinc-900 border border-zinc-800 rounded-2xl shadow-2xl flex flex-col overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            {/* Modal Header */}
            <div className="flex items-center justify-between p-5 border-b border-zinc-800 bg-zinc-950/60">
              <div className="flex items-center gap-3">
                <div className="p-2 rounded-lg bg-zinc-800 border border-zinc-700/60 text-blue-400">
                  <Layers className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="text-base font-semibold text-white flex items-center gap-2">
                    {selectedDocForChunks.title}
                    <Badge variant="outline">{selectedDocForChunks.format}</Badge>
                  </h3>
                  <p className="text-xs font-mono text-zinc-400">
                    ID: {selectedDocForChunks.id.slice(0, 8)}... • Status: {selectedDocForChunks.status}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleViewChunks(selectedDocForChunks)}
                  isLoading={isLoadingChunks}
                >
                  <RefreshCw className="h-3.5 w-3.5 mr-1" /> Refresh
                </Button>
                <button
                  onClick={() => setSelectedDocForChunks(null)}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Modal Content */}
            <div className="p-5 overflow-y-auto space-y-4 flex-1">
              {isLoadingChunks ? (
                <div className="py-16 text-center">
                  <RefreshCw className="h-6 w-6 animate-spin text-blue-400 mx-auto mb-2" />
                  <p className="text-xs font-mono text-zinc-400">Fetching document chunks...</p>
                </div>
              ) : chunks.length === 0 ? (
                <div className="py-16 text-center space-y-2">
                  <Layers className="h-8 w-8 text-zinc-600 mx-auto mb-2" />
                  <p className="text-sm font-semibold text-zinc-200">No chunks available yet</p>
                  <p className="text-xs text-zinc-500 font-mono max-w-sm mx-auto">
                    Background worker is processing this document (Status: {selectedDocForChunks.status}).
                  </p>
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between text-xs font-mono text-zinc-400 px-1">
                    <span>Total Chunks: <strong className="text-white">{chunks.length}</strong></span>
                    <span>Total Tokens: ~<strong className="text-white">{chunks.reduce((acc, c) => acc + c.tokenCount, 0)}</strong></span>
                  </div>

                  <div className="space-y-3">
                    {chunks.map((chunk) => (
                      <div
                        key={chunk.id}
                        className="p-4 rounded-xl bg-zinc-950 border border-zinc-800/80 space-y-2"
                      >
                        <div className="flex items-center justify-between text-xs font-mono">
                          <span className="font-semibold text-blue-400">
                            Chunk #{chunk.chunkIndex + 1}
                          </span>
                          <div className="flex items-center gap-2">
                            {chunk.pageNumber && (
                              <Badge variant="outline" className="text-[10px]">
                                Page {chunk.pageNumber}
                              </Badge>
                            )}
                            <Badge variant="outline" className="text-[10px] text-zinc-400">
                              ~{chunk.tokenCount} tokens
                            </Badge>
                          </div>
                        </div>
                        <div className="text-xs text-zinc-300 font-mono bg-zinc-900/90 p-3 rounded-lg border border-zinc-800/60 whitespace-pre-wrap max-h-48 overflow-y-auto leading-relaxed">
                          {chunk.content}
                        </div>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-4 border-t border-zinc-800 bg-zinc-950/60 flex justify-between items-center text-xs font-mono text-zinc-500">
              <span>Extracted & Chunked via BullMQ + Python Chroma Pipeline</span>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setSelectedDocForChunks(null)}
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

