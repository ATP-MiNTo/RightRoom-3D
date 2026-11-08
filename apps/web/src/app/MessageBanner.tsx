import { useUiStore } from '../store/uiStore';

/** The one-line message from the last refused action, with a dismiss button. */
export function MessageBanner() {
  const message = useUiStore((s) => s.message);
  const clear = useUiStore((s) => s.setMessage);
  if (!message) return null;
  return (
    <div className="message" role="status" data-testid="message">
      {message}
      <button type="button" aria-label="Dismiss message" onClick={() => clear('')}>
        ×
      </button>
    </div>
  );
}
