import type { ImageSourcePropType } from 'react-native';

// Mirrors the Item class in the UML class diagram.
// packaged: has an expiration date. The other three NEVER expire: they are tracked by how long they
// have been stored, with a reminder every week (produce) or every day (home cooked, street food).
export type ItemCategory = 'packaged' | 'produce' | 'home_cooked' | 'street_food';
export type TrackedCategory = Exclude<ItemCategory, 'packaged'>;

// Where the item is kept: the Fridge / Freezer / Pantry tabs.
export type ItemLocation = 'fridge' | 'freezer' | 'pantry';

export interface Item {
  id: string;
  itemName: string;
  category: ItemCategory;
  // 'YYYY-MM-DD'. null for produce, home cooked and street food, which are tracked by how long
  // they have been stored instead (the database requires a date for packaged items).
  expirationDate: string | null;
  // The backend sends a full timestamp ('2026-10-21T10:00:00+00:00'); sample data uses 'YYYY-MM-DD'.
  dateAdded: string;
  quantity: number;
  location: ItemLocation;
  // What kind of food it is, in the user's words ("Ice Cream", "Produce"). null for items
  // added before classifications existed; the app shows a fallback label.
  classification: string | null;
}

export type ExpiryStatus = 'safe' | 'useSoon' | 'urgent';

// Shape of one card in the "Recommended Meal" carousel.
// The meal recommendation algorithm's results will be mapped into this later.
export interface Meal {
  id: string;
  title: string;
  image?: ImageSourcePropType; // optional so the UI renders before you have real photos
  note?: string; // small text on the card, e.g. "Uses Spinach"
}

// What the app sends to create an item (POST /items). The server adds id, userId, dateAdded.
export interface NewItem {
  itemName: string;
  category: ItemCategory;
  expirationDate: string | null;
  quantity: number;
  location: ItemLocation;
  classification: string | null;
}

// What the app sends to change an item (PATCH /items/{id}). Only the fields that changed.
export type ItemChanges = Partial<NewItem>;

// What POST /items/{id}/remove returns: `removed` is true when nothing was left (item deleted).
export interface RemoveResult {
  removed: boolean;
  item: Item | null;
}
