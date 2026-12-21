# GAPS — Morning Report contract questions for Rave

**Source of truth: Rave's brief (the original contract).** The design spec may
add optional fields, but never renames, flattens or drops contract fields.
Types: `web/src/types/report.ts`. Anything absent from the contract is marked
`PROPOSED` there (optional — the element hides when the data is missing).

## Contract fields we rely on (no gap)

- **Top level:** `runId`, `project`, `startedAt`, `finishedAt`,
  `hoursUnattended`, `restartsSurvived`, `headline`, `totals`, `oldest`,
  `upgrades[]`, `agents[]`
- **totals:** `dependencies`, `outdated`, `safe`, `fixed`, `review`, `breaks`,
  `urgent`
- **oldest:** `name`, `behindBy`
- **upgrade:** `name`, `from`, `to`, `verdict`, `cve? {id, severity}`,
  `fix? {by, branch, sonarGate, filesChanged}`, `changelog?`, `reason?`
- **agent:** `name`, `steps`, `ms`
- **log line:** `id`, `at`, `agent`, `event ∈ start|done|skip|retry|error`,
  `key`, `detail`

Entries from the spec's gap list that turned out to be contract fields (now
implemented as contract, removed from the gap list): project name, headline,
`reason` (covers old GAP 6 "Tirion's notes on BREAKS"), CVE id + severity,
`fix.branch` / `fix.filesChanged` / `fix.sonarGate` (old flattened fields),
`changelog` (was `changelogUrl` in the design).

**Confirmations needed on contract semantics** (we guessed sensibly; say if
wrong and we adapt):

1. `agent.steps` — typed as a **number** (count of checkpointed steps). Is it
   a count, or a list?
2. `upgrade.changelog` — typed as a **string URL** (used as the
   "Read the changelog" href).
3. `headline` — expected as the card-1 sentence **without** the project name
   (per the contract example). Card 1 renders `headline`, then `project` in its
   own bold element exactly where the reference puts it, then a period.
4. Log lines: `key`/`detail` are required strings; we send `""` when a line
   has neither (e.g. "process stopped"). Confirm the API sends `""` rather
   than omitting them.
5. Log `event` mapping for the restart moment: the design's "process stopped"
   line maps to `error`, the "restart run-17" line maps to `retry`. Confirm.
6. Log response wrapper: accepted both bare `[…]` and `{lines:[…]}`.

## A. The spec's remaining gaps (design shows, contract does not)

Until answered, the UI **hides the element** — it never fakes a value.

1. **PR URL per upgrade** — CTAs "Open the fix PR", "Review the PR" render
   only with `upgrade.prUrl`; "Merge all N" only with report `prListUrl`.
   *Q: what single URL should "Merge all N" open?*
2. **Test counts** — "42 / 42 pass", "all 42 tests", "See the failing tests"
   need `upgrade.tests`, `failedTests`, `testsUrl`, `failingTests`.
3. **Fix attempts + timestamps** — "1 of 2" and the card-3 time line need
   `fixAttempts {used,total}`, `brokeAt`, `fixedAt` (ISO, viewer TZ).
4. **CVE title / lowest fixing version / tester line** — the URGENT panel
   sentence needs `fixingVersion` + `testerNote`; the CVE *title* has no field
   (id + severity are contract).
5. **Diff snippet** — the FIXED panel shows `fix.branch` + `fix.filesChanged`
   and hides the diff lines unless `upgrade.diff` (array of `-`/`+` lines).
6. ~~Tirion's notes on BREAKS~~ — resolved: contract `reason` carries it.
   The "major" flag needs no field: derived client-side from `from`/`to`.
7. **Chat channel + posted-at** — share footer hidden without report
   `channel` + `postedAt` (ISO).
8. **Per-agent one-line summaries** — rows show name + duration only without
   `agent.summary` (GAP: derivable from totals — confirm).

## B. Decisions taken (from the phase-2 review)

- **Share legend colours** — *"1 fixed"* uses **Shed Green `#3DDC84`**, the
  reference's own colour. **Reference-vs-spec note (phase-3 review decision 1):**
  the spec said Deep Green `#15803D`, but at the legend's 11px the reference
  green passes AA (**10.15:1**) while `#15803D` fails (**3.61:1**), so the
  reference wins. The bar's FIXED segment keeps the spec colour `#15803D`.
- **Project name** — rendered exactly as the API sends it, no org prefix
  added or stripped. The reference's "team/sample-app" on the share tile is
  reference mock data, not a format requirement.
- **Card-3 fallback** — when `brokeAt`/`fixedAt` are missing, only the
  time-based line hides; the rest of the card stays as the reference. No new
  copy was written.
