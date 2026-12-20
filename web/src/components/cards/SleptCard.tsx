import { Fragment } from "react";
import type { MorningReport } from "../../types/report";
import { formatRunRange } from "../../story/format";
import { Mark } from "../Mark";
import { CardHeader } from "./CardHeader";

const MONO = "'JetBrains Mono', monospace";

/** One stat cell of the bottom grid (Slept.html). */
function Stat({
  value,
  label,
  color,
}: {
  value: number;
  label: string;
  color?: string;
}) {
  return (
    <div
      style={{
        border: "1px solid #2A2C31",
        borderRadius: "14px",
        padding: "14px 12px",
      }}
    >
      <div
        style={{
          fontSize: "28px",
          fontWeight: 300,
          ...(color === undefined ? {} : { color }),
        }}
      >
        {value}
      </div>
      <div style={{ fontSize: "12px", color: "#9EA2A8", marginTop: "4px" }}>
        {label}
      </div>
    </div>
  );
}

/**
 * Card 1 — "While you slept" (docs/design/reference-screens/Slept.html).
 * Root padding-top is 21px (18px reference padding + 3px progress bar,
 * which the shell renders absolutely) so the header row lands at the
 * reference y37. Everything dynamic comes from the report; the eyebrow
 * hides when the run dates are unparseable.
 */
export function SleptCard({ report }: { report: MorningReport }) {
  const range = formatRunRange(report.startedAt, report.finishedAt);
  const readyToMerge = report.totals.safe + report.totals.fixed;
  const headline = report.headline.endsWith(" ")
    ? report.headline
    : `${report.headline} `;

  return (
    <div
      style={{
        height: "100%",
        boxSizing: "border-box",
        padding: "21px 24px 28px",
        display: "flex",
        flexDirection: "column",
        position: "relative",
        overflow: "hidden",
      }}
    >
      <CardHeader
        pill={
          <span
            style={{
              color: "#F2F2F0",
              border: "1px solid #3A3C41",
              borderRadius: "999px",
              padding: "8px 12px",
              // Reference renders content-box (no preflight): min-height 16
              // + padding 16 + border 2 = 34px pill. Preflight's global
              // border-box would shrink it to 32px and shift the card 2px.
              boxSizing: "content-box",
              minHeight: "16px",
            }}
          >
            SKIP TO SUMMARY
          </span>
        }
      />
      {range ? (
        <p
          style={{
            margin: "64px 0 0",
            fontFamily: MONO,
            fontSize: "11px",
            letterSpacing: "1.5px",
            color: "#3DDC84",
          }}
        >
          {range}
        </p>
      ) : null}
      <h1
        style={{
          margin: "14px 0 0",
          fontSize: "34px",
          lineHeight: 1.12,
          fontWeight: 300,
          letterSpacing: "-0.5px",
        }}
      >
        {headline}
        {/* Reference uses nowrap (mock "sample-app" fits); dropped so long
            real project names wrap instead of cropping (ParanormalRave/
            sample-node-app did). <wbr/> after each "/" gives a clean break
            point; overflowWrap:anywhere covers slash-less long names. */}
        <span style={{ fontWeight: 600, overflowWrap: "anywhere" }}>
          {report.project.split("/").map((part, i, all) => (
            <Fragment key={i}>
              {part}
              {i < all.length - 1 ? (
                <>
                  /
                  <wbr />
                </>
              ) : null}
            </Fragment>
          ))}
        </span>
        .
      </h1>
      <div
        style={{
          marginTop: "40px",
          display: "flex",
          alignItems: "flex-end",
          gap: "10px",
        }}
      >
        <span
          style={{
            fontSize: "150px",
            lineHeight: 0.85,
            fontWeight: 200,
            letterSpacing: "-6px",
          }}
        >
          {report.hoursUnattended.toFixed(1)}
        </span>
        <span
          style={{
            fontSize: "28px",
            fontWeight: 300,
            color: "#9EA2A8",
            paddingBottom: "8px",
          }}
        >
          hours,
          <br />
          untouched.
        </span>
      </div>
      <div
        style={{
          marginTop: "auto",
          display: "grid",
          gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
          gap: "10px",
        }}
      >
        <Stat
          value={report.totals.outdated}
          label={
            report.totals.outdated === 1 ? "upgrade tested" : "upgrades tested"
          }
        />
        <Stat value={readyToMerge} label="ready to merge" color="#3DDC84" />
        <Stat
          value={report.totals.urgent}
          label={
            report.totals.urgent === 1 ? "security fix" : "security fixes"
          }
          color="#FF5F52"
        />
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginTop: "22px",
        }}
      >
        <span style={{ fontSize: "14px", color: "#9EA2A8" }}>
          Tap to see what happened
        </span>
        <Mark size={44} />
      </div>
    </div>
  );
}
