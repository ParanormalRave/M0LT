/** The cards. On each one the words act out what they say. */
import { useEffect, useState, type CSSProperties } from "react";
import type { MorningReport, RunLogLine, Upgrade, Verdict } from "../types/report";
import { downloadMarkdown, downloadPdf } from "../story/download";
import { countOf, crewOf, guessChoices, hasRealTimes, nightKind, nightSentence, restartMoment, testWords, urgentAdvice } from "../story/night";
import { ageInWords, clockTime, isMajorJump, projectName, shortDate, timeAlone, workTime } from "../story/format";
import { resultBands } from "../story/verdicts";
import { FitText, Letters } from "../type/FitText";
import { CountUp } from "../type/CountUp";
import { sound } from "../sound/sound";

/** Delay for one item in a row of things arriving. */
const after = (seconds: number) => ({ animationDelay: `${seconds}s` }) as CSSProperties;

/** Plays a card's sounds once, when it arrives. */
function useArrivalSound(play: () => void) {
  // The card is rebuilt each time it is shown, so this runs once per visit.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(play, []);
}

function OutsideLink({ href, children, delay }: { href: string; children: string; delay: number }) {
  return <a className="button arrive-pop" style={after(delay)} href={href} target="_blank" rel="noreferrer" onClick={() => sound.press()}>{children}</a>;
}

/** The old version gets crossed out, then the new one lands. */
function VersionChange({ upgrade, delay }: { upgrade: Upgrade; delay: number }) {
  return (
    <p className="versions">
      <s className="arrive-slide" style={{ ...after(delay), "--strike": `${delay + 0.45}s` } as CSSProperties}>{upgrade.from}</s>
      <span className="visually-hidden"> to </span>
      <b className="arrive-slam" style={after(delay + 0.75)}>{upgrade.to}</b>
    </p>
  );
}

/** A short list of facts that arrive one by one. */
function Facts({ facts, delay }: { facts: [string, string | false | null | undefined][]; delay: number }) {
  return (
    <dl>
      {facts.filter(([, value]) => value).map(([name, value], index) => (
        <div key={name} className="arrive-slide" style={after(delay + index * 0.1)}><dt>{name}</dt><dd>{value}</dd></div>
      ))}
    </dl>
  );
}

interface CardProps {
  report: MorningReport;
  calm: boolean;
}