- **Tap zones** — real `<button>` elements (transparent, full height,
  `aria-label="Previous card"` / `"Next card"`); no `onClick` on plain
  elements.

## C. Server notes for Rave (rewritten against `docs/morning-report.example.json`, Dec 21)

The shipped shape is now final (main `8ddcb8d`, "final Morning Report
contract"); the example and `src/api/mock-report.json` carry it. The brief
shape differs in the places below — `web/src/api/normalize.ts` accepts BOTH
and emits one internal type, so cards never see the difference.

- **Current wire shape (example):** top level `runId, project, startedAt,
  finishedAt, hoursUnattended, restartsSurvived, headline, totals,
  oldest{name,version,ageDays}, upgrades[], agents[]`.
  `totals`: `dependencies, outdated, safe, fixed, review, breaks, urgent`.
  `agents[]`: `{name, role, steps, ms}` (ms present again — durations show).
  Upgrade: `{name, from, to, verdict, cve|null, fixAttempts:number,
  testsPassed:number, testsTotal:number, fix|null, changelog, reason}`.
- **`cve` is an object `{id, severity, fixedIn}` or `null`** (brief: plain
  string id). Adapter wraps strings as `{id}`; severity/fixedIn hide when
  absent. *Resolved — no longer needs the old Q.*
- **`fix` sizing is `linesAdded/linesRemoved/compareUrl`** (brief:
  `filesChanged:number`). Adapter keeps whichever the wire sent; a fix with
  neither sizing form drops. `sonarGate` still arrives uppercase
  (`"PASSED"`) and the BREAKS fix object carries `branch:null,
  sonarGate:null` — adapter lowercases and drops the fix panel then.
- **Flat test counts** `testsPassed/testsTotal` (brief: nested `tests`
  pair) and **`fixAttempts` is a plain number** (brief: `{used,total}`).
  Adapter passes both forms through; v2 shows only the count we have.
- **Log events** still arrive `started|completed|failed` from the sample
  server; adapter maps to `start|done|error`, unknown values render neutral.
- **`oldest` is `{name, version, ageDays}`** (brief: `{name, behindBy}`);
  adapter derives `behindBy` (2190 days → "6 yrs"). v2's "{n} years old"
  derives from the same `ageDays`.
- The server must serve index.html for /r/:runId (SPA fallback; the Vite
  dev server already does this via `appType: "spa"`).
- OG/meta tags for the Discord link preview need server-side fill
  (spec §"Build rules"); static `index.html` tags can only be generic until
  then.
- The API exists now (`src/api/server.ts` on `:3001`, root `npm run api`);
  the README's `:4000` mock-API claim is stale. In dev the UI falls back
  to bundled mocks when the API is unreachable; in production it shows a
  proper error state with a retry button.

## D. Root repo notes (pre-existing failures, not from this branch)

These fail on base commit `25fc807` too (all inputs byte-identical on this
branch — `git diff 25fc807 -- quickstart.ts tools.ts … scripts/` is empty).
They belong to the team; the `gerald` branch does not touch them:

- `npm run typecheck` (root) → `quickstart.ts:6`: `memory: {enabled}` lacks
  `scopes`, required by `omega-core@1.4.2`'s `MemoryPolicy`.
  *(Last recorded; not re-run in the Dec 21 sync.)*
- `npm run check:scaffold` (root) → exits 1 by design while the generated
  scaffold markers remain in `tools.ts` / `omega.capabilities.json`
  (`OMEGA_ALLOW_SCAFFOLD_TOOLS=1` passes it, exit 0).
  *(Last recorded; not re-run in the Dec 21 sync.)*
- **Brand README API** — previously documented a never-shipped `MoltLoader`
  `value/label/showPercent` API; corrected by the brand session
  (grep-verified Dec 21: no stale API remains). The component's real props
  are `visible/showDelayMs/minDisplayMs/onHidden/className` (shed loop, no
  bar/percent).
- **CORS allowlist (main, Dec 21)** — `src/api/server.ts` allows only
  origins in `M0LT_CORS_ORIGINS` (comma-separated; default
  `http://localhost:5173`). Any other dev origin (e.g. `:5199`) and the
  deployed page must be added via that env, or fetches are CORS-blocked.
  When the API is unreachable or CORS blocks it, the dev build falls back
  to bundled mocks — the fetch layer logs a console warning (v2: naming
  unreachable vs CORS and the origin/allowlist cause) so the fallback is
  never silent.

### Windows-only backend notes — FIXED on main (`8ddcb8d`)

Both bugs formerly documented here were fixed in main `8ddcb8d` ("final
Morning Report contract and Windows path bugs"), verified by diff Dec 21:

- **Server entry guard** — now
  `pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url`;
  `npm run api` works on Windows.
- **Store test DB path** — now uses `fileURLToPath(import.meta.url)`.

(The web dev workflow's `npm run dev:api` workaround in
`web/tools/dev-api.ts` is no longer required on Windows but still works.)

## E. Approved deviation (already in the spec)

- Weekday/date derive from `startedAt` via `Intl.DateTimeFormat` in the
  **viewer's** timezone: the design mock's "THU 19 DEC" is wrong — 19 Dec 2026
  is a Saturday, so the card renders "SAT 19 DEC".

## F. Reference deviations (phase 4)

Deliberate, measured deviations from `docs/design/reference-screens/*.html`.
Everything not listed here matches the references exactly (390×844 rects
measured with `web/tools/measure.mjs`; zero diff on cards 1–2).

- **Card 0 centre mark** — the reference centre is the 170×210 peel ring
  (measured x110 y215). The build renders the brand `MoltLoader` instead
  (shed-loop M, 120px box + "waking the crew" line; measured block
  x135 y246–394 — same centre point y320, smaller box). Reason: the brand
  mark changed from ring to M after the references were drawn. The deviation
  applies ONLY to the centre mark and loader line; status row, headline,
  subline and footer match Main.html exactly. The loader is indeterminate —
  no fake progress (its built-in show-delay 250ms / min-display 400ms guards
  prevent loading flashes; content swaps in on its `onHidden`).
- **Shell chrome position + header pills** — reference header pills render
  in-card as spans (Slept's pill link is not interactive; the shell chrome
  owns Skip). The floating chrome cluster moved from top:30 to top:72 so it
  sits below the header row instead of covering it. Measured free band under
  headers: Slept eyebrow y135, Urgent/Fixed/Wins/Review y125, Shift y113
  (tight but clear). **Share exception (pending, batch 4c):** Share's tile
  starts at y83, inside the chrome band — needs per-card treatment
  (proposal: last-card chrome = "View as list" only, in the tile's empty
  top-right corner).
- **Card 1 project wrap** — the reference project span is `nowrap` (mock
  "sample-app" fits); the build allows wrap after "/" (+
  `overflowWrap:anywhere`) because the real API project
  "ParanormalRave/sample-node-app" cropped at the card edge. Mock-data
  rects unchanged.

## G. v2 gaps (molt-design-v2, Dec 21)

v2 (`docs/design/molt-design-v2/`) replaces the v1 reference screens as the
visual source of truth; §F above is v1 history.

**Layout correction (Dec 21):** the frames/recordings ARE the laptop layout
(landscape, full-bleed; desktop was never a gap). Desktop >=900px: each
card's background fills the viewport, chrome spans the top, content laid
out as in the frames. Phone/portrait (<900px) single-column reflow is our
adaptation — that is the unseen part.

Still missing for the v2 design — elements hide until answered, never invented:

1. **Viewer name** — gate ("{name}, your night shift is done") and greeting
   ("Good morning, {name}.") have no field. UI hides the name part.
   *Q for Rave: add a viewer/recipient name to the report?*
2. **fixAttempts total** — frame shows "Tries 1 of 2"; the wire sends the
   count only. UI shows "Tries 1" until a total exists.
3. **Restart timestamp** — Shift footer "By 04:23 they were back" needs the
   resume time; the report carries only `restartsSurvived`. The run log
   carries retry/resumed lines with timestamps — UI uses one when present,
   hides the clause otherwise. *Q: confirm the log event name for resume.*
4. **Sandbox flag** — Wins caption "Each one passed alone in a clean
   sandbox" states a fact no field supports. Caption hidden until a field
   exists.
5. **Share targets** — decided Dec 21, no data needed: "Make a picture"
   renders the card to PNG 1080×1920 via canvas (no new dependency);
   "Share the link" uses the Web Share API with clipboard fallback of
   the `/r/:runId` URL, with a visible "Copied" confirmation.
6. **Sound design** — undescribed. Gate ("Wake it up" / "Open without
   sound") + visible mute toggle only until the sound design is described.
7. **Pending pink interlude (card 7)** — reserved between slept (6) and
   urgent (8), NOT built: needs a screen recording of the interaction
   (what the 1–4 diamonds do). Card id reserved as `interlude`.
8. **Demo fixtures** — bundled web mocks replaced with v2-shaped fixtures
   (default from the shipped example; all-safe / bad-night / sparse kept).
