import { isTauri } from '@tauri-apps/api/core';

/** Added to an export message: the desktop app saves downloads without asking. */
export const downloadsNote = (): string => (isTauri() ? ' It is in your Downloads folder.' : '');
