'use no memo'; // see FRONTEND.md section 14
import { Ionicons } from '@expo/vector-icons';
import { Pressable, ScrollView, Text, View } from 'react-native';

import { styles } from '../styles/notificationsPopover.styles';
import { colors, statusColors } from '../styles/theme';
import type { Item } from '../types/item';
import { getItemDisplay } from '../utils/expiry';
import { LOCATION_LABELS } from '../features/items/locations';

export interface Alert {
  item: Item;
  subtitle: string;
  status: 'urgent' | 'useSoon';
  expired: boolean;
}

// What the bell lists: the same things the reminders are about. Expired and urgent items first,
// then "use soon". (Meals do not create alerts yet.)
export function buildAlerts(items: Item[]): Alert[] {
  const out: (Alert & { urgency: number })[] = [];
  for (const item of items) {
    const d = getItemDisplay(item);
    if (d.status !== 'urgent' && d.status !== 'useSoon') continue;
    out.push({
      item,
      subtitle: d.subtitle,
      status: d.status,
      expired: item.expirationDate !== null && d.urgency < 0,
      urgency: d.urgency,
    });
  }
  return out.sort((a, b) => a.urgency - b.urgency || a.item.itemName.localeCompare(b.item.itemName));
}

// Changes when the set of alerts changes. Compared with what was last seen to decide the red dot.
export function alertSignature(alerts: Alert[]): string {
  return alerts.map((a) => `${a.item.id}:${a.status}`).sort().join('|');
}

// The pop-up under the bell (same look as the + menu): food that is expired or about to expire.
export function NotificationsPopover({
  alerts,
  top,
  onClose,
  onOpenItem,
  onOpenPantry,
}: {
  alerts: Alert[];
  top: number; // distance from the top of the screen
  onClose: () => void;
  onOpenItem: (item: Item) => void;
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
              <Text style={styles.emptyText}>Nothing is expired or about to expire.</Text>
            </View>
          ) : (
            <ScrollView style={styles.list} contentContainerStyle={{ gap: 8 }} showsVerticalScrollIndicator={false}>
              {alerts.map((a) => {
                const palette = statusColors[a.status];
                return (
                  <Pressable
                    key={a.item.id}
                    style={[styles.row, { backgroundColor: palette.rowBackground, borderColor: palette.border }]}
                    onPress={() => onOpenItem(a.item)}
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
              })}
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
