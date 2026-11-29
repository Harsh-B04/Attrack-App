# Attrack

**Mock tests that show how you take a test, not just what you scored.**

Two students can both score 120/300 for completely different reasons. One ran out of time, the other kept changing right answers to wrong ones. A normal mock test can't tell them apart. Attrack records every decision you make during the test and turns it into something you can act on.

**Live:** https://attrack-app.balajiharshw12.workers.dev/

![Results page with score, decision quality, tips and pace chart](docs/results.webp)

## What it does

**During the test**
- Exam presets for JEE Main, JEE Advanced, NEET, CUET, GATE, CAT, GMAT, UPSC, SSC CGL, IBPS PO, SBI PO, GRE and SAT, plus your own saved patterns
- Real exam timing: sections with their own timer that lock when time runs out (CAT, bank exams, GRE), or one shared timer (JEE, NEET)
- MCQ, multiple-correct and numeric questions, with the right negative marking for each
- Answer from a PDF of the paper, from a printed paper, or from the built-in demo
- For every question you can mark your confidence (high, medium, low or a guess) and why you skipped it
- Pause and resume. A reload or closed tab pauses the test instead of losing it

![CAT mock with locked, timed sections](docs/exam-sections.webp)

**After the test**
- Score, accuracy and attempt rate, by section and by topic
- **Decision quality** out of 100, with every deduction explained ("changed a right answer to a wrong one", "spent 190 s for no marks")
- **Attempt collapse:** spots when your attempt rate falls apart after a run of hard questions
- **Late-test fatigue,** tab switches and idle stretches
- Confidence against reality: how often your "sure" answers were actually right
- Marks lost per topic and the most common mistake type in each ("Heat Transfer cost you 9 marks, mostly calculation slips")
- The answer key goes in after the test, so you never see the answers early

![Review tab: each wrong question with its image and a one-tap mistake reason](docs/review.webp)

**Across tests**
- Trends, weakest topics, skip reasons and badges
- Rank prediction from last year's marks-vs-rank data
- An AI coach that reads a summary of your recent tests and tells you what to change next

![Insights: weakest topics, topic table and trends](docs/insights.webp)

**Everything else**
- Question snapshots: draw a box around each question on the PDF once (or let auto-detect do it) and the image shows next to every mistake
- Cloud sync of tests between phone and laptop, and it works offline (question images stay on the device that made them unless the optional R2 bucket is turned on)
- Share links: a read-only copy of a report with link previews, which you can turn off any time
- Installable as an app, with dark and light themes and keyboard shortcuts

<p>
  <img src="docs/snapshots.webp" width="64%" alt="Drawing boxes around questions on the PDF">
  <img src="docs/mobile-share.webp" width="30%" alt="A shared report on a phone">
</p>

## How it's built

```mermaid
flowchart LR
  A["Browser app<br/>Preact · IndexedDB · offline"] -- "sync, auth, coach" --> W["Cloudflare Worker<br/>/api/*"]
  W --> D1[("D1<br/>users, tests, share links")]
  W -.-> R2[("R2, optional<br/>question images")]
  W --> AI["Workers AI<br/>coach"]
  S["Static assets<br/>HTML, JS, CSS"] --> A
```

- **Frontend:** Preact, Vite and hand-drawn SVG charts. No chart library, no UI framework. The main bundle is about 47 KB gzipped, and the PDF reader (pdf.js) loads only when a PDF is opened.
- **Backend:** one Cloudflare Worker for sign-in, sync, share links and the coach. Data goes in D1 (SQLite), question images in R2, and the coach runs on Workers AI. Question images can optionally be stored in R2; it's off in this deployment, so they stay on the device.
- **Scoring engine:** plain JavaScript with no UI code (`src/engine/`), covered by unit tests.

### Decisions worth explaining

- **Store raw data, work out every metric when needed.** A test is saved as answers, timings and an event log. Scores, badges and patterns are calculated from that each time. A fix to a formula updates every old test, and two devices can never disagree.
- **Timing from timestamps, not timer ticks.** Interval timers drift when a tab is in the background. Every question's time is measured from the clock and logged as events, which also makes the collapse and fatigue detection possible.
- **Offline first.** Everything saves to IndexedDB before it touches the network. Sync sends only changed records, and the newest edit wins.
- **Privacy by default.** The PDF and the question images stay on your device. Only test data syncs. Share links are anonymous unless you opt in, and never include the answer key or your email.
- **Security.** Passwords are hashed with PBKDF2. Sessions are HttpOnly cookies, and the API rejects cross-site requests. Failed logins are rate-limited, and images are only served to their owner or through a valid share link.

## Project layout

```
src/engine/     scoring, metrics, badges, collapse detection, rank predictor (+ tests)
src/presets/    exam patterns with the date each was checked
src/lib/        storage, sync, live test logic
src/ui/         pages, charts, PDF viewer and snapshot tool
worker/         the API (auth, sync, share links, images, coach)
migrations/     D1 database tables
```

## Run your own copy

You need a free Cloudflare account.

1. **Database:** in the Cloudflare dashboard, create a D1 database called `attrack` and run the SQL from `migrations/` in its Console tab.
2. **Image storage (optional):** to sync question images across devices, create an R2 bucket called `attrack-snaps` and add the `r2_buckets` line shown in `wrangler.jsonc`. Without it, images stay on each device.
3. **Connect the database:** put the D1 database ID into `wrangler.jsonc`.
4. **Deploy:** go to Workers & Pages → Create → Import a repository, pick this repo, and set the build command to `npm run build` and the deploy command to `npx wrangler deploy`.

To run it locally: `npm install`, `npm run db:migrate:local`, `npm run build`, then `npm run dev:api` and `npm run dev` in two terminals. Run the engine tests with `npm test`.

## What's next

- Retest mode with only the questions you got wrong, using the saved snapshots
- Attempt-collapse detection inside each section

---

Built by Harsh Balaji. This started as my first project on Vercel and was rebuilt for Cloudflare in November 2026. See [ROADMAP.md](ROADMAP.md) for how each part was planned and tested.

## License

© 2026 Harsh Balaji. All rights reserved.

You're welcome to read the code and learn from it. Please ask before reusing any part of it in your own project.
