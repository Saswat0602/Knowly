import * as React from 'react';
import { cn } from '../lib/utils';

export type StatusVariant = 'online' | 'processing' | 'error' | 'offline' | 'pending';

export interface StatusIndicatorProps {
  status: StatusVariant;
  label?: string;
  className?: string;
}

export function StatusIndicator({ status, label, className }: StatusIndicatorProps) {
  const colors: Record<StatusVariant, { dot: string; text: string }> = {
    online: { dot: 'bg-emerald-500', text: 'text-emerald-400' },
    processing: { dot: 'bg-amber-500', text: 'text-amber-400' },
    error: { dot: 'bg-rose-500', text: 'text-rose-400' },
    offline: { dot: 'bg-zinc-500', text: 'text-zinc-400' },
    pending: { dot: 'bg-zinc-400', text: 'text-zinc-400' },
  };

  const current = colors[status];

  return (
    <div className={cn('inline-flex items-center gap-1.5', className)}>
      <span className={cn('h-1.5 w-1.5 rounded-full shrink-0', current.dot)} />
      {label && <span className={cn('text-xs font-medium', current.text)}>{label}</span>}
    </div>
  );
}

