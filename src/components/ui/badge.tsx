import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

export const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium tracking-wide transition-colors border select-none',
  {
    variants: {
      variant: {
        default: 'border-white/10 bg-zinc-800/80 text-zinc-300',
        lime: 'border-lime-400/30 bg-lime-400/10 text-lime-400 font-semibold',
        cyan: 'border-cyan-400/30 bg-cyan-400/10 text-cyan-400',
        purple: 'border-purple-400/30 bg-purple-400/10 text-purple-300',
        amber: 'border-amber-400/30 bg-amber-400/10 text-amber-300',
        destructive: 'border-rose-400/30 bg-rose-400/10 text-rose-300',
        outline: 'border-white/15 text-zinc-400 bg-transparent',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}
