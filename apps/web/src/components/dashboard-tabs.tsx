'use client';

import * as React from 'react';
import { KnowledgeBaseDTO } from '@knowly/shared';
import { KnowledgeBaseManager } from './knowledge-base-section';
import { RagChatSection } from './rag-chat-section';
import { FolderKanban, MessageSquareCode, Sparkles } from 'lucide-react';
import { Badge } from '@knowly/ui';

interface DashboardTabsProps {
  initialKbs: KnowledgeBaseDTO[];
}

export function DashboardTabs({ initialKbs }: DashboardTabsProps) {
  const [activeTab, setActiveTab] = React.useState<'ingestion' | 'chat'>('chat');

  return (
    <div className="space-y-6">
      {/* Tab Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-zinc-800 pb-3">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className={`flex items-center gap-2.5 px-4 py-2.5 rounded-xl font-medium text-sm transition-all ${
              activeTab === 'chat'
                ? 'bg-blue-600 text-white shadow-lg shadow-blue-500/20'
                : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
            }`}
          >
            <MessageSquareCode className="h-4 w-4" />
            <span>AI Knowledge Chat (RAG)</span>
            <Badge variant="outline" className="text-[10px] ml-1 bg-blue-950/40 text-blue-300 border-blue-800/60">
              Milestone 3
            </Badge>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('ingestion')}
            className={`flex items-center gap-2.5 px-4 py-2.5 rounded-xl font-medium text-sm transition-all ${
              activeTab === 'ingestion'
                ? 'bg-zinc-800 text-white shadow-md'
                : 'text-zinc-400 hover:text-white hover:bg-zinc-900'
            }`}
          >
            <FolderKanban className="h-4 w-4" />
            <span>Knowledge Bases & Ingestion</span>
            <span className="text-xs text-zinc-400 ml-1">
              ({initialKbs.reduce((acc, kb) => acc + kb.documentCount, 0)} docs)
            </span>
          </button>
        </div>

        <div className="text-xs text-zinc-500 flex items-center gap-2">
          <Sparkles className="h-3.5 w-3.5 text-blue-400" />
          <span>Grounded retrieval across ChromaDB & PostgreSQL</span>
        </div>
      </div>

      {/* Tab Panels */}
      {activeTab === 'chat' ? (
        <RagChatSection knowledgeBases={initialKbs} />
      ) : (
        <KnowledgeBaseManager initialKbs={initialKbs} />
      )}
    </div>
  );
}

