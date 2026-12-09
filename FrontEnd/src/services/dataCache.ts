import type { Item } from '../types/item';
import type { RecipeSummary } from '../types/recipe';

// The last lists the app received, kept in memory while the app is open. A screen starts from
// these the moment it opens (no spinner, no empty list) and then loads fresh data in the
// background and swaps it in. Without this, every tab switch began from nothing and waited for
// the server. Cleared on log out so the next person never sees this user's data.
export const dataCache: {
  items: Item[] | null;
  recipes: RecipeSummary[] | null;
  suggested: RecipeSummary[] | null;
  shared: Record<string, RecipeSummary[]>; // first page of the Shared Meals feed, by sort
} = { items: null, recipes: null, suggested: null, shared: {} };

export function clearDataCache(): void {
  dataCache.items = null;
  dataCache.recipes = null;
  dataCache.suggested = null;
  dataCache.shared = {};
}
