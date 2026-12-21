# MoltIntro / MoltLoader — integration

Brand animation components for M0LT. Spec: `.hstack/ui/DESIGN.md`
("Addendum — MoltIntro / MoltLoader"). Geometry: `molt-logo-data.ts` (a
hand-authored vector contour matched to the approved `Green Molting M Logo.png`).

## MoltIntro — the one-shot logo sequence (≈1.9s)

```tsx
import { MoltIntro } from "@/brand/MoltIntro";

<MoltIntro onFinished={() => setReady(true)} />
```

- Plays **once per mount**: outline draws (0–780ms) → green M emerges
  (620–1140ms) → old skin sheds down-right, staggered (1150–1830ms) →
  completely still. Never loops; no replay without an explicit trigger.
- Default root is a fixed full-screen charcoal overlay. Inside a bounded
  stage, pass a positioning className instead:
  `<MoltIntro className="absolute inset-0 flex items-center justify-center" />`.
- `background`: root CSS colour, default `"var(--background)"`. Pass
  `"#ECE8FE"` for the v2 lavender greeting screen (or `"transparent"` to let
  the parent surface show through). Match the surface revealed underneath
  for a seamless hand-off at `onFinished`.
- **Replay**: remount with a new `key` (the preview page does exactly that).
- `onFinished` fires once at 1900ms (700ms under reduced motion).
- `prefers-reduced-motion`: renders the complete static mark (M + outline),
  holds 700ms, no motion. The component is decorative (`aria-hidden`).
- Overlay the app root while booting, then unmount it in `onFinished` (or
  fade your own content in). It never unmounts itself.

## MoltLoader — the shed loop (no bar, no percent)

```tsx
import { MoltLoader } from "@/brand/MoltLoader";

<MoltLoader visible={loading} onHidden={() => setShowCard(true)} />
<MoltLoader />                       {/* visible by default, after 250ms */}
```

- No progress of any kind — no bar, no percent, no determinate mode. The
  solid green M (~60px glyph in a 120px box) stays still while its dashed
  old-skin copy slips off down-right and fades out, resets invisibly and
  fades back in (2.4s cycle, ease-in-out). Under it: one mono 12px line,
  "waking the crew", with a cursor blinking in 500ms steps.
- Text colour is `--muted-foreground` (`#9EA2A8`, 7.1:1 on `--background`) —
  true skin grey `#6B7280` is only 3.8:1 and fails text contrast. The dashed
  outline keeps `--skin`.
- Flash guards: `showDelayMs` (default 250) before it first appears and
  `minDisplayMs` (default 400) once shown. Keep it mounted, flip `visible`
  when ready, and swap your content in `onHidden` — the box always reserves
  its final size, so the handoff never jumps.
- Reduced motion: static mark with the dashed copy offset, cursor steady,
  no loop.
- Accessibility: `role="status"`, `aria-live="polite"`, label "Loading your
  morning report"; the visuals are `aria-hidden`.

## Tokens

`--skin: #6b7280` was added to `web/src/styles.css` (the only new token);
everything else uses existing approved tokens. The shadcn `@theme inline`
bridge in the same file maps registry utilities onto them — keep aliases,
never introduce raw hexes outside `:root`.

## Preview

`brand.html` (e.g. `http://localhost:5173/brand.html`, entry
`src/brand-main.tsx`) renders `pages/MoltPreview.tsx`:
intro stage with Replay and the loader running its loop — testing only,
never shipped. Screenshots: `.hstack/ui/screens/molt-preview/`.
