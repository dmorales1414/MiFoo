'use no memo'; // see FRONTEND.md section 14: keeps Light / Dark changes from being skipped by React Compiler
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { Pressable, Text, View } from 'react-native';

import { styles } from '../../styles/recipes/meals.styles';
import { colors, statusColors } from '../../styles/theme';
import type { RecipeSummary } from '../../types/recipe';

// "11/11 Pantry Match": green when you have every ingredient, amber when you have at least
// half, gray otherwise.
export function PantryMatchChip({ owned, total }: { owned: number; total: number }) {
  const palette =
    total > 0 && owned >= total
      ? statusColors.safe
      : total > 0 && owned / total >= 0.5
        ? statusColors.useSoon
        : statusColors.none;
  return (
    <View style={styles.matchRow}>
      <View style={[styles.matchCount, { backgroundColor: palette.badgeBackground }]}>
        <Text style={[styles.matchCountText, { color: palette.badgeText }]}>
          {owned}/{total}
        </Text>
      </View>
      <Text style={styles.matchLabel}>Pantry Match</Text>
    </View>
  );
}

// One meal in the Meals list: picture, title, and how it relates to what you have stored.
export function MealRow({ recipe }: { recipe: RecipeSummary }) {
  const soon = recipe.usesExpiringSoon;
  // A shared meal someone else made that you saved: green corner with a star, and the author's name.
  const saved = !recipe.isMine;
  // A meal of yours that is on the Shared Meals tab right now: blue share icon next to the tags.
  const sharing = recipe.isMine && recipe.isShared;
  return (
    <Pressable
      style={styles.row}
      onPress={() => router.push({ pathname: '/recipe/[id]', params: { id: recipe.id } })}
      accessibilityRole="button"
      accessibilityLabel={saved ? `Open ${recipe.title}, saved from ${recipe.authorName ?? 'another user'}` : `Open ${recipe.title}`}
    >
      <View style={styles.thumbWrap}>
        {recipe.imageUrl ? (
          <Image source={{ uri: recipe.imageUrl }} style={styles.thumb} contentFit="cover" cachePolicy="memory-disk" transition={150} />
        ) : (
          <View style={[styles.thumb, styles.thumbEmpty]}>
            <Ionicons name="restaurant-outline" size={26} color={colors.textPlaceholder} />
          </View>
        )}
        {saved ? (
          <>
            <View style={styles.savedCorner} />
            <Ionicons name="star" size={12} color="#FFFFFF" style={styles.savedStar} />
          </>
        ) : null}
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle} numberOfLines={2}>
          {recipe.title}
          {saved ? <Text style={styles.createdBy}>{`  Created By ${recipe.authorName ?? 'MiFoo user'}`}</Text> : null}
        </Text>
        <PantryMatchChip owned={recipe.ingredientsOwned} total={recipe.ingredientCount} />
        {soon.length > 0 || sharing ? (
          <View style={styles.chipRow}>
            {sharing ? (
              <View style={[styles.chip, styles.chipShared]} accessibilityLabel="Shared">
                <Ionicons name="share-social" size={13} color={colors.primaryText} />
              </View>
            ) : null}
            {soon.length > 0 ? (
            <View style={[styles.chip, styles.chipSoon]}>
              <Text style={styles.chipSoonText} numberOfLines={1}>
                Uses {soon.slice(0, 2).join(', ')}
                {soon.length > 2 ? ` +${soon.length - 2}` : ''}
              </Text>
            </View>
            ) : null}
          </View>
        ) : null}
      </View>
    </Pressable>
  );
}
