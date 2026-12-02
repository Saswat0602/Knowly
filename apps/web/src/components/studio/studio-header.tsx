'use client';

import * as React from 'react';
import { KnowledgeBaseDTO, RagCitationDTO, UsageSummaryDTO, UserLLMConfigDTO } from '@knowly/shared';
import { Badge, Button } from '@knowly/ui';
import { BookOpen, Building2, Coins, LogIn, Sliders, Sparkles } from 'lucide-react';
import { formatActiveModelDisplay } from './studio-config';
import { WorkspaceProfile } from '@/hooks/use-workspace-auth';

interface StudioHeaderProps {
  activeKb?: KnowledgeBaseDTO;
  documentCount: number;
  totalChunks: number;
  authProfile: WorkspaceProfile | null;
  llmConfig: UserLLMConfigDTO;
  usageSummary?: UsageSummaryDTO | null;
  showInspector: boolean;
  activeCitation: RagCitationDTO | null;
  onOpenAuth: () => void;
  onOpenSettings: () => void;
  onToggleInspector: () => void;
}

/**
 * Top navigation header displaying active KB scope, infrastructure status,
 * workspace account selector, AI provider settings trigger, and Source Inspector toggle.
 */
export function StudioHeader({
  activeKb,
  documentCount,
  totalChunks,
  authProfile,
  llmConfig,
  usageSummary,
  showInspector,
  activeCitation,
  onOpenAuth,
  onOpenSettings,
  onToggleInspector,
}: StudioHeaderProps) {
  const modelPreview = formatActiveModelDisplay(llmConfig);

  return (
    <header className="h-12 px-4 sm:px-5 border-b border-zinc-800 bg-[#0C0E14] flex items-center justify-between shrink-0 gap-4">
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="h-7 w-7 rounded-md bg-zinc-800 border border-zinc-700/80 flex items-center justify-center text-zinc-300 shrink-0">
          <Sparkles className="h-3.5 w-3.5" />
        </div>
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-semibold text-xs sm:text-sm text-white tracking-tight truncate">
            {activeKb ? activeKb.name : 'Knowly Studio'}
          </span>
          <Badge variant="outline" className="text-[10px] text-zinc-400 border-zinc-800 font-mono shrink-0">
            {documentCount} docs · {totalChunks} chunks
          </Badge>
        </div>
      </div>

      <div className="hidden md:flex items-center gap-2.5 px-3 py-1 rounded-md bg-zinc-900/60 border border-zinc-800 text-[11px] text-zinc-400 font-mono">
        <span>API:4000</span>
        <span className="text-zinc-700">·</span>
        <span>ChromaDB</span>
        <span className="text-zinc-700">·</span>
        <span>RAG:8001</span>
        {usageSummary && usageSummary.totalTokens > 0 && (
          <>
            <span className="text-zinc-700">·</span>
            <span
              className="flex items-center gap-1 text-zinc-300"
              title={`30d usage: ${usageSummary.promptTokens.toLocaleString()} prompt + ${usageSummary.completionTokens.toLocaleString()} completion tokens across ${usageSummary.totalMessages} turns`}
            >
              <Coins className="h-3 w-3 text-amber-400/80" />
              {usageSummary.totalTokens.toLocaleString()} tok · $
              {usageSummary.estimatedCostUsd.toFixed(4)}
            </span>
          </>
        )}
        <span className="text-zinc-700">·</span>
        <span className="text-emerald-400 font-sans font-medium">Ready</span>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onOpenAuth}
          className="text-xs px-2.5 py-1.5"
          title="Switch Workspace or Sign In"
        >
          <Building2 className="h-3.5 w-3.5 text-zinc-400" />
          <span className="max-w-[120px] truncate">
            {authProfile ? authProfile.organization.name : 'Demo Workspace'}
          </span>
          {authProfile ? (
            <span className="text-[10px] text-emerald-400 font-mono px-1 rounded bg-emerald-500/10">
              Signed In
            </span>
          ) : (
            <LogIn className="h-3 w-3 text-zinc-500" />
          )}
        </Button>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onOpenSettings}
          className="text-xs px-2.5 py-1.5"
          title="Configure AI Provider & Model"
        >
          <Sliders className="h-3.5 w-3.5 text-zinc-400" />
          <span className="max-w-[140px] truncate">{modelPreview.modelLabel}</span>
          {modelPreview.hasKey ? (
            <span className="text-[10px] text-emerald-400 font-mono px-1.5 py-0.2 rounded bg-emerald-500/10 border border-emerald-500/20">
              {modelPreview.providerLabel}
            </span>
          ) : modelPreview.isMock ? (
            <span className="text-[10px] text-zinc-400 font-mono px-1.5 rounded bg-zinc-800">
              Mock
            </span>
          ) : (
            <span className="text-[10px] text-amber-400/90 font-mono px-1.5 rounded bg-amber-500/10 border border-amber-500/20">
              Needs Key
            </span>
          )}
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onToggleInspector}
          className={`text-xs gap-1.5 border border-zinc-800 ${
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
    </header>
  );
}

