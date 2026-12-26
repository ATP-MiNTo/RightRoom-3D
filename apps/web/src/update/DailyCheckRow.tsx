import { useUpdate } from './update-store';

/** Hidden until the app has said it can update itself. */
export default function DailyCheckRow() {
  const supported = useUpdate((s) => s.supported);
  const checkDaily = useUpdate((s) => s.checkDaily);
  if (supported !== true) return null;
  return (
    <label className="check">
      <input
        type="checkbox"
        data-testid="update-check-daily"
        checked={checkDaily}
        onChange={(e) => useUpdate.getState().setCheckDaily(e.target.checked)}
      />
      Check for updates daily
    </label>
  );
}
