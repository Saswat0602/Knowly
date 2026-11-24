'use client';

import * as React from 'react';
import { KnowledgeBaseDTO } from '@knowly/shared';
import { KnowledgeBaseManager } from './knowledge-base-section';
import { RagChatSection } from './rag-chat-section';
import {
  MessageSquareCode,
  FolderKanban,
  Files,
  Database,
  Layers,
  Sparkles,
} from 'lucide-react';

interface DashboardTabsProps {
  initialKbs: KnowledgeBaseDTO[];
  apiOnline?: boolean;
}

export function DashboardTabs({ initialKbs, apiOnline = true }: DashboardTabsProps) {
  const [activeTab, setActiveTab] = React.useState<'chat' | 'documents'>('chat');

  const totalDocs = initialKbs.reduce((acc, kb) => acc + kb.documentCount, 0);

  return (
    <div className="space-y-6">
      {/* Top Application Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-800/80 pb-4">
        {/* Navigation Pills */}
        <div className="flex items-center gap-2 bg-zinc-950/80 p-1 rounded-xl border border-zinc-800">
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-xs transition-all cursor-pointer ${
              activeTab === 'chat'
                ? 'bg-zinc-800 text-white shadow-xs border border-zinc-700/80'
                : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60'
            }`}
          >
            <MessageSquareCode className="h-3.5 w-3.5 text-blue-400" />
            <span>AI Search & Assistant</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('documents')}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg font-medium text-xs transition-all cursor-pointer ${
              activeTab === 'documents'
                ? 'bg-zinc-800 text-white shadow-xs border border-zinc-700/80'
                : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/60'
            }`}
          >
            <Files className="h-3.5 w-3.5 text-emerald-400" />
            <span>Documents & Ingestion</span>
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-zinc-900 text-zinc-400 border border-zinc-800">
              {totalDocs}
            </span>
          </button>
        </div>

        {/* Global Summary Stats */}
        <div className="flex items-center gap-4 text-xs text-zinc-400 font-mono">
          <div className="flex items-center gap-1.5">
            <Database className="h-3.5 w-3.5 text-zinc-500" />
            <span>{initialKbs.length} Knowledge Base{initialKbs.length === 1 ? '' : 's'}</span>
          </div>
          <span className="text-zinc-700">•</span>
          <div className="flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5 text-zinc-500" />
            <span>ChromaDB Vector Store</span>
          </div>
        </div>
      </div>

      {/* Main Active View */}
      {activeTab === 'chat' ? (
        <RagChatSection knowledgeBases={initialKbs} />
      ) : (
        <KnowledgeBaseManager initialKbs={initialKbs} />
      )}
    </div>
  );
}
