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

- **Share legend colours** — "1 fixed" uses Deep Green `#15803D`, matching the
  FIXED segment of the bar. *The reference coloured it Shed Green; logged here
  as a design slip we corrected (spec: FIXED = Deep Green).*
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

## D. Root repo notes (pre-existing failures, not from this branch)

These fail on base commit `25fc807` too (all inputs byte-identical on this
branch — `git diff 25fc807 -- quickstart.ts tools.ts … scripts/` is empty).
They belong to the team; the `gerald` branch does not touch them:

- `npm run typecheck` (root) → `quickstart.ts:6`: `memory: {enabled}` lacks
  `scopes`, required by `omega-core@1.4.2`'s `MemoryPolicy`.
- `npm run check:scaffold` (root) → exits 1 by design while the generated
  scaffold markers remain in `tools.ts` / `omega.capabilities.json`
  (`OMEGA_ALLOW_SCAFFOLD_TOOLS=1` passes it, exit 0).

## E. Approved deviation (already in the spec)

- Weekday/date derive from `startedAt` via `Intl.DateTimeFormat` in the
  **viewer's** timezone: the design mock's "THU 19 DEC" is wrong — 19 Dec 2026
  is a Saturday, so the card renders "SAT 19 DEC".
