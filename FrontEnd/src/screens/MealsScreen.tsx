import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, RefreshControl, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { GuideButton } from '../components/GuideSheet';
import { BottomNavBar } from '../components/BottomNavBar';
import { MealsGuideSheet } from '../components/recipes/MealsGuideSheet';
import { MealFilterSheet } from '../components/recipes/MealFilterSheet';
import { MealRow } from '../components/recipes/MealRow';
import { SegmentedTabs } from '../components/SegmentedTabs';
import { applyFilters, DEFAULT_FILTERS, filtersActive, type MealFilters } from '../features/recipes/filters';
import { SharedMealCard } from '../components/recipes/SharedMealCard';
import { useRecipes } from '../hooks/useRecipes';
import { useSharedRecipes } from '../hooks/useSharedRecipes';
import { styles } from '../styles/recipes/meals.styles';
import { colors, layout, spacing } from '../styles/theme';
import { useTheme } from '../features/theme/ThemeContext';

// The Meals tab: every recipe you saved. Tap one to read it; the + button creates a new one.
type MealsTab = 'yours' | 'shared';
const MEALS_TABS: { key: MealsTab; label: string }[] = [
  { key: 'yours', label: 'Your Meals' },
  { key: 'shared', label: 'Shared Meals' },
];

export default function MealsScreen() {
  useTheme(); // draw again when Light / Dark changes
  const insets = useSafeAreaInsets();
  const { recipes, loaded, refreshing, error, refresh } = useRecipes();
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState<MealFilters>(DEFAULT_FILTERS);
  const [filterOpen, setFilterOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [tab, setTab] = useState<MealsTab>('yours');
  const shared = useSharedRecipes(search, tab === 'shared', filters.sort === 'best' ? 'best' : 'newest');

  // Reload every time the tab is shown (a meal may have been created, edited or cooked).
  useFocusEffect(
    useCallback(() => {
      refresh();
      if (tab === 'shared') shared.refresh();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [refresh, tab]),
  );

  const visible = useMemo(() => applyFilters(recipes, search, filters), [recipes, search, filters]);
  // The server already searched the shared feed; the filter sheet still sorts it and hides what you can't make.
  const sharedVisible = useMemo(
    () => applyFilters(shared.items, '', { ...filters, source: 'all' }),
    [shared.items, filters],
  );
  const navBottom = insets.bottom + layout.navBarBottomGap;
  const hasFilters = filtersActive(filters) || search.trim().length > 0;

  const sharedEmpty = !shared.loaded ? (
    <View style={styles.emptyBox}>
      <ActivityIndicator color={colors.primaryText} />
    </View>
  ) : shared.error && shared.items.length === 0 ? (
    <View style={styles.emptyBox}>
      <Text style={styles.emptyTitle}>Could not load shared meals</Text>
      <Text style={styles.emptyText}>{shared.error}</Text>
    </View>
  ) : (
    <View style={styles.emptyBox}>
      <Ionicons name="people-outline" size={40} color={colors.textPlaceholder} />
      <Text style={styles.emptyTitle}>{hasFilters ? 'No shared meals match' : 'No shared meals yet'}</Text>
      <Text style={styles.emptyText}>
        {hasFilters
          ? 'Try a different search or reset the filters.'
          : 'Open one of your meals and tap the share icon to be the first.'}
      </Text>
    </View>
  );

  const empty = tab === 'shared' ? (
    sharedEmpty
  ) : !loaded ? (
    <View style={styles.emptyBox}>
      <ActivityIndicator color={colors.primaryText} />
    </View>
  ) : recipes.length === 0 ? (
    <View style={styles.emptyBox}>
      <Ionicons name="restaurant-outline" size={40} color={colors.textPlaceholder} />
      <Text style={styles.emptyTitle}>No meals yet</Text>
      <Text style={styles.emptyText}>Tap the + button and choose "Add a Meal" to save your first recipe.</Text>
    </View>
  ) : (
    <View style={styles.emptyBox}>
      <Text style={styles.emptyTitle}>No meals match</Text>
      <Text style={styles.emptyText}>
        {hasFilters ? 'Try a different search or reset the filters.' : 'Nothing to show.'}
      </Text>
    </View>
  );

  return (
    <View style={styles.screen}>
      <FlatList
        data={tab === 'yours' ? visible : sharedVisible}
        keyExtractor={(r) => r.id}
        renderItem={({ item }) => (tab === 'yours' ? <MealRow recipe={item} /> : <SharedMealCard recipe={item} />)}
        onEndReached={tab === 'shared' ? shared.loadMore : undefined}
        onEndReachedThreshold={0.5}
        ListFooterComponent={
          tab === 'shared' && shared.loadingMore ? (
            <View style={styles.shareFooter}>
              <ActivityIndicator color={colors.primaryText} />
            </View>
          ) : null
        }
        ListEmptyComponent={empty}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={tab === 'yours' ? refreshing && loaded : shared.refreshing && shared.loaded}
            onRefresh={tab === 'yours' ? refresh : shared.refresh} />}
        contentContainerStyle={[
          styles.content,
          { paddingTop: insets.top + spacing.sm, paddingBottom: navBottom + layout.navBarHeight + layout.fabSize },
        ]}
        ListHeaderComponent={
          <View style={{ gap: spacing.lg }}>
            <View style={styles.searchRow}>
              <View style={styles.searchBox}>
                <Ionicons name="search" size={20} color={colors.textSecondary} />
                <TextInput
                  style={styles.searchInput}
                  value={search}
                  onChangeText={setSearch}
                  placeholder={tab === 'shared' ? 'Search Shared Meals' : 'Search Meals'}
                  placeholderTextColor={colors.textPlaceholder}
                  autoCapitalize="none"
                  autoCorrect={false}
                  returnKeyType="search"
                  accessibilityLabel="Search Meals"
                />
                {search ? (
                  <Pressable onPress={() => setSearch('')} hitSlop={8} accessibilityLabel="Clear search">
                    <Ionicons name="close-circle" size={18} color={colors.textPlaceholder} />
                  </Pressable>
                ) : null}
              </View>
              <Pressable
                style={styles.filterButton}
                onPress={() => setFilterOpen(true)}
                accessibilityRole="button"
                accessibilityLabel="Filter and sort meals"
              >
                <Ionicons name="options-outline" size={22} color={colors.primaryText} />
                {filtersActive(filters) ? <View style={styles.filterDot} /> : null}
              </Pressable>
              <GuideButton onPress={() => setGuideOpen(true)} label="How Meals works" />
            </View>
            <SegmentedTabs options={MEALS_TABS} value={tab} onChange={setTab} />
            {tab === 'shared' && shared.error && shared.items.length > 0 ? (
              <View style={styles.banner}>
                <Text style={styles.bannerText}>{shared.error}</Text>
              </View>
            ) : null}
            {error && tab === 'yours' ? (
              <View style={styles.banner}>
                <Text style={styles.bannerText}>
                  {recipes.length > 0 ? 'Showing your last loaded meals. ' : ''}
                  {error}
                </Text>
              </View>
            ) : null}
          </View>
        }
        ItemSeparatorComponent={() => <View style={{ height: spacing.md }} />}
      />

      <BottomNavBar activeTab="meals" bottomOffset={navBottom} />
      <MealsGuideSheet
        visible={guideOpen}
        onClose={() => setGuideOpen(false)}
        sharedCount={recipes.filter((r) => r.isMine && r.isShared).length}
      />
      <MealFilterSheet
        showSource={tab === 'yours'}
        visible={filterOpen}
        filters={filters}
        onChange={setFilters}
        onClose={() => setFilterOpen(false)}
      />
    </View>
  );
}
