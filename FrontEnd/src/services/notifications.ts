// Phone notifications, shown by the phone itself ("local notifications"):
//   - Expiration reminders, scheduled ON the phone from your item list. The plan (what and
//     when) is in utils/reminders.ts. We cancel everything and schedule again whenever the
//     item list or the Push Notifications switch changes.
//   - "A meal you saved was updated", shown right away when the app loads your meals and finds
//     a change it has not announced yet (see notifyMealUpdates).
// No server, Firebase or Expo push service is involved, so a meal update is only noticed while
// the app is open (or the next time it is opened), not while it is closed.
//
// expo-notifications is a native module: until the app is rebuilt with it (`eas build`), the
// require() below fails and every function here quietly does nothing (status 'unavailable').
import { Platform } from 'react-native';

import type { Item } from '../types/item';
import type { RecipeSummary } from '../types/recipe';
import { planReminders } from '../utils/reminders';
import { fetchItems } from './api';
import { loadNotifiedMealUpdates, saveNotifiedMealUpdates } from './seenAlerts';

const CHANNEL_ID = 'expiry';
const MEAL_CHANNEL_ID = 'meal-updates';
// More new updates than this at once are announced in one notification instead of one each.
const MAX_SEPARATE_MEAL_NOTIFICATIONS = 3;

export type NotificationData = { kind: 'expiry' } | { kind: 'mealUpdate'; recipeId?: string };

interface NotificationResponseLike {
  notification: { request: { identifier: string; content: { data?: Record<string, unknown> | null } } };
}

interface PermissionResult {
  granted: boolean;
  canAskAgain?: boolean;
}
interface NotificationsModule {
  setNotificationHandler(handler: {
    handleNotification: () => Promise<{
      shouldShowBanner: boolean;
      shouldShowList: boolean;
      shouldPlaySound: boolean;
      shouldSetBadge: boolean;
    }>;
  }): void;
  setNotificationChannelAsync(id: string, channel: { name: string; importance: number }): Promise<unknown>;
  getPermissionsAsync(): Promise<PermissionResult>;
  requestPermissionsAsync(): Promise<PermissionResult>;
  scheduleNotificationAsync(request: {
    content: { title: string; body: string; data?: object };
    trigger: object | null;
  }): Promise<string>;
  addNotificationResponseReceivedListener(listener: (response: NotificationResponseLike) => void): { remove(): void };
  getLastNotificationResponse?(): NotificationResponseLike | null;
  cancelAllScheduledNotificationsAsync(): Promise<void>;
  AndroidImportance: { HIGH: number };
  SchedulableTriggerInputTypes: { DATE: string };
}

let N: NotificationsModule | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const mod = require('expo-notifications') as NotificationsModule;
  if (typeof mod?.scheduleNotificationAsync === 'function') {
    N = mod;
    // Without a handler, a notification that arrives while the app is OPEN is not shown at all.
    N.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: true,
        shouldShowList: true,
        shouldPlaySound: false,
        shouldSetBadge: false,
      }),
    });
  }
} catch {
  N = null;
}

export function isNotificationsAvailable(): boolean {
  return N !== null;
}

export type SyncStatus = 'ok' | 'disabled' | 'denied' | 'unavailable';
export interface SyncResult {
  status: SyncStatus;
  scheduled: number;
}

// Two syncs running at once could schedule everything twice, so they wait in line.
let queue: Promise<unknown> = Promise.resolve();
function inLine<T>(job: () => Promise<T>): Promise<T> {
  const run = queue.then(job, job);
  queue = run.catch(() => undefined);
  return run;
}

// Android 13+ needs a channel to exist BEFORE asking for permission. Each kind has its own
// channel, so people can mute one in the phone settings and keep the other.
async function ensureChannel(n: NotificationsModule) {
  if (Platform.OS === 'android') {
    await n.setNotificationChannelAsync(CHANNEL_ID, { name: 'Expiration reminders', importance: n.AndroidImportance.HIGH });
    await n.setNotificationChannelAsync(MEAL_CHANNEL_ID, { name: 'Saved meal updates', importance: n.AndroidImportance.HIGH });
  }
}

// true = allowed. Asks the user only if the phone still lets us ask.
async function ensurePermission(n: NotificationsModule, mayAsk: boolean): Promise<boolean> {
  const current = await n.getPermissionsAsync();
  if (current.granted) return true;
  if (!mayAsk || current.canAskAgain === false) return false;
  return (await n.requestPermissionsAsync()).granted;
}

// Used by the Push Notifications switch: show the permission pop-up when turning it on.
export async function requestNotificationPermission(): Promise<'granted' | 'denied' | 'unavailable'> {
  const n = N;
  if (!n) return 'unavailable';
  try {
    await ensureChannel(n);
    return (await ensurePermission(n, true)) ? 'granted' : 'denied';
  } catch {
    return 'unavailable';
  }
}

