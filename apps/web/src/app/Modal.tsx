import type { KeyboardEvent, ReactNode, RefObject } from 'react';
import './modal.css';

interface ModalProps {
  modal: RefObject<HTMLDialogElement | null>;
  labelledBy: string;
  /** A locked dialog cannot be closed by Escape or the backdrop. */
  locked?: boolean;
  onClose: () => void;
  children: ReactNode;
}

/** A native modal. The padding is on the inner wrapper, so a click on it is not on the backdrop. */
export function Modal({ modal, labelledBy, locked = false, onClose, children }: ModalProps) {
  const onKeyDown = (e: KeyboardEvent) => {
    // the app's shortcuts must not act on the project behind the dialog
    e.stopPropagation();
    if (e.key === 'Escape' && locked) e.preventDefault();
  };
  return (
    <dialog
      ref={modal}
      className="modal"
      aria-labelledby={labelledBy}
      onKeyDown={onKeyDown}
      onCancel={(e) => {
        if (locked) e.preventDefault();
      }}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === modal.current && !locked) modal.current.close();
      }}
    >
      <div className="modal-body">{children}</div>
    </dialog>
  );
}
