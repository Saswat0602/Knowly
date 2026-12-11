'use client';

import * as React from 'react';
import { UserLLMConfigDTO } from '@knowly/shared';
import { Button, Input } from '@knowly/ui';
import { Modal } from 'oryn-ui/modal';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'oryn-ui/select';
import { Check, Cpu, ExternalLink, Eye, EyeOff, Key, ShieldCheck } from 'lucide-react';
import { formatActiveModelDisplay, PROVIDER_OPTIONS } from './studio-config';

interface LlmSettingsModalProps {
  isOpen: boolean;
  config: UserLLMConfigDTO;
  onClose: () => void;
  onSave: (nextConfig: UserLLMConfigDTO) => void;
  onReset: () => void;
}

/**
 * Client-side AI provider, API key, and model configuration dialog with live preview.
 */
export function LlmSettingsModal({
  isOpen,
  config,
  onClose,
  onSave,
  onReset,
}: LlmSettingsModalProps) {
  const [draft, setDraft] = React.useState<UserLLMConfigDTO>(config);
  const [showApiKey, setShowApiKey] = React.useState(false);

  React.useEffect(() => {
    if (isOpen) {
      setDraft(config);
      setShowApiKey(false);
    }
  }, [isOpen, config]);

  const activeProvider = PROVIDER_OPTIONS.find((p) => p.id === draft.provider);
  const selectedPresetModel = activeProvider?.models.find((m) => m.id === draft.model);
  const isPresetModel = Boolean(selectedPresetModel);
  const modelSelectDisplay = selectedPresetModel
    ? `${selectedPresetModel.name} (${selectedPresetModel.id})`
    : 'Custom Model ID (enter below)...';
  const preview = formatActiveModelDisplay(draft);

  const handleSelectProvider = (providerId: UserLLMConfigDTO['provider']) => {
    const providerDef = PROVIDER_OPTIONS.find((p) => p.id === providerId);
    setDraft((prev) => ({
      ...prev,
      provider: providerId,
      model: providerDef?.models[0]?.id || '',
    }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(draft);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="AI Provider & Model Settings"
      size="lg"
      backgroundColor="#12151E"
      borderColor="#27272A"
      textColor="#F4F4F5"
      overlayBlur
      className="max-h-[90vh] overflow-y-auto rounded-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="p-3.5 rounded-xl bg-[#0B0D13] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-8 w-8 rounded-lg bg-white/[0.05] flex items-center justify-center text-emerald-400 shrink-0">
              <Cpu className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="text-[11px] uppercase tracking-wider font-semibold text-zinc-500">
                Active Model Preview
              </div>
              <div className="text-xs font-semibold text-white truncate">
                {activeProvider?.name || draft.provider} · {preview.modelLabel}
              </div>
            </div>
          </div>

          {draft.provider === 'mock' ? (
            <span className="px-2 py-0.5 rounded-full bg-zinc-800 border border-zinc-700 text-[10px] font-mono text-zinc-300 shrink-0">
              Zero-Cost Local
            </span>
          ) : preview.hasKey || (draft.provider === 'custom' && Boolean(draft.baseURL?.trim())) ? (
            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-[10px] font-mono text-emerald-300 shrink-0">
              Ready
            </span>
          ) : (
            <span className="px-2 py-0.5 rounded-full bg-amber-500/15 border border-amber-500/30 text-[10px] font-mono text-amber-300 shrink-0">
              Key Needed (Falls Back to Mock)
            </span>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-zinc-200 mb-2">Select AI Provider</label>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {PROVIDER_OPTIONS.map((provider) => {
              const isSelected = draft.provider === provider.id;
              return (
                <button
                  key={provider.id}
                  type="button"
                  onClick={() => handleSelectProvider(provider.id)}
                  className={`p-3 rounded-xl text-left transition-all cursor-pointer flex flex-col justify-between gap-1 ${
                    isSelected
                      ? 'bg-white/[0.1] ring-1 ring-white/25 text-white shadow-sm'
                      : 'bg-[#0B0D13] text-zinc-300 hover:text-white hover:bg-white/[0.05]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold truncate">{provider.name}</span>
                    {isSelected && <Check className="h-3.5 w-3.5 text-emerald-400 shrink-0" />}
                  </div>
                  <span className="text-[10px] font-mono text-zinc-400">{provider.badge}</span>
                </button>
              );
            })}
          </div>
        </div>

        {draft.provider !== 'mock' && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-zinc-200 flex items-center gap-1.5">
                <Key className="h-3.5 w-3.5 text-zinc-400" />
                <span>{activeProvider?.name} API Key</span>
              </label>
              {activeProvider?.docsUrl && (
                <a
                  href={activeProvider.docsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[11px] text-sky-400 hover:text-sky-300 flex items-center gap-1 transition-colors"
                >
                  <span>{activeProvider.docsLabel}</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
            <Input
              type={showApiKey ? 'text' : 'password'}
              value={draft.apiKey || ''}
              onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
              placeholder={activeProvider?.placeholder || 'Enter API key...'}
              className="font-mono"
              endAdornment={
                <button
                  type="button"
                  onClick={() => setShowApiKey(!showApiKey)}
                  className="text-zinc-400 hover:text-white cursor-pointer"
                  aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
                >
                  {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              }
            />
          </div>
        )}

        <div className="space-y-2">
          <label htmlFor="llm-model-select" className="block text-xs font-medium text-zinc-300">
            Model Selection
          </label>
          <Select
            value={isPresetModel ? draft.model || '' : 'custom'}
            onValueChange={(val) => setDraft({ ...draft, model: val })}
          >
            <SelectTrigger
              id="llm-model-select"
              className="h-10 bg-[#0A0C12] border-zinc-700/70 text-zinc-100 text-xs rounded-lg"
            >
              <SelectValue placeholder="Choose a model...">{modelSelectDisplay}</SelectValue>
            </SelectTrigger>
            <SelectContent className="bg-[#12151E] border-zinc-700/80 text-zinc-100">
              {activeProvider?.models.map((m) => (
                <SelectItem
                  key={m.id}
                  value={m.id}
                  className="text-xs focus:bg-zinc-800 focus:text-white"
                >
                  {m.name} ({m.id})
                </SelectItem>
              ))}
              <SelectItem
                value="custom"
                className="text-xs focus:bg-zinc-800 focus:text-white"
              >
                Custom Model ID (enter below)...
              </SelectItem>
            </SelectContent>
          </Select>

          {(!isPresetModel || draft.model === 'custom') && (
            <Input
              type="text"
              inputSize="sm"
              value={draft.model === 'custom' ? '' : draft.model || ''}
              onChange={(e) => setDraft({ ...draft, model: e.target.value })}
              placeholder="e.g. anthropic/claude-3.5-sonnet"
              className="font-mono"
            />
          )}
        </div>

        {(draft.provider === 'custom' || draft.baseURL) && (
          <Input
            type="text"
            label="Custom Base URL (Ollama / vLLM / LocalAI)"
            value={draft.baseURL || ''}
            onChange={(e) => setDraft({ ...draft, baseURL: e.target.value })}
            placeholder="http://localhost:11434/v1"
            className="font-mono"
          />
        )}

        <div className="p-3.5 rounded-xl bg-white/[0.03] text-xs text-zinc-300 flex items-start gap-2.5">
          <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0 mt-0.5" />
          <p className="text-[11px] text-zinc-400 leading-relaxed">
            Keys remain strictly in your browser&apos;s <span className="font-mono text-zinc-300">localStorage</span> and are forwarded only on active query streams—never saved in PostgreSQL.
          </p>
        </div>

        <div className="pt-3 flex items-center justify-between border-t border-white/[0.06]">
          <button
            type="button"
            onClick={onReset}
            className="text-xs text-zinc-400 hover:text-white cursor-pointer transition-colors"
          >
            Reset to Local Mock
          </button>
          <div className="flex items-center gap-2.5">
            <Button type="button" variant="outline" size="md" className="h-9" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="md" className="h-9">
              Save &amp; Apply
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}
