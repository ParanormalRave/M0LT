import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { ProgressBar } from "./ProgressBar";
import { MoltMark } from "../brand/MoltMark";
import { List, Pause, Play, Volume2, VolumeX } from "lucide-react";
import { StoryTimer, initialPauseReasons } from "../story/autoAdvance";

/**
 * StoryShell — Instagram-Stories-style navigation around the report cards
 * (design v2 frames: chrome = M mark + pill-dash progress + speaker/pause).
 *
 * - tap right = next card, tap left = back (real <button> tap zones,
 *   transparent, full height — no onClick on plain elements);
 * - ~5s auto-advance per card, freezing on hold-to-pause, the visible
 *   pause/play button, a hidden tab, and (permanently) reduced motion;
 * - ArrowLeft/ArrowRight navigate, Space toggles pause;
 * - card changes play a jagged wipe (incoming colour sweeps in, outgoing
 *   text smears) — skipped entirely under reduced motion;
 * - "View as list" switches to a list of all cards;
 * - focus moves to the card on manual navigation and an aria-live region
 *   announces every card change (including auto-advance).
 *
 * Sound is off by default: the speaker button only flips the muted state
 * until the sound design lands (gate/intro owns the real preference).
 */

const HOLD_MS = 250;

export interface StoryCardDef {
  /** Stable-ish key, e.g. "slept" (may repeat: one card per URGENT upgrade). */
  id: string;
  /** Announced name (aria-live, list view). */
  label: string;
  /** Card background colour (hex). */
  background: string;
  /** Card ink colour (hex) — drives text and the progress dashes. */
  foreground: string;
  /** The card itself (painted full-bleed inside the frame). */
  content: ReactNode;
}

export interface StoryShellProps {
  cards: StoryCardDef[];
  /** Auto-advance duration per card (spec: ~5s). */
  durationMs?: number;
  /** Card shown on mount (default 0). Used by the measurement bench. */
  initialIndex?: number;
  /** Demo-switcher line under the chrome (dev / ?demo only; App supplies). */
  demoLine?: ReactNode;
  /** Controlled mute state (sound preference owned by App/intro gate). */
  muted?: boolean;
  onMutedChange?: (muted: boolean) => void;
}

