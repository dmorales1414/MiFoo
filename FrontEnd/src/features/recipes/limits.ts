// Limits that stop spam. The server enforces the same numbers (Backend/app/schemas/recipe.py:
// MIN_INGREDIENTS and MAX_SHARED_MEALS), so changing them means changing both places.

// A meal needs at least this many DIFFERENT ingredients. (One-ingredient "meals" made any pantry
// item look like a meal you could cook.)
export const MIN_INGREDIENTS = 2;

// One account can have at most this many meals shared at once. Unshare one to free a slot.
export const MAX_SHARED_MEALS = 5;

// How many different ingredient names there are (capitals and extra spaces do not count as different).
export function distinctIngredientCount(names: string[]): number {
  return new Set(names.map((n) => n.trim().replace(/\s+/g, ' ').toLowerCase()).filter(Boolean)).size;
}
