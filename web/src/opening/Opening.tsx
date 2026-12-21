/**
 * The way in. A tap starts the sound and the logo animation, then the night appears as a
 * GitHub-style grid of every step the crew finished, then a greeting by name.
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { createLogoAnimation, logoMoments } from "./logoAnimation";
import { sound } from "../sound/sound";
import { clockTime, ownerName, projectName, shortDate } from "../story/format";
import { nightKind, shiftWords } from "../story/night";
import { buildNightGrid, type NightGrid } from "../story/nightGrid";
import { CountUp } from "../type/CountUp";
import type { MorningReport } from "../types/report";
import logoUrl from "../assets/m0lt-logo.svg";

interface OpeningProps {
  calm: boolean;
  /** The night, once it has loaded. */
  report: MorningReport | null;
  /** True when loading has finished, whether or not it worked. */
  loaded: boolean;
  onDone: () => void;
}

type Stage = "waiting" | "logo" | "grid" | "morning";

/** GitHub's dark background, so the grid feels at home. */
const BACKGROUND = "#0D1117";
const GRID_STARTS = logoMoments.done + 0.4;
const GRID_SECONDS = 2.4;
const MORNING_STARTS = GRID_STARTS + GRID_SECONDS + 1.3;
const DONE = MORNING_STARTS + 2.3;

/** How many ordinary letters wide a name is. Capitals, and above all M and W, take more room. */
function lettersWide(name: string): number {
  return [...name].reduce((width, letter) => width + (/[MWmw]/.test(letter) ? 1.5 : /[A-Z]/.test(letter) ? 1.25 : 1), 0);
}

export function Opening({ calm, report, loaded, onDone }: OpeningProps) {
  const [stage, setStage] = useState<Stage>("waiting");
  const [finished, setFinished] = useState(false);
  /** True once the reader has tapped. The timeline runs once from then, whatever the stage. */
  const [started, setStarted] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const latestReport = useRef(report);
  latestReport.current = report;

  const owner = report && ownerName(report.project);
  const shift = report ? shiftWords(report) : "Your night shift";

  useEffect(() => {
    if (finished && loaded) onDone();
  }, [finished, loaded, onDone]);

  /** Runs the whole opening once the reader has tapped. */
  useEffect(() => {
    if (!started || calm || !canvas.current) return;
    const logo = createLogoAnimation(canvas.current, BACKGROUND);
    const onResize = () => logo.resize();
    window.addEventListener("resize", onResize);
    const timers = [
      [0, () => sound.slither()],
      [logoMoments.stuck, () => sound.strain()],
      [logoMoments.burst, () => sound.burst()],
      [logoMoments.swellEnd, () => sound.land()],
      // Without a report there is no night to draw, so it goes straight to the greeting
      [GRID_STARTS, () => setStage(latestReport.current ? "grid" : "morning")],
      [MORNING_STARTS, () => { setStage("morning"); [0, 4, 7].forEach((step, index) => sound.pop(step, index * 0.09)); }],
      [DONE, () => setFinished(true)],
    ].map(([seconds, run]) => window.setTimeout(run as () => void, (seconds as number) * 1000));

    let request = 0;
    const began = performance.now();
    const frame = (now: number) => {
      const seconds = Math.max(0, (now - began) / 1000);
      logo.draw(Math.min(seconds, logoMoments.done));
      if (seconds < logoMoments.done + 0.1) request = requestAnimationFrame(frame);
    };
    request = requestAnimationFrame(frame);
    return () => {
      timers.forEach((timer) => window.clearTimeout(timer));
      cancelAnimationFrame(request);
      window.removeEventListener("resize", onResize);
    };
  }, [started, calm]);

  /** Sound can only start from a tap, so this is where it begins. */
  function wake(quietly: boolean) {
    sound.setMuted(quietly);
    sound.start();
    if (!calm) {
      setStage("logo");
      setStarted(true);
      return;
    }
    setStage("morning");
    window.setTimeout(() => setFinished(true), 1800);
  }

  return (
    <main className={`opening stage-${stage}`} style={{ "--name-letters": lettersWide(owner ?? "") + 1 } as CSSProperties}>
      {stage === "waiting" && (
        <div className="gate">
          <h1>
            {owner && <span className="owner">{owner},</span>}
            <span className="shift">{owner ? shift.replace("Your", "your") : shift}</span>
          </h1>
          <p className="gate-note">{report ? "Your Morning Report is ready." : loaded ? "" : "Fetching last night\u2026"}</p>
          <button type="button" className="button gate-button" onClick={() => wake(false)}>Wake it up</button>
          <button type="button" className="plain" onClick={() => wake(true)}>Open without sound</button>
        </div>
      )}

      {stage === "logo" && <canvas ref={canvas} className="opening-canvas" role="img" aria-label="The M0LT snake sheds its old skin and becomes the logo" />}

      {stage === "grid" && report && <NightSteps report={report} grid={buildNightGrid(report)} />}

      {stage === "morning" && (
        <div className="greeting">
          <img src={logoUrl} alt="M0LT" />
          <p className="morning">
            <span>Good morning{owner ? ", " : "."}</span>
            {owner && <span className="morning-name">{owner}.</span>}
          </p>
          <p className="morning-detail">
            {report ? `${projectName(report.project)}, ${shortDate(report.startedAt)}` : loaded ? "" : "Fetching last night\u2026"}
          </p>
        </div>
      )}

      {stage !== "waiting" && <button type="button" className="plain skip" disabled={!loaded} onClick={onDone}>Skip</button>}
    </main>
  );
}

/** The night as a grid of squares, filled one column at a time. */
function NightSteps({ report, grid }: { report: MorningReport; grid: NightGrid }) {
  const columnSeconds = GRID_SECONDS / grid.columns.length;
  const running = nightKind(report) === "running";
  return (
    <div className="night-steps" style={{ "--columns": grid.columns.length } as CSSProperties}>
      <p className="steps-title">Last night, step by step</p>
      <div className="steps-grid" role="img" aria-label={`${grid.steps} steps finished${report.restartsSurvived ? `, with ${report.restartsSurvived} power cut` : ""}`}>
        {grid.columns.map((column, columnIndex) => (
          <div key={columnIndex} className={`steps-column ${columnIndex === grid.cutColumn ? "is-cut" : ""}`}>
            {column.map((square, row) => (
              <i key={row} className={`sq sq-${square}`} style={{ animationDelay: `${columnIndex * columnSeconds + row * 0.02}s` }} />
            ))}
            {columnIndex === grid.cutColumn && <span className="cut-label" style={{ animationDelay: `${columnIndex * columnSeconds}s` }}>power cut</span>}
          </div>
        ))}
      </div>
      <p className="steps-times">
        <span>{clockTime(report.startedAt)}</span>
        <span>{report.finishedAt && !running ? clockTime(report.finishedAt) : "now"}</span>
      </p>
      {grid.steps > 0 && (
        <p className="steps-count">
          <b><CountUp to={grid.steps} delay={0.2} seconds={GRID_SECONDS} calm={false} /></b>
          <span>steps {running ? "so far" : "while you slept"}</span>
        </p>
      )}
    </div>
  );
}
