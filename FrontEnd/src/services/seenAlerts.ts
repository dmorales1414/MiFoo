// Remembers which alerts the person has already looked at in the bell pop-up, so the red dot
// goes away after they open it and only comes back when something NEW needs attention.
// Same phone storage as the theme choice; if it is missing, the memory copy lasts until the app closes.
const KEY = 'mifoo.seenAlerts';

interface SecureStoreLike {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
}

let store: SecureStoreLike | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('expo-secure-store') as SecureStoreLike;
  if (typeof mod?.getItemAsync === 'function') store = mod;
} catch {
  store = null;
}

let memory: string | null = null;

export async function loadSeenAlerts(): Promise<string | null> {
  if (!store) return memory;
  try {
    return (await store.getItemAsync(KEY)) ?? memory;
  } catch {
    return memory;
  }
}

export async function saveSeenAlerts(signature: string): Promise<void> {
  memory = signature;
  try {
    await store?.setItemAsync(KEY, signature.slice(0, 1800)); // secure-store values are size limited
  } catch {
    // memory copy still works for this run
  }
}
