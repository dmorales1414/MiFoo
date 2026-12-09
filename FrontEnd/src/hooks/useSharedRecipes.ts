import { useCallback, useEffect, useRef, useState } from 'react';

import { dataCache } from '../services/dataCache';
import { fetchSharedRecipes } from '../services/api';
import type { RecipeSummary } from '../types/recipe';

const PAGE = 20;

// The Shared Meals feed. Loads 20 at a time: refresh() starts over, loadMore() adds the next
// page (call it when the list is scrolled near the bottom). `search` is sent to the server,
// after a short pause so every key press does not start a request.
export function useSharedRecipes(search: string, enabled: boolean, sort: 'best' | 'newest' = 'newest') {
  const [items, setItems] = useState<RecipeSummary[]>(dataCache.shared[sort] ?? []);
  const [loaded, setLoaded] = useState(dataCache.shared[sort] !== undefined);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Ignore answers that arrive after a newer request was started (fast typing, quick tab changes).
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++latest.current;
    setRefreshing(true);
    try {
      const page = await fetchSharedRecipes(search, 0, PAGE, sort);
      if (mine !== latest.current) return;
      setItems(page);
      if (!search.trim()) dataCache.shared[sort] = page; // only the plain feed is kept
      setHasMore(page.length === PAGE);
      setError(null);
    } catch (e) {
      if (mine !== latest.current) return;
      setError(e instanceof Error ? e.message : 'Could not load shared meals.');
    } finally {
      if (mine === latest.current) {
        setLoaded(true);
        setRefreshing(false);
      }
    }
  }, [search, sort]);

  const loadMore = useCallback(async () => {
    if (loadingMore || refreshing || !hasMore || !loaded) return;
    const mine = latest.current;
    setLoadingMore(true);
    try {
      const page = await fetchSharedRecipes(search, items.length, PAGE, sort);
      if (mine !== latest.current) return;
      // Skip anything already in the list (a meal shared while you were scrolling shifts the pages).
      setItems((list) => {
        const seen = new Set(list.map((r) => r.id));
        return [...list, ...page.filter((r) => !seen.has(r.id))];
      });
      setHasMore(page.length === PAGE);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load more shared meals.');
    } finally {
      setLoadingMore(false);
    }
  }, [search, sort, items.length, loadingMore, refreshing, hasMore, loaded]);

  // Start over when the search text or the sort changes (after a pause) or the tab is opened.
  useEffect(() => {
    if (!enabled) return;
    const timer = setTimeout(refresh, search.trim() ? 350 : 0);
    return () => clearTimeout(timer);
  }, [enabled, refresh, search]);

  return { items, loaded, refreshing, loadingMore, hasMore, error, refresh, loadMore };
}
