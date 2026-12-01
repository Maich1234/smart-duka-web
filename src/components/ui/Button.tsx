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
  icon: 'p-1.5 rounded-control',
};

const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ variant = 'primary', size = 'md', loading, children, className, disabled, ...props }, ref) => {
    return (
      <button
        ref={ref}
        disabled={disabled || loading}
        className={clsx(
          'inline-flex items-center justify-center gap-2 font-semibold transition-[background-color,border-color,color,transform] duration-150 motion-reduce:transition-none disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-[#0F766E] focus:ring-offset-1',
          variantStyles[variant],
          sizeStyles[size],
          className
        )}
        {...props}
      >
        {loading && (
          <span aria-hidden="true" className="w-4 h-4 border-2 border-current/30 border-t-current rounded-full motion-safe:animate-spin" />
        )}
        {children}
      </button>
    );
  }
);

Button.displayName = 'Button';
export default Button;
