import type { AuthResult, Me, MeUpdate, Session, SignUpInput } from '../types/auth';
import type { Item, ItemChanges, NewItem, RemoveResult } from '../types/item';
import type {
  CookResult,
  IngredientSuggestion,
  Recipe,
  RecipeInput,
  RecipeSummary,
} from '../types/recipe';
import type { ProductSuggestion } from '../types/product';
import { API_URL, REQUEST_TIMEOUT_MS } from './config';
import { clearSession, getAccessToken, hasSession, refreshSession, setRefresher } from './session';

// Thrown for every failed request. `status` is the HTTP code, or 0 when the server
// could not be reached at all (wrong address, backend not running, no network).
export class ApiError extends Error {
  status: number;
  // Set when the server says WHICH field is the problem (inappropriate language, not a food...):
  // `field` is the form field ("title", "ingredients", "steps", "itemName", "displayName", "username")
  // and `index` is the position inside a list (0 = first ingredient / step).
  field?: string;
  index?: number;
  constructor(status: number, message: string, field?: string, index?: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.field = field;
    this.index = index;
  }
}

// FastAPI errors look like {"detail": "text"} or, for validation, {"detail": [{"msg": ...}]}.
function detailToMessage(body: unknown, fallback: string): string {
  const detail = (body as { detail?: unknown } | null)?.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) {
    return detail.map((d) => (d as { msg?: string }).msg ?? 'Invalid value').join('; ');
  }
  return fallback;
}

interface RequestOptions {
  auth?: boolean; // send the login token (default true). Login/sign-up/refresh turn it off.
}

async function send(path: string, init: RequestInit | undefined, token: string | null): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(`${API_URL}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...init?.headers,
      },
    });
  } catch {
    throw new ApiError(0, `Could not reach the server at ${API_URL}. Is the backend running?`);
  } finally {
    clearTimeout(timer);
  }
}

async function requestOnce<T>(path: string, init: RequestInit | undefined, { auth = true }: RequestOptions): Promise<T> {
  let response = await send(path, init, auth ? await getAccessToken() : null);

  // The token may have just expired: refresh once and retry.
  if (auth && response.status === 401 && hasSession()) {
    const next = await refreshSession();
    if (next) {
      response = await send(path, init, next.accessToken);
    } else if (!hasSession()) {
      throw new ApiError(401, 'Your login has expired. Please log in again.');
    }
    if (response.status === 401) await clearSession();
  }

  if (response.status === 204) return undefined as T;

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // Not JSON (for example an HTML error page): fall through to the generic message.
  }
  if (!response.ok) {
    const where = body as { field?: unknown; index?: unknown } | null;
    throw new ApiError(
      response.status,
      detailToMessage(body, `Server error (${response.status}).`),
      typeof where?.field === 'string' ? where.field : undefined,
      typeof where?.index === 'number' ? where.index : undefined,
    );
  }
  return body as T;
}

// Reads (GET) are safe to repeat, so a dropped connection or a 5xx answer from a server that was
// just waking up is tried again (up to 2 more times) before the screen sees an error. Writes are
// never repeated here: a retry could, for example, add the same item twice.
const RETRY_DELAYS_MS = [800, 1800];
const RETRYABLE_STATUSES = new Set([0, 500, 502, 503, 504]);

async function request<T>(path: string, init?: RequestInit, options: RequestOptions = {}): Promise<T> {
  const isRead = !init?.method || init.method.toUpperCase() === 'GET';
  for (let attempt = 0; ; attempt++) {
    try {
      return await requestOnce<T>(path, init, options);
    } catch (error) {
      const retryable = error instanceof ApiError && RETRYABLE_STATUSES.has(error.status);
      if (!isRead || !retryable || attempt >= RETRY_DELAYS_MS.length) throw error;
      await new Promise<void>((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
    }
  }
}

// ---- Accounts ---------------------------------------------------------------------------
const post = (body: unknown): RequestInit => ({ method: 'POST', body: JSON.stringify(body) });

export function signUp(input: SignUpInput): Promise<AuthResult> {
  return request<AuthResult>('/auth/signup', post(input), { auth: false });
}

// `identifier` is a username or an email address.
export function logIn(identifier: string, password: string): Promise<Session> {
  return request<Session>('/auth/login', post({ identifier, password }), { auth: false });
}

setRefresher((refreshToken) =>
  request<Session>('/auth/refresh', post({ refreshToken }), { auth: false }),
);

export function fetchMe(): Promise<Me> {
  return request<Me>('/me');
}

export function updateMe(changes: MeUpdate): Promise<Me> {
  return request<Me>('/me', { method: 'PATCH', body: JSON.stringify(changes) });
}

// ---- Products (Open Food Facts, through our backend) ----------------------------------
// Rejects with ApiError(404) when the barcode is not in Open Food Facts.
export function lookupBarcode(barcode: string): Promise<ProductSuggestion> {
  return request<ProductSuggestion>(`/products/barcode/${encodeURIComponent(barcode)}`);
}

// ---- Items ----------------------------------------------------------------------------
export function fetchItems(): Promise<Item[]> {
  return request<Item[]>('/items');
}

export function fetchItem(id: string): Promise<Item> {
  return request<Item>(`/items/${encodeURIComponent(id)}`);
}

export function createItem(item: NewItem): Promise<Item> {
  return request<Item>('/items', { method: 'POST', body: JSON.stringify(item) });
}

export function updateItem(id: string, changes: ItemChanges): Promise<Item> {
  return request<Item>(`/items/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(changes) });
}

