import { useProjectStore } from '../store/projectStore';
import { useUiStore } from '../store/uiStore';

/** Runs a storage call; on failure the app carries on from memory and says so in the status line. */
export async function guarded<T>(what: string, fn: () => Promise<T>): Promise<T | null> {
  try {
    return await fn();
  } catch (e) {
    const detail = e instanceof Error ? e.message : String(e);
    useProjectStore.getState().setSaveStatus('error', `${what}: ${detail}`);
    useUiStore.getState().setMessage(`${what}. Your work is kept in memory but not saved.`);
    return null;
  }
}