export function SleptCard({ report, calm }: CardProps) {
  const { amount, unit } = timeAlone(report.hoursUnattended, report.startedAt, report.finishedAt);
  const ended = report.finishedAt && nightKind(report) !== "running" ? ` to ${clockTime(report.finishedAt)}` : ", still going";
  useArrivalSound(() => { sound.hit(0, 0.3); sound.hit(2, 0.55); sound.hit(5, 2.05); });
  return (
    <>
      <h1 className="hero">
        <FitText text="While you slept," maxHeight={0.14}><Letters text="While you slept," move="slam" delay={0.3} gap={0.03} /></FitText>
        <span className="line arrive-slide" style={after(0.75)}>nobody touched a thing for</span>
        <FitText text={String(amount)} maxHeight={0.36} tall={1.75} className="wide-number">
          <CountUp to={amount} delay={0.9} calm={calm} />
        </FitText>
        <FitText text={unit} maxHeight={0.15} tall={1.4} className="narrow-word"><Letters text={unit} move="rise" delay={2} /></FitText>
      </h1>
      <div className="detail">
        <p className="lead arrive-slide" style={after(2.4)}>{nightSentence(report)}</p>
        {report.cveCheck === "failed" && <p className="warning arrive-slide" style={after(2.5)}>The security check didn't work last night, so holes may be missing here.</p>}
        <ColourKey report={report} delay={2.5} />
        <p className="small arrive-slide" style={after(2.7)}>{projectName(report.project)}. {shortDate(report.startedAt)}, {clockTime(report.startedAt)}{ended}.</p>
      </div>
    </>
  );
}

/** What each colour means, with how many of each there were. Doubles as the night in numbers. */
function ColourKey({ report, delay }: { report: MorningReport; delay: number }) {
  const bands = resultBands(report);
  if (bands.length === 0) return null;
  return (
    <ul className="key" aria-label="What the colours mean">
      {bands.map(({ count, meaning, paper }, index) => (
        <li key={meaning} className="arrive-slide" style={after(delay + index * 0.08)}>
          <i style={{ background: paper }} aria-hidden="true" /><b>{count}</b> {meaning}
        </li>
      ))}
    </ul>
  );
}

interface GuessCardProps extends CardProps {
  brokeCount: number;
  guess: number | null;
  onGuess: (guess: number) => void;
}

export function GuessCard({ brokeCount, report, guess, onGuess }: GuessCardProps) {
  const tried = report.upgrades.length;
  const { fixed } = report.totals;
  const choices = guessChoices(brokeCount, tried);
  useArrivalSound(() => {
    sound.hit(0, 0.3); sound.hit(2, 0.6); sound.hit(4, 0.9);
    choices.forEach((_, index) => sound.pop(index * 3, 1.3 + index * 0.1));
  });

  /** Locks in the guess and plays the matching sound. */
  function choose(choice: number) {
    onGuess(choice);
    if (choice === brokeCount) sound.right();
    else sound.wrong();
    sound.punch(0.35);
  }

  if (guess !== null) {
    const word = brokeCount === 0 ? "None" : String(brokeCount);
    return (
      <div className="answer" aria-live="polite">
        <p className="lead arrive-slide">{guess === brokeCount ? "Spot on." : `You said ${guess}. Not quite.`}</p>
        <FitText text={word} maxHeight={0.42} tall={1.2} className="wide-number"><span className="arrive-drop" style={after(0.3)}>{word}</span></FitText>
        <FitText text="broke" maxHeight={0.16}><Letters text="broke" move="break" delay={0.7} gap={0.06} /></FitText>
        {fixed > 0 && <p className="lead arrive-slide" style={after(1.8)}>Tirion fixed {fixed === brokeCount ? (fixed === 1 ? "it" : "them all") : `${fixed} of them`} before sunrise.</p>}
      </div>
    );
  }
  return (
    <>
      <h1 className="hero">
        <FitText text={`${tried} tried.`} maxHeight={0.2} tall={1.6}><Letters text={`${tried} tried.`} move="slam" delay={0.3} /></FitText>
        <FitText text="How many" maxHeight={0.16} tall={1.6}><Letters text="How many" move="slam" delay={0.6} /></FitText>
        <FitText text="broke?" maxHeight={0.24} tall={2}><Letters text="broke?" move="slam" delay={0.9} gap={0.06} /></FitText>
      </h1>
      <div className="detail choices">
        {choices.map((choice, index) => (
          <button key={choice} type="button" className="arrive-spin" style={after(1.3 + index * 0.1)} onClick={() => choose(choice)}>{choice}</button>
        ))}
      </div>
    </>
  );
}

export function UrgentCard({ upgrade }: { upgrade: Upgrade }) {
  const { cve } = upgrade;
  useArrivalSound(() => { sound.hit(0, 0.3); sound.punch(0.95); sound.alarm(1.2); });
  return (
    <>
      <h1 className="hero">
        <span className="holed" style={{ "--letters": upgrade.name.length } as CSSProperties}>
          <FitText text={upgrade.name} maxHeight={0.34} tall={1.9}><Letters text={upgrade.name} move="slam" delay={0.3} /></FitText>
          <svg className="hole" viewBox="-60 -60 120 120" aria-hidden="true">
            <path className="hole-edge" d="M-3-19L4-58 5-18 14-14 41-38 19-7 20 1 57 13 18 9 13 15 30 47 7 19-1 21-12 57-8 18-15 13-49 29-19 6-20-2-56-15-18-9-13-15-27-44-8-18z" />
            <circle r="13" />
          </svg>
        </span>
        <span className="line line-big arrive-slam" style={after(1.2)}>has a security hole</span>
      </h1>
      <div className="detail">
        {upgrade.from !== upgrade.to && <VersionChange upgrade={upgrade} delay={1.6} />}
        <p className="lead arrive-slide" style={after(2.5)}>
          {urgentAdvice(upgrade)}
        </p>
        <Facts delay={2.6} facts={[["Severity", cve?.severity.toLowerCase()], ["Fixed since", cve?.fixedIn], ["Tests", testWords(upgrade)]]} />
        {cve && <OutsideLink delay={3} href={`https://osv.dev/vulnerability/${encodeURIComponent(cve.id)}`}>{`Read about ${cve.id}`}</OutsideLink>}
      </div>
    </>
  );
}

export function FixedCard({ upgrade }: { upgrade: Upgrade }) {
  const { fix } = upgrade;
  useArrivalSound(() => { sound.hit(0, 0.3); sound.crumble(0.85); sound.snap(2.15); });
  return (
    <>
      <h1 className="hero">
        <FitText text={upgrade.name} maxHeight={0.34} tall={2.2}><Letters text={upgrade.name} move="break" delay={0.3} gap={0.04} /></FitText>
        <span className="line line-big then">
          <span className="then-first">broke.</span>
          <span className="then-second">Tirion put it back.</span>
        </span>
      </h1>
      <div className="detail">
        <VersionChange upgrade={upgrade} delay={2.5} />
        <Facts delay={3} facts={[
          ["Tests", testWords(upgrade)], ["SonarQube gate", fix?.sonarGate?.toLowerCase()], ["Tries", `${upgrade.fixAttempts} of 2`],
          ["The patch", fix && fix.linesAdded + fix.linesRemoved > 0 && `${fix.linesAdded} lines in, ${fix.linesRemoved} out`],
        ]} />
        {fix?.compareUrl && <OutsideLink delay={3.5} href={fix.compareUrl}>Review the patch</OutsideLink>}
      </div>
    </>
  );
}

const MOST_WINS_SHOWN = 8;

export function WinsCard({ upgrades }: { upgrades: Upgrade[] }) {
  const shown = upgrades.slice(0, MOST_WINS_SHOWN);
  const title = countOf(upgrades.length, "free win");
  useArrivalSound(() => {
    sound.hit(0, 0.3);
    shown.forEach((_, index) => sound.pop(index * 2, 0.8 + index * 0.13));
  });
  return (
    <>
      <h1 className="hero">
        <FitText text={title} maxHeight={0.2} tall={2}><Letters text={title} move="slam" delay={0.3} gap={0.035} /></FitText>
      </h1>
      <div className="detail">
        <ul className="wins" style={{ "--rows": shown.length } as CSSProperties}>
          {shown.map((upgrade, index) => (
            <li key={upgrade.name} className={index % 2 ? "arrive-right" : "arrive-left"} style={after(0.8 + index * 0.13)}>
              <b>{upgrade.name}</b><span>{upgrade.to}</span>
            </li>
          ))}
        </ul>
        <p className="lead arrive-slide" style={after(1 + shown.length * 0.13)}>
          {upgrades.length > shown.length && `And ${upgrades.length - shown.length} more. `}Each one passed alone in a clean sandbox. Just merge.
        </p>
      </div>
    </>
  );
}

const MOST_LOOKS_SHOWN = 3;

/** The two title lines and the sentence under them, for each kind of list. */
function listWords(tone: Verdict, count: number): [string, string, string] {
  switch (tone) {
    case "URGENT": return [`${count} more`, "urgent", "Each has a known security hole. Upgrade these first."];
    case "BREAKS": return [`${count} still`, "broken", "These fail their tests after the upgrade, and Tirion couldn't fix them safely."];
    case "REVIEW": return [`${count} ${count === 1 ? "needs" : "need"}`, "your eyes", "Tests pass, but these changed a lot. Read what changed before you merge."];
    case "FIXED": return [`${count} more`, "fixed", "They broke, and Tirion put them back. Review the patches."];
    case "SAFE": return [`${count}`, "safe", "Each one passed its tests. Just merge."];
  }
}

export function LookCard({ tone, upgrades }: { tone: Verdict; upgrades: Upgrade[] }) {
  const shown = upgrades.slice(0, MOST_LOOKS_SHOWN);
  const [title, second, sentence] = listWords(tone, upgrades.length);
  useArrivalSound(() => { sound.focus(0.3); shown.forEach((_, index) => sound.tick(index * 3, 1.5 + index * 0.18)); });
  return (
    <>
      <h1 className="hero into-focus">
        <FitText text={title} maxHeight={0.22} tall={1.5} />
        <FitText text={second} maxHeight={0.22} tall={1.5} />
      </h1>
      <ul className="detail looks">
        <li className="look-sentence arrive-slide" style={after(1.2)}>{sentence}</li>
        {shown.map((upgrade, index) => (
          <li key={upgrade.name} className="arrive-slide" style={after(1.5 + index * 0.18)}>
            <p className="look-name"><b>{upgrade.name}</b> {upgrade.from} to {upgrade.to}</p>
            <p>{upgrade.reason ?? testWords(upgrade) ?? (upgrade.verdict === "BREAKS" ? "It breaks after the upgrade." : "Worth a look before you merge.")}{tone === "REVIEW" && isMajorJump(upgrade.from, upgrade.to) && " It's a big version jump."}</p>
            {upgrade.changelog && <a href={upgrade.changelog} target="_blank" rel="noreferrer">What changed<span className="visually-hidden"> in {upgrade.name}</span></a>}
          </li>
        ))}
        {upgrades.length > shown.length && <li className="arrive-slide" style={after(2.1)}>And {upgrades.length - shown.length} more like these.</li>}
      </ul>
    </>
  );
}

/** Explains the restart using the run log, or just counts them if the log says nothing. */
function restartWords(report: MorningReport, log: RunLogLine[]): string {
  if (report.restartsSurvived === 0) {
    const kind = nightKind(report);
    if (kind === "running") return "No restarts so far.";
    return kind === "stopped" ? "The shift ended before the work did." : "One clean shift, start to finish.";
  }
  const moment = restartMoment(log);
  const resumed = moment.find((line) => /resum|restart/i.test(line.event));
  const skipped = moment.some((line) => /skip/i.test(line.event));
  const opening = `The plug was pulled ${report.restartsSurvived === 1 ? "once" : `${report.restartsSurvived} times`}.`;
  return resumed ? `${opening} By ${clockTime(resumed.at)} they were back${skipped ? ", and nothing was done twice" : ""}.` : opening;
}

/** Widest letters for the most work, narrowest for the least. */
function stretchFor(amount: number, all: number[]): number {
  const low = Math.log(Math.max(1, Math.min(...all)));
  const high = Math.log(Math.max(1, ...all));
  return high === low ? 100 : 78 + (44 * (Math.log(Math.max(1, amount)) - low)) / (high - low);
}

export function ShiftCard({ report, log }: { report: MorningReport; log: RunLogLine[] }) {
  const crew = crewOf(report);
  const timed = hasRealTimes(crew);
  const work = crew.map((agent) => (timed ? agent.ms : agent.steps));
  useArrivalSound(() => { sound.hit(0, 0.3); work.forEach((_, index) => sound.hit(index * 2, 0.8 + index * 0.16)); });
  return (
    <>
      <h1 className="hero"><span className="line line-big arrive-slide" style={after(0.25)}>The wider the name, the {timed ? "longer they worked" : "more they did"}</span></h1>
      <ol className="detail crew">
        {crew.map((agent, index) => (
          <li key={agent.name} className="arrive-slide" style={after(0.6 + index * 0.16)}>
            <p className="crew-name">
              <b style={{ "--stretch": `${stretchFor(work[index], work)}%`, animationDelay: `${0.8 + index * 0.16}s` } as CSSProperties}>{agent.name}</b>
              <span>{timed ? workTime(agent.ms) : countOf(agent.steps, "step")}</span>
            </p>
            <p className="small">{agent.role}</p>
          </li>
        ))}
        <li className="lead arrive-slide" style={after(1.7)}>{restartWords(report, log)}</li>
      </ol>
    </>
  );
}

interface ShareCardProps {
  report: MorningReport;
  onMakePicture: () => void;
}

/** One short, honest line for a package that needs attention. */
function needsYouLine(u: Upgrade): string {
  const change = `${u.name} ${u.from} \u2192 ${u.to}`;
  if (u.verdict === "URGENT") {
    const advisory = u.cve ? `${u.cve.id} (${u.cve.severity})` : (u.reason?.split(",")[0] ?? "known vulnerability");
    return `${change}: ${advisory}, upgrade it`;
  }
  if (u.verdict === "BREAKS") {
    const tries = u.fixAttempts > 0 ? `, Tirion tried ${u.fixAttempts}\u00d7` : "";
    return `${change}: tests fail${tries}`;
  }
  return `${change}: ${u.reason ?? "needs a look"}`;
}

export function ShareCard({ report, onMakePicture }: ShareCardProps) {
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);

  /** The PDF maker loads on first use, so this can take a moment. */
  async function savePdf() {
    setSaving(true);
    try { await downloadPdf(report); } finally { setSaving(false); }
  }
  const bands = resultBands(report);
  useArrivalSound(() => { bands.forEach((_, index) => sound.hit(index * 3, 0.45 + index * 0.16)); window.setTimeout(() => sound.finale(), 600 + bands.length * 160); });

  /** Opens the phone's share sheet, or copies the link where there isn't one. */
  async function shareLink() {
    sound.press();
    const link = window.location.href;
    try {
      if (navigator.share) return await navigator.share({ title: "My M0LT night shift", url: link });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return; // closed by the reader
    }
    await navigator.clipboard.writeText(link).then(() => setCopied(true), () => undefined);
  }

  return (
    <>
      <div className="poster">
        {bands.length > 0 ? <h1 className="line line-big arrive-slide" style={after(0.25)}>Last night, in one look</h1> : (
          <h1 className="hero">
            <FitText text="Nothing" maxHeight={0.22} tall={2}><Letters text="Nothing" move="slam" delay={0.3} /></FitText>
            <FitText text="to shed." maxHeight={0.22} tall={2}><Letters text="to shed." move="slam" delay={0.6} /></FitText>
            <span className="line arrive-slide" style={after(1)}>Everything is already up to date.</span>
          </h1>
        )}
        <ul className="bands">
          {bands.map(({ count, word, paper, ink }, index) => (
            <li key={word} className="arrive-band" style={{ ...after(0.45 + index * 0.16), background: paper, color: ink, flexGrow: 1 + Math.sqrt(count) }}>
              <b>{count}</b> {word}
            </li>
          ))}
        </ul>
      </div>
      <div className="detail">
        {report.oldest && <p className="lead arrive-slide" style={after(1.3)}>Oldest one out there: {report.oldest.name}, {ageInWords(report.oldest.ageDays)} old.</p>}
        <p className="lead arrive-slide" style={after(1.35)}>
          {report.hoursUnattended}h unattended · survived {report.restartsSurvived} restart{report.restartsSurvived === 1 ? "" : "s"}
        </p>
        {report.upgrades
          .filter((u) => u.verdict === "URGENT" || u.verdict === "BREAKS" || u.verdict === "REVIEW")
          .slice(0, 3)
          .map((u, index) => (
            <p key={u.name} className="lead arrive-slide" style={after(1.4 + index * 0.1)}>{needsYouLine(u)}</p>
          ))}
        <div className="actions">
          <button type="button" className="button arrive-pop" style={after(1.5)} onClick={() => { sound.press(); onMakePicture(); }}>Make a picture</button>
          <button type="button" className="button button-quiet arrive-pop" style={after(1.6)} onClick={shareLink}>{copied ? "Link copied" : "Share the link"}</button>
        </div>
        <div className="download arrive-slide" style={after(1.8)}>
          <p><b>The full report</b> Every upgrade, with tests, fixes and links.</p>
          <div className="actions">
            <button type="button" className="button" onClick={() => { sound.press(); void savePdf(); }} disabled={saving}>{saving ? "Making the PDF\u2026" : "Download PDF"}</button>
            <button type="button" className="button button-quiet" onClick={() => { sound.press(); downloadMarkdown(report); }}>Download Markdown</button>
          </div>
        </div>
      </div>
    </>
  );
}
