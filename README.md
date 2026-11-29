# Attrack 2

A mock-test simulator that records how you take a test: time per question, answer changes, confidence, why you skipped, tab switches, and whether your attempts collapsed after a hard patch. It runs on Cloudflare Workers, with D1 for cloud sync and Workers AI for the coach.

## Deploy (first time, about 10 minutes)

You need Node.js 20 or newer and a free Cloudflare account.

```bash
npm install
npx wrangler login                 # opens the browser to sign in to Cloudflare
npx wrangler d1 create attrack     # creates the database and prints a database_id
npx wrangler r2 bucket create attrack-snaps   # private storage for question images
```

Paste the printed `database_id` into `wrangler.jsonc` (it replaces the zeros), then:

```bash
npm run db:migrate                 # creates (or updates) the tables in the cloud database
npm run deploy                     # builds the site and uploads it
```

Wrangler prints the live address, something like `https://attrack.<your-name>.workers.dev`.
After that, `npm run deploy` is the only command you need for updates.

**Custom domain (optional):** Cloudflare dashboard → Workers & Pages → attrack → Settings → Domains & Routes.

**Deploy from GitHub instead (optional):** push this folder to a repo, then Workers & Pages → attrack → Settings → Build → connect the repo. Build command `npm run build`, deploy command `npx wrangler deploy`.

## Run it on your laptop

```bash
npm run db:migrate:local
npm run build          # once, so the Worker has files to serve
npm run dev:api        # terminal 1: the API on port 8787
npm run dev            # terminal 2: the app with live reload, open the URL it prints
```

The AI coach works locally only after `wrangler login`, because Workers AI always runs on Cloudflare.

`npm test` runs the scoring-engine tests.

## Settings in wrangler.jsonc

- `AI_MODEL`: the Workers AI model for the coach. If Cloudflare retires it, pick another text model from their model list and redeploy.
- `COACH_DAILY_LIMIT`: coach requests per user per day (default 15). This keeps you inside the free AI allowance.

## How it is built

| Part | What it does |
|---|---|
| `src/engine/` | All scoring, metrics, badges, collapse/fatigue detection, rank predictor and tips. Plain JS with no UI, covered by tests. |
| `src/lib/store.js` | App state. Saves to IndexedDB first, so the app works offline, then syncs changed records when you're signed in. |
| `src/lib/exam.js` | The live test. Timing uses timestamps, so it stays accurate in background tabs. |
| `src/ui/` | Preact pages and hand-drawn SVG charts (no chart library). |
| `worker/index.js` | The API: sign-up/login (PBKDF2 password hashing, HttpOnly session cookie), sync, coach, account deletion. |
| `migrations/` | D1 database tables. Run `npm run db:migrate` after pulling new ones. |
| `src/presets/` | Exam patterns (sections, timing, marking), with the date each was checked. |
| `src/ui/pages/Snap.jsx`, `src/ui/pdf.jsx` | Question snapshots: boxes on the PDF, auto-detect, cropping to WebP. |
| `src/ui/pages/Shared.jsx` | The public read-only report at `/r/<id>`. |

Raw test data is stored and every metric is recalculated from it, so a fix to a formula updates old tests too, and two devices can never disagree.

Question images are stored on the device first, then uploaded to a private R2 bucket when you're signed in. Only you can read them, or someone with a share link you made with images turned on.

The main bundle is about 47 KB gzipped. The PDF reader (about 100 KB) loads only when a PDF is opened. PDFs never leave the device.

## What changed from the first version

- Fixed: the revisit count went up on the first visit; the per-question timer re-rendered the whole screen every second and drifted in background tabs; Nostradamus needed an exact score match; review effectiveness assumed +4 marks; the streak counted tests, not days; grading and badge code was duplicated across files.
- The answer key is entered after the test by default, so you don't see the answers before you start.
- New: cloud sync between devices; a built-in AI coach; MCQ, MSQ and numeric questions with exam presets (GATE, JEE Main, CAT, UPSC, NEET); "my own paper" mode; pause and resume, with a reload or closed tab auto-pausing; attempt-collapse, late-fatigue, tab-switch and idle detection; an explainable decision-quality score; a pace chart; a log-scale rank predictor; keyboard shortcuts; an installable PWA with offline use; light and dark themes; CSV export and JSON backup.
- Removed: fake friends data, the hardcoded name, Chart.js, lucide and the legacy code.
