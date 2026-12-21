# M0LT Morning Report, design v2 (from screen recording)

Source: a 44 s screen recording of a "wrapped"-style story. Frames are in `frames/`
(14 key frames, browser chrome cropped). This spec was written from those frames only.
Anything marked UNSEEN or UNSURE was not visible in the recording: ask, never guess.

## What changed vs v1 (the 8 charcoal reference screens)
- v2 REPLACES the 8 reference HTML screens as the visual source of truth.
- Loud full-bleed colour cards, giant heavy display type, animated words, jagged wipe transitions.
- Shared pieces from phase 3 that must be reworked: ProgressBar, StoryShell chrome, VerdictPill (probably unused), card layouts.
- Kept: contract/types/adapter/fetch layer, card-skipping logic, tap zones, pause button, reduced-motion rule, viewer-timezone dates, GAPS rules.

## Sequence (one story, tap right = next, tap left = back)
| # | Frame | Background | Content |
|---|-------|-----------|---------|
| 0 | 00-gate | night ink #070519 | Sound opt-in gate: "{name}, your night shift is done" + pill "Wake it up" + text link "Open without sound" |
| 1 | 01 | night ink | Huge "You went / to sleep": line 1 white, "to sleep" mint green; letters animate/glitch in |
| 2 | 02 | night ink | "Your agents / didn't." white + mint green |
| 3 | 03 | night ink | Giant dim-indigo clock "06:24" (#22225B) behind the hero graphic |
| 4 | 04 | lavender-white | Logo reveal (video: 3D snake + confetti). USE OUR MoltIntro INSTEAD |
| 5 | 05 | lavender-white #ECE8FE | Logo + "Good morning, {name}." + small "{project}, {weekday date}" |
| 6 | 06 | indigo #291C73 | "While you slept," (coral) / "nobody touched a thing for" (white) / giant count-up "6.2" (gold #F8D361) / "hours" (cream). Side note: "1 security hole first. Then 2 ready to merge." Footer: "{project}. {date}, {start} to {end}." |
| 7 | 07 | pink #F680BF | "5 tried. How many broke?" + four numbered diamonds 1-4. UNSURE what the diamonds do (guess game? decoration?) |
| 8 | 08 | yellow #F9DE08 | URGENT: giant package name, "has a security hole"; panel: old version struck through + new version, one-line verdict, rows (Severity, Fixed since, Tests), dark pill button "Read about {CVE id}" |
| 9 | 09 | light blue #C1E3FD | FIXED: giant name, "Tirion put it back."; panel: old struck + new, rows (Tests, SonarQube gate, Tries "1 of 2", The patch "12 lines in, 8 out") |
| 10 | 10 | green #25D968 | WINS: "1 free win" giant; right: package + version, "Each one passed alone in a clean sandbox. Just merge." |
| 11 | 11 | orange #F38340 | REVIEW/BREAKS: "2 need / your eyes"; list: name + "from to to", one-sentence reason, underlined "What changed" link |
| 12 | 12 | lavender #D8CEFD | SHIFT: "The wider the name, the longer they worked": crew list where each NAME's text WIDTH scales with duration (variable-width font). Each row: name, one-line role, duration right-aligned. Footer: "The plug was pulled once. By {time} they were back, and nothing was done twice." |
| 13 | 13 | cream #FDF2DF | SHARE: "Last night, in one look": 5 stacked full-width colour bars (green safe, blue fixed, orange to review, grey-lilac broken, yellow urgent) each "N label"; side "Oldest one out there: {name}, {n} years old."; buttons "Make a picture" (dark) + "Share the link" (light) |

## Chrome (cards 6-13)
Top-left M logo mark, then a row of pill-shaped progress dashes (done = dark, current fills, upcoming = faint), then speaker icon + pause icon.
Under it small text "Made-up night: The team's example report v" = DEMO SWITCHER. Ship it only behind ?demo / dev, never in production.
Bottom-right "Skip" on the intro cards (0-5).

## Motion
- Card change: the next colour pushes in with a JAGGED sawtooth edge, outgoing text smears/blurs sideways (frames 06->07, 08->09, 10->11, 11->12, 12->13).
- Words animate in per letter (axios builds "xios" -> "axios"), numbers count up (0.0 -> 6.2), big text slides with motion blur.
- Intro word cards: letters glitch/typewriter.
- Reduced motion: no wipe, no blur, no count-up, no glitch; show final state with a simple fade or cut. Story starts paused.

## Type
- Display: heavy variable font with WIDTH and WEIGHT axes (condensed for "axios", extra-wide for "Tester"). Candidates: Anybody, Bricolage Grotesque. Verify against the frames, load from Google Fonts or self-host.
- Body: clean grotesk, 14-16 px, tabular numbers for versions and counts.
- Minimum text size 11 px. Tap targets >= 44 px (keep).

## Palette (sampled from frames)
night ink #070519, lavender-white #ECE8FE, mint #56FC97 / #87FFBD, indigo #291C73, gold #F8D361,
pink #F680BF (ink #28041C), yellow #F9DE08 (ink #191200), blue #C1E3FD (ink #08263A),
green #25D968 (ink #04240E), orange #F38340 (ink #260A00), lavender #D8CEFD, cream #FDF2DF.
Coral for "While you slept," and the lavender-card ink: sample from frames 06 and 12.

## Data mapping (contract fields only, never invent)
- name in greeting: NOT IN CONTRACT. Hide the name part if missing (GAP).
- project, startedAt/finishedAt, hoursUnattended (6.2), restartsSurvived (the "plug pulled once" line)
- "1 security hole first. Then 2 ready to merge." from totals.urgent and totals.safe+fixed
- "5 tried" from totals.outdated; "how many broke" from totals.breaks
- cve {id, severity, fixedIn}; fix {by, sonarGate}; fixAttempts "1 of 2"; testsPassed/testsTotal; fix.linesAdded/linesRemoved ("12 lines in, 8 out")
- agents[] {name, role, steps, ms}; WIDTH of the name scales with ms
- oldest {name, ageDays} -> "{n} years old"
- "06:24" clock (card 3): UNSURE; derive from finishedAt - startedAt only if it matches hoursUnattended, otherwise ask
- Hide any element whose field is missing. Keep the rest of the card.
- Copy in the frames is sample text. Where it states a fact ("Tirion put it back"), only show it when the data supports it.

## Not in the video (UNSEEN, ask before building)
BREAKS-only card, empty-group states (no urgent / no fixed), what the share buttons do, sound design,
phone/portrait layout (our adaptation — the frames are the laptop layout), light/dark behaviour, what the pink diamonds do.
