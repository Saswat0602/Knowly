import * as React from 'react';
import { cn } from '../lib/utils';

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label?: string;
  selectSize?: 'sm' | 'md';
}

/**
 * Reusable themed select dropdown primitive.
 */
export const Select = React.forwardRef<HTMLSelectElement, SelectProps>(
  ({ className, label, selectSize = 'md', id, children, ...props }, ref) => {
    const sizeStyles = selectSize === 'sm' ? 'h-7 text-xs px-2' : 'h-9 text-xs px-3';

    const selectEl = (
      <select
        id={id}
        ref={ref}
        className={cn(
          'w-full rounded-lg bg-zinc-950 border border-zinc-800 text-zinc-200 focus:outline-none focus:border-zinc-600 focus:ring-1 focus:ring-zinc-600/40 cursor-pointer transition-colors disabled:opacity-50',
          sizeStyles,
          className,
        )}
        {...props}
      >
        {children}
      </select>
    );

    if (!label) return selectEl;

    return (
      <div className="space-y-1.5 w-full">
        <label htmlFor={id} className="block text-xs font-medium text-zinc-300">
          {label}
        </label>
        {selectEl}
      </div>
    );
  },
);

Select.displayName = 'Select';

