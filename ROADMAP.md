# Attrack roadmap (planned 26 Nov 2026)

Status: v2 is built and tested locally (see README.md). Not deployed yet.
All five phases done (27 Nov 2026). Next: deploy, then test the AI coach live.

## Decisions already made

- Attrack is for **any exam**, not only GATE. No feature may assume one exam.
- Answer key is entered after the test by default (done in v2).
- Question snapshots: uploaded to **private** cloud storage (R2) when signed in. Full PDFs are never uploaded.
- Share links are **anonymous by default**; showing your name is opt-in. Snapshots in share links are opt-in.
- Target/goal tracking is **dropped**. It turns every test into a verdict. Revisit only as an opt-in, action-framed feature.
- XP/levels: not planned.

## Rules for all phases

- Engine stays pure JS in `src/engine/`, no DOM. Every new metric gets a test in `engine.test.js`.
- Store raw data, derive metrics. A test record must be self-contained: copy preset/section info into `test.config` at start, so editing a preset never changes old tests.
- D1 migrations are additive only (`0002_…`, `0003_…`). Never edit `0001`.
- New synced record kinds must be added to `KINDS` in `worker/index.js`.
- No new UI frameworks or chart libraries. Main bundle stays under 60 KB gzipped (now 34 KB). Heavy code (pdf.js, crop tool) loads on demand.
- Every phase ends with: `npm test` green, `npm run build`, local Worker run (`wrangler dev` with a config copy without the `ai` binding), browser walk-through on desktop and a 390px phone viewport.

---

## Phase 1: Exam presets and sections ✅ done 27 Nov 2026

Built as planned, with these differences:
- Timed sections always lock (CAT, bank exams, GRE, GMAT, SAT). Untimed sections share one timer and stay open. A test is either fully sectional or not.
- GATE branch picker moved to Phase 2: every GATE paper has the same structure, and the branch only changes the topic list.
- Attempt collapse is still detected per test, not per section.
- Patterns checked on the web 27 Nov 2026: CAT (68 Qs, 3×40 min), NEET 2026 (180 Qs, 180 min), IBPS PO (revised 2025 marks), CUET (50 Qs, 60 min, +5/−1). Others from known stable patterns; each preset carries a "checked" date.

Why first: sections feed topics, analytics and the share page. Adding them later means redoing those.

**Scope**
- Move presets to a data file (`src/presets/index.js`). Shape:
  `{ id, name, family, verifiedOn, source, minutes, negMcqOnly, sections: [{ name, from, to, minutes|null, locked, subject }], rules: [{ from, to, pos, neg, type }], subjects: [...] }`
- Built-in presets: JEE Main, JEE Advanced, NEET, CUET, GATE (branch picker: ME, CE, EE, ECE, CS), CAT, UPSC Prelims GS, SSC CGL Tier 1, Bank PO prelims (IBPS/SBI), GRE, GMAT, SAT, Custom.
- **Check each exam's current official pattern on the web before writing it.** Store the source URL and check date in the preset. Patterns change often.
- Sections in the test screen: tabs per section; optional per-section timer; locked sections can't be revisited after time ends (CAT, bank exams); auto-move to the next section when its time ends. Event log gets a section-change code.
- "Save as preset" from setup; custom presets sync (new record kind `presets`). Export/import a preset as a JSON file (validated) so friends or a coaching batch can share a pattern.
- Engine: `bySection` (score, accuracy, attempt rate, time used vs allowed, collapse inside a section). Results and Insights show it.
- Replace the mechanical-only demo with a general mix (aptitude, reasoning, basic science, English).

**Done when**
- A CAT preset run enforces 3 timed, locked sections, and results show per-section time and score.
- A JEE preset shows Physics/Chemistry/Maths sections with one shared timer.
- A custom preset saved on the laptop appears on the phone.
- Old v2 tests (no sections) still open and score correctly.

---

## Phase 2: Topic tags and mistake causes ✅ done 27 Nov 2026

Built as planned, with these differences:
- No separate synced "topics" record. Suggestions come from the preset's subjects plus every subject/chapter already used in tests of the same exam, which already sync.
- Topic tagging lives on the key page (range tool + per-question columns). Sections count as subjects automatically, so setup stays short.
- GATE branch picker (ME, CE, EE, EC, CS) sets the subject suggestions. UPSC GS and CSAT have built-in subject lists too.
- Mistake causes are tapped in a new "Mistakes" tab on each result.
- The "worst topic" tip only appears when a topic lost marks on 2+ questions, so one slip doesn't get called a pattern.

Goal: Insights can say "Heat Transfer cost you 9 marks, 6 of them from calculation slips". Same for "DILR" or "Organic Chemistry".

**Scope**
- Two levels: subject → chapter. Subject defaults from the section (free in most exams). Chapter is optional free text, remembered per exam with autocomplete (new record kind `topics`).
- Storage: `test.tags = { [n]: { s: subject, c: chapter } }`. Ranges are only a UI shortcut (setup and key page: "Q11–20 = Thermodynamics"); a per-question dropdown overrides.
- Mistake cause on wrong answers: `q.cause` ∈ concept gap, calculation slip, misread, careless, guessed, time pressure. One tap on the results page.
- Engine: `byTopic(level)` returns attempted, accuracy, average time, **marks lost** (marks the question was worth, plus the penalty if answered wrong), top skip reason, top mistake cause. `aggregate` merges across tests. New tip for the worst topic. `coachSummary` includes the top 5 topics.
- Insights: sortable topic table, "Weakest topics" card, subject/chapter switch, exam filter.

