import * as React from 'react';
import { cn } from '../../lib/utils';

export interface KbdProps extends React.HTMLAttributes<HTMLElement> {}

export function Kbd({ className, children, ...props }: KbdProps) {
  return (
    <kbd
      className={cn(
        'inline-flex items-center justify-center font-mono font-medium text-[10px] text-zinc-400 bg-white/10 px-1.5 py-0.5 rounded border border-white/10 shadow-xs select-none',
        className
      )}
      {...props}
    >
      {children}
    </kbd>
  );
}
