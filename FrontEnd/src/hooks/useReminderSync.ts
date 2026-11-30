import { useEffect, useRef } from 'react';
import { Alert, Linking } from 'react-native';

import { useAuth } from '../features/auth/AuthContext';
import { notifyMealUpdates, requestNotificationPermission, syncExpiryReminders } from '../services/notifications';
import type { Item } from '../types/item';
import type { RecipeSummary } from '../types/recipe';

// Keeps the expiration reminders in step with what is stored. Runs after every load, add and
// remove (the list changes), and when the Push Notifications switch changes.
// Skipped for sample data, and until the profile has loaded (it holds the switch).
export function useReminderSync(items: Item[], loaded: boolean, usingSample: boolean) {
  const { me } = useAuth();
  const pushEnabled = me?.pushNotificationsEnabled;
  useEffect(() => {
    if (!loaded || usingSample || pushEnabled === undefined) return;
    // null = never asked, which counts as off. The opt-in question is in useNotificationOptIn.
    syncExpiryReminders(items, pushEnabled === true);
  }, [items, loaded, usingSample, pushEnabled]);
}

// Shows a phone notification when a shared meal the person saved was changed by its owner
// (once per change). Uses the same Push Notifications switch as the expiration reminders.
// Waits for a good load of the meal list: a failed or unfinished load would look like "no updates".
export function useMealUpdateNotifications(recipes: RecipeSummary[], loaded: boolean, failed: boolean) {
  const { me } = useAuth();
  const pushEnabled = me?.pushNotificationsEnabled;
  useEffect(() => {
    if (!loaded || failed || pushEnabled === undefined) return;
    notifyMealUpdates(recipes, pushEnabled === true);
  }, [recipes, loaded, failed, pushEnabled]);
}

// Reminders are opt-in. After the person has stored some food (so not while signing up), ask ONCE.
// "Not now" is remembered too (stored as off), so they are never nagged. The Profile switch
// can turn it on later.
export function useNotificationOptIn(itemCount: number, loaded: boolean, usingSample: boolean) {
  const { me, updateMe } = useAuth();
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current || !loaded || usingSample || itemCount === 0 || !me || me.pushNotificationsEnabled !== null) return;
    asked.current = true;

    async function answer(on: boolean) {
      let enabled = on;
      if (on) {
        const permission = await requestNotificationPermission();
        if (permission === 'denied') {
          enabled = false;
          Alert.alert(
            'Notifications are blocked',
            'Allow notifications for MiFoo in your phone settings, then turn them on in Profile.',
            [{ text: 'OK', style: 'cancel' }, { text: 'Open settings', onPress: () => Linking.openSettings() }],
          );
        }
      }
      try {
        await updateMe({ pushNotificationsEnabled: enabled });
      } catch {
        asked.current = false; // could not save: ask again next time Home opens
      }
    }

    Alert.alert(
      'Get expiration reminders?',
      'MiFoo can send a notification before your food expires. You can change this any time in Profile.',
      [
        { text: 'Not now', style: 'cancel', onPress: () => answer(false) },
        { text: 'Turn on', onPress: () => answer(true) },
      ],
      { cancelable: false },
    );
  }, [itemCount, loaded, usingSample, me, updateMe]);
}
