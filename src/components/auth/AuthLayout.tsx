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
      <div className="flex items-center justify-center gap-2 mb-6 text-brand-accent-dark">
        <div className="w-10 h-10 rounded-xl bg-brand-accent text-white flex items-center justify-center shadow-sm">
          <Store size={20} />
        </div>
        <span className="text-lg font-bold tracking-tight text-brand-text">CRM POS</span>
      </div>
      <div className="card p-6 sm:p-8 shadow-md">
        <h1 className="text-2xl font-bold text-center">{title}</h1>
        {subtitle && <div className="mt-1 text-sm text-brand-text/60 text-center">{subtitle}</div>}
        <div className="mt-6">{children}</div>
      </div>
      {footer && <div className="mt-5 text-center text-sm text-brand-text/60">{footer}</div>}
    </div>
  </div>
);

export default AuthLayout;
