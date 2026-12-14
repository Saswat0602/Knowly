'use client';

import * as React from 'react';
import type { LLMProviderType, WorkspaceProviderConfigDTO } from '@knowly/shared';
import { Badge } from 'oryn-ui/badge';
import { Button } from 'oryn-ui/button';
import { Card } from 'oryn-ui/card';
import { Input } from 'oryn-ui/input';
import { Label } from 'oryn-ui/label';
import { PasswordInput } from 'oryn-ui/password-input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'oryn-ui/select';
import { Trash2 } from 'lucide-react';
import { PROVIDER_OPTIONS } from '@/components/studio/studio-config';

interface VaultSettingsTabProps {
  vaultConfig: WorkspaceProviderConfigDTO | null;
  isSaving: boolean;
  onSave: (payload: {
    provider: LLMProviderType;
    apiKey?: string;
    model?: string;
    baseURL?: string;
    monthlyBudgetUsd?: number;
  }) => Promise<WorkspaceProviderConfigDTO | null>;
  onClear: () => Promise<boolean>;
  onToast: (message: string) => void;
}

/** AES-256-GCM encrypted workspace provider credentials & monthly USD budget cap form. */
export function VaultSettingsTab({
  vaultConfig,
  isSaving,
  onSave,
  onClear,
  onToast,
}: VaultSettingsTabProps) {
  const [provider, setProvider] = React.useState<LLMProviderType>(
    vaultConfig?.provider ?? 'openai',
  );
  const [apiKey, setApiKey] = React.useState('');
  const [model, setModel] = React.useState(vaultConfig?.model ?? '');
  const [baseURL, setBaseURL] = React.useState(vaultConfig?.baseURL ?? '');
  const [budgetUsd, setBudgetUsd] = React.useState(
    vaultConfig?.monthlyBudgetUsd !== undefined ? String(vaultConfig.monthlyBudgetUsd) : '',
  );

  React.useEffect(() => {
    if (vaultConfig) {
      setProvider(vaultConfig.provider);
      setModel(vaultConfig.model ?? '');
      setBaseURL(vaultConfig.baseURL ?? '');
      setBudgetUsd(
        vaultConfig.monthlyBudgetUsd !== undefined ? String(vaultConfig.monthlyBudgetUsd) : '',
      );
    } else {
      setModel('');
      setBaseURL('');
      setBudgetUsd('');
    }
  }, [vaultConfig]);

  const selectedProviderLabel =
    PROVIDER_OPTIONS.find((p) => p.id === provider)?.name ?? provider;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedBudget = budgetUsd.trim() ? Number(budgetUsd.trim()) : undefined;
    const saved = await onSave({
      provider,
      apiKey: apiKey.trim() || undefined,
      model: model.trim() || undefined,
      baseURL: baseURL.trim() || undefined,
      monthlyBudgetUsd:
        parsedBudget !== undefined && !Number.isNaN(parsedBudget) ? parsedBudget : undefined,
    });
    if (saved) {
      setApiKey('');
      onToast('Workspace Key Vault updated');
    }
  };

  const handleClear = async () => {
    if (await onClear()) {
      onToast('Workspace Key Vault cleared');
    }
  };

  return (
    <Card className="rounded-2xl border-white/[0.06] bg-[#10131C] p-6 max-w-2xl shadow-none">
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold text-white">Encrypted Workspace Key Vault</h2>
            <p className="text-xs text-zinc-400 mt-0.5">
              AES-256-GCM encrypted provider credentials &amp; monthly spend limit used as a fallback across the organization.
            </p>
          </div>
          {vaultConfig && (
            <Badge
              variant="success"
              size="sm"
              className="text-[11px] font-mono px-2.5 py-1 rounded-md bg-emerald-500/12 text-emerald-300 border-0 shrink-0"
            >
              {vaultConfig.hasApiKey ? `Key ${vaultConfig.maskedApiKey ?? 'Configured'}` : 'Active'}
            </Badge>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="vault-provider" className="block text-xs font-medium text-zinc-300">
              Default LLM Provider
            </Label>
            <Select value={provider} onValueChange={(v) => setProvider(v as LLMProviderType)}>
              <SelectTrigger
                id="vault-provider"
                className="h-10 bg-[#090A0F] border-white/[0.08] text-xs text-zinc-100 rounded-lg"
              >
                <SelectValue>{selectedProviderLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent className="bg-[#151823] border-white/[0.08] text-zinc-100">
                {PROVIDER_OPTIONS.map((p) => (
                  <SelectItem key={p.id} value={p.id} className="text-xs">
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="vault-model" className="text-xs font-medium text-zinc-300">
              Default Model (optional)
            </Label>
            <Input
              id="vault-model"
              placeholder="e.g. gpt-4o-mini or claude-3-5-sonnet"
              value={model}
              onChange={(e) => setModel(e.target.value)}
              className="h-10 bg-[#090A0F] border-white/[0.08] text-xs font-mono"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="vault-api-key" className="text-xs font-medium text-zinc-300">
              {vaultConfig?.hasApiKey
                ? 'Replace API Key (leave blank to keep)'
                : 'Provider API Key'}
            </Label>
            <PasswordInput
              id="vault-api-key"
              autoComplete="off"
              placeholder={vaultConfig?.maskedApiKey || 'sk-...'}
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              className="h-10 bg-[#090A0F] border-white/[0.08] text-xs font-mono"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="vault-budget" className="text-xs font-medium text-zinc-300">
              Monthly USD Budget Cap
            </Label>
            <Input
              id="vault-budget"
              type="number"
              min="0"
              step="0.5"
              placeholder="e.g. 50.00"
              value={budgetUsd}
              onChange={(e) => setBudgetUsd(e.target.value)}
              className="h-10 bg-[#090A0F] border-white/[0.08] text-xs font-mono"
            />
          </div>
        </div>

        {provider === 'custom' && (
          <div className="space-y-1.5">
            <Label htmlFor="vault-base-url" className="text-xs font-medium text-zinc-300">
              Custom OpenAI-Compatible Base URL
            </Label>
            <Input
              id="vault-base-url"
              type="url"
              placeholder="http://localhost:11434/v1"
              value={baseURL}
              onChange={(e) => setBaseURL(e.target.value)}
              className="h-10 bg-[#090A0F] border-white/[0.08] text-xs font-mono"
            />
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/[0.05]">
          {vaultConfig ? (
            <Button
              type="button"
              variant="ghost"
              size="default"
              className="h-9 text-rose-300 hover:bg-rose-500/10"
              onClick={() => void handleClear()}
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Clear Vault</span>
            </Button>
          ) : (
            <div />
          )}

          <Button
            type="submit"
            variant="default"
            size="default"
            className="h-10 px-5 text-xs font-semibold"
            loading={isSaving}
          >
            {isSaving ? 'Saving...' : 'Save Workspace Vault'}
          </Button>
        </div>
      </form>
    </Card>
  );
}

