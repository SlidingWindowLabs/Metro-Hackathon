'use client';

import { useEffect, useId, useRef } from 'react';
import { Button } from '@/components/ui/button';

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

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onCancel();
      }}
      className="m-auto w-[min(92vw,28rem)] rounded-xl border border-hairline bg-raised p-6 text-ink shadow-md"
    >
      <h1 id={titleId} className="font-display text-lg font-bold text-ink">
        {title}
      </h1>
      {body ? <p className="mt-2 text-sm text-muted-foreground">{body}</p> : null}
      {children ? <div className="mt-3">{children}</div> : null}
      <div className="mt-6 flex flex-wrap justify-end gap-2.5">
        <Button
          type="button"
          variant="outline"
          autoFocus
          disabled={pending}
          onClick={onCancel}
        >
          {cancelLabel}
        </Button>
        <Button
          type="button"
          variant={tone === 'danger' ? 'destructive' : 'default'}
          disabled={pending}
          data-testid={confirmTestId}
          onClick={onConfirm}
        >
          {pending ? 'Working...' : confirmLabel}
        </Button>
      </div>
    </dialog>
  );
}
