import React from 'react';
import { CheckCircle2 } from 'lucide-react';

export const Section: React.FC<{ icon: React.ReactNode; title: string; description?: string; children: React.ReactNode; id?: string }> = ({ icon, title, description, children, id }) => (
  <section id={id} className="card p-5 sm:p-6 scroll-mt-20">
    <h2 className="flex items-center gap-2 text-base font-bold">
      {icon}
      {title}
    </h2>
    {description && <p className="text-sm text-brand-text/55 mt-1">{description}</p>}
    <div className="mt-5">{children}</div>
  </section>
);

export const Saved: React.FC<{ show: boolean; text?: string }> = ({ show, text = 'Збережено' }) =>
  show ? (
    <span className="inline-flex items-center gap-1 text-sm text-green-700" role="status">
      <CheckCircle2 size={16} /> {text}
    </span>
  ) : null;
