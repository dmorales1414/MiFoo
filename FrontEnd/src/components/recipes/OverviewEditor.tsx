'use no memo'; // see FRONTEND.md section 14
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Platform, Pressable, Text, TextInput, View } from 'react-native';

import {
  MAX_SERVINGS_LENGTH,
  parseCalories,
  parseServings,
  parseTime,
  TIME_UNITS,
  type TimeDraft,
  type TimeUnit,
} from '../../features/recipes/overview';
import type { RecipeForm } from '../../features/recipes/useRecipeForm';
import { styles } from '../../styles/recipes/recipeForm.styles';
import { colors } from '../../styles/theme';
import { ChoiceSheet } from './ChoiceSheet';

// "Overview Details": prep time, cook time, servings and calories per serving. All optional;
// they are shown on the meal and on its Shared Meals card.
export function OverviewEditor({ form }: { form: RecipeForm }) {
  const [picking, setPicking] = useState<'prep' | 'cook' | null>(null);

  const timeRow = (label: string, draft: TimeDraft, set: (d: TimeDraft) => void, which: 'prep' | 'cook') => {
    const bad = !parseTime(draft).ok;
    return (
      <View style={styles.overviewGroup}>
        <Text style={styles.overviewLabel}>{label}</Text>
        <View style={styles.overviewRow}>
          <TextInput
            style={[styles.overviewInput, bad && styles.overviewInputError]}
            value={draft.value}
            onChangeText={(value) => set({ ...draft, value })}
            placeholder="0"
            placeholderTextColor={colors.textPlaceholder}
            keyboardType="decimal-pad"
            maxLength={6}
            accessibilityLabel={label}
          />
          <Pressable
            style={styles.unitButton}
            onPress={() => setPicking(which)}
            accessibilityRole="button"
            accessibilityLabel={`${label} unit`}
          >
            <Text style={styles.unitText}>{TIME_UNITS.find((u) => u.value === draft.unit)?.label}</Text>
            <Ionicons name="chevron-down" size={16} color={colors.textSecondary} />
          </Pressable>
        </View>
      </View>
    );
  };

  const badCalories = !parseCalories(form.calories).ok;
  const servingsError = parseServings(form.servings).error;
  const current = picking === 'prep' ? form.prep : form.cook;

  return (
    <View style={styles.card}>
      {timeRow('Prep Time', form.prep, form.setPrep, 'prep')}
      {timeRow('Cook Time', form.cook, form.setCook, 'cook')}

      <View style={styles.overviewGroup}>
        <Text style={styles.overviewLabel}>Total Servings</Text>
        <View style={styles.overviewRow}>
          <TextInput
            style={[styles.overviewInput, { minWidth: 96 }, servingsError !== null && styles.overviewInputError]}
            value={form.servings}
            onChangeText={form.setServings}
            placeholder="4 or 5 - 8"
            placeholderTextColor={colors.textPlaceholder}
            // Digits plus "-": iOS has a keyboard for that; Android's phone pad has both.
            keyboardType={Platform.OS === 'ios' ? 'numbers-and-punctuation' : 'phone-pad'}
            autoCorrect={false}
            maxLength={MAX_SERVINGS_LENGTH}
            accessibilityLabel="Total servings"
            accessibilityHint={servingsError ?? 'A number like 4, or a range like 5 - 8'}
          />
        </View>
        {servingsError ? <Text style={[styles.overviewHint, { color: colors.danger }]}>{servingsError}</Text> : null}
      </View>

      <View style={styles.overviewGroup}>
        <Text style={styles.overviewLabel}>Calories Per Serving</Text>
        <View style={styles.overviewRow}>
          <TextInput
            style={[styles.overviewInput, badCalories && styles.overviewInputError]}
            value={form.calories}
            onChangeText={form.setCalories}
            placeholder="0"
            placeholderTextColor={colors.textPlaceholder}
            keyboardType="number-pad"
            maxLength={5}
            accessibilityLabel="Calories per serving"
          />
          <Text style={styles.overviewUnitStatic}>Calories</Text>
        </View>
      </View>

      <ChoiceSheet<TimeUnit>
        visible={picking !== null}
        title="Unit"
        options={TIME_UNITS}
        selected={current.unit}
        onSelect={(unit) => (picking === 'prep' ? form.setPrep({ ...form.prep, unit }) : form.setCook({ ...form.cook, unit }))}
        onClose={() => setPicking(null)}
      />
    </View>
  );
}
