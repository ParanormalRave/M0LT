import type { CSSProperties } from "react";
import { parseMockParam } from "../api/report";
import { ProgressBar } from "../components/ProgressBar";
import { VerdictPill } from "../components/VerdictPill";
import { benchCards, benchReport, LoadingView, ShellStage } from "../App";
import { IntroSequence } from "../components/intro/IntroSequence";
import { ApiBench } from "./ApiBench";
import { PieceHeader } from "./PieceHeader";

/**
 * DEV-ONLY shared-piece harness (/dev/pieces?piece=mark|bar|pill), used to
 * screenshot each shared piece beside its reference screen. Removed in phase 4
 * together with the placeholder cards. Lazy-loaded from App.tsx so this code
 * only loads on the dev route.
 */
export function PiecesView({ piece }: { piece: string | null }) {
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
          <ProgressBar count={7} index={0} ink="#F2F2F0" durationMs={1000} />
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
          <ProgressBar count={7} index={4} ink="#14161A" durationMs={1000} />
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

  if (piece === "intro") {
    // Intro sequence pinned at ?step=0..5 (hold: no auto-advance), report
    // from ?mock=… — for frame-by-frame screenshots at both layouts.
    const params = new URLSearchParams(window.location.search);
    const mock = parseMockParam(window.location.search) ?? "default";
    const report = benchReport(mock);
    const stepRaw = Number.parseInt(params.get("step") ?? "1", 10);
    const step = Number.isFinite(stepRaw)
      ? Math.max(0, Math.min(5, stepRaw))
      : 1;
    if (!report) return <LoadingView />;
    return (
      <IntroSequence
        report={report}
        onSoundChoice={() => undefined}
        onDone={() => undefined}
        initialStep={step}
        hold
      />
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
