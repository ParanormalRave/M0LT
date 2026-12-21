/** Plays the opening, loads the night and runs the deck of cards. */
import { useCallback, useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode } from "react";
import { loadNight, readRunId, readSampleName, type LoadResult } from "./api/report";
import { sampleNights, type SampleName } from "./mocks/sampleNights";
import { buildCards, type Card } from "./story/night";
import { coloursOfCard } from "./story/verdicts";
import { Opening } from "./opening/Opening";
import { sound } from "./sound/sound";
import { FixedCard, GuessCard, LookCard, ShareCard, ShiftCard, SleptCard, UrgentCard, WinsCard } from "./components/cards";
import { makeSharePicture } from "./components/sharePicture";
import { useFitCard } from "./type/useFitCard";
import logoUrl from "./assets/m0lt-logo.svg";

const SECONDS_PER_CARD = 10;
const HOLD_TO_PAUSE_MS = 280;
const WIPE_MS = 700;

const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Passes a card's two colours to the styles. */
function coloursOf(card: Card | { kind: "message" }): CSSProperties {
  const { paper, ink } = coloursOfCard(card);
  return { "--paper": paper, "--ink": ink } as CSSProperties;
}

export default function App() {
  const [sample, setSample] = useState<SampleName | null>(() => readSampleName(window.location.search));
  const [result, setResult] = useState<LoadResult | null>(null);
  const [opened, setOpened] = useState(false);

  const load = useCallback(() => {
    setResult(null);
    void loadNight(readRunId(window.location.pathname), sample).then(setResult);
  }, [sample]);
  useEffect(load, [load]);

  // Go quiet when the page is hidden.
  useEffect(() => {
    const onHide = () => sound.setActive(!document.hidden);
    document.addEventListener("visibilitychange", onHide);
    return () => document.removeEventListener("visibilitychange", onHide);
  }, []);

  const finishOpening = useCallback(() => setOpened(true), []);

  if (!opened) {
    return <Opening calm={calm} report={result?.kind === "ready" ? result.report : null} loaded={result !== null} onDone={finishOpening} />;
  }
  if (!result) return <main className="deck" style={coloursOf({ kind: "message" })} aria-busy="true" />;
  if (result.kind !== "ready") return <Message kind={result.kind} onRetry={load} />;
  return <Deck key={result.sample ?? result.report.runId} night={result} onPickSample={setSample} />;
}

interface CardFrameProps {
  card: Card;
  className?: string;
  hidden?: boolean;
  /** Changes when the words on the card change, so it can be fitted again. */
  version?: unknown;
  children: ReactNode;
}

/** One full-screen card that sizes its own words to the screen. */
function CardFrame({ card, className = "", hidden = false, version, children }: CardFrameProps) {
  const frame = useFitCard(version);
  const tone = card.kind === "look" ? ` tone-${card.tone.toLowerCase()}` : "";
  return <section ref={frame} className={`card card-${card.kind}${tone} ${className}`} style={coloursOf(card)} aria-hidden={hidden}>{children}</section>;
}

/** Shown when there is no night to show. It never falls back to made-up data. */
function Message({ kind, onRetry }: { kind: "not-found" | "unreachable"; onRetry: () => void }) {
  const missing = kind === "not-found";
  return (
    <main className="deck" style={coloursOf({ kind: "message" })}>
      <section className="card card-message">
        <h1 className="line line-big">{missing ? "We can't find that night" : "The report didn't load"}</h1>
        <p className="lead">{missing ? "The link may be old or mistyped. The latest night is still here." : "The M0LT server isn't answering. Check it's running, then try again."}</p>
        {missing ? <a className="button" href="/">See the latest night</a> : <button type="button" className="button" onClick={onRetry}>Try again</button>}
      </section>
    </main>
  );
}

interface DeckProps {
  night: Extract<LoadResult, { kind: "ready" }>;
  onPickSample: (name: SampleName) => void;
}

