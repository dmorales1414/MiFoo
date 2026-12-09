import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BottomNavBar } from '../components/BottomNavBar';
import { GuideButton } from '../components/GuideSheet';
import { HomeGuideSheet } from '../components/HomeGuideSheet';
import { ItemRow } from '../components/ItemRow';
import { RecommendedMealCarousel } from '../components/RecommendedMealCarousel';
import { SegmentedTabs } from '../components/SegmentedTabs';
import { applyItemFilters, DEFAULT_ITEM_FILTERS } from '../features/items/filters';
import { LOCATION_TABS, type LocationFilter } from '../features/items/locations';
import { useItems } from '../hooks/useItems';
import { useRecipes } from '../hooks/useRecipes';
import { useMealUpdateNotifications, useNotificationOptIn, useReminderSync } from '../hooks/useReminderSync';
import { dataCache } from '../services/dataCache';
import { fetchSuggestedRecipes } from '../services/api';
import { loadSeenAlerts, saveSeenAlerts } from '../services/seenAlerts';
import { alertSignature, buildAlerts, NotificationsPopover } from '../components/NotificationsPopover';
import type { RecipeSummary } from '../types/recipe';
import { styles } from '../styles/homeScreen.styles';
import { colors, layout, spacing } from '../styles/theme';
import type { Item, Meal } from '../types/item';
import { useTheme } from '../features/theme/ThemeContext';

// How many items Home shows before pointing to the Pantry tab for the full list.
const HOME_ITEM_LIMIT = 6;

