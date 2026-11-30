// Remembers which alerts the person has already looked at in the bell pop-up, so the red dot
// goes away after they open it and only comes back when something NEW needs attention.
// Also remembers which shared-meal updates already got a phone notification, so each update
// is announced once.
// Same phone storage as the theme choice; if it is missing, the memory copy lasts until the app closes.
const SEEN_KEY = 'mifoo.seenAlerts';
const NOTIFIED_KEY = 'mifoo.notifiedMealUpdates';
const MAX_LENGTH = 1800; // secure-store values are size limited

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

const memory: Record<string, string | null> = {};

async function load(key: string): Promise<string | null> {
  const fallback = memory[key] ?? null;
  if (!store) return fallback;
  try {
    return (await store.getItemAsync(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

async function save(key: string, value: string): Promise<void> {
  memory[key] = value;
  try {
    await store?.setItemAsync(key, value.slice(0, MAX_LENGTH));
  } catch {
    // memory copy still works for this run
  }
}

export function loadSeenAlerts(): Promise<string | null> {
  return load(SEEN_KEY);
}

export function saveSeenAlerts(signature: string): Promise<void> {
  return save(SEEN_KEY, signature);
}

// "recipeId@updatedAt" for every meal update a phone notification was already shown for.
export async function loadNotifiedMealUpdates(): Promise<Set<string>> {
  const raw = await load(NOTIFIED_KEY);
  return new Set(raw ? raw.split('|').filter(Boolean) : []);
}

// Only the updates that are still pending are kept, so the list stays short.
export function saveNotifiedMealUpdates(keys: Iterable<string>): Promise<void> {
  return save(NOTIFIED_KEY, [...keys].join('|'));
}
