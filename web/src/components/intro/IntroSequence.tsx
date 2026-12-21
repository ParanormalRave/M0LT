import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react";
import type { MorningReport } from "../../types/report";
import { formatWeekdayDate } from "../../story/format";
import { MoltIntro } from "../../brand/MoltIntro";
import { MoltMark } from "../../brand/MoltMark";

/**
 * v2 intro sequence (frames 00-05): sound gate → "You went to sleep" →
 * "Your agents didn't." → clock count-up → M reveal (our MoltIntro on
 * lavender, plus a CSS confetti burst) → greeting. Runs once after the
 * report loads, before the story shell. Tap right/left navigates, Skip
 * (bottom-right, steps 1-5) ends the intro, and the jagged wipe from
 * Build A plays between steps. Reduced motion: final state per card,
 * no auto-advance, no glitch/count-up/confetti/wipe/blink.
 * `hold` pins the current step (dev bench screenshots).
 */

const STEP_NAMES = [
  "Sound choice",
  "You went to sleep",
  "Your agents didn't",
  "Clock",
  "Logo reveal",
  "Good morning",
] as const;

const STEP_MS: Partial<Record<number, number>> = {
  1: 2400,
  2: 2400,
  3: 2500,
  5: 3000,
};

const STEP_BG = [
  "var(--v2-night)",
  "var(--v2-night)",
  "var(--v2-night)",
  "var(--v2-night)",
  "var(--v2-lavender-white)",
  "var(--v2-lavender-white)",
] as const;

const STEP_INK = [
  "#FFFFFF",
  "#FFFFFF",
  "#FFFFFF",
  "#FFFFFF",
  "var(--v2-ink)",
  "var(--v2-ink)",
] as const;

const WIPE_MS = 340;
const CONFETTI_COLOURS = [
  "#56FC97",
  "#F8D361",
  "#F680BF",
  "#C1E3FD",
  "#F38340",
  "#D8CEFD",
  "#291C73",
] as const;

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

/** Per-letter build (spring overshoot); optional glitch on the last letters. */
function Letters({
  text,
  delayBaseMs = 0,
  glitchTail = false,
}: {
  text: string;
  delayBaseMs?: number;
  glitchTail?: boolean;
}) {
  const words = text.split(" ");
  const totalLetters = [...text].filter((c) => c !== " ").length;
  let index = -1;
  return (
    <span className="m0lt-intro-letters">
      {words.map((word, wi) => (
        <Fragment key={wi}>
          {wi > 0 ? " " : null}
          <span style={{ display: "inline-block", whiteSpace: "nowrap" }}>
            {[...word].map((ch, ci) => {
              index += 1;
              const delay = delayBaseMs + index * 45;
              const glitch = glitchTail && index >= totalLetters - 3;
              return (
                <span
                  key={ci}
                  className={glitch ? "m0lt-intro-glitch" : undefined}
                  style={
                    glitch
                      ? { animationDelay: `${delay}ms, ${delay + 950}ms` }
                      : { animationDelay: `${delay}ms` }
                  }
                >
                  {ch}
                </span>
              );
            })}
          </span>
        </Fragment>
      ))}
    </span>
  );
}

/** Whole words rising in with blur-to-sharp stagger. */
function RiseWords({ text, baseDelayMs = 0 }: { text: string; baseDelayMs?: number }) {
  return (
    <>
      {text.split(" ").map((word, i) => (
        <Fragment key={i}>
          {i > 0 ? " " : null}
          <span
            className="m0lt-intro-word"
            style={{ animationDelay: `${baseDelayMs + i * 110}ms` }}
          >
            {word}
          </span>
        </Fragment>
      ))}
    </>
  );
}