function Deck({ night, onPickSample }: DeckProps) {
  const { report, log, sample } = night;
  const [cards] = useState<Card[]>(() => buildCards(report));
  const [position, setPosition] = useState(0);
  const [leaving, setLeaving] = useState<number | null>(null);
  const [paused, setPaused] = useState(calm);
  const [holding, setHolding] = useState(false);
  const [muted, setMuted] = useState(sound.muted);
  const [guess, setGuess] = useState<number | null>(null);
  const [picture, setPicture] = useState<string | null>(null);
  const pressedAt = useRef(0);

  const card = cards[position];
  const isLast = position === cards.length - 1;
  const waitsForReader = isLast || (card.kind === "guess" && guess === null);
  const running = !paused && !holding && !waitsForReader;

  useEffect(() => sound.startBeat(), []);

  /** Moves to another card. The old one stays underneath until the new one has covered it. */
  const go = useCallback((step: number) => {
    const next = Math.max(0, Math.min(cards.length - 1, position + step));
    if (next === position) return;
    sound.wipe();
    setLeaving(position);
    setPosition(next);
  }, [cards.length, position]);

  useEffect(() => {
    if (leaving === null) return;
    const timer = window.setTimeout(() => setLeaving(null), WIPE_MS);
    return () => window.clearTimeout(timer);
  }, [leaving, position]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLSelectElement || picture) return;
      if (event.key === "ArrowRight") go(1);
      if (event.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, picture]);

  /** A quick tap changes the card. A long press only pauses it. */
  const tapHandlers = (step: number) => ({
    onPointerDown: () => { pressedAt.current = performance.now(); setHolding(true); },
    onPointerUp: () => setHolding(false),
    onPointerLeave: () => setHolding(false),
    onPointerCancel: () => setHolding(false),
    onClick: (event: MouseEvent) => {
      const heldFor = event.detail === 0 ? 0 : performance.now() - pressedAt.current;
      if (heldFor < HOLD_TO_PAUSE_MS) go(step);
    },
  });

  /** Turns the sound on or off. Turning it on also counts as the tap browsers ask for. */
  function toggleSound() {
    sound.setMuted(!muted);
    setMuted(!muted);
    sound.start();
    sound.startBeat();
  }

  /** Picks the right card to draw. */
  function renderCard(item: Card) {
    switch (item.kind) {
      case "slept": return <SleptCard report={report} calm={calm} />;
      case "guess": return <GuessCard report={report} calm={calm} brokeCount={item.brokeCount} guess={guess} onGuess={setGuess} />;
      case "urgent": return <UrgentCard upgrade={item.upgrade} />;
      case "fixed": return <FixedCard upgrade={item.upgrade} />;
      case "wins": return <WinsCard upgrades={item.upgrades} />;
      case "look": return <LookCard tone={item.tone} upgrades={item.upgrades} />;
      case "shift": return <ShiftCard report={report} log={log} />;
      case "share": return <ShareCard report={report} onMakePicture={() => void makeSharePicture(report).then(setPicture)} />;
    }
  }

  const visible = leaving === null ? [position] : [leaving, position];
  const direction = leaving !== null && leaving > position ? "wipe-back" : "wipe-on";

  return (
    <main className={`deck ${sample ? "has-sample" : ""}`} style={coloursOf(card)}>
      {visible.map((index) => (
        <CardFrame
          key={index}
          card={cards[index]}
          className={index === position ? (leaving === null ? "" : direction) : "under"}
          hidden={index !== position}
          version={guess}
        >
          {renderCard(cards[index])}
        </CardFrame>
      ))}
      <button type="button" className="tap tap-back" aria-label="Previous card" disabled={position === 0} {...tapHandlers(-1)} />
      <button type="button" className="tap tap-next" aria-label="Next card" disabled={isLast} {...tapHandlers(1)} />

      <header>
        <img src={logoUrl} alt="M0LT" width="42" height="42" />
        <ol className="scales" aria-label={`Card ${position + 1} of ${cards.length}`}>
          {cards.map((_, index) => (
            <li key={index} className={index < position ? "done" : ""}>
              {index === position && (
                <i key={position} style={{ animationDuration: `${SECONDS_PER_CARD}s`, animationPlayState: running ? "running" : "paused" }} onAnimationEnd={() => go(1)} />
              )}
            </li>
          ))}
        </ol>
        <button type="button" className="icon" aria-label={muted ? "Turn sound on" : "Turn sound off"} onClick={toggleSound}>
          <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" aria-hidden="true">
            <path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z" fill="currentColor" strokeLinejoin="round" />
            {muted ? <path d="M16 9.5l5 5m0-5l-5 5" /> : <path d="M15.5 9.2a4 4 0 010 5.6M18.3 6.5a8 8 0 010 11" />}
          </svg>
        </button>
        <button type="button" className="icon" aria-label={paused ? "Play" : "Pause"} onClick={() => setPaused(!paused)}>
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            {paused ? <path d="M7 4l13 8-13 8z" fill="currentColor" /> : <path d="M6 4h4v16H6zM14 4h4v16h-4z" fill="currentColor" />}
          </svg>
        </button>
      </header>

      {sample && (
        <label className="sample">Made-up night:
          <select value={sample} onChange={(event) => onPickSample(event.target.value as SampleName)}>
            {Object.entries(sampleNights).map(([name, { label }]) => <option key={name} value={name}>{label}</option>)}
          </select>
        </label>
      )}

      {picture && (
        <div className="picture" role="dialog" aria-modal="true" aria-label="Your picture">
          <img src={picture} alt="Poster of last night's results" />
          <p>Press and hold the picture to save it, or download it.</p>
          <div className="actions">
            <a className="button" href={picture} download={`m0lt-${report.runId}.png`}>Download</a>
            <button type="button" className="button button-quiet" autoFocus onClick={() => setPicture(null)}>Close</button>
          </div>
        </div>
      )}
    </main>
  );
}
