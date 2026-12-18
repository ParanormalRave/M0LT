# Design system
Written from the approved handoff `docs/design/DESIGN_SPEC.md` on 2026-12-18
(principles guide not used as source: the spec is the approved design).
Reference screens (the only visual authority): `docs/design/reference-screens/*.html`.
Type pairing: Inter + JetBrains Mono (per spec). Palette: the spec's fixed hexes
(no palette-id; every value below comes from the spec).

## Product
Overnight dependency upgrades for Node teams; the reader is a developer with
coffee, one hand on the phone. Trade: developer tooling / CI evidence.
Mood words: **honest, calm, cheeky** (never alarmist — Herald's voice in
`omega.workflow.json`). Material: the night's own evidence — verdicts, versions,
diff lines, CVE ids, terminal output. Dark first: charcoal `#14161A`; verdict
cards go full-bleed colour; the share card is the single light screen
(`#EDEDEB`).

## Choices (each with the product line it follows from)
- **Type**: Inter 200/300/400/600 for voice, JetBrains Mono 400/500 for machine
  output — eyebrows/labels/log only (11px, letter-spacing 1.5px, uppercase),
  because the material is run data. Headlines Inter 32–34px / 300 (400 on
  coloured cards) / 1.12 / −0.5px.
- **Colour**: meaning = colour (spec §Tokens): SAFE Shed Green `#3DDC84`,
  FIXED Deep Green `#15803D`, REVIEW/ restarts Amber `#F5B54A`, BREAKS soft
  red `#FF8A80`, URGENT `#FF5F52`; ink `#14161A` on the bright cards,
  `#F2F2F0`/`#F7F7F5` on charcoal/deep green. Primary = inverted neutral on
  dark; the accent never decorates, it only verdicts.
- **Layout**: phone-first story — one idea per 390×844 card, 7-segment progress
  pinned top, left/right tap zones, ~5s auto-advance. Desktop = centred 390-wide
  column, letterboxed on charcoal.
- **Hero imagery**: none. The data is the imagery: 150px hours, 240px count,
  104px package name (weight 200, negative tracking).
- **Brand art**: the "shed 0" mark — thick green ellipse ring with a dashed grey
  copy (`#6B6F76`) offset +14/+10 behind it = old skin slipping off. One inline
  SVG component; peel animation (2.4s alternate) on the loading card only.
- **Radius family**: panels 14/16/18px; every control/pill `999px`. Buttons
  min-height 48–52px, tap targets ≥44px.
- **Motion**: peel keyframes on the loading mark; 5s linear auto-advance fill;
  nothing else moves. `prefers-reduced-motion` kills peel and auto-advance.

## Tokens
Colors (role: value):
- background `#14161A`; surface/card (terminal) `#0D0E10`; text `#F2F2F0` /
  `#F7F7F5`; muted `#9EA2A8`; light-muted `#D4D6DA`; share-page bg `#EDEDEB`
- borders `#2A2C31` (panels) / `#24262B` (rows) / `#3A3C41` (pills on charcoal)
- primary (SAFE) `#3DDC84`, primary-text `#14161A`; danger (URGENT) `#FF5F52`;
  soft-red (BREAKS) `#FF8A80`; diff-removed `#FFC9C4`; success (FIXED) `#15803D`;
  fixed-panel `#0F5C2C`; tints `#D1FADF`, `#BBF7D0`; review/restarts `#F5B54A`
  (design value — never `#F59E0B`)

Fonts: display+text `Inter` 200,300,400,600; mono `JetBrains Mono` 400,500.
Type scale (px / line height / weight): eyebrow mono 11 / ls 1.5 / 500 UPPERCASE;
caption 12; body 14–16 / 1.45 / 400; card headline 32–34 / 1.12 / 300 (400 on
colour cards) / −0.5px; hero 104–240 / 0.85–0.9 / 200.
Spacing: card padding `18px 24px 28px`; header row margin-top 16px; list gaps
8–12px; stat-grid gap 10px; major section margins 28–64px.
Radius: controls/pills `999px`; panels 14/16/18px.
Borders: 1px (colours above); shadows: none.
Motion: peel 2.4s ease-in-out alternate (loading mark only); auto-advance
5000ms; reduced-motion = no peel, no auto-advance, no transitions.
Background: none (app screen — no animated backdrop, no Lenis; native scroll).
Palette source: the approved spec's hexes; `contrast.mjs` passes on charcoal and
on all four colour-card backgrounds (red, amber, green, deep green).
Icons: no icon library; no emoji (anti-slop). The only glyph is the inline
shed-0 SVG mark (spec §Logo/mark), reused as favicon and share-card mark.

## Layout
Content widths: story column fixed **390×844**; desktop centred and letterboxed
on `#14161A` (no gutter — the column is the page). Phone: column fills the
viewport width ≥390.
Shells used: **story shell** (progress + header row + tap zones + auto-advance)
and the **share screen** (light page, no tap zones beyond replay).
Section rhythm: fixed per card (padding above); density: comfortable — agent
rows 11px vertical padding, 1px `#24262B` dividers.

## Components (variant names this project uses)
- `StoryShell` — one card at a time: tap right = next, left = back, ~5s
  auto-advance, **visible pause/play button** plus hold-to-pause, ArrowLeft/
  ArrowRight keys; each card is a section with a heading; "view as list"
  fallback so no card is timer-gated.
- `ProgressBar` — N segments (N = cards actually shown; empty verdict groups
  skip), 3px tall, 4px gap, radius 2px; done/active solid, upcoming dim
  (`#3A3C41` on charcoal, `rgba(ink,0.25)` on colour cards).
- `VerdictPill` — mono 11px, 1px border, radius 999px; header variant
  padding 8px 12px, in-card variant 5px 10px.
- `Mark` — the inline shed-0 SVG (large on loading, small on card 1/share).
- Cards, one per reference: `CardLoading`, `CardSlept`, `CardUrgent`,
  `CardFixed`, `CardWins`, `CardReview`, `CardShift`, `CardShare`.
- States for every data view: loading = Card 0; error/empty API = bundled mock
  fallback (console.warn, no invented UI); empty verdict group = card skipped
  and progress recomputed; missing contract data (GAPS.md) = element hidden.

## Signature (this project's own)
1. **Shed-0 mark** — dashed grey ring slipping off the green ring (+14,+10):
   old skin coming off; peels on the loading card.
2. **Verdict-as-background** — the card's full-bleed colour *is* the verdict.
3. **Giant data numerals** (150–240px, weight 200) as the only hero imagery.
4. **Terminal restart panel** — raw run-log lines, mono on `#0D0E10`: proof,
   not decoration.

## Do / don't (project-specific)
- DO mirror `docs/design/reference-screens/*.html` 1:1 (copy, colours, sizes,
  weights, spacing, radii, element order). Don't restyle, "improve" or add.
- DO hide elements whose data is missing (see `docs/design/GAPS.md`); never
  invent numbers, names, links or facts.
- DO derive weekday/date/time from `startedAt`/`finishedAt` in the viewer's
  timezone; never ship the mock's "THU 19 DEC".
- DO use `#F5B54A` for amber; don't use `#F59E0B`.
- DON'T add emoji icons, a second type family, or any colour/radius/size not
  listed above.
