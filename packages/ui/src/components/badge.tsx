import * as React from 'react';
import { cn } from '../lib/utils';

export interface BadgeProps extends React.HTMLAttributes<HTMLDivElement> {
  variant?: 'default' | 'success' | 'warning' | 'destructive' | 'outline';
}

export function Badge({ className, variant = 'default', ...props }: BadgeProps) {
  const variants = {
    default: 'bg-zinc-800/80 text-zinc-300 border-zinc-700/60 font-mono text-[11px]',
    success: 'bg-emerald-950/40 text-emerald-400 border-emerald-800/50 font-mono text-[11px]',
    warning: 'bg-amber-950/40 text-amber-400 border-amber-800/50 font-mono text-[11px]',
    destructive: 'bg-rose-950/40 text-rose-400 border-rose-800/50 font-mono text-[11px]',
    outline: 'bg-transparent border-zinc-800 text-zinc-400 font-mono text-[11px]',
  };

  return (
    <div
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors',
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}