// Use up part of an item: the server takes `amount` off its quantity and deletes it at zero.
export function removeItemAmount(id: string, amount: number): Promise<RemoveResult> {
  return request<RemoveResult>(`/items/${encodeURIComponent(id)}/remove`, {
    method: 'POST',
    body: JSON.stringify({ amount }),
  });
}

export function deleteItem(id: string): Promise<void> {
  return request<void>(`/items/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

// ---- Meals (recipes) --------------------------------------------------------------------
export function fetchRecipes(): Promise<RecipeSummary[]> {
  return request<RecipeSummary[]>('/recipes');
}

// Shared meals by other people that you have not saved and that fit your pantry now (Home carousel).
export function fetchSuggestedRecipes(): Promise<RecipeSummary[]> {
  return request<RecipeSummary[]>('/recipes/suggested');
}

// The Shared Meals feed, a page at a time. `search` matches the title. sort "best" ranks by how well
// each meal fits YOUR pantry (before paging); "newest" is the most recently shared first.
export function fetchSharedRecipes(
  search: string,
  offset: number,
  limit = 20,
  sort: 'best' | 'newest' = 'newest',
): Promise<RecipeSummary[]> {
  const q = search.trim() ? `&q=${encodeURIComponent(search.trim())}` : '';
  return request<RecipeSummary[]>(`/recipes/shared?limit=${limit}&offset=${offset}&sort=${sort}${q}`);
}

// Share / unshare one of your own meals.
export function shareRecipe(id: string): Promise<Recipe> {
  return request<Recipe>(`/recipes/${encodeURIComponent(id)}/share`, { method: 'POST' });
}

export function unshareRecipe(id: string): Promise<Recipe> {
  return request<Recipe>(`/recipes/${encodeURIComponent(id)}/share`, { method: 'DELETE' });
}

// Save / unsave someone else's shared meal (a reference, not a copy).
export function saveSharedRecipe(id: string): Promise<Recipe> {
  return request<Recipe>(`/recipes/${encodeURIComponent(id)}/save`, { method: 'POST' });
}

export function unsaveSharedRecipe(id: string): Promise<void> {
  return request<void>(`/recipes/${encodeURIComponent(id)}/save`, { method: 'DELETE' });
}

// You opened a meal you saved: its "updated" notification goes away until the owner edits it again.
export function markRecipeSeen(id: string): Promise<void> {
  return request<void>(`/recipes/${encodeURIComponent(id)}/seen`, { method: 'POST' });
}

export function fetchRecipe(id: string): Promise<Recipe> {
  return request<Recipe>(`/recipes/${encodeURIComponent(id)}`);
}

export function createRecipe(input: RecipeInput): Promise<Recipe> {
  return request<Recipe>('/recipes', { method: 'POST', body: JSON.stringify(input) });
}

export function updateRecipe(id: string, input: RecipeInput): Promise<Recipe> {
  return request<Recipe>(`/recipes/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(input) });
}

export function deleteRecipe(id: string): Promise<void> {
  return request<void>(`/recipes/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function uploadRecipePhoto(id: string, imageBase64: string, contentType: string): Promise<Recipe> {
  return request<Recipe>(`/recipes/${encodeURIComponent(id)}/photo`, {
    method: 'PUT',
    body: JSON.stringify({ imageBase64, contentType }),
  });
}

export function removeRecipePhoto(id: string): Promise<Recipe> {
  return request<Recipe>(`/recipes/${encodeURIComponent(id)}/photo`, { method: 'DELETE' });
}

// "I cooked this": each chosen pantry item loses the amount used (removed when none is left).
export function cookRecipe(id: string, uses: { itemId: string; amount: number }[]): Promise<CookResult> {
  return request<CookResult>(`/recipes/${encodeURIComponent(id)}/cook`, {
    method: 'POST',
    body: JSON.stringify({ items: uses }),
  });
}

export function suggestIngredients(query: string): Promise<IngredientSuggestion[]> {
  return request<IngredientSuggestion[]>(`/ingredients/suggest?q=${encodeURIComponent(query)}`);
}
