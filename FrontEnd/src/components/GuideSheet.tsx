'use no memo'; // see FRONTEND.md section 14
import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '../features/theme/ThemeContext';
import { guideStyles as styles } from '../styles/guideSheet.styles';
import { colors } from '../styles/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

export interface GuideRow {
  icon: IconName;
  title: string;
  body: string;
  blue?: boolean; // blue icon bubble (used for the blue share icon)
}

// The grey "i" button that opens a guide. `round` is the small version for Home's top row.
export function GuideButton({ onPress, label, round }: { onPress: () => void; label: string; round?: boolean }) {
  useTheme(); // draw again when Light / Dark changes
  return (
    <Pressable
      style={[styles.button, round && styles.buttonRound]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Ionicons name="information-circle-outline" size={round ? 28 : 24} color={colors.textSecondary} />
    </Pressable>
  );
}

// A bottom sheet that explains a screen: one icon, title and short paragraph per row.
export function GuideSheet({
  visible,
  onClose,
  title,
  rows,
}: {
  visible: boolean;
  onClose: () => void;
  title: string;
  rows: GuideRow[];
}) {
  useTheme(); // draw again when Light / Dark changes
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <View style={styles.header}>
            <Text style={styles.title}>{title}</Text>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close guide">
              <Ionicons name="close" size={24} color={colors.textSecondary} />
            </Pressable>
          </View>
          <ScrollView showsVerticalScrollIndicator={false} nestedScrollEnabled>
            {rows.map((r) => (
              <View key={r.title} style={styles.row}>
                <View style={[styles.icon, r.blue && styles.iconBlue]}>
                  <Ionicons name={r.icon} size={20} color={r.blue ? colors.primaryText : colors.textSecondary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.rowTitle}>{r.title}</Text>
                  <Text style={styles.rowBody}>{r.body}</Text>
                </View>
              </View>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
