import React from 'react';
import { cn } from '../../lib/utils';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'outline' | 'danger' | 'ghost';
  size?: 'sm' | 'md' | 'lg';
  isLoading?: boolean;
}

/** Soft inner highlight + warm drop shadow: gives filled buttons a little depth without changing their colour. */
const RAISED = 'shadow-[inset_0_1px_0_rgb(255_255_255/0.28),0_1px_2px_color-mix(in_oklab,_var(--color-shadow-ink)_10%,_transparent),0_4px_12px_-4px_color-mix(in_oklab,_var(--color-shadow-ink)_18%,_transparent)]';

const Button: React.FC<ButtonProps> = ({ children, variant = 'primary', size = 'md', className, isLoading, ...props }) => {
  const variants = {
    primary: cn('bg-brand-primary text-brand-on-primary hover:bg-brand-primary-dark', RAISED),
    secondary: 'bg-[var(--color-glass)] backdrop-blur text-brand-text border border-brand-accent/35 hover:border-brand-accent-dark/60 hover:bg-white shadow-[0_1px_2px_color-mix(in_oklab,_var(--color-shadow-ink)_5%,_transparent)]',
    outline: 'bg-transparent border border-brand-accent/60 text-brand-accent-dark hover:bg-brand-accent/10 hover:border-brand-accent-dark',
    danger: cn('bg-red-500 text-brand-on-primary hover:bg-red-600', RAISED),
    ghost: 'bg-transparent text-brand-text hover:bg-brand-accent/12',
  };

  const sizes = {
    sm: 'min-h-8 px-3 py-1.5 text-xs',
    md: 'min-h-10 px-4 py-2 text-sm',
    lg: 'min-h-12 px-6 py-3 text-base',
  };

  return (
    <button
      className={cn(
        'inline-flex items-center justify-center rounded-full font-semibold tracking-[-0.005em] transition-[background-color,border-color,box-shadow,transform] duration-150 active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none',
        variants[variant],
        sizes[size],
        className
      )}
      {...props}
    >
      {isLoading ? <div className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-current border-t-transparent" /> : null}
      {children}
    </button>
  );
};

export default Button;