// Replaces every scheduled reminder with the right ones for these items.
export function syncExpiryReminders(items: Item[], enabled: boolean): Promise<SyncResult> {
  return inLine<SyncResult>(async () => {
    const n = N;
    if (!n) return { status: 'unavailable', scheduled: 0 };
    try {
      await n.cancelAllScheduledNotificationsAsync();
      if (!enabled) return { status: 'disabled', scheduled: 0 };

      await ensureChannel(n);
      if (!(await ensurePermission(n, true))) return { status: 'denied', scheduled: 0 };

      const plan = planReminders(items);
      for (const reminder of plan) {
        await n.scheduleNotificationAsync({
          content: { title: reminder.title, body: reminder.body, data: { kind: 'expiry' } },
          trigger: { type: n.SchedulableTriggerInputTypes.DATE, date: reminder.at, channelId: CHANNEL_ID },
        });
      }
      return { status: 'ok', scheduled: plan.length };
    } catch {
      return { status: 'unavailable', scheduled: 0 };
    }
  });
}

// For screens that do not have the items loaded (the Profile switch).
export async function syncRemindersFromServer(enabled: boolean): Promise<SyncResult> {
  if (!enabled) return syncExpiryReminders([], false);
  try {
    return await syncExpiryReminders(await fetchItems(), true);
  } catch {
    return { status: 'unavailable', scheduled: 0 }; // offline: keep what is already scheduled
  }
}

// Shows a phone notification for every saved meal its owner changed that has not been announced
// yet (each change once). Pass the full list from fetchRecipes, and only after it loaded: the
// remembered list is trimmed to what is in `recipes`. Never asks for permission; the
// expiration reminders already do that. Returns how many meals were announced.
export function notifyMealUpdates(recipes: RecipeSummary[], enabled: boolean): Promise<number> {
  return inLine<number>(async () => {
    const pending = recipes.filter((r) => r.hasUpdate);
    const keyOf = (r: RecipeSummary) => `${r.id}@${r.updatedAt ?? ''}`;
    const already = await loadNotifiedMealUpdates();
    const fresh = pending.filter((r) => !already.has(keyOf(r)));
    // Remembered even when notifications are off, so turning them on later does not announce old changes.
    await saveNotifiedMealUpdates(pending.map(keyOf));

    const n = N;
    if (!n || !enabled || fresh.length === 0) return 0;
    try {
      await ensureChannel(n);
      if (!(await ensurePermission(n, false))) return 0;
      const trigger = Platform.OS === 'android' ? { channelId: MEAL_CHANNEL_ID } : null; // null = show now
      if (fresh.length > MAX_SEPARATE_MEAL_NOTIFICATIONS) {
        const data: NotificationData = { kind: 'mealUpdate' };
        await n.scheduleNotificationAsync({
          content: { title: `${fresh.length} saved meals were updated`, body: 'Open MiFoo to see what changed.', data },
          trigger,
        });
      } else {
        for (const r of fresh) {
          const data: NotificationData = { kind: 'mealUpdate', recipeId: r.id };
          await n.scheduleNotificationAsync({
            content: {
              title: 'A saved meal was updated',
              body: `${r.authorName ?? 'Its owner'} updated "${r.title}" meal.`,
              data,
            },
            trigger,
          });
        }
      }
      return fresh.length;
    } catch {
      return 0;
    }
  });
}

// Calls `onTap` with what a tapped notification is about: now, if the app was opened by tapping
// one, and every time one is tapped while the app runs. Returns a function that stops listening.
const handledTaps = new Set<string>();
export function listenForNotificationTaps(onTap: (data: NotificationData) => void): () => void {
  const n = N;
  if (!n) return () => {};
  const handle = (response: NotificationResponseLike | null | undefined) => {
    if (!response) return;
    const id = response.notification.request.identifier;
    if (handledTaps.has(id)) return; // the "last tap" is still reported after it was handled
    handledTaps.add(id);
    const data = response.notification.request.content.data;
    if (data?.kind === 'mealUpdate') {
      onTap({ kind: 'mealUpdate', recipeId: typeof data.recipeId === 'string' ? data.recipeId : undefined });
    } else if (data?.kind === 'expiry') {
      onTap({ kind: 'expiry' });
    }
  };
  try {
    handle(n.getLastNotificationResponse?.());
    const sub = n.addNotificationResponseReceivedListener(handle);
    return () => sub.remove();
  } catch {
    return () => {};
  }
}

// Logging out: nobody else should get this account's reminders.
export function cancelReminders(): Promise<SyncResult> {
  return syncExpiryReminders([], false);
}
