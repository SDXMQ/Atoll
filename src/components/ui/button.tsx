import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import { cn } from '../../lib/utils';

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl text-sm font-medium transition-all duration-200 outline-none select-none disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98] [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*="size-"])]:w-4 [&_svg:not([class*="size-"])]:h-4',
  {
    variants: {
      variant: {
        default:
          'bg-zinc-800/80 hover:bg-zinc-700/90 text-white border border-white/10 shadow-md backdrop-blur-md hover:border-white/20',
        lime:
          'bg-lime-400 hover:bg-lime-300 text-zinc-950 font-semibold shadow-lg shadow-lime-400/20 hover:shadow-lime-400/30 border border-lime-300',
        secondary:
          'bg-zinc-900/60 hover:bg-zinc-800/80 text-zinc-300 hover:text-white border border-white/5',
        outline:
          'border border-white/15 bg-transparent hover:bg-white/10 text-zinc-200 hover:text-white',
        ghost:
          'hover:bg-white/10 text-zinc-400 hover:text-white',
        destructive:
          'bg-rose-500/15 hover:bg-rose-500/25 text-rose-400 hover:text-rose-300 border border-rose-500/20',
        glass:
          'bg-zinc-900/70 hover:bg-zinc-800/80 text-white border border-white/10 backdrop-blur-xl shadow-2xl hover:border-lime-400/40',
      },
      size: {
        default: 'h-9 px-3.5 py-2',
        xs: 'h-6 px-2 text-xs rounded-lg [&_svg]:w-3 [&_svg]:h-3',
        sm: 'h-8 px-2.5 text-xs rounded-lg',
        lg: 'h-11 px-5 text-base rounded-2xl',
        icon: 'w-9 h-9 p-0',
        'icon-sm': 'w-7 h-7 p-0 rounded-lg [&_svg]:w-3.5 [&_svg]:h-3.5',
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
