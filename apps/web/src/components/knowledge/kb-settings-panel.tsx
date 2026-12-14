'use client';

import * as React from 'react';
import type { EmbeddingProviderType, KnowledgeBaseDTO } from '@knowly/shared';
import { Button } from 'oryn-ui/button';
import { Card } from 'oryn-ui/card';
import { Input } from 'oryn-ui/input';
import { Label } from 'oryn-ui/label';
import { Slider } from 'oryn-ui/slider';
import { Textarea } from 'oryn-ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'oryn-ui/select';

export const EMBEDDING_OPTIONS: Array<{
  provider: EmbeddingProviderType;
  label: string;
  defaultModel: string;
}> = [
  {
    provider: 'local',
    label: 'Local FastEmbed (all-MiniLM-L6-v2 · 384d)',
    defaultModel: 'all-MiniLM-L6-v2',
  },
  {
    provider: 'openai',
    label: 'OpenAI Embeddings (text-embedding-3-small · 1536d)',
    defaultModel: 'text-embedding-3-small',
  },
  {
    provider: 'ollama',
    label: 'Ollama Local (nomic-embed-text · 768d)',
    defaultModel: 'nomic-embed-text',
  },
];

interface KbSettingsPanelProps {
  activeKb: KnowledgeBaseDTO;
  onSave: (payload: {
    name: string;
    description: string;
    systemPrompt: string;
    defaultTemperature: number;
    embeddingProvider: EmbeddingProviderType;
    embeddingModel: string;
  }) => Promise<void>;
}

/** Knowledge Base identity, persona system prompt, temperature, and embedding config form. */
export function KbSettingsPanel({ activeKb, onSave }: KbSettingsPanelProps) {
  const [name, setName] = React.useState(activeKb.name);
  const [desc, setDesc] = React.useState(activeKb.description || '');
  const [prompt, setPrompt] = React.useState(activeKb.systemPrompt || '');
  const [temp, setTemp] = React.useState(activeKb.defaultTemperature ?? 0.2);
  const [embProvider, setEmbProvider] = React.useState<EmbeddingProviderType>(
    activeKb.embeddingProvider ?? 'local',
  );
  const [embModel, setEmbModel] = React.useState(activeKb.embeddingModel ?? 'all-MiniLM-L6-v2');
  const [isSaving, setIsSaving] = React.useState(false);

  React.useEffect(() => {
    setName(activeKb.name);
    setDesc(activeKb.description || '');
    setPrompt(activeKb.systemPrompt || '');
    setTemp(activeKb.defaultTemperature ?? 0.2);
    setEmbProvider(activeKb.embeddingProvider ?? 'local');
    setEmbModel(activeKb.embeddingModel ?? 'all-MiniLM-L6-v2');
  }, [activeKb]);

  const selectedEmbLabel =
    EMBEDDING_OPTIONS.find((o) => o.provider === embProvider)?.label ?? embProvider;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setIsSaving(true);
    try {
      await onSave({
        name,
        description: desc,
        systemPrompt: prompt,
        defaultTemperature: temp,
        embeddingProvider: embProvider,
        embeddingModel: embModel,
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Card className="rounded-2xl border-white/[0.06] bg-[#10131C] p-6 max-w-2xl shadow-none">
      <form onSubmit={handleSubmit} className="space-y-5">
        <div className="space-y-1">
          <h2 className="text-sm font-semibold text-white">
            Assistant Persona &amp; Vector Embeddings
          </h2>
          <p className="text-xs text-zinc-400">
            Customize domain tone, generation temperature, and per-KB embedding isolation.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="kb-edit-name" className="text-xs font-medium text-zinc-300">
              Knowledge Base Name
            </Label>
            <Input
              id="kb-edit-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="bg-[#090A0F] border-white/[0.08] text-xs"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="kb-edit-desc" className="text-xs font-medium text-zinc-300">
              Description
            </Label>
            <Input
              id="kb-edit-desc"
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder="Optional short summary"
              className="bg-[#090A0F] border-white/[0.08] text-xs"
            />
          </div>
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="kb-edit-system-prompt" className="block text-xs font-medium text-zinc-300">
            Assistant Persona Prompt
          </Label>
          <Textarea
            id="kb-edit-system-prompt"
            rows={4}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g. Respond concisely as a principal engineering architect with clear bullet points."
            className="rounded-xl bg-[#090A0F] border-white/[0.08] px-3.5 py-2.5 text-sm text-zinc-100 placeholder:text-zinc-600"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-300">
            <Label htmlFor="kb-edit-temp" className="font-medium text-xs">
              Default Temperature
            </Label>
            <span className="font-mono text-emerald-400">{temp.toFixed(1)}</span>
          </div>
          <Slider
            id="kb-edit-temp"
            min={0}
            max={1}
            step={0.1}
            value={temp}
            onValueChange={(val) => setTemp(Array.isArray(val) ? (val[0] ?? 0.2) : val)}
            aria-label="Default Temperature"
            fullWidth
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-white/[0.05]">
          <div className="space-y-1.5">
            <Label
              htmlFor="kb-edit-embedding-provider"
              className="block text-xs font-medium text-zinc-300"
            >
              Embedding Provider
            </Label>
            <Select
              value={embProvider}
              onValueChange={(val) => {
                const provider = val as EmbeddingProviderType;
                setEmbProvider(provider);
                const match = EMBEDDING_OPTIONS.find((o) => o.provider === provider);
                if (match) setEmbModel(match.defaultModel);
              }}
            >
              <SelectTrigger
                id="kb-edit-embedding-provider"
                className="h-10 bg-[#090A0F] border-white/[0.08] text-xs text-zinc-100"
              >
                <SelectValue>{selectedEmbLabel}</SelectValue>
              </SelectTrigger>
              <SelectContent className="bg-[#151823] border-white/[0.08] text-zinc-100">
                {EMBEDDING_OPTIONS.map((opt) => (
                  <SelectItem key={opt.provider} value={opt.provider} className="text-xs">
                    {opt.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="kb-edit-embedding-model" className="text-xs font-medium text-zinc-300">
              Embedding Model ID
            </Label>
            <Input
              id="kb-edit-embedding-model"
              value={embModel}
              onChange={(e) => setEmbModel(e.target.value)}
              className="h-10 bg-[#090A0F] border-white/[0.08] text-xs font-mono"
            />
          </div>
        </div>

        <div className="flex justify-end pt-2">
          <Button
            type="submit"
            variant="default"
            size="default"
            className="h-10 px-5 text-xs font-semibold"
            loading={isSaving}
            disabled={!name.trim()}
          >
            {isSaving ? 'Saving...' : 'Save Settings'}
          </Button>
        </div>
      </form>
    </Card>
  );
}

