import React from 'react';
import { Store } from 'lucide-react';
import { cn } from '../../lib/utils';

interface AuthLayoutProps {
  title: string;
  subtitle?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  wide?: boolean;
}

const AuthLayout: React.FC<AuthLayoutProps> = ({ title, subtitle, children, footer, wide }) => (
  <div className="min-h-screen bg-brand-bg text-brand-text flex items-start sm:items-center justify-center px-4 py-8 sm:py-12">
    <div className={cn('w-full', wide ? 'max-w-2xl' : 'max-w-md')}>
      <div className="flex items-center justify-center gap-2.5 mb-7 text-brand-accent-dark">
        <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-brand-primary to-brand-primary-dark text-brand-on-primary flex items-center justify-center shadow-[inset_0_1px_0_rgb(255_255_255/0.3),0_6px_16px_-6px_color-mix(in_oklab,_var(--color-brand-primary-dark)_80%,_transparent)]">
          <Store size={21} />
        </div>
        <span className="text-xl font-extrabold tracking-[-0.03em] text-brand-text">CRM POS</span>
      </div>
      <div className="card p-6 sm:p-9 !shadow-[var(--shadow-lift)] animate-pop-in">
        <h1 className="text-2xl sm:text-[1.7rem] text-center">{title}</h1>
        {subtitle && <div className="mt-1 text-sm text-brand-text/60 text-center">{subtitle}</div>}
        <div className="mt-6">{children}</div>
      </div>
      {footer && <div className="mt-5 text-center text-sm text-brand-text/60">{footer}</div>}
    </div>
  </div>
);

export default AuthLayout;
