import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import {
  fetchReport,
  parseMockParam,
  parseRoute,
  type MockName,
  type ReportResult,
} from "./api/report";
import { normalizeReport } from "./api/normalize";
import { StoryShell, type StoryCardDef } from "./components/StoryShell";
import { SleptCard } from "./components/cards/SleptCard";
import { UrgentCard } from "./components/cards/UrgentCard";
import { MoltLoader } from "./brand/MoltLoader";
import { IntroSequence } from "./components/intro/IntroSequence";
import mockDefaultJson from "./mocks/mock-report.json";
import mockAllSafeJson from "./mocks/mock-all-safe.json";
import mockBadNightJson from "./mocks/mock-bad-night.json";
import mockSparseJson from "./mocks/mock-sparse.json";
import type { MorningReport } from "./types/report";
import {
  CARD_LABELS,
  groupUpgrades,
  visibleCardIds,
  type CardId,
} from "./story/cards";

// Dev benches (/dev/pieces) load only on that route (see src/dev/).
const DevPiecesView = lazy(() =>
  import("./dev/PiecesView").then((m) => ({ default: m.PiecesView })),
);

/**
 * App — route → fetch → state → story.
 *
 * States: loading (card-0 style), not-found, error (with retry), then the
 * StoryShell. Phase 4: cards 1-2 are real components; later cards are still
 * placeholders. The card LIST (skipping/ordering) comes from the report via
 * visibleCardIds(). Dev benches (/dev/shell, /dev/pieces) live in src/dev/;
 * the pieces harness lazy-loads only on its route (see DevPiecesView).
 *
 * Dev-only route /dev/shell renders the shell with fixed bench cards
 * for navigation testing (removed in phase 4 together with placeholders).
 * Mock data shows a "DEMO DATA" tag OUTSIDE the card (dev only).
 */

/** Card skins (bg/fg). v1 reference values until each v2 card lands. */
const CARD_SKIN: Record<
  CardId,
  { background: string; foreground: string }
> = {
  slept: { background: "#14161A", foreground: "#F2F2F0" },
  urgent: { background: "#FF5F52", foreground: "#14161A" },
  fixed: { background: "#15803D", foreground: "#F7F7F5" },
  wins: { background: "#3DDC84", foreground: "#14161A" },
  review: { background: "#F5B54A", foreground: "#14161A" },
  shift: { background: "#14161A", foreground: "#F2F2F0" },
  share: { background: "#EDEDEB", foreground: "#14161A" },
};

const ALL_CARD_IDS: CardId[] = [
  "slept",
  "urgent",
  "fixed",
  "wins",
  "review",
  "shift",
  "share",
];

function placeholderContent(id: CardId): ReactNode {
  const skin = CARD_SKIN[id];
  return (
    <div
      style={{
        height: "100%",
        boxSizing: "border-box",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        alignItems: "center",
        gap: "10px",
        padding: "56px 24px 28px",
        textAlign: "center",
        background: skin.background,
        color: skin.foreground,
      }}
    >
      <span
        style={{
          fontFamily: "'JetBrains Mono', monospace",
          fontSize: "11px",
          letterSpacing: "1.5px",
          fontWeight: 500,
        }}
      >
        {CARD_LABELS[id].toUpperCase()}
      </span>
      <span style={{ fontSize: "13px", opacity: 0.7 }}>
        placeholder — card lands in phase 4
      </span>
    </div>
  );
}

function placeholders(ids: CardId[]): StoryCardDef[] {
  return ids.map((id) => ({
    id,
    label: CARD_LABELS[id],
    ...CARD_SKIN[id],
    content: placeholderContent(id),
  }));
}

/** Report → story cards. Slept/Urgent are real (phase 4a); the rest stay
 * placeholders until their batch lands. One Urgent card per URGENT upgrade. */
export function buildCards(report: MorningReport): StoryCardDef[] {
  const groups = groupUpgrades(report.upgrades);
  let urgentSeen = 0;
  return visibleCardIds(report).map((id) => {
    const skin = CARD_SKIN[id];
    let content: ReactNode;
    if (id === "slept") {
      content = <SleptCard report={report} />;
    } else if (id === "urgent") {
      const upgrade = groups.urgent[urgentSeen];
      urgentSeen += 1;
      content = (
        <UrgentCard
          upgrade={upgrade}
          position={urgentSeen}
          total={groups.urgent.length}
        />
      );
    } else {
      content = placeholderContent(id);
    }
    return {
      id,
      label: CARD_LABELS[id],
      background: skin.background,
      foreground: skin.foreground,
      content,
    };
  });
}

