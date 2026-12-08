import { useId, useRef } from 'react';
import { useDialogFocus } from '../useDialogFocus';

export type ConfirmDialogProps = {
  title: string;
  description?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  /** `danger` is used for irreversible actions such as clearing a career. */
  tone?: 'primary' | 'danger';
  onConfirm: () => void;
  onCancel: () => void;
};

/** Accessible confirmation dialog that replaces `window.confirm`. */
export function ConfirmDialog({ title, description, confirmLabel = '确认', cancelLabel = '取消', tone = 'primary', onConfirm, onCancel }: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLElement | null>(null);
  useDialogFocus(dialogRef, onCancel);
  const titleId = useId();
  const descriptionId = useId();
  return <div className="modal-backdrop confirm-dialog-backdrop" role="presentation">
    <section ref={dialogRef} className="modal confirm-dialog" role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={description ? descriptionId : undefined}>
      <h3 id={titleId}>{title}</h3>
      {description && <p id={descriptionId}>{description}</p>}
      <div className="confirm-dialog__actions">
        <button type="button" className="button button--secondary" onClick={onCancel}>{cancelLabel}</button>
        <button type="button" className={`button ${tone === 'danger' ? 'button--dark' : 'button--primary'}`} onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </section>
  </div>;
}
