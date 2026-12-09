# MiFoo Frontend

The mobile app for **MiFoo**, a food storage helper. It tracks what food a user has, shows how close each item is to expiring, and (later) recommends meals that use up the soonest-expiring ingredients.

This file explains what each folder holds, the conventions the code follows, how to run the app, and what is still a placeholder. Keep it updated as the project grows.

> **Abbreviations used in this file**
> - **FAB**: floating action button (the round blue **+** button)
> - **OCR**: optical character recognition (reading the expiration date off packaging)
> - **EAS**: Expo Application Services (Expo's cloud build service)
> - **SDK**: software development kit (here, the Expo SDK version, currently 57)
> - **UI**: user interface
> - **API**: application programming interface (here, the backend's web addresses the app calls)
> - **ADB**: Android Debug Bridge (a command-line tool that talks to your phone over the USB cable)
> - **UML**: unified modeling language (the class diagram from the proposal)

---

## 1. Tech stack (frontend)

| Piece | Purpose |
|---|---|
| React Native + Expo (SDK 57) | The mobile framework and its tooling |
| TypeScript (strict mode) | Type safety across all files |
| expo-router | File-based navigation: files in `src/app` become screens |
| `@expo/vector-icons` (Ionicons) | Icons |
| `react-native-safe-area-context` | Keeps content clear of the notch and gesture bar |
| `expo-status-bar` | Controls the status bar icons |
| `expo-dev-client` | Development build (used instead of Expo Go) |
| `expo-camera` | Live camera: barcode scanning and taking pictures of the date |
| `expo-mlkit-ocr` | Reads text from a picture on the phone (finds the expiration date) |
| `@react-native-community/datetimepicker` | The system date picker |

---

## 2. Folder map

```
FrontEnd/
├── src/
│   ├── app/          Routes (one file = one URL/screen). Kept tiny.
│   ├── screens/      The actual screen UIs. Own the state. (screens/add = add-item flow)
│   ├── components/   Reusable UI pieces used by screens. (components/add = add-item pieces)
│   ├── features/     Logic that belongs to one feature (features/addItem = the draft item).
│   ├── hooks/        Reusable React hooks (useItems loads Home's list).
│   ├── services/     Talks to the outside world: backend API, OCR, API address config.
│   ├── styles/       All styling: one .styles.ts per component + theme.ts (styles/add = add-item).
│   ├── types/        TypeScript types shared across the app.
│   ├── utils/        Pure helper functions (no UI).
│   └── data/         Sample data, used only when the backend cannot be reached.
├── assets/           Images, fonts, icons (created by the Expo template).
├── app.json          Expo app configuration.
├── .env              (you create it from .env.example) where the backend is: EXPO_PUBLIC_API_URL.
├── package.json      Dependencies and scripts.
└── FRONTEND.md       This file.
```

### `src/app/` — routes

expo-router turns each file here into a screen. The file name is the URL.

| File | Route | What it does |
|---|---|---|
| `_layout.tsx` | (wraps everything) | Root layout. A `Stack` navigator with headers hidden, a dark status bar, and `initialRouteName: 'index'` so Home is always the base screen. **This is the file to change when you add a tab bar.** |
| `index.tsx` | `/` | The first screen the app opens. Only re-exports `HomeScreen`. |
| `explore.tsx` | `/explore` | Placeholder route. Only re-exports `ExploreScreen`. |
| `add/_layout.tsx` | (wraps `/add/*`) | Holds the draft item shared by the add-item screens (see section 3). |
| `add/scan-barcode.tsx` | `/add/scan-barcode` | Add-item step 1: scan the barcode. |
| `add/confirm-item.tsx` | `/add/confirm-item` | Step 1b: "Is this the right item?" |
| `add/scan-date.tsx` | `/add/scan-date` | Step 2: scan the expiration date. |
| `add/review.tsx` | `/add/review` | Step 3: review and save. |
| `add/manual.tsx` | `/add/manual` | Manual entry (no scanning). |

Rule: route files contain **no UI**. They re-export a screen from `src/screens`.
The routes that use native code (camera, date picker) load their screen through `lazyScreen` (`src/utils/lazyScreen.tsx`) instead. If the installed development build is missing a native module, only that screen shows a "rebuild the app" message. Without this, expo-router would crash the whole app at launch.

### `src/screens/` — full screens

| File | What it does |
|---|---|
| `HomeScreen.tsx` | The Home screen. **Owns all the state** (item list, which section is in manage mode, selected items, whether the add menu is open) and passes it down to components. |
| `ExploreScreen.tsx` | Placeholder ("Coming soon"). |
| `add/ScanBarcodeScreen.tsx` | Camera + barcode reading. Checks the barcode's check digit, asks the backend what the product is, then goes to Confirm. |
| `add/ConfirmItemScreen.tsx` | Shows the product Open Food Facts found (name, brand, size, photo). |
| `add/ScanDateScreen.tsx` | Takes a picture about once a second, reads the text on the phone, and looks for a date (`parseExpirationDate`). |
| `add/ReviewItemScreen.tsx` | Editable summary (name, date, quantity, Food/Produce), then **Add item** saves it. |
| `add/ManualEntryScreen.tsx` | The same form with nothing pre-filled. |

`HomeScreen` covers three Figma frames as three states of one screen:

1. **Default:** nothing open, nothing selected.
2. **Add menu:** `isMenuOpen` is true, so the "Add an item" popover shows above the FAB.
3. **Manage mode:** `managingCategory` is set and items can be checked. The red "Remove N selected items" bar replaces the FAB.

### `src/components/` — reusable UI pieces

Components receive data and callbacks through props. They hold no app-level state.

| File | What it does |
|---|---|
| `RecommendedMealCarousel.tsx` | Horizontal snapping carousel of meal cards. The centered card is full size; neighbors shrink and fade. Shows gray placeholders when a meal has no image. |
| `ItemSection.tsx` | A gray card with a title ("Food Items" / "Produce Items"), a **Manage / Done** chip, and a list of `ItemRow`s. |
| `ItemRow.tsx` | One food item: icon (or checkbox in manage mode), name, date line, status badge. Border color follows the item's expiry status. |
| `StatusBadge.tsx` | The "● Safe / ● Use soon / ● Urgent" pill. |
| `AddItemFab.tsx` | The blue **+** button and the "Add an item" popover. |
| `RemoveSelectedButton.tsx` | The red "Remove N selected items" bar (disabled when nothing is selected). |
| `BottomNavBar.tsx` | The Home / Meals / Pantry / Profile bar. **Visual only for now** (see section 6). |

`AddItemFab.tsx` now opens the Figma "Add an item" card with two choices: **Scan barcode** and **Enter manually**.

**`components/add/`** (used only by the add-item screens):

| File | What it does |
|---|---|
| `AddItemHeader.tsx` | Back arrow, "Add an item", close (X). X closes the whole flow. |
| `StepIntro.tsx` | Blue "IDENTIFY ITEM · 1 OF 3" label, 3-segment progress bar, title, description. |
| `ScannerViewport.tsx` | Rounded camera area: corner guide, status chip, flashlight button. |
| `CameraPermissionPrompt.tsx` | "Allow camera" prompt shown inside the camera area. |
| `Buttons.tsx` | `PrimaryButton` (blue pill) and `TextLink`. |
| `InfoCard.tsx` | Small hint box with an icon. |
| `FormControls.tsx` | `FormField`, `TextField`, `DateField`, `QuantityStepper`, `CategoryToggle`. |

### `src/styles/` — all styling

Styles are kept out of the component files so the JSX stays easy to read.

- `theme.ts` is the single source of design tokens: `colors`, `statusColors` (per expiry status), `spacing`, `radii`, `shadows`, `layout`. Change a color here and it changes everywhere.
- Every component or screen has a matching `*.styles.ts` file, such as `itemRow.styles.ts` for `ItemRow.tsx`.
- The add-item flow's styles are in `styles/add/`.
- They are `.ts`, not `.tsx`, because they contain no JSX. Renaming to `.tsx` also works.
- React Native does not use CSS. These files use `StyleSheet.create`, which looks similar but is not CSS (no cascade or selectors).

What stays **inline** in components (not in the style files):

- Values that depend on the device, such as safe-area padding and carousel card width.
- Colors that depend on a status (green / orange / red), taken from `statusColors`.

### `src/types/`

| File | What it holds |
|---|---|
| `item.ts` | `Item` (matches the Item class in the UML diagram; `expirationDate` is `null` for produce, home cooked and street food), `NewItem` (what the app sends to create one), `ItemCategory` (`'packaged' \| 'produce' \| 'home_cooked' \| 'street_food'`), `ExpiryStatus`, and `Meal`. |
| `product.ts` | `ProductSuggestion`: what the backend returns for a scanned barcode. |

### `src/utils/`

| File | What it holds |
|---|---|
| `expiry.ts` | Date helpers and the status rules: `daysUntil`, `getExpiryStatus`, `getItemDisplay` (status + text for a row, including produce with no date), `formatDate`, `formatLongDate`, `formatDaysLeft`, `parseISODate`, `toISODate`. |
| `parseExpirationDate.ts` | Finds a date in messy OCR text ("BEST BEFORE 28 OCT 2026", "EXP 10/28/26", "28.10.26"...). Skips "packed on" dates. Tested on 37 label formats. |
| `barcode.ts` | Barcode check-digit test (rejects camera misreads before calling the backend). |
| `lazyScreen.tsx` | Loads a screen only when opened (see the routes note above). |

Status thresholds live at the top of `expiry.ts`:

- `URGENT_MAX_DAYS = 2`, so **2 days or fewer** is **Urgent**
- `USE_SOON_MAX_DAYS = 5`, so **3–5 days** is **Use soon**
- **6 days or more** is **Safe**

**Produce, Home Cooked and Street Food never expire.** They have no expiration date and no Urgent / Use soon / Safe status: they are tracked by how long they have been stored and always show the plain gray card (`statusColors.none`). The app reminds you every `STORED_INTERVAL_DAYS` days: **7 for Produce, 1 for Home Cooked and Street Food** (`src/utils/expiry.ts`; the server has the same numbers in `Backend/app/schemas/item.py: REMINDER_EVERY_DAYS`). The kind comes from the Classification field (`features/items/classification.ts: trackedCategoryFor`); the three chips are Produce, Home Cooked and Street Food.

Why `parseISODate` exists: `new Date('2026-10-21')` is read as UTC midnight, which shows up as **Oct 20** in US time zones. The helper builds the date from its parts in local time. Always use it instead of `new Date('YYYY-MM-DD')`.

### `src/data/`

| File | What it holds |
|---|---|
| `sampleData.ts` | Sample items and meals. Home uses the sample items **only when the backend cannot be reached** (a yellow note says so). The meals are still always sample data. |

---

## 3. How data flows

**Home screen**

```
backend GET /items -> useItems (hooks) -> HomeScreen -> ItemSection -> ItemRow -> StatusBadge
                                              |
                        callbacks (toggle manage, select item, remove) go back up
```

- State goes **down** through props. User actions go **up** through callback props such as `onToggleItem`.
- Home reloads the list every time it comes back into view, so a newly added item appears.
- If the backend is unreachable, Home shows the sample items and a yellow note with the reason.

**Add-item flow** (the draft lives in `features/addItem/AddItemContext.tsx`, created by `app/add/_layout.tsx`)

```
Home "+"  ->  Scan barcode  ->  Confirm item  ->  Scan date  ->  Review  ->  Add item
            \                                                    ^
             \-> Enter manually --------------------------------/ (same save step)
```

1. **Scan barcode:** `expo-camera` reads the barcode. The check digit is verified on the phone, then `GET /products/barcode/{code}` asks the backend, which asks Open Food Facts. 404 means "not found": the screen offers manual entry.
2. **Confirm item:** shows what was found. Nothing is saved yet.
3. **Scan date:** about once a second the screen takes a picture, `expo-mlkit-ocr` reads the text on the phone, and `parseExpirationDate` looks for a date. Open Food Facts has no expiration dates, so this step is needed.
4. **Review:** the user can edit everything. **Add item** sends `POST /items` and returns Home.

**How the screens map to the database** (`backend/sql/schema.sql`)

| Screen field | Database column | Rule enforced in the UI |
|---|---|---|
| Item name | `items.item_name` | Required, up to 200 characters |
| "Add to": Food Items / Produce Items | `items.category` = `packaged` / `produce` | Barcode items start as Food Items |
| Expiration date | `items.expiration_date` | **Required for packaged food. Not used (hidden) for Produce, Home Cooked and Street Food**; the server clears it |
| Quantity | `items.quantity` | 1 to 99 (the database only requires 1 or more) |
| (not on screen) | `items.user_id`, `items.date_added` | Filled in by the backend |

The barcode, brand, package size and photo come from Open Food Facts for display only. The database has no columns for them.

## 4. Running the app

Run everything from the `FrontEnd` folder, in PowerShell.

```powershell
npm install
npx expo install @expo/vector-icons expo-font react-native-safe-area-context
npx expo start -c        # -c clears Metro's cache
```

**One-time setup for the add-item screens** (they use native code, so the app must be **rebuilt** once):

```powershell
npx expo install expo-camera @react-native-community/datetimepicker expo-mlkit-ocr
```

Then add these to the `plugins` list in `app.json` (keep the plugins already there):

```json
["expo-camera", { "cameraPermission": "MiFoo uses the camera to scan barcodes and expiration dates.", "recordAudioAndroid": false }],
"expo-mlkit-ocr"
```

Building only for Android, so no `expo-build-properties` plugin is needed. (If you ever build for iPhone, add `["expo-build-properties", { "ios": { "deploymentTarget": "16.4" } }]`. Expo SDK 57 rejects anything lower, even on Android builds, with "`ios.deploymentTarget` needs to be at least version 16.4".)

Copy `.env.example` to `.env` and set `EXPO_PUBLIC_API_URL` (see "Connecting to the backend" below). Rebuild and start:

```powershell
npx expo run:android --device
npx expo start -c
```

**Development build on an Android phone** (needed later for push notifications and OCR; Expo Go can't do either):

```powershell
npx expo run:android --device    # needs Android Studio installed and the phone on USB debugging
```

`npx expo start` only starts the bundler. The app itself runs on the phone after the development build is installed.

---

### Connecting to the backend

The phone must be able to reach the backend. Set `EXPO_PUBLIC_API_URL` in `.env`, then restart with `npx expo start -c`:

| Situation | Value |
|---|---|
| Phone plugged in by USB (works on any Wi-Fi) | `http://localhost:8000`, after running `adb reverse tcp:8000 tcp:8000` (and `adb reverse tcp:8081 tcp:8081` for the dev server) |
| Phone and computer on the same home Wi-Fi | `http://<your computer's address>:8000`, and start the backend with `uvicorn app.main:app --host 0.0.0.0` |
| Presentation | The hosted backend's `https://` address |

Public and school Wi-Fi often blocks phones from reaching computers on the same network, which is why the USB method or a hosted backend is safer for demos.

---

## 5. Rules and gotchas learned so far

- **Never install the old global `expo-cli`** (`npm i -g expo-cli`). It is deprecated, and it hijacked `npx expo start` earlier. The real CLI is built into the `expo` package.
- **Never run `npm audit fix --force`** in this project. It rewrites dependency versions and breaks the matched set Expo needs.
- **Install Expo-related packages with `npx expo install <package>`**, not plain `npm install`. It picks the version that matches the SDK.
- **To repair version problems:** `npx expo install --check` (lists mismatches), `npx expo install --fix`, and `npx expo-doctor`.
- **If Metro misbehaves,** restart with `npx expo start -c`.
- **Long project paths can break Android builds.** The path contains spaces and parentheses and is long. If a build fails with odd file-not-found errors, move the repo to a short path like `C:\dev\MiFoo`.
- **A real phone can't reach your computer's `localhost`.** When the frontend calls the backend, use the computer's local network address (store it in one config value, not scattered through the code).
- **New native packages need a rebuild.** `expo-camera`, `expo-mlkit-ocr` and the date picker contain native code. A development build made before they were installed will not have them (the add-item screens show "This build is missing a native module"). Run `npx expo run:android --device` again.
- **Red underline under `'/add/scan-barcode'` in VS Code?** The route type list is regenerated when `npx expo start` runs. Restart it.
- **Date scanning needs light and a steady hand.** Fill the narrow guide with just the printed date. Use the flashlight button for dark packaging. If it cannot read a date, use "Enter date manually".
- **Secrets never go in Git.** Keep keys in `.env` files that are listed in `.gitignore`. The Supabase service key belongs in the backend only.

---

## 6. Placeholders and known gaps

| Area | Status |
|---|---|
| Colors | Estimated from a screenshot of the Figma design. Replace with exact values from Figma Dev Mode in `theme.ts`. |
| Font | System font is used. The design looks like Inter. |
| Meal images | Gray placeholders. Add photos to `assets/images` and set `image: require(...)` in `sampleData.ts`. |
| Carousel | Approximates Figma (center card larger, sides shrink). Cards do not overlap like the design. |
| Produce / Home Cooked / Street Food rows | Gray card, "N Days In" (no badge, no date). |
| Bottom nav bar | Visual only. `BottomNavBar` is drawn by `HomeScreen`. Once the Meals / Pantry / Profile screens exist, move the tab bar into `_layout.tsx` using expo-router tabs. |
| Add item | Built (section 3). The OCR date reading has not been tested on real packaging yet; tune `parseExpirationDate.ts` if a label format is missed. |
| Who is the user? | The backend currently saves every item under one test user (`DEV_USER_ID` in `backend/.env`). Login is not built yet. |
| Data | Home loads items from the backend. Meals are still sample data. |
| `explore` route | Placeholder. Rename or remove when its purpose is decided. |

---

## 7. Planned (not created yet)

These folders are part of the architecture but **do not exist yet**. Do not assume they are there.

- `src/features/notifications/`: Expo push notification handling.
- Login screens and the Supabase sign-in (the backend's `get_current_user_id` is the one function to change).
- Meals / Pantry / Profile screens and the real tab bar.

---

## 8. Where do I change...?

| I want to change... | Go to |
|---|---|
| A color, spacing value, or corner radius | `src/styles/theme.ts` |
| How one component looks | That component's file in `src/styles/` |
| The Safe / Use soon / Urgent cutoffs | `URGENT_MAX_DAYS` and `USE_SOON_MAX_DAYS` in `src/utils/expiry.ts` |
| The text shown under an item name | The `subtitle` line in `src/components/ItemRow.tsx` |
| What the first screen is | `src/app/index.tsx` |
| Navigation structure or tab bar | `src/app/_layout.tsx` |
| What data the Home screen shows | `items` state in `src/screens/HomeScreen.tsx` |
| The fields on an item | `src/types/item.ts` (the UML Item class and `backend/sql/schema.sql` should be updated too) |
| Where the backend is | `EXPO_PUBLIC_API_URL` in `.env` (read in `src/services/config.ts`) |
| What the add-item screens say | The matching file in `src/screens/add/` |
| Which dates the scanner understands | `src/utils/parseExpirationDate.ts` |
| How often stored-time reminders come | `STORED_INTERVAL_DAYS` in `src/utils/expiry.ts` (produce 7, home cooked 1, street food 1) |

---

## 9. Accounts and login (added Oct 28)

**Flow:** Login / Sign Up screens -> `AuthContext` -> `services/api.ts` -> backend `/auth/*` -> Supabase Auth.
The app never talks to Supabase directly and holds no Supabase key.

| File | Job |
|---|---|
| `src/app/login.tsx`, `signup.tsx`, `profile.tsx` | Routes (re-export the screens) |
| `src/screens/auth/LoginScreen.tsx`, `SignUpScreen.tsx`, `src/screens/ProfileScreen.tsx` | The three Figma screens (Sign Up has an extra **Your Name** field = the big name on Profile) |
| `src/features/auth/AuthContext.tsx` | `useAuth()`: `signedIn`, `me`, `logIn`, `signUp`, `logOut`, `updateMe` |
| `src/features/auth/validation.ts` | Field rules (mirror the backend's) |
| `src/services/session.ts` | Holds the tokens, refreshes them before they expire (one refresh at a time) |
| `src/services/tokenStorage.ts` | Saves tokens in `expo-secure-store`; falls back to memory if that native module is not in the build yet |
| `src/services/api.ts` | Adds `Authorization: Bearer ...` to every call, retries once after a 401 using the refresh token |
| `src/components/auth/AuthTextField.tsx` | Labeled input (+ show/hide password) |
| `src/components/Buttons.tsx` | `PrimaryButton`, `TextLink` (moved here from `components/add/`) |

**Route guard:** `src/app/_layout.tsx` uses `<Stack.Protected guard={signedIn}>`. Logged out you can only reach
`/login` and `/signup`; logging in/out switches screens automatically, no `router.push` needed.
The splash screen stays up until the saved login is checked.

**Bottom nav:** Home, Meals and Profile navigate (`router.replace`). Pantry still does nothing; add it to `TAB_ROUTES` in `BottomNavBar.tsx`.

**New native module:** `expo-secure-store` (and `expo-splash-screen`, already part of Expo). Run
`npx expo install expo-secure-store expo-splash-screen`, then add `"expo-secure-store"` to `plugins` in `app.json`,
then make one more EAS build. Until then the app still works, but you must log in again every time you fully close it.

**Scanner flashing:** every `takePictureAsync` plays a shutter flash. `ScanDateScreen` now sets `animateShutter={false}`
and waits 1 s between pictures. JS-only change, so it shows up on the next reload.

---

## 10. Meals, recipes and the + menu (added Nov 3)

**The + button** now lives inside `BottomNavBar` (`src/components/CreateMenuFab.tsx`), so it appears on Home, Meals and Profile.
It opens *Add a Food* (then Scan barcode / Enter manually, the old menu) or *Add a Meal* (Create recipe).
Home hides it while you are removing items (`showCreateButton={false}`). `AddItemFab.tsx` is gone.

| File | Job |
|---|---|
| `src/app/meals.tsx`, `src/app/recipe/{_layout,new,[id]}.tsx` | Routes |
| `src/screens/MealsScreen.tsx` | Meals list: search, filter button, meal rows |
| `src/screens/recipes/CreateRecipeScreen.tsx` | Create recipe (Figma frame) |
| `src/screens/recipes/RecipeDetailScreen.tsx` | Read a meal; pencil button toggles edit mode; "I cooked this" |
| `src/features/recipes/useRecipeForm.ts` | All form state (title, ingredients, steps, photo) + what is missing |
| `src/features/recipes/saveRecipe.ts` | Create/replace the meal, then upload/remove the photo |
| `src/features/recipes/{filters,quantity,units,useIngredientSearch}.ts` | Filter/sort rules, "1/2" parsing, unit list, debounced ingredient search |
| `src/components/GuideSheet.tsx`, `HomeGuideSheet.tsx`, `items/PantryGuideSheet.tsx` | The grey "i" guide sheets: one shared `GuideSheet` plus a `GuideButton`; each screen only supplies its rows of text |
| `src/components/recipes/*` | RecipeForm, IngredientsEditor, StepsEditor, PhotoPicker, UnitPicker, MealRow, MealFilterSheet, MealsGuideSheet, CookSheet |
| `src/services/photoPicker.ts` | Wrapper for `expo-image-picker` (safe if the native module is missing) |

**How meals and your stored items interact** (matching is done by the backend, by ingredient name, see `backend/app/services/pantry.py`):
1. Every meal shows "3 of 5 ingredients in your kitchen" and a green "Ready to cook" tag when you have all of them.
2. Meals that use food about to expire get a "Uses Spinach" tag and are sorted first. The Home carousel shows the best ones.
3. The Meals filter button: Ready to cook only, Uses expiring food only, sort by Best match / Newest / A to Z.
4. Inside a meal, each ingredient is checked off if it is in your kitchen.
5. "I cooked this" lets you pick which stored items you used; each goes down by 1 (removed at 0), so Home stays accurate.
6. Searching for an ingredient suggests your own stored items first, then common ingredients.

**New native module:** `expo-image-picker` (meal photos). Run `npx expo install expo-image-picker`, add this to `plugins` in `app.json`
`["expo-image-picker", { "photosPermission": "MiFoo uses your photos for meal pictures.", "cameraPermission": "MiFoo uses the camera to take meal pictures." }]`
and make one EAS build together with `expo-secure-store`. Until then everything works except photos (the tile explains why).

---

## 11. Keyboard handling (added Nov 9)

**Rule: any screen with text boxes uses `<KeyboardAwareScroll>` (`src/components/KeyboardAwareScroll.tsx`) instead of `<ScrollView>`.**
It adds space under the content while the keyboard is open and scrolls just enough to keep the box you are typing in above the keyboard (also when you move to the next box, or a multi-line box grows).

Why not `KeyboardAvoidingView`: with `behavior={undefined}` (which is what we had for Android) it does nothing. Used in: LoginScreen, SignUpScreen, CreateRecipeScreen, RecipeDetailScreen (edit mode), ManualEntryScreen, ReviewItemScreen.
Pop-up sheets (`Modal`), such as the Edit profile sheet in `ProfileScreen.tsx`, have no scrolling list, so they use `<KeyboardAvoidingView behavior="padding">` instead.

Tweak: `MARGIN_ABOVE_KEYBOARD` in `KeyboardAwareScroll.tsx` (gap between the box and the keyboard).

---

## 12. Expiration reminders (added Nov 10)

**What:** phone notifications about food that is about to expire, scheduled **on the phone itself** (local notifications).
No server, Firebase or Expo push service needed, and it works offline. Works in a development build (not Expo Go on Android for remote push, but local ones do not need that).

**When** (all in `src/utils/reminders.ts`, easy to change):
- 9:00 AM local time (`REMINDER_HOUR`), 3 days before, 1 day before, and on the day (`DAYS_BEFORE = [3, 1, 0]`)
- items on the same day are combined into ONE notification ("Milk, Eggs and 2 more expire tomorrow")
- produce: "Check your produce" at 9:00 AM every 7th day it has been stored (next 4 are planned); home cooked and street food: "Leftovers check" at 9:00 AM every day (next 7 are planned). Items on the same day share one notification, with how long each has been stored. The plan is rebuilt whenever the app opens or items change
- at most 60 are scheduled (phones limit this), soonest first

**How it stays correct:** `services/notifications.ts` cancels everything and schedules again whenever
- Home loads, or you add / remove / cook (the item list changes) -> `HomeScreen.tsx`
- the Push Notifications switch changes -> `ProfileScreen.tsx` (asks the phone for permission when turned ON)
- you log out or the login expires -> `AuthContext.tsx` cancels them all

**Setup (once):**
1. `npx expo install expo-notifications`
2. In `app.json` `plugins` add `["expo-notifications", { "color": "#2563EB", "defaultChannel": "expiry" }]`
   (optional `"icon": "./assets/images/notification-icon.png"`: 96x96, all-white with transparent background; without it Android shows the app icon)
3. New EAS build (`eas build --profile development --platform android`), install it
4. Open Profile -> Notifications -> **Send a test notification**. It arrives in 5 seconds. Then leave the app and try again to see it on the lock screen.

Until the new build, everything still runs; the reminders just do nothing (the Profile screen says so).

**Good to know**
- Android may deliver a few minutes late when the phone is in battery saver / Doze. That is normal for a 9 AM reminder.
- If the user denies the permission, the switch explains how to allow it in phone settings.
- Reminders are per phone. A second phone schedules its own when the app opens there.

**Later: real push from the server** (needed only for reminders while the app was never opened, or sent to other phones):
Android needs Firebase Cloud Messaging V1 credentials uploaded to EAS, the app saves its Expo push token in a new table, and a daily job on the backend
calls the Expo push API. That job needs a scheduler where the backend is hosted, so decide it together with the hosting choice.


## 13. Pantry, Home v2, Item Info and locations (added Nov 16)

**New screens**
- **Pantry tab** (`screens/PantryScreen.tsx`, route `app/pantry.tsx`): every stored item, most urgent first. Search box (name or kind of food), All / Fridge / Freezer / Pantry tabs, and the blue settings button (`components/items/ItemFilterSheet.tsx`): *Select items to remove*, *Needs attention* switch, *Kind of food* chips, sort (Expiring soonest / A to Z / Recently added).
- **Home v2** (`screens/HomeScreen.tsx`): bell, recommended-meal carousel, location tabs, and the 6 most urgent items with "See all N items in Pantry". The bell opens the Pantry and shows a red dot when something is Urgent or Use soon. The old Manage mode is gone; removing now happens in the Pantry or on Item Info.
- **Item Info** (`screens/ItemInfoScreen.tsx`, route `app/item/[id].tsx`): location, classification, expiring/stored time, quantity, dates, "Let's Cook It!" (saved meals that use this item, best pantry match first), and **Update** / **Remove** buttons.
- **Meals**: new *Your Meals | Shared Meals* tabs (Shared says "coming soon", the future social page) and the "10/11 Pantry Match" chip on every meal (`PantryMatchChip` in `components/recipes/MealRow.tsx`).

**Locations and classification**
- Every item now has `location` (`fridge` | `freezer` | `pantry`, default pantry) and `classification` (free text such as "Ice Cream"). The add screens' *Food Items / Produce Items* buttons are replaced by a **Classification** field (quick-pick chips) and a **Stored in** Fridge/Freezer/Pantry toggle.
- `category` (packaged / produce) still exists because the expiration rules depend on it, but it is no longer chosen by hand: classification "Produce" (also fruit, vegetables) means produce, which may skip the expiration date. Everything else needs a date. See `features/items/classification.ts`.
- Old items keep working: they get location Pantry and show "Produce" or "Uncategorized" until you edit them.

**Removing and updating**
- *Remove* (Item Info, or Pantry -> settings -> Select items to remove) opens `components/items/RemoveItemsSheet.tsx`: a stepper per item that starts at the full quantity. Removing less lowers the quantity; removing all deletes the item. The backend does the math (`POST /items/{id}/remove`), so two phones cannot disagree.
- *Update* opens the add-manually form filled with the item (`/add/manual?edit=<id>`), then returns to Item Info.

**Look of a card** (`components/ItemRow.tsx`): border and text color follow the status (Urgent red, Use soon amber, Safe green). Fresh produce with no date (stored under 5 days) is plain gray with no badge, like the "Orange" card in Figma.

**Where do I change...?**
- Urgent / Use soon cutoffs: `utils/expiry.ts` (also `backend/app/services/pantry.py`)
- The list of classification chips: `features/items/classification.ts`
- What Home shows: `HOME_ITEM_LIMIT` at the top of `screens/HomeScreen.tsx`
- Pantry sort and filter rules: `features/items/filters.ts`

**Setup**
1. Run `backend/sql/schema.sql` again in Supabase (adds the two columns; safe to re-run) BEFORE the new backend runs.
2. Push the backend (Render redeploys). 
3. Frontend: copy the files over; no new packages. Restart Metro with `npx expo start -c`. A standalone build needs a new `eas build` to include these screens.

Removed files: `components/ItemSection.tsx`, `styles/itemSection.styles.ts`.

### 13b. Fix: random "server error (500)" on Item Info (added Nov 17)
- Item Info now opens instantly from the copy the list already has (`services/itemCache.ts`) and refreshes in the background. If the refresh fails it keeps the old details and shows an amber "tap to retry" bar instead of an error screen. With nothing cached it shows a spinner with "Loading item…".
- Every read (GET) is retried up to 2 more times when the connection drops or the server answers 5xx (`services/api.ts`). Writes are never retried, so nothing can be added twice.
- Backend: reads retry on dropped Supabase connections (`app/db/retry.py`), and a connection that stays down now answers **503** ("try again") instead of a bare 500. If you still see 500s, open Render -> your service -> **Logs**; the traceback right above the 500 line names the real cause.

## 14. Dark mode, nav icons, tab animation and typed dates (added Nov 25)

**Dark mode**
- Profile -> **Display Settings** has two squares: white = Light, dark = Dark. The choice is remembered (`services/themeStorage.ts`, same phone storage as the login). The first launch is Light.
- All colors live in `styles/theme.ts`: `lightColors` and `darkColors` (and `lightStatusColors` / `darkStatusColors` for the Urgent / Use soon / Safe cards). To change the dark look, edit only `darkColors`.
- `colors.xxx` and `statusColors.xxx` always give the color of the mode that is active. Every `*.styles.ts` is wrapped in `themedStyles(() => StyleSheet.create({...}))`, which builds the styles once per mode. Write new styles the same way.
- Every screen calls `useTheme()` (`features/theme/ThemeContext.tsx`) so it redraws when the mode changes. **Do this in any new screen.**
- New color names: `surface` (sheets, pop-up menus, nav bar), `primaryText` (blue text and icons; `primary` is only for blue fills), `dangerText` (red text; `danger` is for red buttons), the `warningSoft` / `dangerSoft` banner colors, and per-status `rowBackground` and `metaText`.
- Dark mode differs from the Figma frames in one way: sheets, inputs and cards are a step lighter than the page (instead of light gray with dark text), so every text color stays readable on every surface. Blue is `#3769E0` instead of `#4781FE` so white text on it passes the contrast check.

**Navigation icons:** Home = house, Meals = plate with fork and knife, Pantry = basket, Profile = person in a circle (`TABS` in `components/BottomNavBar.tsx`).

**Home animation:** Home was the only tab that slid in from the side when you tapped it (the other three had `animation: 'none'`). It is now `none` too (`app/_layout.tsx`). The carousel's shrink-and-fade of the side cards is part of the Figma design and was left alone.

**Manual entry dates:** the expiration date is now a text box. Type digits and the slashes are added (`12312026` -> `12/31/2026`). The calendar button on the right opens the picker and fills the box. Impossible dates (`02/30/2026`) show a red message and count as "no date". If the date-picker native module is missing from the installed build, the calendar button is hidden and typing still works.

**Fix (Nov 25, later): some colors did not change when switching Light / Dark.** Cause: React Compiler (on by default in new Expo projects, `"reactCompiler": true` under `experiments` in `app.json`) skips redrawing parts of a screen whose inputs did not change. The theme colors are read from outside the component, so the compiler did not see them change. Fix: every component file that uses theme colors starts with `'use no memo';`, which tells the compiler to leave that file alone. **Put the same first line in any new file that uses `styles` or `colors`.** (Alternative: set `reactCompiler` to `false` in `app.json`.)

## 15. Overview and Shared Meals (added Nov 29)

**Overview.** A meal can have an optional Overview: prep time, cook time, servings (text, so `5 - 8` works) and calories per serving. Times are stored in minutes (max 14400); calories max 10000. The Create / Edit form has the editor (`OverviewEditor`); `OverviewGrid` draws the 2 x 2 block on the recipe screen (only if something is filled in) and on Shared Meals cards (missing values show `-- --`).

**Sharing.** The owner of a meal sees a share icon on the recipe screen. Tapping it asks "Share this meal?"; once shared the icon glows, and tapping it asks "Unshare this meal?" (it shows how many people saved it). Shared meals appear on the Shared Meals tab (20 per page, search is done by the server) as photo cards with the author and the overview.

**Saving.** Anyone can open a shared meal (read-only, "Created by X") and tap the star to save it. A saved meal is only a reference: it shows in Your Meals with a green corner and star plus "Created By X", and it cannot be edited. Cooking it uses the viewer's own pantry. The Filter sheet on Your Meals has a Source filter (All / Mine / Saved).

**Rules I chose.**
- Unshare: the meal disappears from everyone who saved it and from the feed. Their saved link is kept, so sharing again brings it back.
- Delete: the meal and every saved link are removed. The delete pop-up says how many people it affects.
- Only the owner can edit, delete, change the photo, share or unshare.
- Suggestions: the Home carousel also shows shared meals by other people that you have not saved, if they use food about to expire or you can already make them (`GET /recipes/suggested`). Their card says "Shared by X"; open one and tap the star to save it.

**Database.** Re-run `Backend/sql/schema.sql` in Supabase (adds overview columns, `is_shared`, `saved_recipes`) and redeploy Render before using the new app. New endpoints: `GET /recipes/shared`, `POST/DELETE /recipes/{id}/share`, `POST/DELETE /recipes/{id}/save`.

The large "Meals" and "Pantry" titles were removed.

## 16. Bell pop-up and opt-in reminders (added Nov 29)

**Bell.** Tapping the bell on Home opens a pop-up (same style as the + menu) listing food that is expired or about to expire (`components/NotificationsPopover.tsx`, same rule as the reminders: Urgent and Use soon). Tap a row to open the item; "Open Pantry" goes to the Pantry. The red dot shows only for alerts you have not seen: opening the pop-up stores a signature of the current alerts (`services/seenAlerts.ts`), and the dot returns only when the set changes. Saved meals that were updated are listed too (below).

**Reminders are opt-in.** New accounts have `push_notifications_enabled = NULL` (never asked), which counts as off. After the person has added some food, Home asks once ("Get expiration reminders?"). Turn on shows the phone permission pop-up; Not now is saved as off, so there is no nagging. The Profile switch can change it any time. If an old database still has the column default `true`, run the new lines at the bottom of the `profile_private` section of `schema.sql`.

The "Send a test notification" button was removed from Profile (and `sendTestNotification` from `services/notifications.ts`).

**Saved meal updates.** When the owner of a shared meal you saved changes it (title, ingredients, steps, overview or photo), you are told:
- Server: `saved_recipes.seen_at` is when you last opened that saved meal (run the new line in `schema.sql`). A meal's `hasUpdate` is true when its `updated_at` is later. Opening the meal calls `POST /recipes/{id}/seen` (`markRecipeSeen`), which clears it. Never set for your own meals.
- Bell: those meals are listed under the food alerts (blue rows, "Updated by …"); tap one to open it. A meal changed again counts as new for the red dot.
- Phone: `notifyMealUpdates` in `services/notifications.ts` (run by `useMealUpdateNotifications` on Home) shows a notification right away, once per change (remembered in `seenAlerts.ts`), on its own Android channel "Saved meal updates". It follows the same Push Notifications switch and never asks for permission by itself. More than 3 at once become one summary notification. Tapping opens the meal (`listenForNotificationTaps` in `app/_layout.tsx`); tapping an expiration reminder opens the Pantry.
- Limit: with no push server, a change is noticed when the app loads your meals (opening Home), not while the app is closed. Real push (see section 12, "Later") would fix that.


## 17. Time-tracked foods (Produce, Home Cooked, Street Food) and photo size

- **No expiration date.** `ItemCategory` is now `packaged | produce | home_cooked | street_food`. The last three are "time tracked": the add/edit screens hide the date and show a card saying it never expires, cards are gray with "N Days In", they are not in "Needs attention", and the server never counts them as "expiring soon" for meal suggestions.
- **Reminders** (`utils/reminders.ts`): produce every week, Home Cooked and Street Food every day, at 9:00 AM. The bell lists them once they have been stored for one interval (a week / a day), in gray.
- **Database:** re-run `Backend/sql/schema.sql`. It adds the two new categories to the check constraint and clears any old date on those rows.
- **Photos** (`services/photoPicker.ts`): the picker no longer opens a crop screen or returns base64 (both load the full picture into memory, which can turn the screen gray on very large photos). With `expo-image-manipulator` installed the picture is shrunk to 1280 px on the long side (JPEG, quality 0.7, smaller if still over about 5 MB) before it is shown or uploaded. Without it, the old compressed picker result is used and a too-large photo shows a message instead of freezing.


## 18. Anti-spam limits

- **At least 3 different ingredients per meal** (`features/recipes/limits.ts: MIN_INGREDIENTS`). The recipe form says how many you have so far and will not save until there are 3 (capitals and spaces do not make an ingredient "different"). Meals made before this rule keep working, but cannot be shared until edited, and are never suggested to other people.
- **At most 5 shared meals per account** (`MAX_SHARED_MEALS`). The Share dialog says so; at the limit the server answers 409 and the app shows "Share limit reached". Unsharing a meal frees a slot.
- The server enforces both (`Backend/app/schemas/recipe.py`: `MIN_INGREDIENTS`, `MAX_SHARED_MEALS`). Change the numbers in both places.

## Speed: remembered lists (added Dec 8)

`src/services/dataCache.ts` keeps the last items, meals, suggested meals and the first page of the Shared Meals feed in memory. `useItems`, `useRecipes`, `useSharedRecipes` and Home's suggestions start from it, so a screen opens already filled and the fresh data swaps in quietly. It is cleared on log out (`clearItemCache`). Meal photos use `expo-image` with `cachePolicy="memory-disk"`, so a photo is downloaded once. `REQUEST_TIMEOUT_MS` is 20 seconds so a sleeping free Render server can wake up before the app gives up.