const MOCK_JSON = {
  default: mockDefaultJson,
  "all-safe": mockAllSafeJson,
  "bad-night": mockBadNightJson,
  sparse: mockSparseJson,
} as const;

/** Dev benches: normalized bundled mock report (through the adapter). */
export function benchReport(mock: MockName): MorningReport | null {
  return normalizeReport(MOCK_JSON[mock]) ?? null;
}

/** Dev benches: real cards built from a bundled mock (through the adapter). */
export function benchCards(mock: MockName): StoryCardDef[] {
  const report = benchReport(mock);
  return report ? buildCards(report) : placeholders(ALL_CARD_IDS);
}

export function ShellStage({
  cards,
  demo,
  initialIndex,
  durationMs,
  muted,
  onMutedChange,
}: {
  cards: StoryCardDef[];
  demo?: boolean;
  initialIndex?: number;
  durationMs?: number;
  muted?: boolean;
  onMutedChange?: (muted: boolean) => void;
}) {
  const search =
    typeof window !== "undefined" ? window.location.search : "";
  const showDemoLine =
    import.meta.env.DEV || new URLSearchParams(search).has("demo");
  const demoValue = parseMockParam(search) ?? "api";
  return (
    <div className="m0lt-app">
      {/* Outside the card, dev only — shown exactly when mock data is on screen */}
      {demo ? <span className="m0lt-demo-tag">DEMO DATA</span> : null}
      <StoryShell
        cards={cards}
        initialIndex={initialIndex}
        durationMs={durationMs}
        muted={muted}
        onMutedChange={onMutedChange}
        demoLine={
          showDemoLine ? (
            <label className="m0lt-demo-line">
              Made-up night:
              <select
                aria-label="Made-up night demo report"
                value={demoValue}
                onChange={(event) => {
                  const params = new URLSearchParams(
                    window.location.search,
                  );
                  if (event.target.value === "api") params.delete("mock");
                  else params.set("mock", event.target.value);
                  window.location.search = params.toString();
                }}
              >
                <option value="api">The team's example report</option>
                <option value="default">Default night</option>
                <option value="all-safe">All safe</option>
                <option value="bad-night">Bad night</option>
                <option value="sparse">Sparse</option>
              </select>
            </label>
          ) : undefined
        }
      />
    </div>
  );
}

/**
 * Card 0 / loading state — mirrors docs/design/reference-screens/Main.html
 * (padding 40/28/32, bottom block with the status row, 40px headline,
 * subline and footer row). ONE recorded deviation: the centre slot holds
 * the brand MoltLoader (shed-loop M) instead of the reference peel ring —
 * the brand mark changed after the references were drawn (GAPS.md,
 * "Reference deviations"). The project name on the right hides while it is
 * unknown (GAPS rule: hide when data is missing).
 */
