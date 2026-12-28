import React, { useEffect, useId } from 'react';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  children: React.ReactNode;
  className?: string;
}

/** Ids of the open dialogs, bottom → top. */
const openStack: string[] = [];

const Modal: React.FC<ModalProps> = ({ isOpen, onClose, title, children, className }) => {
  const titleId = useId();

  useEffect(() => {
    if (!isOpen) return;
    // Stacked dialogs (e.g. the QR over «Продати сертифікат»): only the top one reacts to Esc,
    // and the page scrolls again only when the last one closes.
    openStack.push(titleId);
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && openStack[openStack.length - 1] === titleId && onClose();
    document.addEventListener('keydown', onKey);
    return () => {
      openStack.splice(openStack.lastIndexOf(titleId), 1);
      if (!openStack.length) document.body.style.overflow = 'unset';
      document.removeEventListener('keydown', onKey);
    };
  }, [isOpen, onClose, titleId]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 sm:p-6">
      <div className="absolute inset-0 bg-brand-text/35 backdrop-blur-[3px] animate-fade-in" onClick={onClose} />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cn(
          'relative bg-brand-card w-full max-w-2xl max-h-[90vh] overflow-hidden rounded-[1.25rem] border border-white/60 shadow-[var(--shadow-float)] flex flex-col animate-pop-in',
          className
        )}
      >
        <div className="flex items-center justify-between gap-4 px-6 py-5 border-b border-brand-accent/20 bg-gradient-to-b from-white/60 to-transparent">
          <h3 id={titleId} className="text-lg sm:text-xl font-bold text-brand-text tracking-[-0.02em]">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрити"
            className="shrink-0 p-2 rounded-xl text-brand-text/55 hover:text-brand-text hover:bg-brand-accent/15 transition-colors"
          >
            <X size={20} />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-6">{children}</div>
      </div>
    </div>
  );
};

export default Modal;
