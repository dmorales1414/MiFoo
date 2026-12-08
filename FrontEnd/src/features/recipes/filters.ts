import type { RecipeSummary } from '../../types/recipe';

export type SortMode = 'best' | 'newest' | 'az';

// Your Meals only: everything, just the ones you made, or just the shared ones you saved.
export type SourceMode = 'all' | 'mine' | 'saved';

export interface MealFilters {
  readyOnly: boolean; // every ingredient is in the pantry
  expiringOnly: boolean; // uses food that is about to expire
  sort: SortMode;
  source: SourceMode;
}

export const DEFAULT_FILTERS: MealFilters = { readyOnly: false, expiringOnly: false, sort: 'best', source: 'all' };

export function filtersActive(f: MealFilters): boolean {
  return f.readyOnly || f.expiringOnly || f.sort !== 'best' || f.source !== 'all';
}

// How well a meal fits the pantry: the share of its ingredients you already have (0 to 1), plus a
// small bonus for using food about to expire. Same formula as the server (pantry.match_score), so
// "Best match" ranks Your Meals, Shared Meals and the Home picks the same way. It is a share, so a
// small pantry and a big pantry are judged fairly.
export function matchScore(r: RecipeSummary): number {
  const share = r.ingredientCount ? r.ingredientsOwned / r.ingredientCount : 0;
  return share === 0 ? 0 : share + Math.min(r.usesExpiringSoon.length, 3) * 0.1;
}

// "best" = best pantry match first, then more expiring food used, then newest.
export function applyFilters(recipes: RecipeSummary[], search: string, f: MealFilters): RecipeSummary[] {
  const q = search.trim().toLowerCase();
  let list = recipes.filter(
    (r) =>
      (!q || r.title.toLowerCase().includes(q)) &&
      (!f.readyOnly || r.canMakeNow) &&
      (!f.expiringOnly || r.usesExpiringSoon.length > 0) &&
      (f.source === 'all' || (f.source === 'mine' ? r.isMine : !r.isMine)),
  );
  if (f.sort === 'best') {
    list = [...list].sort(
      (a, b) =>
        matchScore(b) - matchScore(a) ||
        b.usesExpiringSoon.length - a.usesExpiringSoon.length ||
        b.createdAt.localeCompare(a.createdAt),
    );
  }
  if (f.sort === 'newest') list = [...list].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (f.sort === 'az') list = [...list].sort((a, b) => a.title.localeCompare(b.title));
  return list;
}