export function LoadingView({
  project,
  loaderVisible = true,
  onLoaderHidden,
}: {
  project?: string;
  loaderVisible?: boolean;
  onLoaderHidden?: () => void;
}) {
  return (
    <div className="m0lt-app">
      <div
        className="m0lt-shell"
        style={{
          background: "#14161A",
          color: "#F2F2F0",
          padding: "40px 28px 32px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <div
          style={{
            flexGrow: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          <MoltLoader visible={loaderVisible} onHidden={onLoaderHidden} />
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: "11px",
              letterSpacing: "1.5px",
            }}
          >
            <span style={{ color: "#3DDC84" }}>
              &#9679; FETCHING LAST NIGHT &middot; 91%
            </span>
            {project ? (
              <span style={{ color: "#9EA2A8" }}>{project}</span>
            ) : null}
          </div>
          <h1
            style={{
              margin: 0,
              fontSize: "40px",
              lineHeight: 1.05,
              fontWeight: 300,
              letterSpacing: "-1px",
            }}
          >
            Shedding last night&apos;s skin&hellip;
          </h1>
          <p style={{ margin: 0, fontSize: "16px", color: "#9EA2A8" }}>
            Next up: counting what you can merge before coffee.
          </p>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "center",
              marginTop: "18px",
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: "11px",
              letterSpacing: "1.5px",
            }}
          >
            <span style={{ fontWeight: 500 }}>M0LT &middot; MORNING REPORT</span>
            <span style={{ color: "#9EA2A8" }}>BY THE NIGHT SHIFT</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function StateView({
  title,
  detail,
  action,
}: {
  title: string;
  detail: string;
  action?: { label: string; onClick: () => void };
}) {
  return (
    <div className="m0lt-app">
      <div
        className="m0lt-shell"
        style={{
          background: "var(--background)",
          color: "var(--foreground)",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          alignItems: "center",
          gap: "16px",
          padding: "28px",
          textAlign: "center",
        }}
      >
        <span
          style={{
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: "11px",
            letterSpacing: "1.5px",
            fontWeight: 500,
            color: "var(--destructive)",
          }}
        >
          {title}
        </span>
        <p
          style={{
            margin: 0,
            fontSize: "14px",
            lineHeight: 1.45,
            color: "var(--muted-foreground)",
          }}
        >
          {detail}
        </p>
        {action ? (
          <button type="button" className="m0lt-retry" onClick={action.onClick}>
            {action.label}
          </button>
        ) : null}
      </div>
    </div>
  );
}

// The brand preview bench lives in brand.html (src/brand-main.tsx) — this
// file is report-only. It uses the brand MoltLoader; IntroSequence owns
// the brand MoltIntro reveal.
export default function App() {
  const isDevShell = window.location.pathname === "/dev/shell";
  const isDevPieces = window.location.pathname === "/dev/pieces";
  const { runId } = parseRoute(window.location.pathname);
  const mock = parseMockParam(window.location.search);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<ReportResult | null>(null);
  const [storyStarted, setStoryStarted] = useState(false);
  const [soundOn, setSoundOn] = useState(false);
  const [handoffDone, setHandoffDone] = useState(false);

  useEffect(() => {
    if (isDevShell || isDevPieces) return;
    let cancelled = false;
    setResult(null);
    setHandoffDone(false);
    setStoryStarted(false);
    void fetchReport(runId, { mock }).then((next) => {
      if (!cancelled) setResult(next);
    });
    return () => {
      cancelled = true;
    };
  }, [runId, mock, attempt, isDevShell, isDevPieces]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const ready = result !== null && handoffDone;

  // taste-skill's shoot.mjs waits for <html data-ready> before capturing, so
  // the screenshot lands on card 1 instead of after the auto-advance.
  useEffect(() => {
    if (isDevShell || isDevPieces || result !== null) {
      document.documentElement.dataset.ready = "1";
    }
  }, [isDevShell, isDevPieces, result]);

  if (isDevShell) {
    return <ShellStage cards={benchCards("default")} />;
  }

  if (isDevPieces) {
    return (
      <Suspense fallback={<LoadingView />}>
        <DevPiecesView piece={new URLSearchParams(window.location.search).get("piece")} />
      </Suspense>
    );
  }

  // Card-0 hand-off: keep the loader mounted until MoltLoader reports it
  // has hidden (its show-delay/min-display guards make fast loads
  // flash-free), then swap to the intro sequence / loaded view.
  if (!ready) {
    return (
      <LoadingView
        loaderVisible={result === null}
        onLoaderHidden={() => setHandoffDone(true)}
      />
    );
  }

  const view: ReactNode =
    result.status === "not-found" ? (
      <StateView
        title="REPORT NOT FOUND"
        detail={`No morning report for "${runId}".`}
      />
    ) : result.status === "error" ? (
      <StateView
        title="COULDN'T LOAD THE REPORT"
        detail={result.message}
        action={{ label: "Try again", onClick: retry }}
      />
    ) : storyStarted ? (
      <ShellStage
        cards={buildCards(result.report)}
        demo={result.source === "mock" && import.meta.env.DEV}
        muted={!soundOn}
        onMutedChange={(muted) => setSoundOn(!muted)}
      />
    ) : (
      <IntroSequence
        key={runId}
        report={result.report}
        onSoundChoice={(sound) => setSoundOn(sound)}
        onDone={() => setStoryStarted(true)}
      />
    );

  return view;
}
