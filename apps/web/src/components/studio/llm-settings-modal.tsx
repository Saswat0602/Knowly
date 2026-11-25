'use client';

import * as React from 'react';
import { UserLLMConfigDTO } from '@knowly/shared';
import { Button, Input, Modal, Select } from '@knowly/ui';
import { ExternalLink, Eye, EyeOff, Key, Sliders } from 'lucide-react';
import { PROVIDER_OPTIONS } from './studio-config';

interface LlmSettingsModalProps {
  isOpen: boolean;
  config: UserLLMConfigDTO;
  onClose: () => void;
  onSave: (nextConfig: UserLLMConfigDTO) => void;
  onReset: () => void;
}

/**
 * Client-side AI provider, API key, and model configuration dialog.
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
  const isPresetModel = activeProvider?.models.some((m) => m.id === draft.model);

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
      subtitle="Configure provider keys directly in your browser. Stored only in localStorage."
      icon={<Sliders className="h-4 w-4" />}
    >
      <form onSubmit={handleSubmit} className="p-5 space-y-4">
        <div>
          <label className="block text-xs font-medium text-zinc-300 mb-2">Select Provider</label>
          <div className="grid grid-cols-3 gap-2">
            {PROVIDER_OPTIONS.map((provider) => {
              const isSelected = draft.provider === provider.id;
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

        {draft.provider !== 'mock' && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
                <Key className="h-3.5 w-3.5 text-zinc-400" />
                <span>{activeProvider?.name} API Key</span>
              </label>
              {activeProvider?.docsUrl && (
                <a
                  href={activeProvider.docsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="text-[10px] text-zinc-400 hover:text-white flex items-center gap-1 transition-colors"
                >
                  <span>{activeProvider.docsLabel}</span>
                  <ExternalLink className="h-2.5 w-2.5" />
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
                  className="text-zinc-500 hover:text-zinc-300 cursor-pointer"
                  aria-label={showApiKey ? 'Hide API key' : 'Show API key'}
                >
                  {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              }
            />
          </div>
        )}

        <div className="space-y-2">
          <Select
            label="Model Preset or Custom ID"
            value={isPresetModel ? draft.model || '' : 'custom'}
            onChange={(e) => setDraft({ ...draft, model: e.target.value })}
          >
            {activeProvider?.models.map((m) => (
              <option key={m.id} value={m.id} className="bg-zinc-900 text-white">
                {m.name} ({m.id})
              </option>
            ))}
            <option value="custom" className="bg-zinc-900 text-white">
              Custom Model ID (type below)...
            </option>
          </Select>

          {(!isPresetModel || draft.model === 'custom') && (
            <Input
              type="text"
              inputSize="sm"
              value={draft.model === 'custom' ? '' : draft.model || ''}
              onChange={(e) => setDraft({ ...draft, model: e.target.value })}
              placeholder="e.g. meta-llama/llama-3.1-70b-instruct"
              className="font-mono"
            />
          )}
        </div>

        {(draft.provider === 'custom' || draft.baseURL) && (
          <Input
            type="text"
            label="Custom Base URL (e.g., Ollama / vLLM / LocalAI)"
            value={draft.baseURL || ''}
            onChange={(e) => setDraft({ ...draft, baseURL: e.target.value })}
            placeholder="http://localhost:11434/v1"
            className="font-mono"
          />
        )}

        <div className="p-3 rounded-lg bg-zinc-900/50 border border-zinc-800/80 text-[11px] text-zinc-400 space-y-1">
          <div className="font-semibold text-zinc-300 flex items-center gap-1.5">
            <span className="text-emerald-400">●</span> Client-Side Key Storage
          </div>
          <p className="text-[10px] text-zinc-500 leading-normal">
            Your keys are stored only in your browser&apos;s localStorage and sent only with your
            active query stream. They are never written to any database.
          </p>
        </div>

        <div className="pt-2 flex items-center justify-between border-t border-zinc-800">
          <button
            type="button"
            onClick={onReset}
            className="text-xs text-zinc-500 hover:text-zinc-300 cursor-pointer"
          >
            Reset to Default
          </button>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm">
              Save &amp; Apply
            </Button>
          </div>
        </div>
      </form>
    </Modal>
  );
}