// The Home screen (Figma: "Home Screen v2"): recommended meals on top, then what needs to be
// used first, filtered by where it is kept. The whole list lives in the Pantry tab.
export default function HomeScreen() {
  useTheme(); // draw again when Light / Dark changes
  const insets = useSafeAreaInsets();

  // Items come from the FastAPI backend (falls back to sample data if it is unreachable).
  const { items, loaded, usingSample, offlineReason, refresh } = useItems();
  // Meals for the carousel: best suggestion first (uses food that is about to expire).
  const { recipes, loaded: recipesLoaded, error: recipesError, refresh: refreshRecipes } = useRecipes();
  // Reload every time Home is shown, so an item added, edited or removed elsewhere shows up.
  useFocusEffect(
    useCallback(() => {
      refresh();
      refreshRecipes();
    }, [refresh, refreshRecipes]),
  );
  useReminderSync(items, loaded, usingSample);
  useNotificationOptIn(items.length, loaded, usingSample);
  useMealUpdateNotifications(recipes, recipesLoaded, recipesError !== null);

  // Shared meals by other people that fit your pantry (not saved yet). Best effort: if it
  // fails the carousel simply shows your own meals.
  const [suggested, setSuggested] = useState<RecipeSummary[]>(dataCache.suggested ?? []);
  useFocusEffect(
    useCallback(() => {
      let live = true;
      fetchSuggestedRecipes()
        .then((r) => {
          dataCache.suggested = r;
          if (live) setSuggested(r);
        })
        .catch(() => live && setSuggested([]));
      return () => {
        live = false;
      };
    }, []),
  );

  // Your meals plus suggested shared ones, best fit first: most expiring food used, then most
  // ingredients you already have (the same order the server uses for your own meals).
  const carouselMeals: Meal[] = useMemo(() => {
    const fit = (r: RecipeSummary) => [-r.usesExpiringSoon.length, -(r.ingredientCount ? r.ingredientsOwned / r.ingredientCount : 0)];
    const all = [...recipes, ...suggested.filter((s) => !recipes.some((r) => r.id === s.id))];
    return all
      .map((r, i) => ({ r, i, k: fit(r) }))
      .sort((a, b) => a.k[0] - b.k[0] || a.k[1] - b.k[1] || a.i - b.i)
      .slice(0, 8)
      .map(({ r }) => {
        const uses = r.usesExpiringSoon.length > 0 ? `Uses ${r.usesExpiringSoon.slice(0, 2).join(', ')}` : null;
        const from = !r.isMine && !r.isSaved ? `Shared by ${r.authorName ?? 'MiFoo user'}` : null;
        return {
          id: r.id,
          title: r.title,
          image: r.imageUrl ? { uri: r.imageUrl } : undefined,
          note: [from, uses ?? (r.canMakeNow ? 'Ready to cook' : null)].filter(Boolean).join(' · ') || undefined,
        };
      });
  }, [recipes, suggested]);

  const [location, setLocation] = useState<LocationFilter>('all');

  // Everything in the chosen place, most urgent first.
  const inLocation = useMemo(
    () => applyItemFilters(items, location, '', DEFAULT_ITEM_FILTERS),
    [items, location],
  );
  const shown = inLocation.slice(0, HOME_ITEM_LIMIT);
  const hiddenCount = inLocation.length - shown.length;

  // The bell lists food that is expired or about to expire, and saved meals whose owner changed
  // them. Its red dot shows only for alerts the person has not looked at yet, and goes away once
  // they open the pop-up. A meal leaves the list once it is opened (see RecipeDetailScreen).
  const alerts = useMemo(() => buildAlerts(items, recipes), [items, recipes]);
  const signature = useMemo(() => alertSignature(alerts), [alerts]);
  const [bellOpen, setBellOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [seen, setSeen] = useState<string | null | undefined>(undefined); // undefined = still loading
  useEffect(() => {
    loadSeenAlerts().then(setSeen);
  }, []);
  const needsAttention = seen !== undefined && alerts.length > 0 && signature !== seen && !usingSample;

  function openBell() {
    setBellOpen(true);
    setSeen(signature);
    saveSeenAlerts(signature);
  }

  const navBottom = insets.bottom + layout.navBarBottomGap;
  const scrollBottomPadding = navBottom + layout.navBarHeight + layout.fabSize + spacing.xl;

  const openItem = (item: Item) => router.push({ pathname: '/item/[id]', params: { id: item.id } });

  return (
    <View style={styles.root}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingTop: insets.top + spacing.sm,
          paddingBottom: scrollBottomPadding,
        }}
      >
        <View style={styles.topRow}>
          <GuideButton round onPress={() => setGuideOpen(true)} label="How Home works" />
          <Pressable
            style={styles.bell}
            onPress={openBell}
            accessibilityRole="button"
            accessibilityLabel={needsAttention ? 'Notifications. Some items need attention' : 'Notifications'}
          >
            <Ionicons name="notifications-outline" size={26} color={colors.textPrimary} />
            {needsAttention ? <View style={styles.bellDot} /> : null}
          </Pressable>
        </View>

        <RecommendedMealCarousel
          meals={carouselMeals}
          onPressMeal={(id) => router.push({ pathname: '/recipe/[id]', params: { id } })}
          emptyText="Add a meal to get recommendations"
          onPressEmpty={() => router.push('/recipe/new')}
        />

        {offlineReason && (
          <View style={styles.offlineBanner}>
            <Text style={styles.offlineText}>
              Can't reach the server, so you're seeing sample data. {offlineReason}
            </Text>
          </View>
        )}

        <View style={styles.tabsWrap}>
          <SegmentedTabs options={LOCATION_TABS} value={location} onChange={setLocation} />
        </View>

        <View style={styles.list}>
          {!loaded ? (
            <View style={styles.emptyBox}>
              <ActivityIndicator color={colors.primaryText} />
            </View>
          ) : shown.length === 0 ? (
            <View style={styles.emptyBox}>
              <Ionicons name="basket-outline" size={40} color={colors.textPlaceholder} />
              <Text style={styles.emptyTitle}>{items.length === 0 ? 'Nothing stored yet' : 'Nothing here'}</Text>
              <Text style={styles.emptyText}>
                {items.length === 0
                  ? 'Tap the + button and choose "Add an Item" to scan or enter your first food.'
                  : 'No items are stored in this place yet.'}
              </Text>
            </View>
          ) : (
            shown.map((item) => <ItemRow key={item.id} item={item} onPress={openItem} />)
          )}

          {hiddenCount > 0 ? (
            <Pressable
              style={styles.seeAll}
              onPress={() => router.replace('/pantry')}
              accessibilityRole="link"
            >
              <Text style={styles.seeAllText}>
                See all {inLocation.length} items in Pantry
              </Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>

      <BottomNavBar activeTab="home" bottomOffset={navBottom} />
      <HomeGuideSheet visible={guideOpen} onClose={() => setGuideOpen(false)} />

      {bellOpen ? (
        <NotificationsPopover
          alerts={alerts}
          top={insets.top + spacing.sm + 48}
          onClose={() => setBellOpen(false)}
          onOpenItem={(item) => {
            setBellOpen(false);
            openItem(item);
          }}
          onOpenMeal={(recipe) => {
            setBellOpen(false);
            router.push({ pathname: '/recipe/[id]', params: { id: recipe.id } });
          }}
          onOpenPantry={() => {
            setBellOpen(false);
            router.replace('/pantry');
          }}
        />
      ) : null}
    </View>
  );
}
