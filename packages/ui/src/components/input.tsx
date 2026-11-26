import * as React from 'react';
import { cn } from '../lib/utils';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  inputSize?: 'sm' | 'md';
  startAdornment?: React.ReactNode;
  endAdornment?: React.ReactNode;
}

/**
 * Reusable themed text input primitive with optional adornments and label.
 */
export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, label, inputSize = 'md', startAdornment, endAdornment, id, ...props }, ref) => {
    const sizeStyles = inputSize === 'sm' ? 'h-8 text-xs px-2.5' : 'h-9 text-xs px-3';

    const inputEl = (
      <div className="relative flex items-center w-full">
        {startAdornment && (
          <div className="absolute left-2.5 flex items-center pointer-events-none text-zinc-500">
            {startAdornment}
          </div>
        )}
        <input
          id={id}
          ref={ref}
          className={cn(
            'w-full rounded-lg bg-[#0A0C12] border border-zinc-700/80 text-zinc-100 placeholder:text-zinc-500 hover:border-zinc-600 focus:outline-none focus:border-zinc-400 focus:ring-1 focus:ring-zinc-400/30 transition-colors disabled:opacity-50',
            sizeStyles,
            startAdornment && 'pl-8',
            endAdornment && 'pr-9',
            className,
          )}
          {...props}
        />
        {endAdornment && (
          <div className="absolute right-2.5 flex items-center text-zinc-500">
            {endAdornment}
          </div>
        )}
      </div>
    );

    if (!label) return inputEl;

    return (
      <div className="space-y-1.5 w-full">
        <label htmlFor={id} className="block text-xs font-medium text-zinc-300">
          {label}
        </label>
        {inputEl}
      </div>
    );
  },
);

Input.displayName = 'Input';

