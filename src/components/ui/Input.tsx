import { forwardRef, useId } from 'react';
import clsx from 'clsx';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  icon?: React.ReactNode;
  hint?: string;
  /** 'sm' for dense filter-bar inputs. Defaults to 'md'. Not the native `size` attribute. */
  uiSize?: 'sm' | 'md';
}

const uiSizeStyles = {
  sm: 'py-1.5 text-sm',
  md: 'py-2 text-sm',
};

const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, icon, hint, uiSize = 'md', className, ...props }, ref) => {
    const id = useId();
    const inputId = props.id ?? id;
    const describedBy = error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined;
    return (
      <div className="space-y-1.5">
        {label && (
          <label htmlFor={inputId} className="block text-sm font-medium" style={{ color: '#0F172A' }}>
            {label}
          </label>
        )}
        <div className="relative">
          {icon && (
            <div className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
              {icon}
            </div>
          )}
          <input
            ref={ref}
            id={inputId}
            aria-invalid={error ? true : undefined}
            aria-describedby={describedBy}
            className={clsx(
              'w-full rounded-control border transition-[border-color,box-shadow] duration-200 bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#0F766E]/30',
              uiSizeStyles[uiSize],
              icon ? 'pl-10 pr-4' : 'px-4',
              error ? 'border-red-400' : 'border-gray-200 focus:border-[#0F766E]',
              className
            )}
            style={{ color: '#0F172A' }}
            {...props}
          />
        </div>
        {error && <p id={`${inputId}-error`} role="alert" className="text-xs text-red-600">{error}</p>}
        {hint && !error && <p id={`${inputId}-hint`} className="text-xs text-gray-500">{hint}</p>}
      </div>
    );
  }
);

Input.displayName = 'Input';
export default Input;
