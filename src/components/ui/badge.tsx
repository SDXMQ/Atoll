import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

export const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-[3px] px-2 py-0.5 text-[11px] font-medium tracking-wide transition-colors border select-none',
  {
    variants: {
      variant: {
        default: 'border-[var(--border-subtle)] bg-[var(--surface-chip)] text-[var(--ink-primary)]',
        cyan: 'border-[var(--border-strong)] bg-[var(--accent-soft)] text-[var(--accent-ink)] font-semibold',
        purple: 'border-[var(--border-strong)] bg-[var(--surface-chip)] text-[var(--ink-primary)] font-medium',
        amber: 'border-[var(--warning-border)] bg-[var(--warning-soft)] text-[var(--warning-ink)]',
        destructive: 'border-[var(--danger-border)] bg-[var(--danger-soft)] text-[var(--danger-ink)]',
        outline: 'border-[var(--border-strong)] text-[var(--ink-secondary)] bg-[var(--surface-elevated)]',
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
