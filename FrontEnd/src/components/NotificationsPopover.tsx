'use no memo'; // see FRONTEND.md section 14
import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { styles } from '../styles/notificationsPopover.styles';
import { colors, statusColors } from '../styles/theme';
import type { Item } from '../types/item';
import type { RecipeSummary } from '../types/recipe';
import { STORED_INTERVAL_DAYS, daysSince, getItemDisplay, isTimeTracked } from '../utils/expiry';
import { LOCATION_LABELS } from '../features/items/locations';

// Food that is expired or about to expire, or produce / home cooked / street food that has been
// stored long enough for its reminder ('none' = gray, they do not expire).
export interface ItemAlert {
  kind: 'item';
  item: Item;
  subtitle: string;
  status: 'urgent' | 'useSoon' | 'none';
  expired: boolean;
  // Changes each time a new reminder interval passes, so the red dot comes back for it.
  marker?: number;
}

// A shared meal the person saved, which its owner changed since they last opened it.
export interface MealAlert {
  kind: 'meal';
  recipe: RecipeSummary;
}

export type Alert = ItemAlert | MealAlert;

// What the bell lists: the same things the phone notifications are about. Expired and urgent
// items first, then "use soon", then saved meals that were updated (newest change first).
export function buildAlerts(items: Item[], recipes: RecipeSummary[] = []): Alert[] {
  const food: (ItemAlert & { urgency: number })[] = [];
  for (const item of items) {
    const d = getItemDisplay(item);
    if (d.status !== 'urgent' && d.status !== 'useSoon') continue;
    food.push({
      kind: 'item',
      item,
      subtitle: d.subtitle,
      status: d.status,
      expired: item.expirationDate !== null && d.urgency < 0,
      urgency: d.urgency,
    });
  }
  food.sort((a, b) => a.urgency - b.urgency || a.item.itemName.localeCompare(b.item.itemName));

  // Items with no expiration date: listed once they have been stored for one reminder interval
  // (a week for produce, a day for home cooked and street food), longest stored first.
  const stored: (ItemAlert & { ratio: number })[] = [];
  for (const item of items) {
    if (!isTimeTracked(item.category)) continue;
    const days = Math.max(0, daysSince(item.dateAdded));
    const every = STORED_INTERVAL_DAYS[item.category];
    if (days < every) continue;
    stored.push({
      kind: 'item',
      item,
      subtitle: `Stored for ${days} ${days === 1 ? 'day' : 'days'}`,
      status: 'none',
      expired: false,
      marker: Math.floor(days / every),
      ratio: days / every,
    });
  }
  stored.sort((a, b) => b.ratio - a.ratio || a.item.itemName.localeCompare(b.item.itemName));

  const meals: MealAlert[] = recipes
    .filter((r) => r.hasUpdate)
    .sort((a, b) => (b.updatedAt ?? '').localeCompare(a.updatedAt ?? ''))
    .map((recipe) => ({ kind: 'meal', recipe }));

  return [...food, ...stored, ...meals];
}

// Changes when the set of alerts changes. Compared with what was last seen to decide the red dot.
// A meal that is changed again counts as new (its updatedAt is part of it).
export function alertSignature(alerts: Alert[]): string {
  return alerts
    .map((a) => (a.kind === 'item' ? `${a.item.id}:${a.status}:${a.marker ?? 0}` : `meal:${a.recipe.id}:${a.recipe.updatedAt ?? ''}`))
    .sort()
    .join('|');
}

// The pop-up under the bell (same look as the + menu): food that is expired or about to expire,
// and saved meals that were updated.
export function NotificationsPopover({
  alerts,
  top,
  onClose,
  onOpenItem,
  onOpenMeal,
  onOpenPantry,
}: {
  alerts: Alert[];
  top: number; // distance from the top of the screen
  onClose: () => void;
  onOpenItem: (item: Item) => void;
  onOpenMeal: (recipe: RecipeSummary) => void;
  onOpenPantry: () => void;
}) {
  return (
    <>
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close notifications" />
      <View style={[styles.popoverRow, { top }]} pointerEvents="box-none">
        <View style={styles.popover}>
          <View style={styles.header}>
            <Text style={styles.headerTitle} accessibilityRole="header">
              Notifications
            </Text>
            <Pressable style={styles.roundButton} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close">
              <Ionicons name="close" size={18} color={colors.textPrimary} />
            </Pressable>
          </View>

          {alerts.length === 0 ? (
            <View style={styles.empty}>
              <Ionicons name="checkmark-circle-outline" size={34} color={statusColors.safe.dot} />
              <Text style={styles.emptyTitle}>You're all caught up</Text>
              <Text style={styles.emptyText}>Nothing is expiring and no saved meals were updated.</Text>
            </View>
          ) : (
            <ScrollView style={styles.list} contentContainerStyle={{ gap: 8 }} showsVerticalScrollIndicator={false}>
              {alerts.map((a) =>
                a.kind === 'item' ? (
                  <ItemAlertRow key={`item:${a.item.id}`} alert={a} onPress={() => onOpenItem(a.item)} />
                ) : (
                  <MealAlertRow key={`meal:${a.recipe.id}`} alert={a} onPress={() => onOpenMeal(a.recipe)} />
                ),
              )}
            </ScrollView>
          )}

          <Pressable style={styles.footerLink} onPress={onOpenPantry} accessibilityRole="link">
            <Text style={styles.footerText}>Open Pantry</Text>
          </Pressable>
        </View>
      </View>
    </>
  );
}

function ItemAlertRow({ alert: a, onPress }: { alert: ItemAlert; onPress: () => void }) {
  const palette = statusColors[a.status];
  return (
    <Pressable
      style={[styles.row, { backgroundColor: palette.rowBackground, borderColor: palette.border }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${a.item.itemName}, ${a.subtitle}`}
    >
      <Ionicons
        name={a.expired ? 'alert-circle' : a.status === 'urgent' ? 'warning' : 'time-outline'}
        size={22}
        color={palette.dot}
      />
      <View style={styles.rowText}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {a.item.itemName}
        </Text>
        <Text style={[styles.rowSub, { color: palette.metaText }]} numberOfLines={1}>
          {a.subtitle} · {LOCATION_LABELS[a.item.location]}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
    </Pressable>
  );
}

function MealAlertRow({ alert: a, onPress }: { alert: MealAlert; onPress: () => void }) {
  const by = a.recipe.authorName ?? 'Its owner';
  return (
    <Pressable
      style={[styles.row, { backgroundColor: colors.primarySoft, borderColor: colors.primaryText }]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${a.recipe.title} was updated by ${by}`}
    >
      <Ionicons name="restaurant-outline" size={22} color={colors.primaryText} />
      <View style={styles.rowText}>
        <Text style={styles.rowTitle} numberOfLines={1}>
          {a.recipe.title}
        </Text>
        <Text style={[styles.rowSub, { color: colors.primaryText }]} numberOfLines={1}>
          Updated by {by}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.textSecondary} />
    </Pressable>
  );
}
