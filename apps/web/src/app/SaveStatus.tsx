import { useProjectStore } from '../store/projectStore';

const TEXT = {
  saved: 'Saved',
  saving: 'Saving',
  unsaved: 'Unsaved changes',
  error: 'Not saved',
} as const;

export function SaveStatus() {
  const status = useProjectStore((s) => s.saveStatus);
  const message = useProjectStore((s) => s.saveMessage);
  return (
    <div
      className={`save-status save-${status}`}
      role="status"
      data-testid="save-status"
      title={message}
    >
      {TEXT[status]}
      {status === 'error' && message ? `: ${message}` : ''}
    </div>
  );
}
