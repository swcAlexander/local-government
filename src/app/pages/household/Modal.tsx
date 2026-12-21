'use client';

import { ReactNode, useEffect, useRef } from 'react';
import styles from './modal.module.scss';

type Props = {
  title: string;
  busy?: boolean;
  onClose: () => void;
  children: ReactNode;
};

const Modal = ({ title, busy = false, onClose, children }: Props) => {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className={styles.dialog}
      aria-label={title}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          if (!busy) onClose();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <button type="button" className={styles.close} onClick={onClose} disabled={busy} aria-label="Закрити">
        ×
      </button>
      {children}
    </dialog>
  );
};

export default Modal;
