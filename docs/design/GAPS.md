# GAPS — Morning Report contract questions for Rave

Source: `docs/design/DESIGN_SPEC.md` §"GAPS" and §"Data mapping".
Until an item is answered, the UI **hides the element when data is missing** —
it never fakes a value. Types live in `web/src/types/report.ts`; anything the
spec's contract enumeration does not list is marked `PROPOSED` (optional) there.

## A. The spec's 8 gaps (numbering matches DESIGN_SPEC.md)

1. **PR URL per upgrade** — CTAs "Open the fix PR", "Review the PR" and
   "Merge all N" render only with `upgrade.prUrl` / report `prListUrl`.
   *Q: exact field names? What single URL should "Merge all N" open?*
2. **Test counts** — "42 / 42 pass", "all 42 tests", "See the failing tests"
   need `upgrade.tests`, `failedTests`, `failingTests`, `testsUrl`.
   *Q: are these the right names/shape?*
3. **Fix attempts + timestamps** — "1 of 2" and "broke at 03:26, fixed by 03:41"
   need `fixAttempts {used,total}`, `brokeAt`, `fixedAt` (assumed ISO timestamps,
   rendered in the viewer's timezone).
4. **CVE title / lowest fixing version / tester line** — the URGENT bottom panel
   sentence needs `fixingVersion` + `testerNote`. CVE **id + severity** are
   assumed contract per spec §2 (`upgrade.cve {id, severity}`); the *title* stays
   hidden until provided.
5. **Diff snippet** — the FIXED panel shows branch + file count
   (`branch`, `filesChanged`) and hides the diff lines unless `upgrade.diff`
   (array of `-`/`+` lines) exists.
6. **Tirion's notes on BREAKS** — hidden without `upgrade.notes`. The "major"
   flag needs no field: derived client-side by comparing `from`/`to` majors.
7. **Chat channel + posted-at** — share footer ("Posted to #dev at 05:12 by
   Herald") hidden without report `channel` + `postedAt` (ISO).
8. **Per-agent one-line summaries** — agent rows show name + duration only
   without `agent.summary` (GAP: derivable from totals — confirm).

## B. Extra questions found while typing the contract (not in the spec list)

- **`project` field** — the spec shows the project name on the loading card,
  in the card-1 headline and on the share tile, but §"Data mapping" doesn't
  list a field for it. Assumed `project: string`. The design's share line reads
  "team/sample-app"; we render `{project} · {date}`, i.e. "sample-app · 19 Dec",
  unless `project` should carry the org prefix.
- **`headline` content** — assumed to be the full card-1 sentence *including*
  the project name (spec §1 "headline sentence with project name"); card 1
  bolds the first occurrence of `project`. Confirm it is not instead Herald's
  Discord-style headline ("While you slept: 7 free wins, …").
- **FIXED panel field names** — `branch`, `filesChanged`, `qualityGate`
  ("passed"|"failed") are proposed from spec §3.
- **REVIEW/BREAKS links** — `reason`, `changelogUrl`, `testsUrl` are proposed;
  links have no contract source and hide when missing.
- **FIXED headline fallback** — the reference sentence
  "jest 30 broke 3 tests at 03:26. By 03:41, it didn't." needs `failedTests` +
  `brokeAt`/`fixedAt`. Fallback copy when those are missing: *TBD — will ask
  when building card 3.*
- **Log endpoint shape** — spec doesn't say whether lines come wrapped
  (`{lines:[…]}`) or bare; the fetch layer accepts both. `id` typed as number.
- **Share legend colours** — the reference colours "1 fixed" with Shed Green
  (#3DDC84) while the bar and spec semantics use Deep Green (#15803D) for FIXED
  and Shed Green for SAFE. Looks like a design slip — **flagged for Gerald**
  before card 7 is built.
- **Loading card "91%"** — spec §0 says the progress can be fake/indeterminate;
  the loading card shows a local counter, not report data.

## C. Server notes for Rave

- **The server must serve index.html for /r/:runId** (SPA fallback; the Vite
  dev server already does this via `appType: "spa"`).
- OG/meta tags for the Discord link preview need server-side fill
  (spec §"Build rules"); static `index.html` tags can only be generic until then.
- The mock API on `:4000` described in the README does not exist yet (no `src/`
  in the repo); the UI runs on the bundled mocks until it lands.

## D. Approved deviation (already in the spec)

- Weekday/date derive from `startedAt` via `Intl.DateTimeFormat` in the
  **viewer's** timezone: the design mock's "THU 19 DEC" is wrong — 19 Dec 2026
  is a Saturday, so the card renders "SAT 19 DEC".
