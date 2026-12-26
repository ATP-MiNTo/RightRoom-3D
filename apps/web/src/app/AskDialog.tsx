import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import type { Question } from './ask';
import { Modal } from './Modal';

function AskDialog({
  question: { message, initial },
  onDone,
}: {
  question: Question;
  onDone: (answer: string | null) => void;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const first = useRef<HTMLInputElement & HTMLButtonElement>(null);
  const answer = useRef<string | null>(null);
  const [text, setText] = useState(initial ?? '');
  const isText = initial !== undefined;
  const close = () => modal.current?.close();

  useEffect(() => {
    modal.current?.showModal();
    first.current?.focus();
    if (first.current instanceof HTMLInputElement) first.current.select();
  }, []);

  return (
    <Modal modal={modal} labelledBy="ask-message" onClose={() => onDone(answer.current)}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          answer.current = text;
          close();
        }}
      >
        {isText ? (
          <label className="ask-field">
            <span id="ask-message">{message}</span>
            <input ref={first} value={text} onChange={(e) => setText(e.target.value)} />
          </label>
        ) : (
          <p className="modal-message" id="ask-message">
            {message}
          </p>
        )}
        <div className="modal-actions">
          {/* a confirmation starts on Cancel, so a stray Enter removes nothing */}
          <button type="button" ref={isText ? undefined : first} onClick={close}>
            Cancel
          </button>
          <button type="submit" className="modal-primary">
            OK
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** Shows one question above everything else, including an open dialog. */
export function showAsk(question: Question): Promise<string | null> {
  const focused = document.activeElement;
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  // window shortcuts must not see keys, wherever the focus is; typing, Enter, Tab and Escape are
  // default actions and still work
  const block = (e: KeyboardEvent) => e.stopPropagation();
  window.addEventListener('keydown', block, true);
  return new Promise((resolve) => {
    const done = (answer: string | null) => {
      window.removeEventListener('keydown', block, true);
      // not while React is still handling the event that closed the dialog
      queueMicrotask(() => {
        root.unmount();
        host.remove();
        if (focused instanceof HTMLElement && focused.isConnected) focused.focus();
        resolve(answer);
      });
    };
    root.render(<AskDialog question={question} onDone={done} />);
  });
}
