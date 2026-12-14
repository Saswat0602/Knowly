'use client';

import * as React from 'react';
import type { EmbeddingProviderType, KnowledgeBaseDTO } from '@knowly/shared';
import { Button } from 'oryn-ui/button';
import { Input } from 'oryn-ui/input';
import { Label } from 'oryn-ui/label';
import { Modal } from 'oryn-ui/modal';
import { Textarea } from 'oryn-ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from 'oryn-ui/select';
import { EMBEDDING_OPTIONS } from './kb-settings-panel';

interface CreateKbModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCreate: (
    name: string,
    description?: string,
    systemPrompt?: string | null,
    defaultTemperature?: number | null,
    embeddingProvider?: EmbeddingProviderType,
    embeddingModel?: string,
  ) => Promise<KnowledgeBaseDTO | null>;
  onCreated: (kb: KnowledgeBaseDTO) => void;
}

/** Modal dialog for provisioning a new Knowledge Base with optional persona and embedding provider. */
export function CreateKbModal({
  isOpen,
  onClose,
  onCreate,
  onCreated,
}: CreateKbModalProps) {
  const [name, setName] = React.useState('');
  const [desc, setDesc] = React.useState('');
  const [prompt, setPrompt] = React.useState('');
  const [embProvider, setEmbProvider] = React.useState<EmbeddingProviderType>('local');
  const [embModel, setEmbModel] = React.useState('all-MiniLM-L6-v2');
  const [isCreating, setIsCreating] = React.useState(false);

  const selectedEmbLabel =
    EMBEDDING_OPTIONS.find((o) => o.provider === embProvider)?.label ?? embProvider;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setIsCreating(true);
    try {
      const created = await onCreate(name, desc, prompt, 0.2, embProvider, embModel);
      if (created) {
        setName('');
        setDesc('');
        setPrompt('');
        onCreated(created);
        onClose();
      }
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Create Knowledge Base"
      size="md"
      backgroundColor="#12151E"
      borderColor="#27272A"
      textColor="#F4F4F5"
      overlayBlur
      className="rounded-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="kb-create-name" className="text-xs font-medium text-zinc-300">
            Knowledge Base Name
          </Label>
          <Input
            id="kb-create-name"
            placeholder="e.g. Engineering Architecture"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="bg-[#090A0F] border-white/[0.08] text-xs"
            required
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="kb-create-desc" className="text-xs font-medium text-zinc-300">
            Description (optional)
          </Label>
          <Input
            id="kb-create-desc"
            placeholder="Short summary of documents inside"
            value={desc}
            onChange={(e) => setDesc(e.target.value)}
            className="bg-[#090A0F] border-white/[0.08] text-xs"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="kb-create-prompt" className="block text-xs font-medium text-zinc-300">
            Persona Prompt (optional)
          </Label>
          <Textarea
            id="kb-create-prompt"
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="e.g. Answer as a principal systems engineer..."
            className="rounded-xl bg-[#090A0F] border-white/[0.08] px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-600"
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="kb-create-embedding" className="block text-xs font-medium text-zinc-300">
            Embedding Model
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
              id="kb-create-embedding"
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
        <div className="flex justify-end gap-2.5 pt-2 border-t border-white/[0.06]">
          <Button
            type="button"
            variant="outline"
            size="default"
            className="h-9"
            onClick={onClose}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            variant="default"
            size="default"
            className="h-9"
            loading={isCreating}
            disabled={!name.trim()}
          >
            {isCreating ? 'Creating...' : 'Create Knowledge Base'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}

