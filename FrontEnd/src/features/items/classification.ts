import type { Item, ItemCategory, TrackedCategory } from '../../types/item';

// "Classification" is what kind of food an item is, in the user's own words.
// Three of them change how an item is tracked. Produce, Home Cooked and Street Food have no set
// expiration date, so they are tracked by how long they have been stored instead (a reminder
// every week for Produce, every day for the other two). Everything else needs an expiration date.

// Quick-pick chips on the add/edit screen. The user can still type anything else.
export const CLASSIFICATION_SUGGESTIONS = [
  'Produce',
  'Home Cooked',
  'Street Food',
  'Dairy',
  'Meat',
  'Seafood',
  'Ice Cream',
  'Frozen Meal',
  'Bread',
  'Grains',
  'Canned',
  'Snacks',
  'Drinks',
  'Condiments',
  'Dried Foods',
] as const;

export const UNCLASSIFIED_LABEL = 'Uncategorized';

export const TRACKED_LABELS: Partial<Record<ItemCategory, string>> = {
  produce: 'Produce',
  home_cooked: 'Home Cooked',
  street_food: 'Street Food',
};

const PRODUCE_WORDS = new Set(['produce', 'fruit', 'fruits', 'vegetable', 'vegetables', 'veggies']);
// Spaces, dashes and capitals do not matter: "Home Cooked", "home-cooked" and "homecooked" are the same.
const squash = (text: string | null | undefined) => (text ?? '').toLowerCase().replace(/[^a-z]/g, '');
const HOME_COOKED_WORDS = new Set(['homecooked', 'homecook']);
const STREET_FOOD_WORDS = new Set(['streetfood']);

export function isProduceClassification(classification: string | null | undefined): boolean {
  return PRODUCE_WORDS.has((classification ?? '').trim().toLowerCase());
}

// Which of the "never expires, tracked by time stored" kinds this classification is (or null).
export function trackedCategoryFor(classification: string | null | undefined): TrackedCategory | null {
  if (isProduceClassification(classification)) return 'produce';
  const key = squash(classification);
  if (HOME_COOKED_WORDS.has(key)) return 'home_cooked';
  if (STREET_FOOD_WORDS.has(key)) return 'street_food';
  return null;
}

// Packaged food needs an expiration date. Produce, Home Cooked and Street Food do not have one.
export function categoryFor(classification: string | null | undefined): ItemCategory {
  return trackedCategoryFor(classification) ?? 'packaged';
}

// What to show for an item's classification. Older items have none: the tracked kinds still read
// "Produce" / "Home Cooked" / "Street Food", everything else "Uncategorized".
export function classificationLabel(item: Pick<Item, 'classification' | 'category'>): string {
  const own = item.classification?.trim();
  if (own) return own;
  return TRACKED_LABELS[item.category] ?? UNCLASSIFIED_LABEL;
}
