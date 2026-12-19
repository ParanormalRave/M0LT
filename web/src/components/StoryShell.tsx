import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from "react";
import { ProgressBar, type ProgressTheme } from "./ProgressBar";
import { StoryTimer, initialPauseReasons } from "../story/autoAdvance";

/**
 * StoryShell — Instagram-Stories-style navigation around the report cards
 * (docs/design/DESIGN_SPEC.md §"Reusable: <StoryShell>").
 *
 * - tap right = next card, tap left = back (real <button> tap zones,
 *   transparent, full height — no onClick on plain elements);
 * - ~5s auto-advance per card, freezing on hold-to-pause, the visible
 *   pause/play button, a hidden tab, and (permanently) reduced motion;
 * - ArrowLeft/ArrowRight navigate, Space toggles pause;
 * - "Skip to summary" jumps to the last card, "View as list" switches to a
 *   list of all cards;
 * - focus moves to the card on manual navigation and an aria-live region
 *   announces every card change (including auto-advance).
 *
 * The reference screens contain no shell chrome, so the controls float as a
 * top-right cluster (confirmed with Gerald): cards keep their exact
 * 390×844 layout underneath.
 */

const HOLD_MS = 250;

export interface StoryCardDef {
  /** Stable-ish key, e.g. "slept" (may repeat: one card per URGENT upgrade). */
  id: string;
  /** Announced name (aria-live, list view). */
  label: string;
  /** Progress-bar palette for this card's background. */
  theme: ProgressTheme;
  /** Reference card background colour (hex). */
  background: string;
  /** Reference card text colour (hex). */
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

function PauseIcon({ paused }: { paused: boolean }) {
  // Visible control required by the spec; the reference has no icon to copy.
  return paused ? (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <path d="M3 1.5v9l7-4.5z" fill="currentColor" />
    </svg>
  ) : (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
      <rect x="2.5" y="1.5" width="2.6" height="9" fill="currentColor" />
      <rect x="6.9" y="1.5" width="2.6" height="9" fill="currentColor" />
    </svg>
  );
}

export function StoryShell({
  cards,
  durationMs = 5000,
  initialIndex = 0,
}: StoryShellProps) {
  const clampedInitial = Math.max(
    0,
    Math.min(initialIndex, Math.max(0, cards.length - 1)),
  );
  const [index, setIndex] = useState(clampedInitial);
  const [view, setView] = useState<"story" | "list">("story");
  const [userPaused, setUserPaused] = useState(false);
  const [running, setRunning] = useState(false);
  const reduced = usePrefersReducedMotion();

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
  const card = cards[Math.min(index, cards.length - 1)];

  return (
    <div
      className="m0lt-shell"
      style={{ background: card.background, color: card.foreground }}
      onKeyDown={onKeyDown}
      data-view={view}
    >
      {/* Progress bar — reference position: card padding 18px top / 24px sides */}
      <ProgressBar
        count={cards.length}
        index={index}
        theme={card.theme}
        durationMs={durationMs}
        paused={!running}
        style={{
          position: "absolute",
          top: "18px",
          left: "24px",
          right: "24px",
          zIndex: 3,
        }}
      />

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
        tabIndex={-1}
        role="group"
        aria-roledescription="card"
        aria-label={card.label}
      >
        {card.content}
      </div>

      {/* Shell chrome — floating top-right cluster (not in the references) */}
      <div className="m0lt-chrome">
        {reduced ? null : (
          <button
            type="button"
            className="m0lt-chrome__btn"
            aria-label={userPaused ? "Play" : "Pause"}
            aria-pressed={userPaused}
            onClick={toggleUserPause}
          >
            <PauseIcon paused={userPaused} />
          </button>
        )}
        <button
          type="button"
          className="m0lt-chrome__btn"
          onClick={() => {
            requestFocus();
            jumpTo(cards.length - 1);
          }}
        >
          Skip to summary
        </button>
        <button
          type="button"
          className="m0lt-chrome__btn"
          ref={listTriggerRef}
          onClick={() => setView("list")}
        >
          View as list
        </button>
      </div>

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
