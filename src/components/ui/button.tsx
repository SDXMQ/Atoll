import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import { cn } from '../../lib/utils';

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[4px] text-sm font-medium transition-all duration-150 outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] select-none disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98] [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*="size-"])]:w-4 [&_svg:not([class*="size-"])]:h-4',
  {
    variants: {
      variant: {
        default:
          'bg-[var(--surface-elevated)] hover:bg-[var(--surface-hover)] text-[var(--ink-primary)] border border-[var(--border-subtle)] shadow-xs hover:border-[var(--border-strong)]',
        primary:
          'bg-[var(--accent-bg)] hover:bg-[var(--accent-hover)] text-[var(--accent-fg)] font-medium shadow-sm hover:shadow',
        secondary:
          'bg-[var(--surface-chip)] hover:bg-[var(--surface-hover)] text-[var(--ink-primary)] border border-transparent',
        outline:
          'border border-[var(--border-strong)] bg-[var(--surface-elevated)] hover:bg-[var(--surface-hover)] text-[var(--ink-primary)] shadow-xs',
        ghost:
          'hover:bg-[var(--surface-hover)] text-[var(--ink-secondary)] hover:text-[var(--ink-primary)]',
        destructive:
          'bg-[var(--danger-soft)] hover:opacity-90 text-[var(--danger-ink)] border border-[var(--danger-border)]',
        glass:
          'glass-surface bg-[var(--surface-chrome)] hover:bg-[var(--surface-elevated)] text-[var(--ink-primary)] border border-[var(--border-subtle)] backdrop-blur-md shadow-xs hover:border-[var(--border-strong)]',
      },
      size: {
        default: 'min-h-9 px-3.5 py-2',
        xs: 'min-h-7 px-2.5 text-xs rounded-[3px] [&_svg]:w-3.5 [&_svg]:h-3.5',
        sm: 'min-h-8 px-2.5 text-xs rounded-[3px]',
        lg: 'min-h-11 px-5 text-base rounded-[4px]',
        icon: 'w-9 h-9 p-0',
        'icon-sm': 'w-7 h-7 p-0 rounded-[3px] hit-target-expand [&_svg]:w-3.5 [&_svg]:h-3.5',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot.Root : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref as any}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';
