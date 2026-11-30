// The "overview" of a meal: prep time, cook time, servings and calories per serving.
// Times are stored in minutes; the form lets you type them in minutes or hours.

export type TimeUnit = 'min' | 'hr';
export interface TimeDraft {
  value: string; // text, so it can be half typed
  unit: TimeUnit;
}

export const TIME_UNITS: { value: TimeUnit; label: string }[] = [
  { value: 'min', label: 'Minutes' },
  { value: 'hr', label: 'Hours' },
];

export const MAX_MINUTES = 14400; // 10 days; the same limit as the backend
export const MAX_CALORIES = 10000;
export const MAX_SERVINGS_LENGTH = 20;
export const MAX_SERVINGS = 999; // the same limit as the backend

// ---- servings: one number ("4") or a range ("5 - 8") ----
// Runs on every key press, so only what a servings value can contain gets in:
//   - long dashes and the minus sign (iOS "smart punctuation", pasted text) become "-"
//   - anything that is not a digit, "-" or a space is dropped (letters, ".", ",", "+", emoji)
//   - it cannot start with "-" or a space (no negative servings)
//   - only one "-": a second one and anything after it is cut off ("5-8-10" -> "5-8"), so
//     typing another "-" simply does nothing
//   - runs of spaces become one
// A half-typed range like "5 -" is allowed here; parseServings says it is not finished.
export function cleanServingsInput(text: string): string {
  let t = text
    .replace(/[‐-―−﹘﹣－]/g, '-')
    .replace(/[^\d -]/g, '')
    .replace(/ {2,}/g, ' ')
    .replace(/^[ -]+/, '');
  const second = t.indexOf('-', t.indexOf('-') + 1);
  if (second !== -1) t = t.slice(0, second);
  return t.slice(0, MAX_SERVINGS_LENGTH);
}

// Empty -> ok with null. "4" -> "4". "5-8", "5 -8", "05 - 08" -> "5 - 8". "5 - 5" -> "5".
// Not ok (with the reason shown under the box): "5 -" or "5 8" (unfinished), "0", "8 - 5"
// (backwards), more than 999.
export function parseServings(text: string): { ok: boolean; value: string | null; error: string | null } {
  const t = cleanServingsInput(text).trim();
  if (!t) return { ok: true, value: null, error: null };
  const bad = (error: string) => ({ ok: false, value: null, error });
  const m = /^(\d+)(?: ?- ?(\d+))?$/.exec(t);
  if (!m) return bad(t.includes('-') ? 'Finish the range, like 5 - 8.' : 'Use a number like 4, or a range like 5 - 8.');
  const low = Number(m[1]);
  const high = m[2] === undefined ? low : Number(m[2]);
  if (low < 1 || high < 1) return bad('Servings must be at least 1.');
  if (low > MAX_SERVINGS || high > MAX_SERVINGS) return bad(`Servings can be at most ${MAX_SERVINGS}.`);
  if (high < low) return bad('Put the smaller number first, like 5 - 8.');
  return { ok: true, value: low === high ? String(low) : `${low} - ${high}`, error: null };
}

// 90 -> { value: '90', unit: 'min' }, 120 -> { value: '2', unit: 'hr' }, null -> empty
export function timeToDraft(minutes: number | null | undefined): TimeDraft {
  if (minutes === null || minutes === undefined) return { value: '', unit: 'min' };
  if (minutes >= 60 && minutes % 60 === 0) return { value: String(minutes / 60), unit: 'hr' };
  return { value: String(minutes), unit: 'min' };
}

// Empty -> ok with null. A number -> minutes. Anything else (letters, too big) -> not ok.
export function parseTime(draft: TimeDraft): { ok: boolean; minutes: number | null } {
  const text = draft.value.trim();
  if (!text) return { ok: true, minutes: null };
  if (!/^\d+(\.\d+)?$/.test(text)) return { ok: false, minutes: null };
  const minutes = Math.round(Number(text) * (draft.unit === 'hr' ? 60 : 1));
  return minutes <= MAX_MINUTES ? { ok: true, minutes } : { ok: false, minutes: null };
}

export function parseCalories(text: string): { ok: boolean; value: number | null } {
  const t = text.trim();
  if (!t) return { ok: true, value: null };
  if (!/^\d+$/.test(t)) return { ok: false, value: null };
  const n = Number(t);
  return n <= MAX_CALORIES ? { ok: true, value: n } : { ok: false, value: null };
}

// 20 -> "20 Minutes", 1 -> "1 Minute", 90 -> "1 Hour 30 Minutes", 120 -> "2 Hours"
export function formatMinutes(minutes: number | null | undefined): string | null {
  if (minutes === null || minutes === undefined) return null;
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
  if (minutes < 60) return plural(minutes, 'Minute');
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? plural(h, 'Hour') : `${plural(h, 'Hour')} ${plural(m, 'Minute')}`;
}

export function formatCalories(value: number | null | undefined, short = false): string | null {
  if (value === null || value === undefined) return null;
  return short ? `${value} Cal.` : `${value} Calories`;
}

// True when a meal has anything to show in its overview.
export function hasOverview(r: {
  prepMinutes: number | null;
  cookMinutes: number | null;
  servings: string | null;
  caloriesPerServing: number | null;
}): boolean {
  return r.prepMinutes !== null || r.cookMinutes !== null || !!r.servings || r.caloriesPerServing !== null;
}
