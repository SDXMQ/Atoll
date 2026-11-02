import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { Slot } from 'radix-ui';
import { cn } from '../../lib/utils';

export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[4px] text-sm font-medium transition-all duration-150 outline-none focus-visible:ring-2 focus-visible:ring-[#27374D] select-none disabled:pointer-events-none disabled:opacity-50 active:scale-[0.98] [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*="size-"])]:w-4 [&_svg:not([class*="size-"])]:h-4',
  {
    variants: {
      variant: {
        default:
          'bg-white hover:bg-[#DDE6ED]/70 text-[#27374D] border border-[#DDE6ED] shadow-xs hover:border-[#9DB2BF]/60',
        primary:
          'bg-[#27374D] hover:bg-[#526D82] text-white font-medium shadow-sm hover:shadow',
        lime:
          'bg-[#27374D] hover:bg-[#526D82] text-white font-medium shadow-sm',
        secondary:
          'bg-[#DDE6ED]/80 hover:bg-[#DDE6ED] text-[#27374D] border border-transparent',
        outline:
          'border border-[#9DB2BF]/60 bg-white/80 hover:bg-[#DDE6ED]/60 text-[#27374D] shadow-xs',
        ghost:
          'hover:bg-[#DDE6ED]/60 text-[#526D82] hover:text-[#27374D]',
        destructive:
          'bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200',
        glass:
          'bg-white/90 hover:bg-white text-[#27374D] border border-[#DDE6ED] backdrop-blur-md shadow-xs hover:border-[#9DB2BF]',
      },
      size: {
        default: 'h-9 px-3.5 py-2',
        xs: 'h-6 px-2 text-xs rounded-[3px] [&_svg]:w-3 [&_svg]:h-3',
        sm: 'h-8 px-2.5 text-xs rounded-[3px]',
        lg: 'h-11 px-5 text-base rounded-[4px]',
        icon: 'w-9 h-9 p-0',
        'icon-sm': 'w-7 h-7 p-0 rounded-[3px] [&_svg]:w-3.5 [&_svg]:h-3.5',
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
