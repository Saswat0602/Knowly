'use client';

import * as React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { UserLLMConfigDTO } from '@knowly/shared';
import { Button } from 'oryn-ui/button';
import { Badge } from 'oryn-ui/badge';
import { Separator } from 'oryn-ui/separator';
import { Sheet, SheetContent, SheetDescription, SheetTitle } from 'oryn-ui/sheet';
import {
  BarChart3,
  BookOpen,
  Building2,
  Database,
  FlaskConical,
  Menu,
  MessageSquare,
  Plug,
  Shield,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { useWorkspaceAuth, WorkspaceProfile } from '@/hooks/use-workspace-auth';
import { KnowlyLogo } from '@/components/studio/knowly-logo';
import { WorkspaceAuthModal } from '@/components/studio/workspace-auth-modal';
import { LlmSettingsModal } from '@/components/studio/llm-settings-modal';
import { formatActiveModelDisplay } from '@/components/studio/studio-config';

const LLM_STORAGE_KEY = 'knowly_user_llm_config';
const DEFAULT_LLM_CONFIG: UserLLMConfigDTO = {
  provider: 'mock',
  apiKey: '',
  model: 'mock',
};

interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const PRIMARY_NAV: NavItem[] = [
  { href: '/', label: 'Chat', icon: MessageSquare },
  { href: '/knowledge', label: 'Knowledge', icon: Database },
  { href: '/integrations', label: 'Integrations', icon: Plug },
  { href: '/evaluations', label: 'Evaluations', icon: FlaskConical },
  { href: '/analytics', label: 'Analytics', icon: BarChart3 },
  { href: '/operations', label: 'Operations', icon: Shield },
  { href: '/docs', label: 'Docs', icon: BookOpen },
];

interface AppShellProps {
  title: string;
  subtitle?: string;
  headerLeft?: React.ReactNode;
  headerRight?: React.ReactNode;
  sidebarSlot?: React.ReactNode;
  fullHeight?: boolean;
  /** Optional shared auth & LLM state from parent workspace (e.g. Chat studio) */
  authProfile?: WorkspaceProfile | null;
  llmConfig?: UserLLMConfigDTO;
  onOpenAuth?: () => void;
  onOpenSettings?: () => void;
  onWorkspaceChanged?: () => void;
  children: React.ReactNode;
}

/**
 * Shared responsive multi-page shell providing clean left-rail navigation across
 * Chat, Knowledge, Integrations, Evaluations, Analytics, Operations, and Docs.
 */
export function AppShell({
  title,
  subtitle,
  headerLeft,
  headerRight,
  sidebarSlot,
  fullHeight = false,
  authProfile: externalAuthProfile,
  llmConfig: externalLlmConfig,
  onOpenAuth: externalOpenAuth,
  onOpenSettings: externalOpenSettings,
  onWorkspaceChanged,
  children,
}: AppShellProps) {
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [showAuthModal, setShowAuthModal] = React.useState(false);
  const [showLlmModal, setShowLlmModal] = React.useState(false);
  const [localLlmConfig, setLocalLlmConfig] = React.useState<UserLLMConfigDTO>(DEFAULT_LLM_CONFIG);

  const internalAuth = useWorkspaceAuth(
    React.useCallback(async () => {
      onWorkspaceChanged?.();
    }, [onWorkspaceChanged]),
  );

  React.useEffect(() => {
    if (externalLlmConfig) return;
    try {
      const saved = localStorage.getItem(LLM_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as UserLLMConfigDTO;
        if (parsed?.provider) setLocalLlmConfig(parsed);
      }
    } catch {
      // Ignore storage errors
    }
  }, [externalLlmConfig]);

  const activeProfile =
    externalAuthProfile !== undefined ? externalAuthProfile : internalAuth.authProfile;
  const activeLlm = externalLlmConfig ?? localLlmConfig;
  const modelPreview = formatActiveModelDisplay(activeLlm);

  const handleOpenAuth = () => {
    if (externalOpenAuth) {
      externalOpenAuth();
    } else {
      internalAuth.setAuthError(null);
      setShowAuthModal(true);
    }
  };

  const handleOpenSettings = () => {
    if (externalOpenSettings) {
      externalOpenSettings();
    } else {
      setShowLlmModal(true);
    }
  };

  const railContent = (
    <div className="flex flex-col h-full bg-[#0C0E14] text-zinc-200 select-none">
      <div className="h-14 px-4 flex items-center justify-between border-b border-white/[0.05] shrink-0">
        <Link href="/" className="flex items-center gap-2.5 group min-w-0">
          <KnowlyLogo className="h-7 w-7 shrink-0" />
          <div className="min-w-0">
            <span className="font-semibold text-sm text-white tracking-tight block leading-none">
              Knowly
            </span>
            <span className="text-[11px] text-zinc-500 block mt-0.5 truncate">
              Knowledge AI
            </span>
          </div>
        </Link>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          onClick={() => setMobileMenuOpen(false)}
          className="lg:hidden h-8 w-8 text-zinc-400 hover:text-white hover:bg-white/[0.06]"
          aria-label="Close navigation"
        >
          <X className="h-4 w-4" />
        </Button>
      </div>

      <nav className="px-3 py-3 space-y-1 shrink-0" aria-label="Primary navigation">
        {PRIMARY_NAV.map((item) => {
          const Icon = item.icon;
          const isActive =
            item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setMobileMenuOpen(false)}
              className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-xs font-medium transition-colors ${
                isActive
                  ? 'bg-white/[0.09] text-white'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-white/[0.04]'
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  isActive ? 'text-emerald-400' : 'text-zinc-500'
                }`}
              />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      {sidebarSlot && (
        <div className="flex-1 min-h-0 flex flex-col border-t border-white/[0.05] overflow-hidden">
          {sidebarSlot}
        </div>
      )}

      {!sidebarSlot && <div className="flex-1" />}

      <Separator className="bg-white/[0.05]" />
      <div className="p-3 pb-16 space-y-1.5 shrink-0">
        <Button
          type="button"
          variant="ghost"
          onClick={handleOpenSettings}
          className="w-full h-auto justify-between gap-2 px-3 py-2.5 rounded-lg text-xs text-zinc-300 hover:text-white hover:bg-white/[0.05]"
          title="Configure AI Provider & Model"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <SlidersHorizontal className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
            <span className="truncate font-medium">{modelPreview.modelLabel}</span>
          </span>
          <Badge
            variant={
              modelPreview.hasKey
                ? 'success'
                : modelPreview.isMock
                  ? 'secondary'
                  : 'warning'
            }
            size="sm"
            className="text-[10px] font-mono px-1.5 py-0.5 rounded-md shrink-0"
          >
            {modelPreview.isMock ? 'Mock' : modelPreview.providerLabel}
          </Badge>
        </Button>

        <Button
          type="button"
          variant="ghost"
          onClick={handleOpenAuth}
          className="w-full h-auto justify-between gap-2 px-3 py-2.5 rounded-lg text-xs text-zinc-300 hover:text-white hover:bg-white/[0.05]"
          title="Switch Workspace or Sign In"
        >
          <span className="flex items-center gap-2.5 min-w-0">
            <Building2 className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
            <span className="truncate font-medium">
              {activeProfile ? activeProfile.organization.name : 'Demo Workspace'}
            </span>
          </span>
          <span
            className={`h-2 w-2 rounded-full shrink-0 ${
              activeProfile ? 'bg-emerald-400' : 'bg-zinc-600'
            }`}
          />
        </Button>
      </div>
    </div>
  );

  return (
    <div
      className={`flex w-full bg-[#090A0F] text-zinc-100 ${
        fullHeight ? 'h-screen overflow-hidden' : 'min-h-screen'
      }`}
    >
      {/* Desktop persistent left rail */}
      <aside className="hidden lg:flex lg:w-60 shrink-0 border-r border-white/[0.05] flex-col">
        {railContent}
      </aside>

      {/* Mobile & tablet slide-over drawer */}
      <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <SheetContent
          side="left"
          showCloseButton={false}
          className="w-68 max-w-[85vw] p-0 bg-[#0C0E14] border-white/[0.08] lg:hidden"
        >
          <SheetTitle className="sr-only">Navigation Menu</SheetTitle>
          <SheetDescription className="sr-only">Primary application navigation</SheetDescription>
          {railContent}
        </SheetContent>
      </Sheet>

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="min-h-14 px-4 sm:px-6 py-2.5 border-b border-white/[0.05] bg-[#0B0C11]/80 backdrop-blur-sm flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden h-9 w-9 bg-white/[0.05] hover:bg-white/[0.09] text-zinc-200 shrink-0"
              aria-label="Open navigation"
            >
              <Menu className="h-4 w-4" />
            </Button>
            <div className="min-w-0">
              <h1 className="text-sm font-semibold text-white tracking-tight truncate">{title}</h1>
              {subtitle && (
                <p className="text-xs text-zinc-400 truncate hidden xl:block">{subtitle}</p>
              )}
            </div>
            {headerLeft}
          </div>

          {headerRight && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">{headerRight}</div>
          )}
        </header>

        <div className={`flex-1 min-w-0 ${fullHeight ? 'flex overflow-hidden' : 'flex flex-col'}`}>
          {children}
        </div>
      </div>

      {!externalOpenAuth && (
        <WorkspaceAuthModal
          isOpen={showAuthModal}
          authProfile={internalAuth.authProfile}
          authError={internalAuth.authError}
          isSubmitting={internalAuth.isSubmitting}
          onClearError={() => internalAuth.setAuthError(null)}
          onClose={() => setShowAuthModal(false)}
          onAuthenticate={internalAuth.authenticate}
          onLogout={internalAuth.logout}
        />
      )}

      {!externalOpenSettings && (
        <LlmSettingsModal
          isOpen={showLlmModal}
          config={localLlmConfig}
          onClose={() => setShowLlmModal(false)}
          onSave={(next) => {
            try {
              localStorage.setItem(LLM_STORAGE_KEY, JSON.stringify(next));
            } catch {
              // Ignore
            }
            setLocalLlmConfig(next);
            setShowLlmModal(false);
          }}
          onReset={() => {
            try {
              localStorage.removeItem(LLM_STORAGE_KEY);
            } catch {
              // Ignore
            }
            setLocalLlmConfig(DEFAULT_LLM_CONFIG);
            setShowLlmModal(false);
          }}
        />
      )}
    </div>
  );
}

