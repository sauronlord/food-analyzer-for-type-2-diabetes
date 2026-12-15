# Thali Sense

A food guide web app for people with type 2 diabetes, built around everyday Indian food.

- **Food guide**: 354 foods on a five-step scale (1 OK in moderation → 5 Avoid at all costs), each with why, what to do, portion guidance and healthier swaps. Search understands Hindi words (chai, chawal, doodh, aloo…) and small typos.
- **Barcode and QR scanner**: live camera on iPhone (Safari) and Android (Chrome), plus "scan from a photo" and "type the number" fallbacks. Products are looked up in Open Food Facts and graded on the same five-step scale.
- **Label checker**: type the per-100 g numbers off any pack; get a verdict, sugar in teaspoons, carb portions, traffic lights and an ingredient X-ray that highlights hidden sugars, refined flour and poor fats.
- **Plate builder**: build a meal on a drawn thali, get a 0–100 plate score, see what is missing, and swap items in one tap.
- **My log**: meals, sugar readings (mg/dL or mmol/L) with a chart, time in range, low/high alerts, saved foods, backup and restore. Stored only in the browser.
- **Learn**: plate method, ten habits, 38 names for sugar, label reading, and the rule of 15 for lows.
- **Installable PWA** with offline support (service worker), light and dark mode, keyboard and screen-reader friendly.

Not medical advice. See the disclaimer in the app footer.

## Run it locally

No build step. Any static server works:

```bash
python3 -m http.server 8000
# open http://localhost:8000
```

The camera only works on `https://` or `http://localhost`. To test the scanner on your phone, deploy it (below) or use a tunnel such as `npx localtunnel --port 8000`.

## Deploy (free)

- **GitHub Pages**: push to `main`, then Settings → Pages → Source: GitHub Actions. The workflow in `.github/workflows/pages.yml` does the rest.
- **Vercel / Netlify / Cloudflare Pages**: import the repo, no build command, output directory `.`.
- **Netlify Drop**: drag this folder onto https://app.netlify.com/drop for an instant HTTPS link.

## Project layout

```
index.html              app shell
css/app.css             all styles (light and dark)
js/app.js               router, home, food guide, food detail, learn
js/core.js              data loading, search, storage, shared UI, thali drawing
js/scanner.js           camera + BarcodeDetector (Android) + ZXing (iOS), photo decode, Open Food Facts lookup
js/scanview.js          scan page and label checker
js/analyze.js           label → tier rules, ingredient X-ray
js/plate.js             plate builder and scoring
js/me.js                meal log, sugar readings, backup, account and sync
js/samples.js           sample products and a sample week, for demos without a camera or account
js/config.js            Supabase URL and anon key (empty = app runs on the device only)
js/cloud.js             optional backend: sign-in, sync, label photo reading, product submissions
supabase/               database migration, seed, RLS tests and three edge functions
data/foods.json         generated food list (do not edit by hand)
data/source/            the spreadsheet and CSV the list is built from
scripts/build_data.py   rebuilds data/foods.json, including curated swaps
vendor/                 @zxing/library 0.21.3 (Apache-2.0)
sw.js, manifest.webmanifest, icons/   PWA files
docs/BACKEND_PLAN.md    plan for the backend and next features
docs/DESIGN.md          design system: colours, type, components
```

## Backend (optional, free tier)

The app works without a backend. Turn it on to get email sign-in, sync across devices, a shared product cache, reading labels from a photo, and letting people add missing products.

1. Create a free project at https://supabase.com and install the Supabase CLI.
2. Link and create the database:
   ```bash
   supabase link --project-ref <your-project-ref>
   supabase db push                       # tables, security rules, views
   psql "$DATABASE_URL" -f supabase/seed.sql   # the 354 foods
   ```
3. Set the function secrets and deploy:
   ```bash
   supabase secrets set ANTHROPIC_API_KEY=... CLAUDE_MODEL=claude-opus-5-5 \
     ALLOWED_ORIGINS=https://<your-site> OFF_USER_AGENT="ThaliSense/1.0 (<contact>)" READ_LABEL_DAILY_LIMIT=20
   supabase functions deploy product
   supabase functions deploy read-label
   supabase functions deploy submit-product
   ```
4. In Supabase, Authentication > URL configuration: add your site address to the redirect URLs.
5. Put the project URL and anon key in `js/config.js` (Project settings > API). The anon key is public by design; row-level security protects each person's data.

What each function does:

- `product`: barcode lookup. Checks the shared cache, then Open Food Facts (world, then India), grades it, caches it for 30 days. No sign-in needed.
- `read-label`: signed-in users send one or two photos; Claude reads the nutrition table and ingredients into numbers the person checks before using. 20 a day per user by default.
- `submit-product`: signed-in users add a product that was not found. It waits in `product_submissions` until you approve it with `select approve_submission('<id>');` in the SQL editor.

Tests:

```bash
cd supabase/functions && deno task test        # 10 unit tests for the functions
psql -f supabase/tests/local_auth_stub.sql -f supabase/migrations/*.sql -f supabase/seed.sql -f supabase/tests/rls_test.sql   # on a plain local Postgres
```

## Updating the food list

Edit the spreadsheet, then:

```bash
pip install openpyxl
python3 scripts/build_data.py data/source/type2-diabetes-food-guide.xlsx data/source/food-master-list.csv
```

Healthier swaps are curated in the `S` and `G` tables at the top of `scripts/build_data.py`.

## How the scanner works on both platforms

| | Android Chrome | iOS Safari |
|---|---|---|
| Camera | `getUserMedia`, rear camera | `getUserMedia`, rear camera, `playsinline` video |
| Decoder | native `BarcodeDetector` | ZXing (loaded only when needed) |
| Torch | yes, where the phone supports it | not exposed by Safari |
| Fallback | photo via `<input capture>` | photo via `<input capture>` |

## Credits

Product data: Open Food Facts, licensed ODbL. Barcode decoding: ZXing (Apache-2.0).
