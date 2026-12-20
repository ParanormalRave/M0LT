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

## C. Server notes for Rave

- **The server must serve index.html for /r/:runId** (SPA fallback; the Vite
  dev server already does this via `appType: "spa"`).
- OG/meta tags for the Discord link preview need server-side fill
  (spec §"Build rules"); static `index.html` tags can only be generic until
  then.
- The mock API on `:4000` described in the README does not exist yet (no `src/`
  in the repo); in dev the UI falls back to bundled mocks, in production it
  shows a proper error state with a retry button.
- **Contract drift in the shipped API** (bridged by `web/src/api/normalize.ts`;
  the API should ideally send the brief's shape):
  - **`cve` arrives as a plain string or `null`** (brief: `{id, severity}`).
    The UI renders the id and hides the severity chip — *Q: send
    `cve: {id, severity?}` so severity can show?*
  - **`agents[]` has no `ms`** (brief: `{name, steps, ms}`) and carries `role`
    instead. The UI hides the per-agent duration rather than estimating —
    *Q: add `ms`?*
  - **`fix.sonarGate` arrives uppercase (`"PASSED"`)** and `null` on BREAKS
    upgrades; the adapter lowercases and treats `null` as absent (no fix
    panel when the gate/branch is missing).
  - **Log events arrive `started|completed|failed`** (brief:
    `start|done|skip|retry|error`); the adapter maps them
    (`started→start`, `completed→done`, `failed→error`) and renders unknown
    values as a neutral line.
  - **`oldest` arrives as `{name, version, ageDays}`** (brief:
    `{name, behindBy}`); the adapter derives `behindBy` from `ageDays`
    (2190 days → "6 yrs").

## D. Root repo notes (pre-existing failures, not from this branch)

These fail on base commit `25fc807` too (all inputs byte-identical on this
branch — `git diff 25fc807 -- quickstart.ts tools.ts … scripts/` is empty).
They belong to the team; the `gerald` branch does not touch them:

- `npm run typecheck` (root) → `quickstart.ts:6`: `memory: {enabled}` lacks
  `scopes`, required by `omega-core@1.4.2`'s `MemoryPolicy`.
- `npm run check:scaffold` (root) → exits 1 by design while the generated
  scaffold markers remain in `tools.ts` / `omega.capabilities.json`
  (`OMEGA_ALLOW_SCAFFOLD_TOOLS=1` passes it, exit 0).
- **Stale brand README API** — `web/src/brand/README.md` documents a
  `MoltLoader` with `value/label/showPercent` props. That API was never
  shipped: the component's real props are
  `visible/showDelayMs/minDisplayMs/onHidden/className` (shed loop, no
  bar/percent). The other session should correct the README.

### Windows-only backend notes (merged from `main`, not touched here)

Both pass on CI/Linux; both fail only on Windows. One-line fixes, left for
Rave per review instruction:

- **Store test DB path** — `src/api/test.ts:11` builds the path with
  `new URL(import.meta.url).pathname`, which on Windows yields
  `/C:/…` (leading slash) → `SQLITE_CANTOPEN` → the whole store suite fails.
  Fix: `fileURLToPath(import.meta.url)`.
- **Server entry guard** — `src/api/server.ts` compares
  `import.meta.url === \`file://${process.argv[1]}\``; on Windows
  `process.argv[1]` is `C:\…` (backslashes, no `/file/` prefix), so the guard
  is always false and `npm run api` exits silently. Fix:
  `import.meta.url === pathToFileURL(process.argv[1]).href`.
  (The API tests still pass — `test.ts` calls `listen` itself.
  The web dev workflow uses `npm run dev:api` instead — `web/tools/dev-api.ts`
  imports the same app and listens on `:3001` itself.)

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
