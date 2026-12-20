import {
  useCallback,
  useEffect,
  useState,
  type CSSProperties,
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
import { ProgressBar, type ProgressTheme } from "./components/ProgressBar";
import { VerdictPill } from "./components/VerdictPill";
import { SleptCard } from "./components/cards/SleptCard";
import { UrgentCard } from "./components/cards/UrgentCard";
import { MoltIntro } from "./brand/MoltIntro";
import { MoltLoader } from "./brand/MoltLoader";
import mockDefaultJson from "./mocks/mock-report.json";
import mockAllSafeJson from "./mocks/mock-all-safe.json";
import mockBadNightJson from "./mocks/mock-bad-night.json";
import type { MorningReport } from "./types/report";
import {
  CARD_LABELS,
  groupUpgrades,
  visibleCardIds,
  type CardId,
} from "./story/cards";

/**
 * App — route → fetch → state → story.
 *
 * States: loading (card-0 style), not-found, error (with retry), then the
 * StoryShell. Phase 4: cards 1-2 are real components; later cards are still
 * placeholders. The card LIST (skipping/ordering) comes from the report via
 * visibleCardIds(). App.tsx stays uncommitted while it imports the other
 * session's untracked brand/pages files (see GAPS.md coordination note).
 *
 * Dev-only route /dev/shell renders the shell with fixed placeholder cards
 * for navigation testing (removed in phase 4 together with placeholders).
 * Mock data shows a "DEMO DATA" tag OUTSIDE the card (dev only).
 */

/** Reference card skins (bg/fg from docs/design/reference-screens/*.html). */
const CARD_SKIN: Record<
  CardId,
  { theme: ProgressTheme; background: string; foreground: string }
> = {
  slept: { theme: "dark", background: "#14161A", foreground: "#F2F2F0" },
  urgent: { theme: "color", background: "#FF5F52", foreground: "#14161A" },
  fixed: { theme: "deep", background: "#15803D", foreground: "#F7F7F5" },
  wins: { theme: "color", background: "#3DDC84", foreground: "#14161A" },
  review: { theme: "color", background: "#F5B54A", foreground: "#14161A" },
  shift: { theme: "dark", background: "#14161A", foreground: "#F2F2F0" },
  share: { theme: "color", background: "#EDEDEB", foreground: "#14161A" },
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
function buildCards(report: MorningReport): StoryCardDef[] {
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
      theme: skin.theme,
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
} as const;

/** Dev benches: real cards built from a bundled mock (through the adapter). */
function benchCards(mock: MockName): StoryCardDef[] {
  const report = normalizeReport(MOCK_JSON[mock]);
  return report ? buildCards(report) : placeholders(ALL_CARD_IDS);
}

function ShellStage({
  cards,
  demo,
  initialIndex,
  durationMs,
}: {
  cards: StoryCardDef[];
  demo?: boolean;
  initialIndex?: number;
  durationMs?: number;
}) {
  return (
    <div className="m0lt-app">
      {/* Outside the card, dev only — shown exactly when mock data is on screen */}
      {demo ? <span className="m0lt-demo-tag">DEMO DATA</span> : null}
      <StoryShell
        cards={cards}
        initialIndex={initialIndex}
        durationMs={durationMs}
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
function LoadingView({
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

/**
 * DEV-ONLY shared-piece harness (/dev/pieces?piece=mark|bar|pill), used to
 * screenshot each shared piece beside its reference screen. Removed in phase 4
 * together with the placeholder cards.
 */
function PieceHeader({
  right,
  border,
  pillHref,
}: {
  right: string;
  border?: string;
  pillHref?: string;
}) {
  const pillStyle: CSSProperties = {
    border: `1px solid ${border ?? "currentColor"}`,
    borderRadius: "999px",
    padding: "8px 12px",
  };
  return (
    <div
      style={{
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        marginTop: "16px",
        fontFamily: "'JetBrains Mono', monospace",
        fontSize: "11px",
        letterSpacing: "1.5px",
      }}
    >
      <span style={{ fontWeight: 500 }}>M0LT &middot; MORNING REPORT</span>
      {pillHref ? (
        <a
          href={pillHref}
          style={{ ...pillStyle, color: "inherit", textDecoration: "none" }}
        >
          {right}
        </a>
      ) : (
        <span style={pillStyle}>{right}</span>
      )}
    </div>
  );
}

/** Bench against the live API (shipped wire shape), pinned like the
 *  mock benches. Dev-only; removed with the bench in the 4c cleanup. */
function ApiBench({ piece, n }: { piece: string; n: number }) {
  const [cards, setCards] = useState<StoryCardDef[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    void fetchReport("latest").then((res) => {
      if (!cancelled && res.status === "ok") setCards(buildCards(res.report));
    });
    return () => {
      cancelled = true;
    };
  }, []);
  if (!cards) return <LoadingView />;
  let target = 0;
  if (piece === "urgent") {
    const urgentIndexes = cards
      .map((card, i) => (card.id === "urgent" ? i : -1))
      .filter((i) => i >= 0);
    target = urgentIndexes[Math.min(n - 1, urgentIndexes.length - 1)] ?? 0;
  }
  return <ShellStage cards={cards} initialIndex={target} durationMs={600000} />;
}

function PiecesView({ piece }: { piece: string | null }) {
  if (piece === "bar") {
    return (
      <div className="m0lt-app">
        <div
          className="m0lt-shell"
          style={{
            background: "#14161A",
            color: "#F2F2F0",
            padding: "18px 24px 28px",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <ProgressBar count={7} index={0} theme="dark" durationMs={1000} />
          <PieceHeader
            right="SKIP TO SUMMARY"
            border="#3A3C41"
            pillHref="#dev"
          />
        </div>
      </div>
    );
  }

  if (piece === "pill") {
    const card: CSSProperties = {
      background: "#14161A",
      color: "#F2F2F0",
      borderRadius: "18px",
      padding: "18px",
    };
    const versionRow: CSSProperties = {
      marginTop: "6px",
      fontFamily: "'JetBrains Mono', monospace",
      fontSize: "13px",
      color: "#9EA2A8",
    };
    const reason: CSSProperties = {
      margin: "12px 0 0",
      fontSize: "14px",
      lineHeight: 1.45,
      color: "#D4D6DA",
    };
    const link = (colour: string): CSSProperties => ({
      display: "inline-flex",
      alignItems: "center",
      minHeight: "44px",
      marginTop: "6px",
      color: colour,
      fontSize: "14px",
      fontWeight: 600,
      textDecoration: "underline",
    });
    return (
      <div className="m0lt-app">
        <div
          className="m0lt-shell"
          style={{
            background: "#F5B54A",
            color: "#14161A",
            padding: "18px 24px 28px",
            display: "flex",
            flexDirection: "column",
          }}
        >
          <ProgressBar count={7} index={4} theme="color" durationMs={1000} />
          <PieceHeader right="NEEDS A LOOK" />
          <p
            style={{
              margin: "56px 0 0",
              fontFamily: "'JetBrains Mono', monospace",
              fontSize: "11px",
              letterSpacing: "1.5px",
              fontWeight: 500,
            }}
          >
            HONEST, NOT HIDDEN
          </p>
          <h1
            style={{
              margin: "12px 0 0",
              fontSize: "34px",
              lineHeight: 1.12,
              fontWeight: 400,
              letterSpacing: "-0.5px",
            }}
          >
            Two upgrades want a human. Here&apos;s why.
          </h1>
          <div
            style={{
              marginTop: "32px",
              display: "flex",
              flexDirection: "column",
              gap: "12px",
            }}
          >
            <div style={card}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span style={{ fontSize: "26px", fontWeight: 300 }}>next</span>
                <VerdictPill verdict="REVIEW" />
              </div>
              <div style={versionRow}>14.2.3 &rarr; 15.1.0 &middot; major</div>
              <p style={reason}>
                All tests pass, but the changelog lists breaking changes to
                caching. Worth a read before merging.
              </p>
              <a href="#dev" style={link("#F5B54A")}>
                Read the changelog
              </a>
            </div>
            <div style={card}>
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                }}
              >
                <span style={{ fontSize: "26px", fontWeight: 300 }}>
                  webpack
                </span>
                <VerdictPill verdict="BREAKS" />
              </div>
              <div style={versionRow}>4.46.0 &rarr; 5.97.0 &middot; major</div>
              <p style={reason}>
                3 tests still fail after 2 fix attempts. Tirion&apos;s notes
                point at the old loader config.
              </p>
              <a href="#dev" style={link("#FF8A80")}>
                See the failing tests
              </a>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (piece === "slept" || piece === "urgent") {
    // Real cards in the real shell, pinned to the target card with a long
    // auto-advance hold so measurement/screenshots are deterministic.
    // ?mock=default|all-safe|bad-night selects the report; urgent ?n= is
    // the 1-based URGENT position (bad-night has 3).
    const params = new URLSearchParams(window.location.search);
    if (params.get("mock") === "api") {
      const n = Math.max(1, Number.parseInt(params.get("n") ?? "1", 10) || 1);
      return <ApiBench piece={piece} n={n} />;
    }
    const mock = parseMockParam(window.location.search) ?? "default";
    const cards = benchCards(mock);
    let target = 0;
    if (piece === "urgent") {
      const n = Math.max(1, Number.parseInt(params.get("n") ?? "1", 10) || 1);
      const urgentIndexes = cards
        .map((card, i) => (card.id === "urgent" ? i : -1))
        .filter((i) => i >= 0);
      target =
        urgentIndexes[Math.min(n - 1, urgentIndexes.length - 1)] ?? 0;
    }
    return (
      <ShellStage cards={cards} initialIndex={target} durationMs={600000} />
    );
  }

  // piece=mark (default): the loading card — centre is the brand loader
  // (recorded deviation from the reference ring; see LoadingView).
  return <LoadingView />;
}

// The brand preview bench lives in brand.html (src/brand-main.tsx) — this
// file is report-only. It still uses the brand MoltIntro/MoltLoader.
export default function App() {
  const isDevShell = window.location.pathname === "/dev/shell";
  const isDevPieces = window.location.pathname === "/dev/pieces";
  const { runId } = parseRoute(window.location.pathname);
  const mock = parseMockParam(window.location.search);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<ReportResult | null>(null);
  const [introDone, setIntroDone] = useState(false);
  const finishIntro = useCallback(() => setIntroDone(true), []);
  const [handoffDone, setHandoffDone] = useState(false);

  useEffect(() => {
    if (isDevShell || isDevPieces) return;
    let cancelled = false;
    setResult(null);
    setHandoffDone(false);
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
      <PiecesView piece={new URLSearchParams(window.location.search).get("piece")} />
    );
  }

  // Card-0 hand-off: keep the loader mounted until MoltLoader reports it
  // has hidden (its show-delay/min-display guards make fast loads
  // flash-free), then swap to the loaded view. MoltIntro overlays the
  // boot either way and lifts on the same charcoal background.
  if (!ready) {
    return (
      <>
        <LoadingView
          loaderVisible={result === null}
          onLoaderHidden={() => setHandoffDone(true)}
        />
        {!introDone ? <MoltIntro onFinished={finishIntro} /> : null}
      </>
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
    ) : (
      <ShellStage
        cards={buildCards(result.report)}
        demo={result.source === "mock" && import.meta.env.DEV}
      />
    );

  return (
    <>
      {view}
      {!introDone ? <MoltIntro onFinished={finishIntro} /> : null}
    </>
  );
}
