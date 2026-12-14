'use client';

import * as React from 'react';
import type { KnowledgeBaseDTO } from '@knowly/shared';
import { Button } from 'oryn-ui/button';
import { Card } from 'oryn-ui/card';
import { Check, Copy, ExternalLink } from 'lucide-react';

interface KbWidgetPanelProps {
  activeKb: KnowledgeBaseDTO;
  onGenerateToken: () => Promise<KnowledgeBaseDTO | null>;
  onRevokeToken: () => Promise<KnowledgeBaseDTO | null>;
  onToast: (message: string) => void;
}

/** Public share token controls and copyable embeddable iframe snippet. */
export function KbWidgetPanel({
  activeKb,
  onGenerateToken,
  onRevokeToken,
  onToast,
}: KbWidgetPanelProps) {
  const [isMutating, setIsMutating] = React.useState(false);
  const [copiedKey, setCopiedKey] = React.useState<'url' | 'iframe' | null>(null);

  const origin =
    typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000';
  const widgetUrl = activeKb.publicShareToken
    ? `${origin}/widget/${activeKb.publicShareToken}`
    : '';
  const iframeCode = activeKb.publicShareToken
    ? `<iframe src="${widgetUrl}" width="420" height="620" style="border:0;border-radius:14px;" title="${activeKb.name} Assistant"></iframe>`
    : '';

  const copyText = (key: 'url' | 'iframe', value: string) => {
    void navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  return (
    <Card className="rounded-2xl border-white/[0.06] bg-[#10131C] p-6 space-y-5 max-w-2xl shadow-none">
      <div className="space-y-1">
        <h2 className="text-sm font-semibold text-white">
          Public Chat Widget &amp; Embed Link
        </h2>
        <p className="text-xs text-zinc-400 leading-relaxed">
          Share an unauthenticated, read-only chat interface scoped strictly to{' '}
          <span className="text-zinc-200 font-medium">{activeKb.name}</span>. Rate limits apply
          automatically and private conversations are never stored.
        </p>
      </div>

      {activeKb.publicShareToken ? (
        <div className="space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs text-zinc-400">
              <span className="font-medium text-zinc-300">Public Widget URL</span>
              <a
                href={`/widget/${activeKb.publicShareToken}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-emerald-400 hover:text-emerald-300"
              >
                <span>Open in New Tab</span>
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            </div>
            <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
              <code className="flex-1 px-3 py-2.5 rounded-xl bg-[#090A0F] font-mono text-xs text-zinc-200 truncate">
                {widgetUrl}
              </code>
              <Button
                type="button"
                size="default"
                variant="secondary"
                className="h-9 shrink-0"
                onClick={() => copyText('url', widgetUrl)}
              >
                {copiedKey === 'url' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedKey === 'url' ? 'Copied' : 'Copy URL'}</span>
              </Button>
            </div>
          </div>

          <div className="space-y-2">
            <div className="text-xs font-medium text-zinc-300">Embed Iframe Snippet</div>
            <pre className="p-3.5 rounded-xl bg-[#090A0F] font-mono text-xs text-zinc-300 overflow-x-auto whitespace-pre-wrap break-all">
              {iframeCode}
            </pre>
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <Button
                type="button"
                size="default"
                variant="secondary"
                className="h-9"
                onClick={() => copyText('iframe', iframeCode)}
              >
                {copiedKey === 'iframe' ? (
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedKey === 'iframe' ? 'Snippet Copied' : 'Copy Embed Code'}</span>
              </Button>

              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="default"
                  variant="ghost"
                  className="h-9"
                  disabled={isMutating}
                  onClick={async () => {
                    setIsMutating(true);
                    try {
                      await onGenerateToken();
                      onToast('Share token rotated');
                    } finally {
                      setIsMutating(false);
                    }
                  }}
                >
                  Rotate Link
                </Button>
                <Button
                  type="button"
                  size="default"
                  variant="destructive"
                  className="h-9"
                  disabled={isMutating}
                  onClick={async () => {
                    setIsMutating(true);
                    try {
                      await onRevokeToken();
                      onToast('Public widget access revoked');
                    } finally {
                      setIsMutating(false);
                    }
                  }}
                >
                  Revoke Access
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="pt-2">
          <Button
            type="button"
            size="default"
            variant="default"
            className="h-10 px-5"
            loading={isMutating}
            onClick={async () => {
              setIsMutating(true);
              try {
                await onGenerateToken();
                onToast('Public widget enabled');
              } finally {
                setIsMutating(false);
              }
            }}
          >
            {isMutating ? 'Generating...' : 'Enable Public Chat Widget'}
          </Button>
        </div>
      )}
    </Card>
  );
}

