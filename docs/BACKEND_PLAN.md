# Thali Sense: backend plan and what to build next

## Status (December 2026)

Built and tested, ready to deploy (see README, Backend):

- Phase 1, accounts and sync: email magic-link sign-in, sync of meals, readings and saved foods, owner-only row-level security. Tested on Postgres 16.
- Phase 2, own product database: `product` function with a shared 30-day cache over Open Food Facts, `submit-product` with a review queue and `approve_submission()`.
- Phase 3 start: `read-label` reads a label photo with Claude and fills in the label checker.
- Views `my_meal_responses` and `my_food_spikes` pair meals with readings taken 1 to 3 hours later, ready for a "foods that spike you" screen.

Not yet tested against live services: a real Supabase project, a live Claude call, and Open Food Facts from the server.

Next: the "foods that spike you" screen, meal photo reading, an admin page for the review queue, and Hindi text.

## Where we started

The frontend works on its own. The food list is a static JSON file. Product lookups go straight from the phone to Open Food Facts. Logs live in the browser. That makes it free to host and private, but it has limits: data stays on one device, many Indian products are missing from Open Food Facts, and there is no way to learn from users.

## Recommended stack (free tiers are enough to launch)

| Need | Pick | Why |
|---|---|---|
| Database, login, file storage | **Supabase** (Postgres + Auth + Storage) | Free tier, row-level security, phone OTP and Google login, SQL you can grow with |
| API and server code | **Supabase Edge Functions**, or **Vercel Functions** if hosting there | No servers to manage, TypeScript |
| Hosting | **Vercel** or **Cloudflare Pages** | Free HTTPS, preview links per pull request |
| AI features | **Claude API** (Haiku for cheap, fast calls; Sonnet for photo and label reading) | Reads label photos, answers food questions in Hindi and English |
| Error and usage tracking | Sentry (free) and Plausible or Umami (privacy-friendly analytics) | |

## Phase 1: accounts and sync (1 to 2 weeks)

1. Supabase project with tables:
   - `foods` (id, name, tier, type, cuisine, why, todo, swaps[], role, aliases[], hindi_name, updated_at), seeded from `data/foods.json`
   - `products` (barcode PK, name, brand, nutriments jsonb, ingredients, tier, source: off/user/admin, verified bool)
   - `profiles` (user id, units, targets, language, medications flag for hypo warnings)
   - `meal_logs` (user, ts, meal, food_ids[], product_codes[], plate_score)
   - `readings` (user, ts, mg_dl, context)
   - `favourites` (user, food_id)
2. Row-level security so each user only reads their own logs and readings.
3. Login with phone OTP (most users in India) and Google.
4. Frontend keeps working offline: write to localStorage first, then sync when online. One-time import of existing local data after first login.

## Phase 2: own product database (2 weeks)

1. `GET /api/product/:barcode`: check our `products` table, then Open Food Facts India, cache the result, grade it with the same rules as `js/analyze.js` (move the rules to a shared module).
2. **Add a missing product**: user takes two photos (front, nutrition table). An edge function sends them to Claude to read the numbers and ingredients, returns a draft, user confirms, it is saved as `source=user` and optionally contributed back to Open Food Facts.
3. Admin page to verify user-submitted products and edit tiers and swaps without touching code.

## Phase 3: smart features

- **Photo of a meal**: snap your thali, Claude names the items and portions, the plate builder fills itself.
- **Ask in your own words**: "can I eat poha with peanuts for breakfast?" answered from our food list (retrieval over `foods`), in Hindi or English, always with the not-medical-advice line.
- **Personal spike map**: link readings 2 hours after a logged meal to that meal; after a few weeks show "your rice meals average +62 mg/dL, your millet meals +31".
- **Weekly report** for the user or their doctor: PDF with time in range, top problem foods, top swaps made.
- **Reminders**: walk after dinner, check fasting sugar, medicine times (web push, works on Android and on iPhone once the app is added to the home screen).
- **Glucose meter and CGM import**: CSV import first; later Health Connect (Android) and Apple Health through a small native wrapper (Capacitor).

## Phase 4: reach

- Hindi, Marathi, Tamil, Bengali and other languages (food names and UI).
- Regional food packs and restaurant menus (Udupi, Punjabi dhaba, Indo-Chinese) with plate presets.
- Festival mode (Diwali, Eid, Navratri fasting) with swap lists.
- Family mode: one account managing a parent's log.
- Grocery list built from swaps, with barcodes checked in store.
- Native app shells with Capacitor if you want Play Store and App Store listings.

## Safety and trust (do these before launch)

- Have a dietitian or doctor review the tier list and swaps; show "reviewed by" on the site.
- Keep the not-medical-advice line everywhere a verdict appears.
- Never suggest medicine changes. Hypo guidance stays the standard rule of 15 plus "call emergency services".
- Store health data in India-friendly regions where possible, encrypt at rest, give users export and delete. Check obligations under India's DPDP Act 2023.
- Rate-limit the AI and product endpoints; keep API keys only in server functions.

## Suggested order

1. Deploy the current frontend (GitHub Pages or Vercel) and test the scanner on real phones.
2. Phase 1 (accounts and sync).
3. Phase 2 step 2 (add-a-product with photo reading): this fixes the biggest gap, missing Indian brands.
4. Personal spike map: the feature users are most likely to stay for.
