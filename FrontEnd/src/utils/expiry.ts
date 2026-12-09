import type { ExpiryStatus, Item, ItemCategory, TrackedCategory } from '../types/item';

// Status thresholds, inferred from the Figma mockup:
// 2 days -> Urgent, 3-4 days -> Use soon, 6-7 days -> Safe.
// Tune these two numbers to change the cutoffs everywhere.
export const URGENT_MAX_DAYS = 2;
export const USE_SOON_MAX_DAYS = 5;

// Produce, Home Cooked and Street Food never expire. They are tracked by how long they have been
// STORED, and the app reminds you every N days: produce every week, the other two every day
// (they go bad much faster but have no set date, only the day they were made).
// Change these numbers to change the reminders everywhere (the server uses the same ones in
// Backend/app/schemas/item.py: REMINDER_EVERY_DAYS).
export const STORED_INTERVAL_DAYS: Record<TrackedCategory, number> = {
  produce: 7,
  home_cooked: 1,
  street_food: 1,
};

export function isTimeTracked(category: ItemCategory): category is TrackedCategory {
  return category in STORED_INTERVAL_DAYS;
}

// "every week" / "every day": how often the reminder for this kind of item comes.
export function reminderCadence(category: TrackedCategory): string {
  return STORED_INTERVAL_DAYS[category] === 7 ? 'every week' : 'every day';
}

const MS_PER_DAY = 24 * 60 * 60 * 1000;

// IMPORTANT: new Date('2026-10-21') is parsed as UTC midnight, which shows up as
// Oct 20 in US time zones. Building the date from its parts keeps it in local time.
export function parseISODate(iso: string): Date {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day);
}

export function toISODate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

// Whole calendar days from today until the given date (negative if already past).
export function daysUntil(iso: string, today: Date = new Date()): number {
  const diff = parseISODate(iso).getTime() - startOfDay(today).getTime();
  return Math.round(diff / MS_PER_DAY);
}

export function getExpiryStatus(daysLeft: number): ExpiryStatus {
  if (daysLeft <= URGENT_MAX_DAYS) return 'urgent';
  if (daysLeft <= USE_SOON_MAX_DAYS) return 'useSoon';
  return 'safe';
}

export const STATUS_LABELS: Record<ExpiryStatus, string> = {
  safe: 'Safe',
  useSoon: 'Use soon',
  urgent: 'Urgent',
};

// "Oct 21, 2026"
export function formatDate(iso: string): string {
  return parseISODate(iso).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

// "7 days left", "1 day left", "Expires today", "Expired 2 days ago"
export function formatDaysLeft(daysLeft: number): string {
  if (daysLeft > 1) return `${daysLeft} days left`;
  if (daysLeft === 1) return '1 day left';
  if (daysLeft === 0) return 'Expires today';
  const ago = Math.abs(daysLeft);
  return `Expired ${ago} ${ago === 1 ? 'day' : 'days'} ago`;
}

// "October 28, 2026"
export function formatLongDate(iso: string): string {
  return parseISODate(iso).toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

// "7 days until expiration", "Expires today", "Expired 2 days ago"
export function formatUntilExpiration(daysLeft: number): string {
  if (daysLeft > 1) return `${daysLeft} days until expiration`;
  if (daysLeft === 1) return '1 day until expiration';
  if (daysLeft === 0) return 'Expires today';
  const ago = Math.abs(daysLeft);
  return `Expired ${ago} ${ago === 1 ? 'day' : 'days'} ago`;
}

// Whole days since the item was added. Accepts 'YYYY-MM-DD' or a full timestamp
// like '2026-10-21T10:00:00+00:00' (what the backend sends).
export function daysSince(dateAdded: string, today: Date = new Date()): number {
  const added = dateAdded.length === 10 ? parseISODate(dateAdded) : new Date(dateAdded);
  const diff = startOfDay(today).getTime() - startOfDay(added).getTime();
  return Math.round(diff / MS_PER_DAY);
}

// An item's status for display. 'none' = produce / home cooked / street food: they do not expire,
// so they get a plain gray card and no badge (the gray palette is statusColors.none in the theme).
export type DisplayStatus = ExpiryStatus | 'none';

// "Expiring in 4 days", "Expiring tomorrow", "Expires today", "Expired 2 days ago"
export function formatExpiringIn(daysLeft: number): string {
  if (daysLeft > 1) return `Expiring in ${daysLeft} days`;
  if (daysLeft === 1) return 'Expiring tomorrow';
  if (daysLeft === 0) return 'Expires today';
  const ago = Math.abs(daysLeft);
  return `Expired ${ago} ${ago === 1 ? 'day' : 'days'} ago`;
}

// "2 Days In", "1 Day In", "Added today": how long it has been in the kitchen.
export function formatDaysIn(stored: number): string {
  if (stored <= 0) return 'Added today';
  return `${stored} ${stored === 1 ? 'Day' : 'Days'} In`;
}

export interface ItemDisplay {
  status: DisplayStatus;
  subtitle: string; // the line under the name on a card
  // Smaller is more urgent; used to sort lists (expired first, fresh produce last).
  urgency: number;
  // Item Info screen: the middle stat ("Expiring" / "Stored For") and its value.
  statLabel: string;
  statValue: string;
}

// Everything a card needs to show one item: its status color, the line under the name,
// and how urgent it is.
export function getItemDisplay(item: Item, today: Date = new Date()): ItemDisplay {
  // Produce, home cooked and street food do not expire: go by how long they have been stored.
  if (isTimeTracked(item.category)) {
    const stored = Math.max(0, daysSince(item.dateAdded, today));
    return {
      status: 'none',
      subtitle: formatDaysIn(stored),
      // Sorts after anything with a date. Among these, the one furthest past its reminder
      // interval comes first (3 days of leftovers is "older" than 3 days of produce).
      urgency: 1000 - stored / STORED_INTERVAL_DAYS[item.category],
      statLabel: 'Stored For',
      statValue: `${stored} ${stored === 1 ? 'Day' : 'Days'}`,
    };
  }

  const daysLeft = item.expirationDate ? daysUntil(item.expirationDate, today) : 0;
  return {
    status: getExpiryStatus(daysLeft),
    subtitle: formatExpiringIn(daysLeft),
    urgency: daysLeft,
    statLabel: daysLeft < 0 ? 'Expired' : 'Expiring',
    statValue:
      daysLeft < 0
        ? `${Math.abs(daysLeft)} ${Math.abs(daysLeft) === 1 ? 'Day' : 'Days'} Ago`
        : daysLeft === 0
          ? 'Today'
          : `${daysLeft} ${daysLeft === 1 ? 'Day' : 'Days'}`,
  };
}

// Most urgent first. Ties go alphabetically so the order does not jump around.
export function sortByUrgency(items: Item[], today: Date = new Date()): Item[] {
  return items
    .map((item) => ({ item, urgency: getItemDisplay(item, today).urgency }))
    .sort((a, b) => a.urgency - b.urgency || a.item.itemName.localeCompare(b.item.itemName))
    .map(({ item }) => item);
}