**Done when**
- Untagged tests behave as now (an "Untagged" group).
- Retagging updates Insights immediately and syncs.
- Engine tests cover marks lost, causes and multi-test merging.

---

## Phase 3: Shareable report links ✅ done 27 Nov 2026

Built as planned. Notes:
- Share links need the answer key first (no sharing half-graded tests).
- Deleting a test turns off its share links automatically; deleting the account deletes them.
- `run_worker_first` now also covers `/r/*` so the Worker can fill in link previews. The service worker never caches share pages.
- The "include snapshots" option arrives with Phase 5 (`with_snaps` column is ready).

**Scope**
- Migration `0002_shares.sql`: `shares(id, user_id, test_id, data, show_name, with_snaps, created_at, expires_at, revoked)`.
- API: `POST /api/shares` (create; about 30 per user per day), `GET /api/shares` (mine), `POST /api/shares/:id/revoke`, `GET /api/share/:id` (public; checks expiry and revoke).
- The link is a **frozen copy** of the report at share time: summary, charts data, tips, section and topic tables, badges. No answer key, no email, no edit controls. Anonymous unless "show my name" is ticked.
- Expiry options: 7 days, 30 days, never.
- Route `/r/:id`: the Worker serves the app with link-preview tags injected (HTMLRewriter), e.g. "CAT mock · 92/198 · DQ 78", plus an `X-Robots-Tag: noindex` header.
- Account page lists active links with Revoke.

**Done when**
- The link opens in a private window with no login.
- Revoked or expired links show a clear "no longer available" page.
- The shared page leaks no email, answer key or controls.

---

## Phase 4: Question snapshots (on the device) ✅ done 27 Nov 2026

Built as planned. Notes:
- The results tab is now "Review": wrong answers (with cause chips) and skipped questions, each with its image.
- Saved images are trimmed of blank space at the bottom, so auto-detected boxes that run to the page end stay compact.
- If the PDF isn't on this device (other device, or cleared), the snapshot page asks for the same PDF again.
- Touch screens get a Draw/Scroll toggle, since dragging on a page would otherwise fight with scrolling.

**Scope**
- Keep the PDF after the test: rename IndexedDB key `pdf` → `pdf:<testId>` on submit instead of deleting it. Remove it when the test is deleted or the user clears it. Account shows storage used (`navigator.storage.estimate`).
- Crop page `#/snap/:id`: the PDF pages; drag a box for each question, then it auto-advances. Up to 2 boxes per question (for page breaks).
- "Auto-detect": read the pdf.js text layer, find question labels (`Q.12`, `12.`, `Question 12`) and propose boxes. Text PDFs only; scanned papers need manual boxes.
- Storage: `test.snaps = { [n]: [{ p, x, y, w, h }] }` as fractions of the page (synced). Images cropped at 2×, WebP, max 1600 px wide, in IndexedDB `snap:<testId>:<n>:<i>`.
- Results gets a "Review mistakes" tab: one card per wrong or skipped question with the image, your answer, the key, time, confidence and the mistake-cause chips from Phase 2.

**Done when**
- 65 questions can be boxed in a few minutes.
- Crops match the right questions after reload.
- Deleting a test removes its PDF and images.

---

## Phase 5: Snapshots in the cloud ✅ done 27 Nov 2026

Built as planned. Notes:
- Each saved set of images carries a version (`snapsAt`). Other devices refetch when it changes, so redoing snapshots never leaves stale images behind.
- Share links ask "Include images of the questions I got wrong or skipped" (off by default, with a copyright reminder). The shared page then lists those questions with their images.
- Tested across two browser sessions: owner-only access, phone download, share access on/off, cleanup after delete.

**Scope**
- R2 bucket `attrack-snaps` (deploy step: `npx wrangler r2 bucket create attrack-snaps`; add an `r2_buckets` binding).
- `PUT/GET /api/snap/:testId/:n/:i`: signed in only; WebP only; max 400 KB each; key `u/<userId>/<testId>/<n>-<i>.webp`.
- `GET /api/share/:id/snap/:n/:i`: only when the share was made with snapshots on.
- Client: upload queue with retry (like the sync dirty set); download on demand and cache in IndexedDB.
- Cleanup: a deleted test removes its R2 folder; account deletion removes all of the user's images.

**Done when**
- Snapshots made on the laptop show on the phone.
- Images are not reachable without a session or a valid share.
- Account deletion leaves no images behind.

---

## Not doing

- Uploading full PDFs.
- AI auto-tagging topics or auto-cropping (beyond the text-based suggestion).
- Public profiles, leaderboards, editing through share links.
- "Retest only my wrong questions": possible after Phase 4, but it's a separate feature.

## Still open from v2

- Not deployed yet. After the first deploy, test the AI coach. If the model in `AI_MODEL` is retired, swap it for a current Workers AI text model.
