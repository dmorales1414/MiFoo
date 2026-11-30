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
