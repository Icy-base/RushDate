import React, { useEffect, useState } from 'react';
import { AlertTriangle } from 'lucide-react';

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  open,
  title,
  description,
  confirmLabel = '確認',
  cancelLabel = '取消',
  destructive = false,
  onConfirm,
  onCancel,
}) => {
  const [rendered, setRendered] = useState(open);
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (open) {
      setRendered(true);
      const id = requestAnimationFrame(() => {
        requestAnimationFrame(() => setVisible(true));
      });
      return () => cancelAnimationFrame(id);
    } else {
      setVisible(false);
      const timer = window.setTimeout(() => setRendered(false), 220);
      return () => window.clearTimeout(timer);
    }
  }, [open]);

  if (!rendered) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
      <div
        aria-hidden="true"
        onClick={onCancel}
        className="absolute inset-0 bg-black/35 backdrop-blur-[2px] transition-opacity duration-200"
        style={{ opacity: visible ? 1 : 0 }}
      />
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="orb-confirm-title"
        className="relative z-10 w-full max-w-xs rounded-3xl bg-orb-surface-lowest text-orb-on-surface p-5 shadow-2xl border border-orb-outline-variant/40 flex flex-col gap-3"
        style={{
          opacity: visible ? 1 : 0,
          transform: visible
            ? 'scale(1) translate3d(0, 0, 0)'
            : 'scale(0.92) translate3d(0, 8px, 0)',
          transition:
            'transform 220ms cubic-bezier(0.22, 1, 0.36, 1), opacity 180ms ease-out',
        }}
      >
        <div className="flex items-start gap-3">
          <span
            className={`w-9 h-9 rounded-2xl flex items-center justify-center shrink-0 ${
              destructive
                ? 'bg-orb-error-container text-orb-on-error-container'
                : 'bg-orb-surface-mid text-orb-primary'
            }`}
          >
            <AlertTriangle className="w-4 h-4" />
          </span>
          <div className="min-w-0">
            <h3 id="orb-confirm-title" className="font-headline text-base font-bold leading-snug">
              {title}
            </h3>
            <p className="mt-1 text-xs text-orb-on-surface-variant leading-relaxed">
              {description}
            </p>
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-full bg-orb-surface-mid text-orb-on-surface text-xs font-semibold hover:bg-orb-surface-high transition-colors cursor-pointer"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`px-4 py-2 rounded-full text-xs font-semibold transition-opacity hover:opacity-90 cursor-pointer ${
              destructive
                ? 'bg-orb-error text-white'
                : 'bg-orb-primary text-orb-on-primary'
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
