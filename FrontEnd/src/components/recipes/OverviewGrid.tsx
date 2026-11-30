'use no memo'; // see FRONTEND.md section 14
import { Text, View } from 'react-native';

import { formatCalories, formatMinutes } from '../../features/recipes/overview';
import { styles } from '../../styles/recipes/meals.styles';
import type { RecipeSummary } from '../../types/recipe';

// The 2 x 2 overview: Prep Time, Cook Time, Total Servings, Calories Per Serving.
// A missing value shows "-- --" so the card keeps the same shape.
export function OverviewGrid({
  recipe,
  shortCalories = false,
}: {
  recipe: Pick<RecipeSummary, 'prepMinutes' | 'cookMinutes' | 'servings' | 'caloriesPerServing'>;
  shortCalories?: boolean;
}) {
  const cells: { label: string; value: string | null }[] = [
    { label: 'Prep Time', value: formatMinutes(recipe.prepMinutes) },
    { label: 'Cook Time', value: formatMinutes(recipe.cookMinutes) },
    { label: 'Total Servings', value: recipe.servings || null },
    { label: 'Calories Per Serving', value: formatCalories(recipe.caloriesPerServing, shortCalories) },
  ];
  return (
    <View style={styles.overviewGrid}>
      {cells.map((c) => (
        <View key={c.label} style={styles.overviewCell}>
          <Text style={styles.overviewCellLabel}>{c.label}</Text>
          <Text style={[styles.overviewCellValue, !c.value && styles.overviewCellEmpty]}>{c.value ?? '-- --'}</Text>
        </View>
      ))}
    </View>
  );
}
