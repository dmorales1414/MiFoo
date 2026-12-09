# MiFoo backend

FastAPI + Supabase. Run: `uvicorn app.main:app --reload` (docs at `/docs`). Tests: `pytest`.

## One-time setup
1. Supabase dashboard -> SQL Editor: paste and run **all** of `sql/schema.sql` (safe to re-run).
2. Authentication -> Providers -> Email: turn **Confirm email OFF** while developing (otherwise sign-up needs an inbox click before login).
3. Copy `.env.example` to `.env` and fill in `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, **`SUPABASE_PUBLISHABLE_KEY`** (Project Settings -> API Keys).

## Meals (added Nov 3)
| Route | What |
|---|---|
| `GET /recipes` | the user's meals, best suggestion first, with pantry match info |
| `POST /recipes`, `GET/PUT/DELETE /recipes/{id}` | create / read / replace / delete (title, ingredients and steps required) |
| `PUT/DELETE /recipes/{id}/photo` | upload (base64 JSON, 5 MB max) or remove the photo (Supabase Storage bucket `recipe-photos`) |
| `POST /recipes/{id}/cook` | `{itemIds}`: each matching pantry item loses 1 quantity (removed at 0) |
| `GET /ingredients/suggest?q=` | ingredient ideas: your stored items first, then `app/data/ingredients.py` |

**Re-run `sql/schema.sql`** after updating. The first version of the recipe tables was never used, so it is dropped and rebuilt once (recipes now belong to a user, ingredients are name + amount + unit, steps are a list, plus the photo bucket). If the bucket line fails, create a **public** bucket named `recipe-photos` in the Supabase Storage page.

Ingredients are matched to stored items by name (`app/services/pantry.py`): "lemon" matches "Fresh Lemons". Known limit: a short ingredient also matches longer item names ("rice" matches "rice vinegar").

## Accounts
| Route | What |
|---|---|
| `POST /auth/signup` | `{email, displayName, username, password}` -> `{session, needsEmailConfirmation}` |
| `POST /auth/login` | `{identifier (username or email), password}` -> `{accessToken, refreshToken, expiresAt}` |
| `POST /auth/refresh` | `{refreshToken}` -> new session |
| `GET/PATCH /me` | own profile + private info (email, phone, push toggle) |
| `/items`, ... | require `Authorization: Bearer <accessToken>`; always filtered to that user |

Public profile data (`profiles`: username, display name, avatar) is separate from private data
(`profile_private`: email, phone, push toggle), which only this backend can read.

## Security notes
- Secret key stays on the server. The server bypasses row-level security, so every query filters by the caller's id.
- Use HTTPS when deployed; passwords travel to this API. Restrict CORS `allow_origins` then.
- Verified tokens are cached for `AUTH_CACHE_SECONDS` (60), so a logged-out token may work up to a minute.
- Recipe photos are in a public bucket: anyone with the exact (random) link can view one; only the backend can upload.
- Supabase rate-limits sign-ups/logins; the API reports this as a 429.

## Content checks (added Nov 29)
`app/services/moderation.py`, called from the recipe, item, signup and `/me` routes. Rejections are HTTP 422 with a sentence the app shows as is.

| Check | Applies to | How |
|---|---|---|
| Profanity | meal name, ingredients, steps, food name and type, display name, username | Our own filter (`app/services/profanity_filter.py`) on top of `better-profanity`: it undoes look-alike characters and separators (`fUc_K`, `f.u.c.k`, `f u c k`, `fuuuck`, `f*ck`, `sh1t`), then checks the word list and strong stems. Free, no key, always on. Real foods it would flag ("Spotted Dick", "shiitake") are in `SAFE_PHRASES`; words with a cooking meaning (`pot`, `chicken breast`, `jerk chicken`, `screw on the lid`) pass only in a cooking context (`SAFE_CONTEXT`): "use a large pot" passes, "lets do pot" is blocked |
| "Is this a food?" | ingredient names, pantry item names, meal names | Words in `app/data/ingredients.py` pass instantly. Unknown names go to Claude in ONE call per save; answers are remembered in memory |
| Photo | recipe photos (`PUT /recipes/{id}/photo`) | OpenAI moderation endpoint (free) flags sexual, graphic violent and self-harm images |

Add these to `backend/.env` AND to Render -> Environment (never commit them):
```
ANTHROPIC_API_KEY=sk-ant-...
OPENAI_API_KEY=sk-...
# optional: ANTHROPIC_MODEL=claude-haiku-5-5   MODERATION_TIMEOUT_SECONDS=6
```
Both online checks **fail open**: no key, a timeout or an error means the entry is allowed (profanity is still blocked). Run `pip install -r requirements.txt` again (new package `better-profanity`).


## Which field was rejected

Content rejections are HTTP 422 with `{"detail": "<sentence>", "field": "steps", "index": 2}`. `field` is the form field
(`title`, `ingredients`, `steps`, `itemName`, `displayName`, `username`); `index` is the 0-based position inside a list and
is left out for single fields. The app uses it to light that field up in red.

## Best match

`app/services/pantry.py: match_score` = share of the meal's ingredients you own (0 to 1) + 0.1 per ingredient that uses food about
to expire (at most 0.3). `GET /recipes`, `GET /recipes/suggested` and `GET /recipes/shared?sort=best` all rank by it
(`sort=best` ranks the newest 200 shared meals before paging; the default `sort=newest` is unchanged).


## Item kinds

`category` is `packaged` (needs `expirationDate`) or `produce` / `home_cooked` / `street_food`. The last three never have an
expiration date: the server drops any date sent with them (create and update) and they are never "expiring soon" in meal
suggestions. The app tracks how long they have been stored and reminds every `REMINDER_EVERY_DAYS` days (produce 7, home cooked 1,
street food 1). Re-run `sql/schema.sql` in Supabase so the database accepts the new categories.


## Limits (anti-spam)

- A meal needs at least `MIN_INGREDIENTS` (3) DIFFERENT ingredients, on create and on edit. Error: 422 with `field: "ingredients"`.
- An account can have at most `MAX_SHARED_MEALS` (5) meals shared at once. Sharing a 6th gives 409; sharing an already shared meal is fine; unsharing frees a slot.
- A meal with fewer than 3 ingredients (made before the rule) cannot be shared and is never returned by `GET /recipes/suggested`.
- Both numbers live in `app/schemas/recipe.py` and in the app (`features/recipes/limits.ts`).
