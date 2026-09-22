import * as React from 'react';
import { cn } from '../../lib/utils';

export interface KbdProps extends React.HTMLAttributes<HTMLElement> {}

export function Kbd({ className, children, ...props }: KbdProps) {
  return (
    <kbd
      className={cn(
        'inline-flex items-center justify-center font-mono font-medium text-[10px] text-[#526D82] bg-[#DDE6ED]/70 px-1.5 py-0.5 rounded border border-[#9DB2BF]/40 shadow-2xs select-none',
        className
      )}
      {...props}
    >
      {children}
    </kbd>
  );
}
