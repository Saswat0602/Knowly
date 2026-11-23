import * as React from 'react';
import { cn } from '../lib/utils';

export type StatusVariant = 'online' | 'processing' | 'error' | 'offline' | 'pending';

export interface StatusIndicatorProps {
  status: StatusVariant;
  label?: string;
  className?: string;
}

export function StatusIndicator({ status, label, className }: StatusIndicatorProps) {
  const colors: Record<StatusVariant, { dot: string; ping: string; text: string }> = {
    online: { dot: 'bg-emerald-500', ping: 'bg-emerald-400', text: 'text-emerald-400' },
    processing: { dot: 'bg-amber-500', ping: 'bg-amber-400', text: 'text-amber-400' },
    error: { dot: 'bg-rose-500', ping: 'bg-rose-400', text: 'text-rose-400' },
    offline: { dot: 'bg-zinc-500', ping: 'bg-zinc-400', text: 'text-zinc-400' },
    pending: { dot: 'bg-blue-500', ping: 'bg-blue-400', text: 'text-blue-400' },
  };

  const current = colors[status];

  return (
    <div className={cn('inline-flex items-center gap-2', className)}>
      <span className="relative flex h-2.5 w-2.5">
        {status === 'online' || status === 'processing' ? (
          <span
            className={cn('animate-ping absolute inline-flex h-full w-full rounded-full opacity-75', current.ping)}
          />
        ) : null}
        <span className={cn('relative inline-flex rounded-full h-2.5 w-2.5', current.dot)} />
      </span>
      {label && <span className={cn('text-xs font-medium', current.text)}>{label}</span>}
    </div>
  );
}

