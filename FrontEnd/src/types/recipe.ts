// Shapes the backend sends/accepts for meals (see backend/app/schemas/recipe.py).

// A pantry item that counts as "having" an ingredient.
export interface PantryMatch {
  id: string;
  itemName: string;
  quantity: number;
  expiringSoon: boolean;
}

export interface RecipeIngredient {
  id: string;
  name: string;
  quantity: number;
  unit: string | null;
  inPantry: boolean;
  matches: PantryMatch[];
}

// One row of the Meals list and card of the Home carousel.
export interface RecipeSummary {
  id: string;
  title: string;
  imageUrl: string | null;
  createdAt: string;
  ingredientCount: number;
  ingredientsOwned: number; // ingredient lines found in the pantry
  canMakeNow: boolean; // every ingredient is in the pantry
  usesExpiringSoon: string[]; // names of pantry items this meal would use up
  matchedItemIds: string[]; // ids of the stored items its ingredients match (Item Info screen)
  // Overview: any of these can be missing
  prepMinutes: number | null;
  cookMinutes: number | null;
  servings: string | null; // text, so "5 - 8" works
  caloriesPerServing: number | null;
  // Sharing
  isShared: boolean; // the owner put it on the Shared Meals tab
  isMine: boolean; // false for someone else's meal that you saved or are browsing
  isSaved: boolean; // you saved this shared meal (only for meals that are not yours)
  authorName: string | null; // who made it; null when it is yours
  saveCount: number; // how many people saved your shared meal (only filled for your own)
  updatedAt: string | null; // last time the owner edited it (text, steps, overview or photo)
  hasUpdate: boolean; // a meal you saved that its owner changed since you last opened it
}

export interface Recipe extends RecipeSummary {
  steps: string[];
  ingredients: RecipeIngredient[];
}

// What the app sends to create or replace a meal.
export interface RecipeInput {
  title: string;
  ingredients: { name: string; quantity: number; unit: string | null }[];
  steps: string[];
  prepMinutes: number | null;
  cookMinutes: number | null;
  servings: string | null;
  caloriesPerServing: number | null;
}

export interface IngredientSuggestion {
  name: string;
  note: string | null;
  source: 'pantry' | 'common';
  defaultUnit: string | null;
}

export interface CookResult {
  updated: number;
  removed: number;
}
