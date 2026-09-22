import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

export const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-[3px] px-2 py-0.5 text-[11px] font-medium tracking-wide transition-colors border select-none',
  {
    variants: {
      variant: {
        default: 'border-[#DDE6ED] bg-[#DDE6ED]/70 text-[#27374D]',
        lime: 'border-[#27374D]/25 bg-[#27374D]/10 text-[#27374D] font-semibold',
        cyan: 'border-[#526D82]/30 bg-[#526D82]/10 text-[#526D82] font-semibold',
        purple: 'border-[#9DB2BF]/50 bg-[#9DB2BF]/20 text-[#27374D] font-medium',
        amber: 'border-amber-500/30 bg-amber-500/10 text-amber-800',
        destructive: 'border-rose-500/30 bg-rose-500/10 text-rose-700',
        outline: 'border-[#9DB2BF]/60 text-[#526D82] bg-white',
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
