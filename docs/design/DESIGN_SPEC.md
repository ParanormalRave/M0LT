# M0LT Morning Report: design handoff

Source: the team's design canvas "M0LT Morning Report cards" (mobile story, mock data).
`reference-screens/*.html` are the 8 original screens (inline-styled, 390x844). Open them in a
browser to SEE the target, and copy exact styles from them. They are visual references, NOT code
to ship (they use a design-tool runtime `support.js`; ignore the `<x-dc>` wrapper and scripts).

## What it is
A phone-first, Instagram-Stories-style report. 7 full-screen cards, one idea each.
- Tap right half = next card, tap left half = back, auto-advance ~5s (pause on hold), 
  7-segment progress bar at top (3px bars, 4px gap; done/active = solid, upcoming = dim).
- "SKIP TO SUMMARY" pill on card 1 jumps to card 7.
- Respect prefers-reduced-motion (no auto-advance animation / peel animation).
- Keyboard: left/right arrows. Screen-reader: each card is a section with a heading; 
  provide a "view as list" fallback or make all cards reachable without timers.
- Design at 390x844, must scale up on desktop (center the 390-wide story column, letterboxed).

## Tokens
Colours (meaning = colour):
- Charcoal bg `#14161A`, off-white text `#F2F2F0` / `#F7F7F5`, muted `#9EA2A8`, light muted `#D4D6DA`
- Shed Green (SAFE) `#3DDC84`
- Deep Green (FIXED) `#15803D`, darker panel `#0F5C2C`, tints `#D1FADF` `#BBF7D0`
- Urgent red `#FF5F52`, soft red `#FF8A80` (used for BREAKS text/pills too), diff-removed `#FFC9C4`
- Amber (REVIEW / restarts) `#F5B54A`  (brand doc says #F59E0B; the design uses #F5B54A, follow the design)
- Borders `#2A2C31` / `#24262B` / `#3A3C41`; terminal bg `#0D0E10`; share-card page bg `#EDEDEB`
Fonts (Google Fonts): Inter (200,300,400,600) + JetBrains Mono (400,500).
- Labels/eyebrows: JetBrains Mono 11px, letter-spacing 1.5px, UPPERCASE
- Headlines: Inter 32-34px, weight 300 (400 on coloured cards), line-height 1.12, tracking -0.5px
- Hero numbers: Inter weight 200, huge (150px hours, 240px "7", 104px package name), negative tracking
Shape: cards radius 14-18px, pills 999px, buttons min-height 48-52px, tap targets >= 44px.
Card padding: 18px 24px 28px. Every card header row: "M0LT · MORNING REPORT" (mono, 500) left, a pill right.

## Logo / mark
Use the "shed 0" mark, not the snake concepts (those are unfinished explorations):
a solid green ellipse ring (stroke #3DDC84, thick) with a dashed grey ellipse copy (#6B6F76)
offset +14px,+10px behind it = old skin slipping off. On the loading card the dashed copy 
animates ("peel", 2.4s alternate). Build as one inline SVG component; reuse as favicon and as the
small mark on card 1 and the share card. See Main.html (large) and Slept.html / Share.html (small).

## The 8 screens (file : purpose : data)
0. Main.html: LOADING. Charcoal. Animated mark, "Shedding last night's skin…", 
   "FETCHING LAST NIGHT · 91%" (progress can be fake/indeterminate), project name right.
1. Slept.html: WHILE YOU SLEPT. Charcoal. Date+time range (from startedAt/finishedAt, viewer's local
   time), headline sentence with project name, giant `hoursUnattended` + "hours, untouched.",
   3 stat boxes: outdated count (totals.outdated, "upgrades tested"), ready to merge 
   (safe+fixed), security fix count (totals.urgent, red).
2. Urgent.html: URGENT. Red bg. One card per URGENT upgrade (pill "1 OF N URGENT"). Huge package 
   name, from (struck through) -> to (inverted chip), bottom panel: CVE id + severity, 
   explanatory line, CTA "Open the fix PR". If 0 urgent: skip this card (progress bar adapts).
3. Fixed.html: IT BROKE · TIRION FIXED IT. Deep green. Headline about the package, diff-style 
   panel (branch + files changed), rows: Tests, SonarQube quality gate (✓ PASSED), Fix attempts,
   CTA "Review the PR". One card per FIXED upgrade. Skip if none.
4. Wins.html: FREE WINS. Shed green. Giant count of SAFE, wrap of dark pills "name version"
   for every SAFE upgrade, line about sandbox testing, CTA "Merge all N".
5. Review.html: NEEDS A LOOK. Amber. Dark cards per REVIEW and BREAKS upgrade: name, verdict pill
   (REVIEW amber, BREAKS soft red), "from -> to · major", reason text, link (Read the changelog /
   See the failing tests). Skip if none.
6. Shift.html: THE NIGHT SHIFT. Charcoal. "Survived N restart(s). Nothing was done twice." 
   Agents list (dot, name, one-line summary, duration), "RUNS ON OMEGA" pill, and a mini terminal 
   showing the restart moment from the run log (skip/restart lines).
7. Share.html: SHARE CARD. Light bg `#EDEDEB`. A dark share tile: mark, "My night shift", project·date,
   2 big tiles (ready to merge green, security fix red), 3 small stats (unattended, restarts amber,
   Tirion fixes deep green), "11 UPGRADES / OLDEST SKIN: MOMENT · 3 YRS", proportional verdict bar 
   (safe/fixed/review/breaks/urgent colours) + legend, footer "m0lt · shed outdated dependencies / TIRION · OMEGA".
   Below: 4 theme swatches (charcoal, green, light, deep green) that recolour the tile; 
   buttons "Share" (navigator.share, fallback copy link) and "Save image" (render tile to PNG);
   "Open the full report →" link; "Posted to #dev at HH:MM by Herald".

## Data mapping (contract is GET /api/reports/latest; do NOT invent fields)
- headline, hoursUnattended, restartsSurvived, totals.*, oldest.{name,behindBy}, upgrades[], agents[]
- Card 6 timeline also reads GET /api/runs/:runId/log?after=:id (lines {id,at,agent,event,key,detail}).
- Verdict order on screen: URGENT, FIXED, SAFE, REVIEW/BREAKS.
- Format agents[].ms as "4s", "30m 40s". "Ready to merge" = totals.safe + totals.fixed.

## GAPS: the design shows things the contract does not contain
Ask Rave (team lead) to add them, or render gracefully without them. Until answered, hide
the element when data is missing. Never hardcode in production code.
1. PR URL per upgrade (CTAs "Open the fix PR" / "Review the PR"; "Merge all N").
2. Test counts ("42 / 42 pass") and failing test names (BREAKS "See the failing tests").
3. Fix attempts ("1 of 2") and the fix timestamps ("broke at 03:26, fixed by 03:41").
4. CVE title / lowest fixing version / "Tester already tried it" line.
5. Diff snippet for the FIXED panel (design shows file-level diff lines).
6. Tirion's notes on BREAKS ("points at the old loader config"), and a "major" flag on upgrades 
   (can be derived by comparing from/to major versions).
7. Chat channel + posted-at time on the share card ("Posted to #dev at 05:12 by Herald").
8. Per-agent one-line summaries ("found 11 outdated"): derivable from totals; confirm.
Also: the mock card says "THU 19 DEC" but 19 Dec 2026 is a Saturday. Always derive weekday/date
from startedAt via Intl.DateTimeFormat in the viewer's timezone.

## Build rules
- Stack: whatever the repo already uses; if undecided React + Vite + TypeScript(strict) + Tailwind.
- Types matching the contract in one file; fetch layer separate; VITE_API_BASE env var; 
  fallback to mock-report.json (exact contract shape) if API unreachable. Add an all-safe and a 
  bad-night mock variant. Route /r/:runId (default latest).
- Reusable: <StoryShell>, <ProgressBar>, <VerdictPill>, <Mark>, one component per card.
- Static-deployable output (the API serves the page). OG/meta tags for Discord link preview 
  (needs server-side fill; flag to Rave).
- Tests: verdict grouping/ordering, ms/time formatting, card-skipping when a verdict group is empty.
