import { useCallback, useEffect, useState, type ReactNode } from "react";
import {
  fetchReport,
  parseMockParam,
  parseRoute,
  type ReportResult,
} from "./api/report";
import { StoryShell, type StoryCardDef } from "./components/StoryShell";
import type { ProgressTheme } from "./components/ProgressBar";
import { Mark } from "./components/Mark";
import MoltPreview from "./pages/MoltPreview";
import { CARD_LABELS, visibleCardIds, type CardId } from "./story/cards";

/**
 * App — route → fetch → state → story.
 *
 * States: loading (card-0 style), not-found, error (with retry), then the
 * StoryShell. Cards are placeholders until phase 4 replaces them with the
 * real reference-mirroring components; the card LIST (skipping/ordering)
 * already comes from the report via visibleCardIds().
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

function ShellStage({ cards, demo }: { cards: StoryCardDef[]; demo?: boolean }) {
  return (
    <div className="m0lt-app">
      {/* Keeps layout stable; only shown in dev with mock data, outside the card */}
      <span
        className="m0lt-demo-tag"
        style={{ visibility: demo ? "visible" : "hidden" }}
      >
        DEMO DATA
      </span>
      <StoryShell cards={cards} />
    </div>
  );
}

function LoadingView({ project }: { project?: string }) {
  return (
    <div className="m0lt-app">
      <span className="m0lt-demo-tag" style={{ visibility: "hidden" }}>
        DEMO DATA
      </span>
      <div
        className="m0lt-shell"
        style={{
          background: "var(--background)",
          color: "var(--foreground)",
          padding: "40px 28px 32px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: "11px",
            letterSpacing: "1.5px",
          }}
        >
          <span style={{ fontWeight: 500 }}>FETCHING LAST NIGHT</span>
          <span>{project ?? "m0lt"}</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: "14px" }}>
          <Mark size={170} animated />
          <p style={{ margin: 0, fontSize: "26px", fontWeight: 400 }}>
            Shedding last night&rsquo;s skin&hellip;
          </p>
        </div>
        <span
          style={{
            fontFamily: "'JetBrains Mono', monospace",
            fontSize: "11px",
            letterSpacing: "1.5px",
            color: "var(--muted-foreground)",
          }}
        >
          FETCHING LAST NIGHT &middot; 91%
        </span>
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
      <span className="m0lt-demo-tag" style={{ visibility: "hidden" }}>
        DEMO DATA
      </span>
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

export default function App() {
  // Component bench for MoltIntro / MoltLoader (see .hstack/ui/DESIGN.md
  // addendum); not part of the report/story routes.
  if (window.location.pathname.startsWith("/molt")) {
    return <MoltPreview />;
  }
  return <ReportApp />;
}

function ReportApp() {
  const isDevShell = window.location.pathname === "/dev/shell";
  const { runId } = parseRoute(window.location.pathname);
  const mock = parseMockParam(window.location.search);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<ReportResult | null>(null);

  useEffect(() => {
    if (isDevShell) return;
    let cancelled = false;
    setResult(null);
    void fetchReport(runId, { mock }).then((next) => {
      if (!cancelled) setResult(next);
    });
    return () => {
      cancelled = true;
    };
  }, [runId, mock, attempt, isDevShell]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  if (isDevShell) {
    return <ShellStage cards={placeholders(ALL_CARD_IDS)} />;
  }

  if (result === null) return <LoadingView />;

  if (result.status === "not-found") {
    return (
      <StateView
        title="REPORT NOT FOUND"
        detail={`No morning report for "${runId}".`}
      />
    );
  }

  if (result.status === "error") {
    return (
      <StateView
        title="COULDN'T LOAD THE REPORT"
        detail={result.message}
        action={{ label: "Try again", onClick: retry }}
      />
    );
  }

  return (
    <ShellStage
      cards={placeholders(visibleCardIds(result.report))}
      demo={result.source === "mock" && import.meta.env.DEV}
    />
  );
}