/** Subtle overlapping-scale pattern (CSS/SVG drift — no 3D snake). */
function ScalePattern({ id }: { id: string }) {
  return (
    <svg className="m0lt-intro-scales" aria-hidden="true" focusable="false">
      <defs>
        <pattern id={id} width="56" height="30" patternUnits="userSpaceOnUse">
          <circle
            cx="28"
            cy="30"
            r="27"
            fill="none"
            stroke="rgba(135,255,189,0.10)"
            strokeWidth="1.5"
          />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

const DISPLAY = {
  fontFamily: "var(--font-display)",
  fontWeight: 880,
} as const;

export interface IntroSequenceProps {
  report: MorningReport;
  /** Gate choice: true = sound on ("Wake it up"), false = "Open without sound". */
  onSoundChoice: (sound: boolean) => void;
  /** Intro finished (or skipped) — show the story. */
  onDone: () => void;
  /** Viewer name for gate/greeting. Not in the contract yet — hidden when absent. */
  viewerName?: string;
  /** Step shown on mount, 0-5 (bench). Default 0 (gate). */
  initialStep?: number;
  /** Pin the step: no auto-advance, no wipe (bench screenshots). */
  hold?: boolean;
}

export function IntroSequence({
  report,
  onSoundChoice,
  onDone,
  viewerName,
  initialStep = 0,
  hold = false,
}: IntroSequenceProps) {
  const reduced = usePrefersReducedMotion();
  const clampedInitial = Math.max(0, Math.min(initialStep, 5));
  const [step, setStep] = useState(clampedInitial);
  const [displayStep, setDisplayStep] = useState(clampedInitial);
  const [wipePhase, setWipePhase] = useState<"idle" | "in" | "out">("idle");
  const patternId = `m0lt-scales-${useId().replace(/[^a-zA-Z0-9_-]/g, "")}`;
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  const targetMinutes = Math.max(0, Math.round(report.hoursUnattended * 60));
  const [clockMinutes, setClockMinutes] = useState(0);

  const shards = useMemo(
    () =>
      Array.from({ length: 40 }, (_, i) => ({
        id: i,
        left: 24 + Math.random() * 52,
        top: 24 + Math.random() * 12,
        size: 10 + Math.random() * 9,
        colour: CONFETTI_COLOURS[i % CONFETTI_COLOURS.length],
        dx: Math.round((Math.random() * 2 - 1) * 170),
        delay: Math.round(Math.random() * 250),
        dur: 1250 + Math.round(Math.random() * 400),
      })),
    [],
  );

  const go = useCallback((next: number) => {
    setStep(Math.max(0, Math.min(5, next)));
  }, []);

  const finishReveal = useCallback(() => {
    if (!hold) go(5);
  }, [hold, go]);

  /* Jagged wipe between steps (skipped under reduced motion / bench hold). */
  const firstStepRef = useRef(true);
  useEffect(() => {
    if (firstStepRef.current) {
      firstStepRef.current = false;
      return;
    }
    if (reduced || hold) {
      setDisplayStep(step);
      return;
    }
    setWipePhase("in");
    const mid = window.setTimeout(() => {
      setDisplayStep(step);
      setWipePhase("out");
    }, WIPE_MS);
    const end = window.setTimeout(() => setWipePhase("idle"), WIPE_MS * 2);
    return () => {
      window.clearTimeout(mid);
      window.clearTimeout(end);
    };
  }, [step, reduced, hold]);

  /* Auto-advance (gate waits for a choice; reveal advances onFinished). */
  useEffect(() => {
    if (hold || reduced || step === 0 || step === 4) return;
    const ms = STEP_MS[step];
    if (ms === undefined) return;
    const t = window.setTimeout(() => {
      if (step >= 5) onDoneRef.current();
      else go(step + 1);
    }, ms);
    return () => window.clearTimeout(t);
  }, [step, reduced, hold, go]);

  /* Clock count-up: 00:00 → hoursUnattended as HH:MM over 2s. */
  useEffect(() => {
    if (displayStep !== 3) return;
    if (reduced) {
      setClockMinutes(targetMinutes);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / 2000);
      const eased = 1 - Math.pow(1 - p, 3);
      setClockMinutes(Math.round(targetMinutes * eased));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [displayStep, reduced, targetMinutes]);

  const clockText = `${String(Math.floor(clockMinutes / 60)).padStart(2, "0")}:${String(clockMinutes % 60).padStart(2, "0")}`;
  const name = viewerName?.trim() ? viewerName.trim() : null;
  const weekday = formatWeekdayDate(report.finishedAt);

  const content: ReactNode = (() => {
    switch (displayStep) {
      case 0:
        return (
          <div
            style={{
              height: "100%",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              padding: "24px",
              textAlign: "center",
              position: "relative",
            }}
          >
            <ScalePattern id={patternId} />
            <div
              aria-hidden="true"
              style={{
                display: "flex",
                gap: "14px",
                marginBottom: "26px",
                position: "relative",
              }}
            >
              <span className="m0lt-intro-eye" />
              <span className="m0lt-intro-eye" style={{ animationDelay: "0.35s" }} />
            </div>
            <h1
              style={{
                margin: 0,
                ...DISPLAY,
                fontVariationSettings: '"wdth" 108',
                fontSize: "clamp(38px, 10.5vw, 64px)",
                lineHeight: 1.08,
                letterSpacing: "-0.5px",
                maxWidth: "12em",
                position: "relative",
              }}
            >
              {name ? (
                <span style={{ display: "block", color: "var(--v2-mint)" }}>
                  {name},
                </span>
              ) : null}
              <span style={{ color: "#FFFFFF" }}>
                <RiseWords text="Your night shift is done" />
              </span>
            </h1>
            <button
              type="button"
              className="m0lt-intro-pill"
              onClick={() => {
                onSoundChoice(true);
                go(1);
              }}
              style={{
                marginTop: "44px",
                minHeight: "52px",
                padding: "14px 40px",
                border: 0,
                background: "var(--v2-mint)",
                color: "#04240E",
                fontSize: "17px",
                fontWeight: 700,
                fontFamily: "inherit",
                cursor: "pointer",
                clipPath:
                  "polygon(14px 0, calc(100% - 14px) 0, 100% 50%, calc(100% - 14px) 100%, 14px 100%, 0 50%)",
                position: "relative",
              }}
            >
              Wake it up
            </button>
            <button
              type="button"
              onClick={() => {
                onSoundChoice(false);
                go(1);
              }}
              style={{
                marginTop: "20px",
                minHeight: "44px",
                padding: "0 10px",
                background: "transparent",
                border: 0,
                color: "#FFFFFF",
                fontSize: "15px",
                textDecoration: "underline",
                textUnderlineOffset: "3px",
                cursor: "pointer",
                fontFamily: "inherit",
                position: "relative",
              }}
            >
              Open without sound
            </button>
          </div>
        );
      case 1:
        return (
          <div
            style={{
              height: "100%",
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              padding: "24px",
              position: "relative",
            }}
          >
            <ScalePattern id={patternId} />
            <h1
              style={{
                margin: 0,
                ...DISPLAY,
                fontVariationSettings: '"wdth" 112',
                fontSize: "clamp(44px, 12vw, 110px)",
                lineHeight: 0.98,
                letterSpacing: "-1px",
                position: "relative",
              }}
            >
              <span style={{ display: "block", color: "#FFFFFF" }}>
                <Letters text="You went" />
              </span>
              <span style={{ display: "block", color: "var(--v2-mint-soft)" }}>
                <Letters text="to sleep" delayBaseMs={300} glitchTail />
              </span>
            </h1>
          </div>
        );
      case 2:
        return (
          <div
            style={{
              height: "100%",
              display: "flex",
              flexDirection: "column",
              justifyContent: "center",
              padding: "24px",
              position: "relative",
            }}
          >
            <ScalePattern id={patternId} />
            <h1
              style={{
                margin: 0,
                ...DISPLAY,
                fontVariationSettings: '"wdth" 112',
                fontSize: "clamp(44px, 12vw, 110px)",
                lineHeight: 0.98,
                letterSpacing: "-1px",
                position: "relative",
              }}
            >
              <span className="m0lt-intro-slide" style={{ color: "#FFFFFF" }}>
                Your agents
              </span>
              <span
                className="m0lt-intro-punch"
                style={{ color: "var(--v2-mint)", animationDelay: "480ms" }}
              >
                didn&apos;t.
              </span>
            </h1>
          </div>
        );
      case 3:
        return (
          <div
            style={{
              height: "100%",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              padding: "24px",
              position: "relative",
            }}
          >
            <ScalePattern id={patternId} />
            <div
              aria-hidden="true"
              style={{
                position: "absolute",
                left: "4%",
                top: "50%",
                transform: "translateY(-50%)",
                opacity: 0.85,
              }}
            >
              <div className="m0lt-intro-drift">
                <svg
                  width="170"
                  height="240"
                  viewBox="0 0 170 240"
                  focusable="false"
                >
                  <ellipse
                    cx="85"
                    cy="120"
                    rx="62"
                    ry="92"
                    fill="none"
                    stroke="#6B6F76"
                    strokeWidth="3"
                    strokeDasharray="10 8"
                  />
                  <ellipse
                    cx="93"
                    cy="128"
                    rx="62"
                    ry="92"
                    fill="none"
                    stroke="#6B6F76"
                    strokeWidth="3"
                    strokeDasharray="10 8"
                    opacity="0.45"
                  />
                </svg>
              </div>
            </div>
            <div
              role="img"
              aria-label={`Hours unattended: ${clockText}`}
              style={{
                position: "relative",
                ...DISPLAY,
                fontVariationSettings: '"wdth" 115',
                fontSize: "clamp(96px, 24vw, 300px)",
                lineHeight: 1,
                color: "var(--v2-clock-dim)",
                fontVariantNumeric: "tabular-nums",
                letterSpacing: "-2px",
              }}
            >
              {clockText}
            </div>
          </div>
        );
      case 4:
        return (
          <div style={{ position: "absolute", inset: 0 }}>
            {!reduced ? (
              <div
                aria-hidden="true"
                style={{
                  position: "absolute",
                  inset: 0,
                  overflow: "hidden",
                  pointerEvents: "none",
                  zIndex: 60,
                }}
              >
                {shards.map((s) => (
                  <span
                    key={s.id}
                    className="m0lt-intro-confetti"
                    style={
                      {
                        left: `${s.left}%`,
                        top: `${s.top}%`,
                        width: s.size,
                        height: s.size * 0.62,
                        background: s.colour,
                        "--m0lt-confetti-dx": `${s.dx}px`,
                        animationDelay: `${s.delay}ms`,
                        animationDuration: `${s.dur}ms`,
                      } as CSSProperties
                    }
                  />
                ))}
              </div>
            ) : null}
            <MoltIntro background="#ECE8FE" onFinished={finishReveal} />
          </div>
        );
      default:
        return (
          <div
            style={{
              height: "100%",
              display: "flex",
              flexDirection: "column",
              alignItems: "center",
              justifyContent: "center",
              gap: "22px",
              padding: "24px",
              textAlign: "center",
            }}
          >
            <MoltMark className="m0lt-intro-greet-mark" />
            <h1
              style={{
                margin: 0,
                color: "var(--v2-ink)",
                ...DISPLAY,
                fontVariationSettings: '"wdth" 108',
                fontSize: "clamp(34px, 9.5vw, 84px)",
                lineHeight: 1.02,
                letterSpacing: "-0.5px",
              }}
            >
              <RiseWords text="Good morning." />
            </h1>
            <p
              className="m0lt-intro-fade"
              style={{
                margin: 0,
                color: "var(--v2-ink)",
                opacity: 0.75,
                fontSize: "clamp(13px, 3.6vw, 16px)",
                whiteSpace: "nowrap",
                animationDelay: "550ms",
              }}
            >
              {report.project}
              {weekday ? `, ${weekday}` : ""}
            </p>
          </div>
        );
    }
  })();

  return (
    <div className="m0lt-app">
      <div
        className="m0lt-shell"
        style={{
          background: STEP_BG[displayStep],
          color: STEP_INK[displayStep],
          fontFamily: "var(--font-sans)",
        }}
        role="group"
        aria-roledescription="introduction"
        aria-label="Morning report introduction"
      >
        <div className="m0lt-stage">{content}</div>

        {wipePhase !== "idle" && !hold ? (
          <div
            aria-hidden="true"
            className={`m0lt-wipe m0lt-wipe--${wipePhase}`}
            style={{ background: STEP_BG[step], clipPath: JAGGED_EDGE }}
          />
        ) : null}

        {displayStep > 0 ? (
          <>
            <button
              type="button"
              className="m0lt-tap m0lt-tap--left"
              aria-label="Previous step"
              tabIndex={-1}
              onClick={() => go(step - 1)}
            />
            <button
              type="button"
              className="m0lt-tap m0lt-tap--right"
              aria-label={displayStep >= 5 ? "Start the story" : "Next step"}
              tabIndex={-1}
              onClick={() => {
                if (step >= 5) onDone();
                else go(step + 1);
              }}
            />
            <button
              type="button"
              className="m0lt-intro-skip"
              onClick={() => onDone()}
            >
              Skip
            </button>
          </>
        ) : null}

        <p className="sr-only" aria-live="polite" aria-atomic="true">
          {`Step ${step + 1} of 6: ${STEP_NAMES[step]}`}
        </p>
      </div>
    </div>
  );
}
