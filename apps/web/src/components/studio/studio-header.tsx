'use client';

import * as React from 'react';
import Link from 'next/link';
import { KnowledgeBaseDTO, RagCitationDTO, UsageSummaryDTO, UserLLMConfigDTO } from '@knowly/shared';
import { Button } from '@knowly/ui';
import { BookOpen, Building2, Coins, FileText, FlaskConical, BarChart3, LogIn, Plug, Sliders } from 'lucide-react';
import { formatActiveModelDisplay } from './studio-config';
import { KnowlyLogo } from './knowly-logo';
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
  onOpenIntegrations: () => void;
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
  onOpenIntegrations,
  onToggleInspector,
}: StudioHeaderProps) {
  const modelPreview = formatActiveModelDisplay(llmConfig);

  return (
    <header className="h-12 px-4 sm:px-5 border-b border-white/[0.06] bg-[#0B0C11] flex items-center justify-between shrink-0 gap-4">
      <div className="flex items-center gap-2.5 min-w-0">
        <KnowlyLogo className="h-7 w-7 shrink-0" />
        <div className="flex items-center gap-2 min-w-0">
          <span className="font-semibold text-xs sm:text-sm text-white tracking-tight truncate">
            {activeKb ? activeKb.name : 'Knowly Studio'}
          </span>
          <span className="text-[11px] text-zinc-500 font-mono shrink-0">
            {documentCount} docs · {totalChunks} chunks
          </span>
        </div>
      </div>

      <div className="hidden md:flex items-center gap-2.5 px-3 py-1 rounded-full bg-white/[0.03] text-[11px] text-zinc-400 font-mono">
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

      <div className="flex items-center gap-1.5 shrink-0">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onOpenAuth}
          className="text-xs px-2.5 py-1.5 text-zinc-300 hover:bg-white/[0.06]"
          title="Switch Workspace or Sign In"
        >
          <Building2 className="h-3.5 w-3.5 text-zinc-400" />
          <span className="max-w-[120px] truncate">
            {authProfile ? authProfile.organization.name : 'Demo Workspace'}
          </span>
          {authProfile ? (
            <span className="text-[10px] text-emerald-400 font-mono px-1.5 py-0.5 rounded-full bg-emerald-500/10">
              Signed In
            </span>
          ) : (
            <LogIn className="h-3 w-3 text-zinc-500" />
          )}
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onOpenSettings}
          className="text-xs px-2.5 py-1.5 text-zinc-300 hover:bg-white/[0.06]"
          title="Configure AI Provider & Model"
        >
          <Sliders className="h-3.5 w-3.5 text-zinc-400" />
          <span className="max-w-[140px] truncate">{modelPreview.modelLabel}</span>
          {modelPreview.hasKey ? (
            <span className="text-[10px] text-emerald-400 font-mono px-1.5 py-0.5 rounded-full bg-emerald-500/10">
              {modelPreview.providerLabel}
            </span>
          ) : modelPreview.isMock ? (
            <span className="text-[10px] text-zinc-400 font-mono px-1.5 py-0.5 rounded-full bg-white/[0.06]">
              Mock
            </span>
          ) : (
            <span className="text-[10px] text-amber-400/90 font-mono px-1.5 py-0.5 rounded-full bg-amber-500/10">
              Needs Key
            </span>
          )}
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onOpenIntegrations}
          className="text-xs px-2.5 py-1.5 text-zinc-300 hover:bg-white/[0.06]"
          title="API Keys, MCP Server/Client & Data Connectors"
        >
          <Plug className="h-3.5 w-3.5 text-emerald-400" />
          <span className="hidden lg:inline">MCP &amp; Connectors</span>
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onToggleInspector}
          className={`text-xs gap-1.5 ${
            showInspector ? 'bg-white/[0.08] text-white' : 'text-zinc-400 hover:text-white hover:bg-white/[0.05]'
          }`}
        >
          <BookOpen className="h-3.5 w-3.5 text-zinc-400" />
          <span>Sources</span>
          {activeCitation && (
            <span className="text-[10px] px-1.5 py-0.5 rounded-full bg-white/[0.1] text-zinc-200 font-mono">
              Active
            </span>
          )}
        </Button>

        <Link
          href="/evaluations"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs text-zinc-400 hover:text-white hover:bg-white/[0.05] transition-colors"
          title="RAG Evaluation Studio"
        >
          <FlaskConical className="h-3.5 w-3.5 text-zinc-400" />
          <span className="hidden sm:inline">Evals</span>
        </Link>

        <Link
          href="/analytics"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs text-zinc-400 hover:text-white hover:bg-white/[0.05] transition-colors"
          title="Usage & Latency Analytics"
        >
          <BarChart3 className="h-3.5 w-3.5 text-zinc-400" />
          <span className="hidden sm:inline">Analytics</span>
        </Link>

        <Link
          href="/docs"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs text-zinc-400 hover:text-white hover:bg-white/[0.05] transition-colors"
          title="Read Knowly Documentation"
        >
          <FileText className="h-3.5 w-3.5 text-zinc-400" />
          <span className="hidden sm:inline">Docs</span>
        </Link>
      </div>
    </header>
  );
}

