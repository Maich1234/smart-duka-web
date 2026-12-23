import { forwardRef } from 'react';
import clsx from 'clsx';

type Variant = 'primary' | 'secondary' | 'outline' | 'ghost' | 'danger';
type Size = 'sm' | 'md' | 'lg' | 'icon';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  children: React.ReactNode;
}

const variantStyles: Record<Variant, string> = {
  primary: 'bg-[#0F766E] text-white hover:bg-[#115E59] border border-[#0F766E]',
  secondary: 'bg-[#CCFBF1] text-[#0F766E] hover:bg-[#99F6E4] border border-[#CCFBF1]',
  outline: 'bg-transparent text-[#0F766E] border border-[#0F766E] hover:bg-[#CCFBF1]',
  ghost: 'bg-transparent text-gray-600 border border-transparent hover:bg-gray-100',
  danger: 'bg-red-600 text-white hover:bg-red-700 border border-red-600',
};

const sizeStyles: Record<Size, string> = {
  sm: 'px-2.5 py-1 text-xs rounded-control',
  md: 'px-3.5 py-2 text-sm rounded-control',
  lg: 'px-5 py-2.5 text-base rounded-control',
  icon: 'min-h-11 min-w-11 p-1.5 rounded-control',
};

const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'primary', size = 'md', loading, children, className, disabled, ...props }, ref) => {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        aria-busy={loading || undefined}
        className={clsx(
          'inline-flex min-h-11 items-center justify-center gap-2 select-none touch-manipulation font-semibold transition-[background-color,border-color,color,box-shadow,transform] duration-200 active:scale-[0.99] motion-reduce:transition-none motion-reduce:active:scale-100 disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E] focus-visible:ring-offset-2',
          variantStyles[variant],
          sizeStyles[size],
          className
        )}
        {...props}
      >
        {loading && (
          <span aria-hidden="true" className="h-4 w-4 shrink-0 rounded-full border-2 border-current/30 border-t-current motion-safe:animate-spin" />
        )}
        {children}
      </button>
    );
  }
);

Button.displayName = 'Button';
export default Button;
