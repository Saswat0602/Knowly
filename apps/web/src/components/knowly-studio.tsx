'use client';

import * as React from 'react';
import {
  KnowledgeBaseDTO,
  DocumentDTO,
  DocumentChunkDTO,
  RagCitationDTO,
  RagQueryRequestDTO,
  DocumentStatus,
  UserLLMConfigDTO,
} from '@knowly/shared';
import {
  createKnowledgeBase,
  fetchDocuments,
  fetchDocumentChunks,
  uploadDocument,
  deleteDocument,
  streamRag,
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
  Sparkles,
  UploadCloud,
  FileText,
  FileCode,
  File,
  Trash2,
  FolderPlus,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Clock,
  Layers,
  X,
  Bot,
  User,
  ChevronRight,
  Database,
  Send,
  BookOpen,
  Search,
  Check,
  Copy,
  ChevronDown,
  SidebarClose,
  SidebarOpen,
  ArrowRight,
  ExternalLink,
  Sliders,
  Key,
  Eye,
  EyeOff,
  Settings,
} from 'lucide-react';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  citations?: RagCitationDTO[];
  latencyMs?: number;
  isStreaming?: boolean;
}

interface KnowlyStudioProps {
  initialKbs: KnowledgeBaseDTO[];
  apiOnline?: boolean;
}

const PROVIDER_OPTIONS: {
  id: 'openrouter' | 'groq' | 'gemini' | 'openai' | 'custom' | 'mock';
  name: string;
  badge: string;
  placeholder: string;
  models: { id: string; name: string }[];
}[] = [
  {
    id: 'groq',
    name: 'Groq',
    badge: 'Ultra-Fast LPU',
    placeholder: 'gsk_... (Get free key from console.groq.com)',
    models: [
      { id: 'llama-3.3-70b-versatile', name: 'Llama 3.3 70B Versatile (Fastest)' },
      { id: 'llama-3.1-8b-instant', name: 'Llama 3.1 8B Instant' },
      { id: 'deepseek-r1-distill-llama-70b', name: 'DeepSeek R1 Distill Llama 70B' },
      { id: 'mixtral-8x7b-32768', name: 'Mixtral 8x7B (32k Context)' },
    ],
  },
  {
    id: 'gemini',
    name: 'Google Gemini',
    badge: 'Google AI Studio',
    placeholder: 'AIzaSy... (Get free key from aistudio.google.com)',
    models: [
      { id: 'gemini-2.0-flash', name: 'Gemini 2.0 Flash (Recommended)' },
      { id: 'gemini-1.5-flash', name: 'Gemini 1.5 Flash' },
      { id: 'gemini-1.5-pro', name: 'Gemini 1.5 Pro' },
    ],
  },
  {
    id: 'openrouter',
    name: 'OpenRouter',
    badge: '200+ Models',
    placeholder: 'sk-or-v1-... (Get key from openrouter.ai/keys)',
    models: [
      { id: 'meta-llama/llama-3.3-70b-instruct', name: 'Llama 3.3 70B Instruct' },
      { id: 'google/gemini-2.0-flash-001', name: 'Gemini 2.0 Flash' },
      { id: 'deepseek/deepseek-chat', name: 'DeepSeek V3' },
      { id: 'anthropic/claude-3.5-sonnet', name: 'Claude 3.5 Sonnet' },
      { id: 'openai/gpt-4o-mini', name: 'GPT-4o Mini' },
    ],
  },
  {
    id: 'openai',
    name: 'OpenAI',
    badge: 'Official API',
    placeholder: 'sk-proj-... (Get key from platform.openai.com)',
    models: [
      { id: 'gpt-4o-mini', name: 'GPT-4o Mini (Cost Effective)' },
      { id: 'gpt-4o', name: 'GPT-4o Flagship' },
    ],
  },
  {
    id: 'custom',
    name: 'Custom / Local',
    badge: 'Ollama / vLLM',
    placeholder: 'Bearer token (optional for Ollama)',
    models: [
      { id: 'llama3.2', name: 'Ollama: llama3.2' },
      { id: 'mistral', name: 'Ollama: mistral' },
      { id: 'custom', name: 'Custom Model ID' },
    ],
  },
  {
    id: 'mock',
    name: 'Offline Mock',
    badge: 'Zero-Cost Local',
    placeholder: 'No key needed',
    models: [
      { id: 'mock', name: 'Deterministic Local Synthesizer' },
    ],
  },
];

const QUICK_PROMPTS = [
  'What database and vector store does Knowly use?',
  'Explain the document ingestion and chunking pipeline',
  'What are the key technical specifications of Knowly?',
  'Summarize the uploaded engineering documents',
];

