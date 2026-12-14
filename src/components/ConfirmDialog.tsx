import { useEffect, useId, useRef, type MouseEvent, type SyntheticEvent } from 'react';
import './ConfirmDialog.css';

export interface ConfirmDialogProps {
  isOpen: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * 汎用ネイティブ確認ダイアログ（<dialog> + showModal）
 * - 誤操作防止のため開いた際はキャンセルボタンへフォーカスし、閉じたら元の要素へ戻す
 * - Esc（cancel イベント）およびバックドロップクリックで安全にキャンセルする
 */
export function ConfirmDialog({
  isOpen,
  title,
  description,
  confirmLabel = '確認',
  cancelLabel = 'キャンセル',
  danger = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const baseId = useId();
  const titleId = `${baseId}-title`;
  const descId = `${baseId}-desc`;

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog || !isOpen) return;

    const previouslyFocused =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;

    if (!dialog.open) {
      if (typeof dialog.showModal === 'function') {
        dialog.showModal();
      } else {
        dialog.setAttribute('open', '');
      }
    }
    cancelButtonRef.current?.focus();

    return () => {
      if (dialog.open) {
        if (typeof dialog.close === 'function') {
          dialog.close();
        } else {
          dialog.removeAttribute('open');
        }
      }
      if (previouslyFocused && previouslyFocused.isConnected) {
        previouslyFocused.focus();
      }
    };
  }, [isOpen]);

  const handleDialogCancel = (e: SyntheticEvent<HTMLDialogElement>) => {
    e.preventDefault();
    onCancel();
  };

  const handleBackdropClick = (e: MouseEvent<HTMLDialogElement>) => {
    if (e.target === dialogRef.current) {
      onCancel();
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog"
      aria-labelledby={isOpen ? titleId : undefined}
      aria-describedby={isOpen ? descId : undefined}
      onCancel={handleDialogCancel}
      onClick={handleBackdropClick}
    >
      {isOpen && (
        <div className="glass confirm-dialog__card">
          <h3 id={titleId} className="confirm-dialog__title">
            {title}
          </h3>
          <p id={descId} className="confirm-dialog__desc">
            {description}
          </p>
          <div className="confirm-dialog__actions">
            <button
              ref={cancelButtonRef}
              type="button"
              className="confirm-dialog__btn confirm-dialog__btn--cancel"
              onClick={onCancel}
            >
              {cancelLabel}
            </button>
            <button
              type="button"
              className={`confirm-dialog__btn confirm-dialog__btn--confirm${danger ? ' confirm-dialog__btn--danger' : ''}`}
              onClick={onConfirm}
            >
              {confirmLabel}
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
