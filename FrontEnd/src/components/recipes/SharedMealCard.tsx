'use no memo'; // see FRONTEND.md section 14
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Pressable, Text, View } from 'react-native';

import { styles } from '../../styles/recipes/meals.styles';
import { colors } from '../../styles/theme';
import type { RecipeSummary } from '../../types/recipe';
import { OverviewGrid } from './OverviewGrid';
import { PantryMatchChip } from './MealRow';

// One meal on the Shared Meals tab (Figma: "Shared Meals Screen"): big photo with the pantry
// match on it, title, who made it, and the overview. Tap to read the recipe (read-only).
export function SharedMealCard({ recipe }: { recipe: RecipeSummary }) {
  const by = recipe.isMine ? 'You' : recipe.authorName ?? 'MiFoo user';
  return (
    <Pressable
      style={styles.shareCard}
      onPress={() => router.push({ pathname: '/recipe/[id]', params: { id: recipe.id } })}
      accessibilityRole="button"
      accessibilityLabel={`Open ${recipe.title}, created by ${by}`}
    >
      <View>
        {recipe.imageUrl ? (
          <Image source={{ uri: recipe.imageUrl }} style={styles.shareHero} contentFit="cover" cachePolicy="memory-disk" transition={150} />
        ) : (
          <View style={[styles.shareHero, styles.shareHeroEmpty]}>
            <Ionicons name="restaurant-outline" size={34} color={colors.textPlaceholder} />
          </View>
        )}
        <View style={styles.shareHeroChip}>
          <PantryMatchChip owned={recipe.ingredientsOwned} total={recipe.ingredientCount} />
        </View>
      </View>
      <Text style={styles.shareTitle} numberOfLines={2}>
        {recipe.title}
      </Text>
      <Text style={styles.shareBy}>Created by {by}</Text>
      <View style={styles.shareDivider} />
      <View style={{ paddingHorizontal: 16 }}>
        <OverviewGrid recipe={recipe} />
      </View>
    </Pressable>
  );
}