function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(
    () =>
      typeof window !== "undefined" &&
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  useEffect(() => {
    if (
      typeof window === "undefined" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onChange = () => setReduced(query.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  return reduced;
}

/** Sawtooth leading edge for the wipe overlay (clip-path polygon). */
const JAGGED_EDGE = (() => {
  const teeth = 24;
  const pts: string[] = ["0% 0%"];
  for (let i = 0; i <= teeth; i += 1) {
    const y = (i / teeth) * 100;
    pts.push(`${i % 2 === 0 ? 100 : 97.5}% ${y}%`);
  }
  pts.push("0% 100%");
  return `polygon(${pts.join(", ")})`;
})();

const WIPE_MS = 340;

export function StoryShell({
  cards,
  durationMs = 5000,
  initialIndex = 0,
  demoLine,
  muted: mutedProp,
  onMutedChange,
}: StoryShellProps) {
  const clampedInitial = Math.max(
    0,
    Math.min(initialIndex, Math.max(0, cards.length - 1)),
  );
  const [index, setIndex] = useState(clampedInitial);
  const [view, setView] = useState<"story" | "list">("story");
  const [userPaused, setUserPaused] = useState(false);
  const [running, setRunning] = useState(false);
  const [internalMuted, setInternalMuted] = useState(true);
  const muted = mutedProp ?? internalMuted; // sound off by default (v2 rule)
  const toggleMuted = useCallback(() => {
    const next = !muted;
    setInternalMuted(next);
    onMutedChange?.(next);
  }, [muted, onMutedChange]);
  const reduced = usePrefersReducedMotion();
  const [displayIndex, setDisplayIndex] = useState(clampedInitial);
  const [wipePhase, setWipePhase] = useState<"idle" | "in" | "out">("idle");

  const cardsRef = useRef(cards);
  cardsRef.current = cards;
  const indexRef = useRef(clampedInitial);

  const setCardIndex = useCallback((next: number) => {
    const clamped = Math.max(0, Math.min(next, cardsRef.current.length - 1));
    indexRef.current = clamped;
    setIndex(clamped);
  }, []);

  const syncRunning = useCallback(() => {
    setRunning(timerRef.current?.isRunning ?? false);
  }, []);

  // Created lazily during render; disposed in the mount effect's cleanup.
  const timerRef = useRef<StoryTimer | null>(null);
  if (timerRef.current === null) {
    timerRef.current = new StoryTimer(
      () => {
        // Auto-advance: stop on the last card ("end" pause, manual nav clears it).
        if (indexRef.current >= cardsRef.current.length - 1) {
          timerRef.current?.pause("end");
          syncRunning();
          return;
        }
        setCardIndex(indexRef.current + 1);
      },
      { durationMs, paused: initialPauseReasons(reduced) },
    );
  }
  const timer = timerRef.current;

  const navigate = useCallback(
    (delta: number) => {
      timer.resume("end"); // manual navigation leaves the end-of-story pause
      setCardIndex(indexRef.current + delta);
      syncRunning();
    },
    [timer, setCardIndex, syncRunning],
  );

  const jumpTo = useCallback(
    (next: number) => {
      timer.resume("end");
      setCardIndex(next);
      syncRunning();
    },
    [timer, setCardIndex, syncRunning],
  );

  const toggleUserPause = useCallback(() => {
    if (userPaused) timer.resume("user");
    else timer.pause("user");
    setUserPaused(!userPaused);
    syncRunning();
  }, [timer, userPaused, syncRunning]);

  /* ------------------------------ lifecycle ------------------------------ */

  useEffect(() => {
    timer.start();
    syncRunning();

    const onVisibility = () => {
      if (document.visibilityState === "hidden") timer.pause("hidden");
      else timer.resume("hidden");
      syncRunning();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      timer.dispose();
    };
  }, [timer, syncRunning]);

  // Reduced motion: auto-advance stays off permanently (play button hidden).
  useEffect(() => {
    if (reduced) timer.pause("reduced-motion");
    else timer.resume("reduced-motion");
    syncRunning();
  }, [reduced, timer, syncRunning]);

  // Every card change restarts the countdown.
  useEffect(() => {
    timer.restart();
    syncRunning();
  }, [index, timer, syncRunning]);

  /* --------------------------- jagged wipe ------------------------------- */

  const firstIndexRef = useRef(true);
  useEffect(() => {
    if (firstIndexRef.current) {
      firstIndexRef.current = false;
      return;
    }
    if (reduced) {
      setDisplayIndex(index);
      return;
    }
    setWipePhase("in");
    const mid = window.setTimeout(() => {
      setDisplayIndex(index);
      setWipePhase("out");
    }, WIPE_MS);
    const end = window.setTimeout(() => setWipePhase("idle"), WIPE_MS * 2);
    return () => {
      window.clearTimeout(mid);
      window.clearTimeout(end);
    };
  }, [index, reduced]);

  /* ---------------------------- focus & a11y ----------------------------- */

  const stageRef = useRef<HTMLDivElement>(null);
  const focusPending = useRef(true); // focus once on mount, then only on manual nav

  useEffect(() => {
    if (!focusPending.current) return;
    focusPending.current = false;
    if (view === "story") stageRef.current?.focus();
  }, [index, view]);

  const requestFocus = () => {
    focusPending.current = true;
  };

  // "View as list" dialog (phase-3 review, decision 2): focus enters the
  // dialog on open, Tab/Shift+Tab cycle inside it, Escape closes, and focus
  // returns to the trigger button that opened it.
  const listRef = useRef<HTMLDivElement>(null);
  const listTriggerRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (view !== "list") return;
    listRef.current?.focus();
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setView("story");
        listTriggerRef.current?.focus();
        return;
      }
      if (event.key !== "Tab" || listRef.current === null) return;
      const focusable = Array.from(
        listRef.current.querySelectorAll<HTMLElement>(
          'button, [href], input, [tabindex]:not([tabindex="-1"])',
        ),
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (event.shiftKey && (active === first || active === listRef.current)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && active === last) {
        event.preventDefault();
        first.focus();
      } else if (active instanceof Node && !listRef.current.contains(active)) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [view]);

  /* ------------------------------ tap zones ------------------------------ */

  const pressAt = useRef(0);
  const heldMs = useRef(0);

  const holdStart = () => {
    pressAt.current = Date.now();
    heldMs.current = 0;
    timer.pause("hold");
    syncRunning();
  };
  const holdEnd = () => {
    heldMs.current = Date.now() - pressAt.current;
    timer.resume("hold");
    syncRunning();
  };
  const tap = (delta: number) => {
    const wasHold = heldMs.current >= HOLD_MS;
    heldMs.current = 0;
    if (wasHold) return; // press-and-hold paused; don't also navigate
    requestFocus();
    navigate(delta);
  };

  /* ------------------------------ keyboard ------------------------------- */

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>) => {
    if (view !== "story") return;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      requestFocus();
      navigate(1);
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      requestFocus();
      navigate(-1);
    } else if (event.key === " " || event.key === "Spacebar") {
      event.preventDefault();
      toggleUserPause();
    }
  };

  /* -------------------------------- render ------------------------------- */

  if (cards.length === 0) return null;
  const targetCard = cards[Math.min(index, cards.length - 1)];
  const card = cards[Math.min(displayIndex, cards.length - 1)];

  return (
    <div
      className="m0lt-shell"
      style={{ background: card.background, color: card.foreground }}
      onKeyDown={onKeyDown}
      data-view={view}
    >
      {/* v2 progress lives in the chrome bar below */}

      {/* Tap zones: transparent full-height buttons behind the card content */}
      <button
        type="button"
        className="m0lt-tap m0lt-tap--left"
        aria-label="Previous card"
        tabIndex={-1}
        onPointerDown={holdStart}
        onPointerUp={holdEnd}
        onPointerLeave={holdEnd}
        onPointerCancel={holdEnd}
        onClick={() => tap(-1)}
      />
      <button
        type="button"
        className="m0lt-tap m0lt-tap--right"
        aria-label="Next card"
        tabIndex={-1}
        onPointerDown={holdStart}
        onPointerUp={holdEnd}
        onPointerLeave={holdEnd}
        onPointerCancel={holdEnd}
        onClick={() => tap(1)}
      />

      {/* Card content: passes taps through, keeps its own links/buttons live */}
      <div
        ref={stageRef}
        className="m0lt-stage"
        style={
          wipePhase === "in"
            ? { filter: "blur(5px)", transform: "translateX(10px)" }
            : undefined
        }
        tabIndex={-1}
        role="group"
        aria-roledescription="card"
        aria-label={card.label}
      >
        {card.content}
      </div>

      {/* Jagged wipe overlay: incoming colour sweeps in over the smearing
          outgoing card, swaps at full cover, then sweeps out. */}
      {wipePhase !== "idle" ? (
        <div
          aria-hidden="true"
          className={`m0lt-wipe m0lt-wipe--${wipePhase}`}
          style={{ background: targetCard.background, clipPath: JAGGED_EDGE }}
        />
      ) : null}

      {/* v2 chrome bar: M mark + pill-dash progress + speaker/pause/list */}
      <div className="m0lt-chrome">
        <MoltMark className="m0lt-chrome__mark" />
        <ProgressBar
          count={cards.length}
          index={index}
          ink={targetCard.foreground}
          durationMs={durationMs}
          paused={!running}
          style={{ flex: "0 1 430px" }}
        />
        <button
          type="button"
          className="m0lt-chrome__btn"
          aria-label={muted ? "Unmute" : "Mute"}
          aria-pressed={!muted}
          onClick={toggleMuted}
        >
          {muted ? (
            <VolumeX size={20} aria-hidden="true" />
          ) : (
            <Volume2 size={20} aria-hidden="true" />
          )}
        </button>
        {reduced ? null : (
          <button
            type="button"
            className="m0lt-chrome__btn"
            aria-label={userPaused ? "Play" : "Pause"}
            aria-pressed={userPaused}
            onClick={toggleUserPause}
          >
            {userPaused ? (
              <Play size={20} aria-hidden="true" />
            ) : (
              <Pause size={20} aria-hidden="true" />
            )}
          </button>
        )}
        <button
          type="button"
          className="m0lt-chrome__btn"
          aria-label="View as list"
          ref={listTriggerRef}
          onClick={() => setView("list")}
        >
          <List size={20} aria-hidden="true" />
        </button>
        <span style={{ flexGrow: 1 }} />
      </div>
      {demoLine}

      {/* Screen-reader announcement of every card change */}
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {`Card ${index + 1} of ${cards.length}: ${card.label}`}
      </p>

      {view === "list" ? (
        <div
          ref={listRef}
          tabIndex={-1}
          className="m0lt-list"
          role="dialog"
          aria-modal="true"
          aria-label="View as list"
        >
          <div className="m0lt-list__head">
            <span>ALL CARDS</span>
            <button
              type="button"
              className="m0lt-chrome__btn"
              onClick={() => {
                setView("story");
                requestFocus();
              }}
            >
              Back to story
            </button>
          </div>
          <ol className="m0lt-list__items">
            {cards.map((entry, i) => (
              <li key={`${entry.id}-${i}`}>
                <button
                  type="button"
                  className="m0lt-list__item"
                  aria-current={i === index ? "true" : undefined}
                  onClick={() => {
                    setView("story");
                    requestFocus();
                    jumpTo(i);
                  }}
                >
                  <span className="m0lt-list__num">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span>{entry.label}</span>
                </button>
              </li>
            ))}
          </ol>
        </div>
      ) : null}
    </div>
  );
}

export default StoryShell;
