import { useEffect, useRef, useState } from "react";
import { cn } from "cn";
import { MoltMark } from "./MoltMark";

export interface MoltLoaderProps {
  /**
   * Whether loading is in progress. Keep the loader mounted and flip this
   * to `false` when ready; swap your content in `onHidden` so the handoff
   * never jumps. Defaults to `true` (shown, after the show delay).
   */
  visible?: boolean;
  /** Ms to wait before first appearing, so fast loads never flash. Default 250. */
  showDelayMs?: number;
  /** Minimum ms the loader stays up once shown. Default 400. */
  minDisplayMs?: number;
  /** Called once the loader has hidden (ready for the content swap). */
  onHidden?: () => void;
  className?: string;
}

/**
 * MoltLoader — the shed loop. No bar, no percent, no determinate mode: the
 * solid green M (glyph ≈60px inside a 120px box) stays perfectly still while
 * its dashed old-skin copy repeatedly slips off down-right and fades out
 * (2.4s cycle, CSS `molt-loader-shed`), then resets invisibly and fades back
 * in. Under it, one mono line: "waking the crew" + a 500ms-step blinking
 * cursor. Text uses --muted-foreground (#9EA2A8, 7.1:1 on --background):
 * true skin grey (#6B7280) is only 3.8:1 and would fail text contrast; the
 * dashed outline keeps --skin.
 *
 * Flash guards: appears only after `showDelayMs`; once shown it stays at
 * least `minDisplayMs`. The outer box always reserves its final size, so
 * appearing/hiding causes no layout shift. Reduced motion (CSS): static
 * mark with the dashed copy offset, cursor steady, no loop.
 *
 * Accessibility: role="status", aria-live="polite", label "Loading your
 * morning report"; the visuals are aria-hidden.
 */
export function MoltLoader({
  visible = true,
  showDelayMs = 250,
  minDisplayMs = 400,
  onHidden,
  className,
}: MoltLoaderProps) {
  const [shown, setShown] = useState(false);
  const shownRef = useRef(false);
  const shownAtRef = useRef<number | null>(null);
  const showTimerRef = useRef<number | null>(null);
  const hideTimerRef = useRef<number | null>(null);
  const hiddenNotifiedRef = useRef(false);
  const onHiddenRef = useRef(onHidden);

  useEffect(() => {
    onHiddenRef.current = onHidden;
  });

  useEffect(() => {
    if (visible) {
      hiddenNotifiedRef.current = false;
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
      if (!shownRef.current && showTimerRef.current === null) {
        showTimerRef.current = window.setTimeout(() => {
          showTimerRef.current = null;
          shownAtRef.current = performance.now();
          shownRef.current = true;
          setShown(true);
        }, showDelayMs);
      }
      return;
    }

    if (showTimerRef.current !== null) {
      window.clearTimeout(showTimerRef.current);
      showTimerRef.current = null;
    }
    if (!shownRef.current) {
      if (!hiddenNotifiedRef.current) {
        hiddenNotifiedRef.current = true;
        onHiddenRef.current?.();
      }
      return;
    }
    if (hideTimerRef.current !== null) return;
    const hide = () => {
      hideTimerRef.current = null;
      shownRef.current = false;
      shownAtRef.current = null;
      setShown(false);
      if (!hiddenNotifiedRef.current) {
        hiddenNotifiedRef.current = true;
        onHiddenRef.current?.();
      }
    };
    const elapsed =
      shownAtRef.current === null
        ? minDisplayMs
        : performance.now() - shownAtRef.current;
    const wait = Math.max(0, minDisplayMs - elapsed);
    if (wait <= 0) hide();
    else hideTimerRef.current = window.setTimeout(hide, wait);
  }, [visible, showDelayMs, minDisplayMs]);

  useEffect(
    () => () => {
      if (showTimerRef.current !== null) {
        window.clearTimeout(showTimerRef.current);
        showTimerRef.current = null;
      }
      if (hideTimerRef.current !== null) {
        window.clearTimeout(hideTimerRef.current);
        hideTimerRef.current = null;
      }
    },
    [],
  );

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Loading your morning report"
      className={cn("flex w-fit flex-col items-center gap-3", className)}
      style={{ visibility: shown ? "visible" : "hidden" }}
    >
      <div aria-hidden="true" className="flex flex-col items-center gap-3">
        <MoltMark className="size-30" outlineClassName="molt-loader-skin" />
        <p className="font-mono text-xs leading-4 text-muted-foreground">
          waking the crew
          <span className="molt-loader-cursor">▌</span>
        </p>
      </div>
    </div>
  );
}
