import { isTauri } from '@tauri-apps/api/core';

// The webview of the macOS desktop app shows no window.confirm or window.prompt and answers as if
// cancelled, so the desktop app asks in an in-app dialog. The browser asks as it always did, within
// the call itself.

export interface Question {
  message: string;
  /** Set for a text question: the starting value of the input. */
  initial?: string;
}

let asking = false;

/** The typed text ('' for a confirmation), or null when cancelled or another question is open. */
async function inApp(question: Question): Promise<string | null> {
  if (asking) return null;
  asking = true;
  try {
    const { showAsk } = await import('./AskDialog');
    return await showAsk(question);
  } finally {
    asking = false;
  }
}

export function askConfirm(message: string): Promise<boolean> {
  if (!isTauri()) return Promise.resolve(window.confirm(message));
  return inApp({ message }).then((answer) => answer !== null);
}

export function askText(label: string, initial: string): Promise<string | null> {
  if (!isTauri()) return Promise.resolve(window.prompt(label, initial));
  return inApp({ message: label, initial });
}
