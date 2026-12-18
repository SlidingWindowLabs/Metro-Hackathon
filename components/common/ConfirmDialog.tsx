'use client';

import { useEffect, useId, useRef } from 'react';

export function ConfirmDialog({
  open,
  title,
  body,
  confirmLabel,
  cancelLabel = 'Cancel',
  tone = 'primary',
  pending = false,
  confirmTestId,
  onConfirm,
  onCancel,
  children,
}: {
  open: boolean;
  title: string;
  body?: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
  pending?: boolean;
  confirmTestId?: string;
  onConfirm: () => void;
  onCancel: () => void;
  children?: React.ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (open && !el.open) {
      el.showModal();
    } else if (!open && el.open) {
      el.close();
    }
  }, [open]);

  const confirmCls =
    tone === 'danger'
      ? 'bg-[#B91C1C] hover:bg-red-800 text-white'
      : 'bg-[#1D4ED8] hover:bg-[#1E40AF] text-white';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onCancel();
      }}
      className="m-auto w-[min(92vw,26rem)] rounded-xl border border-slate-200 bg-white p-6 text-slate-900 shadow-xl"
    >
      <h1 id={titleId} className="text-lg font-bold text-slate-900">
        {title}
      </h1>
      {body ? <p className="mt-2 text-sm text-slate-600">{body}</p> : null}
      {children ? <div className="mt-3">{children}</div> : null}
      <div className="mt-6 flex flex-wrap justify-end gap-2.5">
        <button
          type="button"
          autoFocus
          disabled={pending}
          onClick={onCancel}
          className="min-h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          disabled={pending}
          data-testid={confirmTestId}
          onClick={onConfirm}
          className={`min-h-11 rounded-lg px-4 text-sm font-semibold disabled:opacity-50 ${confirmCls}`}
        >
          {pending ? 'Working...' : confirmLabel}
        </button>
      </div>
    </dialog>
  );
}
