import React from 'react';
import { cn } from '../../lib/utils';

interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

const Input: React.FC<InputProps> = ({ label, error, className, id, ...props }) => {
  const autoId = React.useId();
  const inputId = id ?? autoId;
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={inputId} className="block text-[13px] font-semibold text-brand-text/75 ml-1">
          {label}
        </label>
      )}
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${inputId}-error` : undefined}
        className={cn(
          'w-full px-4 py-2.5 bg-white border border-brand-accent/30 rounded-xl text-brand-text shadow-[inset_0_1px_2px_color-mix(in_oklab,_var(--color-shadow-ink)_4%,_transparent)] disabled:bg-brand-bg disabled:opacity-60',
          error && 'border-red-400 bg-red-50/30',
          className
        )}
        {...props}
      />
      {error && (
        <p id={`${inputId}-error`} className="text-xs font-medium text-red-600 ml-1">
          {error}
        </p>
      )}
    </div>
  );
};

export default Input;
