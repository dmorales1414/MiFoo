'use no memo'; // see FRONTEND.md section 14
import { Ionicons } from '@expo/vector-icons';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { styles } from '../../styles/recipes/recipeForm.styles';
import { colors } from '../../styles/theme';

interface Props<T extends string> {
  visible: boolean;
  title: string;
  options: { value: T; label: string }[];
  selected: T;
  onSelect: (value: T) => void;
  onClose: () => void;
}

// A small pick-one list that slides up from the bottom (same look as the ingredient unit picker).
export function ChoiceSheet<T extends string>({ visible, title, options, selected, onSelect, onClose }: Props<T>) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>{title}</Text>
          <ScrollView>
            {options.map((o) => {
              const isSelected = o.value === selected;
              return (
                <Pressable
                  key={o.value}
                  style={[styles.unitRow, isSelected && styles.unitRowSelected]}
                  onPress={() => {
                    onSelect(o.value);
                    onClose();
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isSelected }}
                >
                  <Text style={styles.unitRowText}>{o.label}</Text>
                  {isSelected ? <Ionicons name="checkmark" size={20} color={colors.primaryText} /> : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}