export function KnowlyStudio({ initialKbs, apiOnline = true }: KnowlyStudioProps) {
  // Knowledge Base State
  const [kbs, setKbs] = React.useState<KnowledgeBaseDTO[]>(initialKbs);
  const [selectedKbId, setSelectedKbId] = React.useState<string>(
    initialKbs[0]?.id || '',
  );
  const [showCreateKb, setShowCreateKb] = React.useState(false);
  const [newKbName, setNewKbName] = React.useState('');
  const [newKbDesc, setNewKbDesc] = React.useState('');
  const [isCreatingKb, setIsCreatingKb] = React.useState(false);

  // Document State
  const [documents, setDocuments] = React.useState<DocumentDTO[]>([]);
  const [isLoadingDocs, setIsLoadingDocs] = React.useState(false);
  const [docSearchQuery, setDocSearchQuery] = React.useState('');
  const [selectedDocId, setSelectedDocId] = React.useState<string | null>(null);
  const [selectedDocChunks, setSelectedDocChunks] = React.useState<DocumentChunkDTO[]>([]);
  const [isLoadingChunks, setIsLoadingChunks] = React.useState(false);

  // Upload State
  const [isDragging, setIsDragging] = React.useState(false);
  const [isUploading, setIsUploading] = React.useState(false);
  const [uploadStatus, setUploadStatus] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement | null>(null);

  // Chat State
  const [messages, setMessages] = React.useState<ChatMessage[]>([]);
  const [inputQuery, setInputQuery] = React.useState('');
  const [isStreaming, setIsStreaming] = React.useState(false);
  const [topK, setTopK] = React.useState<number>(5);

  // Source Inspector State
  const [showInspector, setShowInspector] = React.useState(true);
  const [activeCitation, setActiveCitation] = React.useState<RagCitationDTO | null>(null);
  const [copiedText, setCopiedText] = React.useState<string | null>(null);

  // AI Provider & Key Settings State (Client-Side persisted in localStorage)
  const [showSettingsModal, setShowSettingsModal] = React.useState(false);
  const [showApiKey, setShowApiKey] = React.useState(false);
  const [llmConfig, setLlmConfig] = React.useState<UserLLMConfigDTO>({
    provider: 'groq',
    apiKey: '',
    model: 'llama-3.3-70b-versatile',
  });
  const [settingsSavedToast, setSettingsSavedToast] = React.useState<string | null>(null);

  // Load saved LLM config on mount
  React.useEffect(() => {
    try {
      const saved = localStorage.getItem('knowly_user_llm_config');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.provider) {
          setLlmConfig(parsed);
        }
      }
    } catch {
      // Ignore localStorage errors
    }
  }, []);

  const handleSelectProvider = (newProvider: UserLLMConfigDTO['provider']) => {
    const providerDef = PROVIDER_OPTIONS.find((p) => p.id === newProvider);
    setLlmConfig((prev) => ({
      ...prev,
      provider: newProvider,
      model: providerDef?.models[0]?.id || '',
    }));
  };

  const handleResetLlmConfig = () => {
    const defaultConfig: UserLLMConfigDTO = {
      provider: 'mock',
      apiKey: '',
      model: 'mock',
    };
    setLlmConfig(defaultConfig);
    try {
      localStorage.removeItem('knowly_user_llm_config');
      setSettingsSavedToast('Reset to Local Mock Synthesizer');
      setTimeout(() => setSettingsSavedToast(null), 3000);
      setShowSettingsModal(false);
    } catch {
      // Ignore
    }
  };

  const handleSaveLlmConfig = (e: React.FormEvent) => {
    e.preventDefault();
    try {
      localStorage.setItem('knowly_user_llm_config', JSON.stringify(llmConfig));
      setSettingsSavedToast(`Saved: ${llmConfig.provider.toUpperCase()} (${llmConfig.model || 'default'})`);
      setTimeout(() => setSettingsSavedToast(null), 3000);
      setShowSettingsModal(false);
    } catch {
      setSettingsSavedToast('Failed to save settings');
    }
  };

  const messagesEndRef = React.useRef<HTMLDivElement | null>(null);
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);

  // Load documents for active KB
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
    if (selectedKbId) {
      loadDocuments(selectedKbId);
    }
  }, [selectedKbId, loadDocuments]);

  // Auto-scroll chat to bottom
  React.useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isStreaming]);

  // Handle Knowledge Base Creation
  const handleCreateKb = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newKbName.trim()) return;
    setIsCreatingKb(true);
    try {
      const created = await createKnowledgeBase(newKbName.trim(), newKbDesc.trim() || undefined);
      if (created) {
        setKbs((prev) => [created, ...prev]);
        setSelectedKbId(created.id);
        setNewKbName('');
        setNewKbDesc('');
        setShowCreateKb(false);
      }
    } finally {
      setIsCreatingKb(false);
    }
  };

  // Handle File Upload
  const handleFileUpload = async (files: FileList | null) => {
    if (!files || files.length === 0 || !selectedKbId) return;
    const file = files[0];
    setIsUploading(true);
    setUploadStatus(`Uploading ${file.name}...`);

    try {
      const uploaded = await uploadDocument(file, selectedKbId);
      if (uploaded) {
        setUploadStatus(`Queued: ${file.name} for chunking & embedding`);
        await loadDocuments(selectedKbId);
        setTimeout(() => setUploadStatus(null), 4000);
      } else {
        setUploadStatus(`Failed to upload ${file.name}`);
        setTimeout(() => setUploadStatus(null), 4000);
      }
    } catch {
      setUploadStatus(`Error uploading ${file.name}`);
      setTimeout(() => setUploadStatus(null), 4000);
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  // Drag and Drop handlers
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    handleFileUpload(e.dataTransfer.files);
  };

  // Handle Document Delete
  const handleDeleteDoc = async (docId: string, title: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!window.confirm(`Delete document "${title}"?`)) return;
    const ok = await deleteDocument(docId);
    if (ok) {
      setDocuments((prev) => prev.filter((d) => d.id !== docId));
      if (selectedDocId === docId) {
        setSelectedDocId(null);
        setSelectedDocChunks([]);
      }
    }
  };

  // Handle Document Click to Inspect Chunks
  const handleInspectDoc = async (doc: DocumentDTO) => {
    setSelectedDocId(doc.id);
    setActiveCitation(null);
    setShowInspector(true);
    setIsLoadingChunks(true);
    try {
      const chunks = await fetchDocumentChunks(doc.id);
      setSelectedDocChunks(chunks);
    } catch (err) {
      console.error('Failed to load chunks:', err);
      setSelectedDocChunks([]);
    } finally {
      setIsLoadingChunks(false);
    }
  };

  // Send RAG Query
  const handleSendQuery = async (queryText?: string) => {
    const q = (queryText || inputQuery).trim();
    if (!q || !selectedKbId || isStreaming) return;

    setInputQuery('');
    const userMsgId = `user-${Date.now()}`;
    const botMsgId = `bot-${Date.now()}`;

    setMessages((prev) => [
      ...prev,
      { id: userMsgId, role: 'user', content: q },
      { id: botMsgId, role: 'assistant', content: '', isStreaming: true },
    ]);

    setIsStreaming(true);

    const req: RagQueryRequestDTO = {
      knowledgeBaseId: selectedKbId,
      query: q,
      topK,
      stream: true,
      llmConfig:
        Boolean(llmConfig.apiKey && llmConfig.apiKey.trim()) ||
        llmConfig.provider === 'mock' ||
        (llmConfig.provider === 'custom' && Boolean(llmConfig.baseURL && llmConfig.baseURL.trim()))
          ? llmConfig
          : undefined,
    };

    await streamRag(req, {
      onToken: (token: string) => {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === botMsgId
              ? { ...msg, content: msg.content + token }
              : msg,
          ),
        );
      },
      onCitations: (citations: RagCitationDTO[]) => {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === botMsgId ? { ...msg, citations } : msg,
          ),
        );
        if (citations.length > 0) {
          setActiveCitation(citations[0]);
          setSelectedDocId(null);
          setSelectedDocChunks([]);
          setShowInspector(true);
        }
      },
      onDone: (latencyMs: number) => {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === botMsgId
              ? { ...msg, latencyMs, isStreaming: false }
              : msg,
          ),
        );
        setIsStreaming(false);
      },
      onError: (err: string) => {
        setMessages((prev) =>
          prev.map((msg) =>
            msg.id === botMsgId
              ? {
                  ...msg,
                  content:
                    msg.content ||
                    `An error occurred while querying the knowledge base: ${err}`,
                  isStreaming: false,
                }
              : msg,
          ),
        );
        setIsStreaming(false);
      },
    });
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendQuery();
    }
  };

  const handleCopy = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedText(text);
    setTimeout(() => setCopiedText(null), 2000);
  };

  // Filtered documents
  const filteredDocs = React.useMemo(() => {
    if (!docSearchQuery.trim()) return documents;
    const q = docSearchQuery.toLowerCase();
    return documents.filter((d) => d.title.toLowerCase().includes(q));
  }, [documents, docSearchQuery]);

  const activeKb = kbs.find((k) => k.id === selectedKbId);
  const totalChunks = documents.reduce((acc, d) => acc + (d.chunkCount || 0), 0);

  // Helper for rendering document format icon
  const renderFormatBadge = (format: string) => {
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
  };

  // Helper for rendering document status
  const renderDocStatus = (status: DocumentStatus, chunkCount: number) => {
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
        return (
          <span className="text-[11px] text-amber-400">
            {status.toLowerCase()}...
          </span>
        );
      case DocumentStatus.FAILED:
        return (
          <span className="text-[11px] text-rose-400">
            Failed
          </span>
        );
      default:
        return (
          <span className="text-[11px] text-zinc-500 font-mono">
            Queued
          </span>
        );
    }
  };

  // Inline citation parser for assistant response
  const renderAssistantContent = (content: string, citations?: RagCitationDTO[]) => {
    if (!citations || citations.length === 0) {
      return <div className="whitespace-pre-wrap leading-relaxed text-sm text-zinc-200">{content}</div>;
    }

    // Split text by bracketed citations like [1], [2], [1, 2]
    const parts = content.split(/(\[\d+(?:,\s*\d+)*\])/g);

    return (
      <div className="whitespace-pre-wrap leading-relaxed text-sm text-zinc-200">
        {parts.map((part, i) => {
          const match = part.match(/^\[([\d,\s]+)\]$/);
          if (match) {
            const ids = match[1].split(',').map((s) => parseInt(s.trim(), 10));
            return (
              <span key={i} className="inline-flex items-center gap-1 mx-1">
                {ids.map((id) => {
                  const citation = citations.find((c) => c.citationId === id);
                  const isSelected = activeCitation?.citationId === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        if (citation) {
                          setActiveCitation(citation);
                          setSelectedDocId(null);
                          setSelectedDocChunks([]);
                          setShowInspector(true);
                        }
                      }}
                      title={citation ? `Source: ${citation.documentTitle}` : `Citation [${id}]`}
                      className={`inline-flex items-center px-1.5 py-0.5 rounded text-[11px] font-mono transition-all cursor-pointer ${
                        isSelected
                          ? 'bg-zinc-100 text-zinc-950 font-semibold shadow-xs'
                          : 'bg-zinc-800 text-zinc-300 border border-zinc-700/80 hover:bg-zinc-700 hover:text-white'
                      }`}
                    >
                      [{id}]
                    </button>
                  );
                })}
              </span>
            );
          }
          return <span key={i}>{part}</span>;
        })}
      </div>
    );
  };

  return (
    <div className="flex flex-col h-screen w-full bg-[#090A0F] overflow-hidden">
      {/* Studio Header Bar */}
      <div className="h-12 px-4 sm:px-5 border-b border-zinc-800 bg-[#0C0E14] flex items-center justify-between shrink-0 gap-4">
        {/* Left: Active Workspace Scope */}
        <div className="flex items-center gap-2.5">
          <div className="h-7 w-7 rounded-md bg-zinc-800 border border-zinc-700/80 flex items-center justify-center text-zinc-300">
            <Sparkles className="h-3.5 w-3.5" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-semibold text-xs sm:text-sm text-white tracking-tight">
                {activeKb ? activeKb.name : 'Knowly Studio'}
              </span>
              <Badge variant="outline" className="text-[10px] text-zinc-400 border-zinc-800 font-mono">
                {documents.length} docs · {totalChunks} chunks
              </Badge>
            </div>
          </div>
        </div>

        {/* Center: System Status */}
        <div className="hidden md:flex items-center gap-2.5 px-3 py-1 rounded-md bg-zinc-900/60 border border-zinc-800 text-[11px] text-zinc-400 font-mono">
          <span>API:4000</span>
          <span className="text-zinc-700">·</span>
          <span>ChromaDB</span>
          <span className="text-zinc-700">·</span>
          <span>RAG:8001</span>
          <span className="text-zinc-700">·</span>
          <span className="text-emerald-400 font-sans font-medium">Ready</span>
        </div>

        {/* Right: Actions (Model Config & Inspector Toggle) */}
        <div className="flex items-center gap-2">
          {/* AI Model & Key Configuration Trigger */}
          <button
            type="button"
            onClick={() => setShowSettingsModal(true)}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md bg-zinc-900 border border-zinc-800 text-xs text-zinc-300 hover:text-white hover:border-zinc-700 transition-all cursor-pointer font-medium"
            title="Configure AI Provider & API Key"
          >
            <Sliders className="h-3.5 w-3.5 text-zinc-400" />
            <span className="capitalize">{PROVIDER_OPTIONS.find((p) => p.id === llmConfig.provider)?.name || llmConfig.provider}</span>
            {llmConfig.apiKey && llmConfig.apiKey.trim() ? (
              <span className="text-[10px] text-emerald-400 font-mono px-1.5 py-0.2 rounded bg-emerald-500/10 border border-emerald-500/20">
                Key Active
              </span>
            ) : llmConfig.provider === 'mock' ? (
              <span className="text-[10px] text-zinc-500 font-mono px-1 rounded bg-zinc-800">
                Local Mock
              </span>
            ) : (
              <span className="text-[10px] text-amber-400/90 font-mono px-1 rounded bg-amber-500/10 border border-amber-500/20">
                Needs Key
              </span>
            )}
          </button>

          <Button
            variant="ghost"
            size="sm"
            onClick={() => setShowInspector(!showInspector)}
            className={`text-xs gap-1.5 border border-zinc-800 cursor-pointer ${
              showInspector ? 'bg-zinc-800 text-white' : 'text-zinc-400 hover:text-white'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5 text-zinc-400" />
            <span>Sources</span>
            {activeCitation && (
              <span className="text-[10px] px-1.5 py-0.2 rounded bg-zinc-700 text-zinc-200 font-mono">
                Active
              </span>
            )}
          </Button>
        </div>
      </div>

      {/* Main Studio Body: 3-Column Layout */}
      <div className="flex-1 flex overflow-hidden">
        {/* ========================================================= */}
        {/* COLUMN 1: LEFT DOCUMENT & KNOWLEDGE BASE WORKSPACE */}
        {/* ========================================================= */}
        <div className="w-72 lg:w-80 shrink-0 border-r border-zinc-800 bg-[#0B0D13] flex flex-col overflow-hidden">
          {/* Knowledge Base Selector & Creator */}
          <div className="p-3 border-b border-zinc-800 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Knowledge Base
              </span>
              <button
                type="button"
                onClick={() => setShowCreateKb(!showCreateKb)}
                className="flex items-center gap-1 text-[11px] text-zinc-400 hover:text-white font-medium cursor-pointer transition-colors"
              >
                <FolderPlus className="h-3 w-3" />
                <span>New</span>
              </button>
            </div>

            {/* KB Dropdown */}
            <div className="relative">
              <select
                value={selectedKbId}
                onChange={(e) => setSelectedKbId(e.target.value)}
                className="w-full bg-zinc-900 border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-white appearance-none cursor-pointer focus:outline-none focus:ring-1 focus:ring-zinc-600 font-medium"
              >
                {kbs.map((kb) => (
                  <option key={kb.id} value={kb.id}>
                    {kb.name} ({kb.documentCount} docs)
                  </option>
                ))}
              </select>
              <ChevronDown className="h-3.5 w-3.5 text-zinc-500 absolute right-3 top-2 pointer-events-none" />
            </div>

            {/* Inline KB Creation Form */}
            {showCreateKb && (
              <form onSubmit={handleCreateKb} className="p-2.5 rounded-lg bg-zinc-900 border border-zinc-800 space-y-2 mt-2">
                <div className="text-xs font-medium text-white">Create Knowledge Base</div>
                <input
                  type="text"
                  placeholder="e.g. Legal Compliance Docs"
                  value={newKbName}
                  onChange={(e) => setNewKbName(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-zinc-600"
                  required
                />
                <input
                  type="text"
                  placeholder="Description (optional)"
                  value={newKbDesc}
                  onChange={(e) => setNewKbDesc(e.target.value)}
                  className="w-full bg-zinc-950 border border-zinc-800 rounded px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-zinc-600"
                />
                <div className="flex items-center justify-end gap-1.5 pt-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-xs h-7 px-2"
                    onClick={() => setShowCreateKb(false)}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    className="text-xs h-7 px-3 bg-zinc-100 hover:bg-white text-zinc-900 font-medium"
                    disabled={isCreatingKb || !newKbName.trim()}
                  >
                    {isCreatingKb ? 'Creating...' : 'Create'}
                  </Button>
                </div>
              </form>
            )}
          </div>

          {/* DEDICATED PROMINENT UPLOAD DROPZONE */}
          <div className="p-3 border-b border-zinc-800">
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`border border-dashed rounded-lg p-3 text-center cursor-pointer transition-all ${
                isDragging
                  ? 'border-zinc-500 bg-zinc-800/40'
                  : 'border-zinc-800 hover:border-zinc-700 bg-zinc-900/30 hover:bg-zinc-900/60'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.txt,.md,.markdown,.json"
                className="hidden"
                onChange={(e) => handleFileUpload(e.target.files)}
                disabled={isUploading}
              />
              <div className="flex flex-col items-center gap-1">
                <div className="h-7 w-7 rounded-md bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-300">
                  <UploadCloud className="h-3.5 w-3.5" />
                </div>
                <div>
                  <div className="text-xs font-medium text-zinc-200">
                    {isUploading ? 'Uploading & Processing...' : 'Upload or Drop Documents'}
                  </div>
                  <div className="text-[11px] text-zinc-500 mt-0.5">
                    PDF, Markdown, TXT (up to 25MB)
                  </div>
                </div>
              </div>
            </div>

            {/* Upload Status Toast */}
            {uploadStatus && (
              <div className="mt-2 px-2.5 py-1.5 rounded-md bg-zinc-900 border border-zinc-700 text-[11px] text-zinc-300 flex items-center gap-2">
                <RefreshCw className="h-3 w-3 animate-spin shrink-0 text-zinc-400" />
                <span className="truncate">{uploadStatus}</span>
              </div>
            )}
          </div>

          {/* Document List Header & Search */}
          <div className="p-2.5 px-3 border-b border-zinc-800/60 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                Documents ({filteredDocs.length})
              </span>
            </div>
            <button
              type="button"
              onClick={() => selectedKbId && loadDocuments(selectedKbId)}
              className="text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
              title="Refresh documents"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isLoadingDocs ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {/* Quick Filter */}
          {documents.length > 2 && (
            <div className="px-3 pt-2">
              <div className="relative">
                <Search className="h-3 w-3 text-zinc-500 absolute left-2.5 top-2 pointer-events-none" />
                <input
                  type="text"
                  placeholder="Filter documents..."
                  value={docSearchQuery}
                  onChange={(e) => setDocSearchQuery(e.target.value)}
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-md pl-7 pr-2.5 py-1 text-[11px] text-zinc-300 focus:outline-none focus:ring-1 focus:ring-zinc-600"
                />
              </div>
            </div>
          )}

          {/* Scrollable Documents List */}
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
                  Drop a PDF or text file into the box above to index it into ChromaDB.
                </p>
              </div>
            ) : (
              filteredDocs.map((doc) => {
                const isSelected = selectedDocId === doc.id;
                return (
                  <div
                    key={doc.id}
                    onClick={() => handleInspectDoc(doc)}
                    className={`group p-2.5 rounded-lg border transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-zinc-800/80 border-zinc-600 shadow-xs'
                        : 'bg-zinc-900/40 hover:bg-zinc-800/60 border-zinc-800/80 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-start gap-2 min-w-0">
                        <div className="mt-0.5 shrink-0">
                          {renderFormatBadge(doc.format)}
                        </div>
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

                      {/* Delete button */}
                      <button
                        type="button"
                        onClick={(e) => handleDeleteDoc(doc.id, doc.title, e)}
                        className="opacity-0 group-hover:opacity-100 p-1 text-zinc-500 hover:text-rose-400 transition-all rounded hover:bg-rose-500/10 cursor-pointer"
                        title="Delete document"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Bottom Knowledge Base Metadata */}
          <div className="p-2.5 border-t border-zinc-800 bg-[#0C0E14] text-[11px] text-zinc-500 space-y-1">
            <div className="flex items-center justify-between">
              <span>Embedding Model</span>
              <span className="font-mono text-zinc-400">all-MiniLM-L6-v2</span>
            </div>
            <div className="flex items-center justify-between">
              <span>Vector Distance</span>
              <span className="font-mono text-zinc-400">Cosine (ChromaDB)</span>
            </div>
          </div>
        </div>

        {/* ========================================================= */}
        {/* COLUMN 2: CENTER AI RAG CONVERSATION & SEMANTIC SEARCH */}
        {/* ========================================================= */}
        <div className="flex-1 min-w-0 flex flex-col bg-[#090A0F]">
          {/* Subheader: Retrieval Grounding Context & Controls */}
          <div className="px-4 sm:px-6 py-2 border-b border-zinc-800 bg-[#0C0E14]/60 flex items-center justify-between text-xs">
            <div className="flex items-center gap-2 text-xs">
              <span className="text-zinc-500 font-medium">Knowledge Scope:</span>
              <span className="text-zinc-200 font-medium truncate max-w-[280px]">
                {activeKb ? activeKb.name : 'Knowledge Base'}
              </span>
            </div>

            <div className="flex items-center gap-3">
              {/* Top-K Selector */}
              <div className="flex items-center gap-1.5 text-zinc-400">
                <span className="text-[11px]">Retrieval:</span>
                <select
                  value={topK}
                  onChange={(e) => setTopK(Number(e.target.value))}
                  className="bg-zinc-900 border border-zinc-800 rounded px-2 py-0.5 text-xs text-zinc-200 cursor-pointer focus:outline-none"
                >
                  <option value={3}>Top 3 chunks</option>
                  <option value={5}>Top 5 chunks</option>
                  <option value={8}>Top 8 chunks</option>
                </select>
              </div>

              {/* Clear chat */}
              {messages.length > 0 && (
                <button
                  type="button"
                  onClick={() => setMessages([])}
                  className="text-[11px] text-zinc-500 hover:text-zinc-300 transition-colors cursor-pointer"
                >
                  Clear Chat
                </button>
              )}
            </div>
          </div>

          {/* Conversation Feed */}
          <div className="flex-1 overflow-y-auto px-4 sm:px-6 md:px-8 py-6 space-y-6">
            <div className="max-w-4xl mx-auto w-full space-y-6">
              {messages.length === 0 ? (
                /* High-Craft Empty State with Quick Prompts */
                <div className="py-10 space-y-6">
                  <div className="text-center space-y-2">
                    <div className="h-10 w-10 rounded-xl bg-zinc-800/80 border border-zinc-700/80 flex items-center justify-center text-zinc-300 mx-auto shadow-xs">
                      <Sparkles className="h-4.5 w-4.5" />
                    </div>
                    <h3 className="text-base sm:text-lg font-semibold text-white tracking-tight">
                      Ask anything across your Knowledge Base
                    </h3>
                    <p className="text-xs text-zinc-400 max-w-lg mx-auto leading-relaxed">
                      Queries are vectorized with ChromaDB, matched against your indexed document chunks, and synthesized with verifiable citations.
                    </p>
                  </div>

                  {/* Prompt Suggestion Chips */}
                  <div className="space-y-2 pt-2">
                    <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-500 text-center">
                      Suggested Technical Queries
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {QUICK_PROMPTS.map((prompt, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleSendQuery(prompt)}
                          className="flex items-center justify-between p-3 rounded-lg bg-zinc-900/60 hover:bg-zinc-800/80 border border-zinc-800 hover:border-zinc-700 text-left text-xs text-zinc-300 hover:text-white transition-all cursor-pointer group shadow-xs"
                        >
                          <span className="truncate pr-2">{prompt}</span>
                          <ArrowRight className="h-3.5 w-3.5 text-zinc-500 group-hover:text-zinc-300 shrink-0 transition-transform group-hover:translate-x-0.5" />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              ) : (
                /* Message Thread */
                messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex gap-3.5 ${
                      msg.role === 'user' ? 'justify-end' : 'justify-start w-full'
                    }`}
                  >
                    {msg.role === 'assistant' && (
                      <div className="h-7 w-7 rounded-lg bg-zinc-800 border border-zinc-700/80 flex items-center justify-center text-zinc-300 shrink-0 mt-0.5">
                        <Bot className="h-4 w-4" />
                      </div>
                    )}

                    <div
                      className={`rounded-xl px-4.5 py-3.5 space-y-2 ${
                        msg.role === 'user'
                          ? 'max-w-[80%] bg-zinc-800/90 text-zinc-100 border border-zinc-700/80 shadow-xs'
                          : 'flex-1 bg-zinc-900/70 border border-zinc-800 text-zinc-200 shadow-xs'
                      }`}
                    >
                      {msg.role === 'user' ? (
                        <div className="text-sm font-medium whitespace-pre-wrap leading-relaxed">
                          {msg.content}
                        </div>
                      ) : (
                        <>
                          {renderAssistantContent(msg.content, msg.citations)}

                          {msg.isStreaming && (
                            <span className="inline-block h-3 w-1.5 ml-1 bg-zinc-400 animate-cursor align-middle" />
                          )}

                          {/* Message Metadata & Citations List */}
                          {msg.citations && msg.citations.length > 0 && (
                            <div className="pt-2 mt-2 border-t border-zinc-800/80 flex flex-wrap items-center gap-1.5 text-xs">
                              <span className="text-[11px] text-zinc-500 font-mono">
                                Verified Evidence:
                              </span>
                              {msg.citations.map((c) => (
                                <button
                                  key={c.citationId}
                                  type="button"
                                  onClick={() => {
                                    setActiveCitation(c);
                                    setSelectedDocId(null);
                                    setSelectedDocChunks([]);
                                    setShowInspector(true);
                                  }}
                                  className={`px-2 py-0.5 rounded text-[10px] font-mono transition-all cursor-pointer ${
                                    activeCitation?.citationId === c.citationId
                                      ? 'bg-zinc-100 text-zinc-950 font-semibold'
                                      : 'bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700/80'
                                  }`}
                                >
                                  [{c.citationId}] {c.documentTitle}
                                </button>
                              ))}
                            </div>
                          )}

                          {msg.latencyMs !== undefined && (
                            <div className="flex items-center gap-2 pt-1 text-[10px] text-zinc-500 font-mono">
                              <span>⚡ Synthesized in {msg.latencyMs}ms</span>
                              <span>·</span>
                              <span>Strictly grounded</span>
                            </div>
                          )}
                        </>
                      )}
                    </div>

                    {msg.role === 'user' && (
                      <div className="h-7 w-7 rounded-lg bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-300 shrink-0 mt-0.5">
                        <User className="h-4 w-4" />
                      </div>
                    )}
                  </div>
                ))
              )}
              <div ref={messagesEndRef} />
            </div>
          </div>

          {/* Prompt Input Box */}
          <div className="p-3 sm:p-4 border-t border-zinc-800 bg-[#0C0E14]">
            <div className="max-w-4xl mx-auto w-full">
              <div className="relative rounded-xl border border-zinc-800 bg-zinc-900/90 shadow-inner focus-within:border-zinc-500 focus-within:ring-1 focus-within:ring-zinc-500/30 transition-all">
                <textarea
                  ref={textareaRef}
                  value={inputQuery}
                  onChange={(e) => setInputQuery(e.target.value)}
                  onKeyDown={handleKeyDown}
                  placeholder={`Ask a question about ${activeKb ? `"${activeKb.name}"` : 'your documents'}...`}
                  rows={2}
                  disabled={isStreaming || !selectedKbId}
                  className="w-full bg-transparent px-4 py-3 text-sm text-zinc-100 placeholder-zinc-500 resize-none focus:outline-none"
                />

                <div className="flex items-center justify-between px-3 pb-2 pt-1">
                  <div className="text-[11px] text-zinc-500 flex items-center gap-2">
                    <span className="hidden sm:inline">Press</span>
                    <kbd className="px-1.5 py-0.5 rounded bg-zinc-800 border border-zinc-700 text-[10px] text-zinc-400 font-mono">
                      ↵ Enter
                    </kbd>
                    <span className="hidden sm:inline">to send, Shift+Enter for new line</span>
                  </div>

                  <Button
                    type="button"
                    size="sm"
                    onClick={() => handleSendQuery()}
                    disabled={isStreaming || !inputQuery.trim() || !selectedKbId}
                    className="h-8 px-3.5 bg-zinc-100 hover:bg-white text-zinc-900 rounded-lg gap-1.5 text-xs font-semibold cursor-pointer shadow-xs disabled:opacity-30"
                  >
                    <span>Send</span>
                    <Send className="h-3 w-3" />
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ========================================================= */}
        {/* COLUMN 3: RIGHT SOURCE EVIDENCE & CITATION INSPECTOR */}
        {/* ========================================================= */}
        {showInspector && (
          <div className="w-80 lg:w-96 shrink-0 border-l border-zinc-800 bg-[#0B0D13] flex flex-col overflow-hidden">
            {/* Inspector Header */}
            <div className="p-3 border-b border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <BookOpen className="h-4 w-4 text-zinc-400" />
                <span className="text-xs font-semibold text-white tracking-tight">
                  Source Inspector
                </span>
              </div>
              <button
                type="button"
                onClick={() => setShowInspector(false)}
                className="text-zinc-500 hover:text-zinc-300 transition-colors p-1 rounded cursor-pointer"
                title="Collapse inspector"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {/* Inspector Content */}
            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {activeCitation ? (
                /* Active Citation View */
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
                      <div className="text-xs font-medium text-white truncate" title={activeCitation.documentTitle}>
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
                /* Selected Document Chunks View */
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-white">
                      Document Chunks ({selectedDocChunks.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setSelectedDocId(null)}
                      className="text-[11px] text-zinc-500 hover:text-zinc-300"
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
                /* Default Inspector Guide */
                <div className="py-12 px-4 text-center space-y-3 text-zinc-500">
                  <div className="h-10 w-10 rounded-xl bg-zinc-900 border border-zinc-800 flex items-center justify-center mx-auto text-zinc-600">
                    <BookOpen className="h-5 w-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-semibold text-zinc-300">
                      No Source Selected
                    </h4>
                    <p className="text-[11px] text-zinc-500 mt-1 leading-relaxed">
                      Click any citation pill like <span className="text-zinc-200 font-mono font-semibold">[1]</span> in the AI response or select a document in the left sidebar to inspect its verified vector excerpts.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Toast Notification */}
      {settingsSavedToast && (
        <div className="fixed bottom-6 right-6 z-50 flex items-center gap-2 px-4 py-2.5 rounded-lg bg-zinc-900 border border-zinc-700 text-xs text-white shadow-xl">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>{settingsSavedToast}</span>
        </div>
      )}

      {/* AI Settings Modal */}
      {showSettingsModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs">
          <div className="w-full max-w-lg rounded-xl bg-[#0F1117] border border-zinc-800 shadow-2xl overflow-hidden flex flex-col">
            {/* Modal Header */}
            <div className="p-4 border-b border-zinc-800 flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="h-8 w-8 rounded-lg bg-zinc-800 border border-zinc-700 flex items-center justify-center text-zinc-300">
                  <Sliders className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-white">AI Provider & Model Settings</h3>
                  <p className="text-[11px] text-zinc-400">Configure provider keys directly in your browser. Stored only in localStorage.</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="h-7 w-7 rounded-md hover:bg-zinc-800 text-zinc-400 hover:text-white flex items-center justify-center cursor-pointer transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSaveLlmConfig} className="p-5 space-y-4">
              {/* Provider Selector Tabs */}
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-2">
                  Select Provider
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {PROVIDER_OPTIONS.map((provider) => {
                    const isSelected = llmConfig.provider === provider.id;
                    return (
                      <button
                        key={provider.id}
                        type="button"
                        onClick={() => handleSelectProvider(provider.id)}
                        className={`p-2.5 rounded-lg border text-left transition-all cursor-pointer flex flex-col justify-between ${
                          isSelected
                            ? 'bg-zinc-800/90 border-zinc-600 text-white shadow-xs'
                            : 'bg-zinc-900/40 border-zinc-800/80 text-zinc-400 hover:text-zinc-200 hover:border-zinc-700'
                        }`}
                      >
                        <span className="text-xs font-semibold">{provider.name}</span>
                        <span className="text-[9px] font-mono text-zinc-400 mt-1">{provider.badge}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* API Key Input (Hidden for Mock) */}
              {llmConfig.provider !== 'mock' && (
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
                      <Key className="h-3.5 w-3.5 text-zinc-400" />
                      <span>{PROVIDER_OPTIONS.find((p) => p.id === llmConfig.provider)?.name} API Key</span>
                    </label>
                    {llmConfig.provider === 'groq' && (
                      <a
                        href="https://console.groq.com/keys"
                        target="_blank"
                        rel="noreferrer"
                        className="text-[10px] text-zinc-400 hover:text-white flex items-center gap-1 transition-colors"
                      >
                        <span>Get Free Groq Key</span>
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                    {llmConfig.provider === 'gemini' && (
                      <a
                        href="https://aistudio.google.com/app/apikey"
                        target="_blank"
                        rel="noreferrer"
                        className="text-[10px] text-zinc-400 hover:text-white flex items-center gap-1 transition-colors"
                      >
                        <span>Get Free Gemini Key</span>
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                    {llmConfig.provider === 'openrouter' && (
                      <a
                        href="https://openrouter.ai/keys"
                        target="_blank"
                        rel="noreferrer"
                        className="text-[10px] text-zinc-400 hover:text-white flex items-center gap-1 transition-colors"
                      >
                        <span>Get OpenRouter Key</span>
                        <ExternalLink className="h-2.5 w-2.5" />
                      </a>
                    )}
                  </div>
                  <div className="relative">
                    <input
                      type={showApiKey ? 'text' : 'password'}
                      value={llmConfig.apiKey || ''}
                      onChange={(e) => setLlmConfig({ ...llmConfig, apiKey: e.target.value })}
                      placeholder={PROVIDER_OPTIONS.find((p) => p.id === llmConfig.provider)?.placeholder || 'Enter API key...'}
                      className="w-full h-9 pl-3 pr-9 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-white placeholder:text-zinc-600 focus:outline-hidden focus:border-zinc-600 font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => setShowApiKey(!showApiKey)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-zinc-300 cursor-pointer"
                    >
                      {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
              )}

              {/* Model Selection */}
              <div>
                <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Model Preset or Custom ID
                </label>
                <div className="space-y-2">
                  <select
                    value={llmConfig.model || ''}
                    onChange={(e) => setLlmConfig({ ...llmConfig, model: e.target.value })}
                    className="w-full h-9 px-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 focus:outline-hidden focus:border-zinc-600 cursor-pointer"
                  >
                    {PROVIDER_OPTIONS.find((p) => p.id === llmConfig.provider)?.models.map((m) => (
                      <option key={m.id} value={m.id} className="bg-zinc-900 text-white">
                        {m.name} ({m.id})
                      </option>
                    ))}
                    <option value="custom" className="bg-zinc-900 text-white">
                      Custom Model ID (type below)...
                    </option>
                  </select>

                  {/* If custom is selected or model isn't in presets */}
                  {(!PROVIDER_OPTIONS.find((p) => p.id === llmConfig.provider)?.models.some((m) => m.id === llmConfig.model) ||
                    llmConfig.model === 'custom') && (
                    <input
                      type="text"
                      value={llmConfig.model === 'custom' ? '' : llmConfig.model || ''}
                      onChange={(e) => setLlmConfig({ ...llmConfig, model: e.target.value })}
                      placeholder="e.g. meta-llama/llama-3.1-70b-instruct"
                      className="w-full h-8 px-3 rounded-md bg-zinc-950 border border-zinc-800 text-xs text-white placeholder:text-zinc-600 font-mono focus:outline-hidden focus:border-zinc-600"
                    />
                  )}
                </div>
              </div>

              {/* Base URL (Optional / Custom) */}
              {(llmConfig.provider === 'custom' || llmConfig.baseURL) && (
                <div>
                  <label className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Custom Base URL (e.g., Ollama / vLLM / LocalAI)
                  </label>
                  <input
                    type="text"
                    value={llmConfig.baseURL || ''}
                    onChange={(e) => setLlmConfig({ ...llmConfig, baseURL: e.target.value })}
                    placeholder="http://localhost:11434/v1"
                    className="w-full h-9 px-3 rounded-lg bg-zinc-950 border border-zinc-800 text-xs text-white placeholder:text-zinc-600 font-mono focus:outline-hidden focus:border-zinc-600"
                  />
                </div>
              )}

              {/* Security Callout */}
              <div className="p-3 rounded-lg bg-zinc-900/50 border border-zinc-800/80 text-[11px] text-zinc-400 space-y-1">
                <div className="font-semibold text-zinc-300 flex items-center gap-1.5">
                  <span className="text-emerald-400">●</span> Client-Side Key Storage
                </div>
                <p className="text-[10px] text-zinc-500 leading-normal">
                  Your keys are stored only in your browser&apos;s localStorage and sent only with your active query stream. They are never written to any database.
                </p>
              </div>

              {/* Modal Actions */}
              <div className="pt-2 flex items-center justify-between border-t border-zinc-800">
                <button
                  type="button"
                  onClick={handleResetLlmConfig}
                  className="text-xs text-zinc-500 hover:text-zinc-300 cursor-pointer"
                >
                  Reset to Default
                </button>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => setShowSettingsModal(false)}
                    className="text-xs text-zinc-400 hover:text-white border border-zinc-800 cursor-pointer"
                  >
                    Cancel
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    className="text-xs bg-zinc-100 text-zinc-950 hover:bg-white font-medium cursor-pointer shadow-xs"
                  >
                    Save & Apply
                  </Button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
