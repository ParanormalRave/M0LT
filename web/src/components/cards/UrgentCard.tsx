import type { Upgrade } from "../../types/report";
import { CardHeader } from "./CardHeader";

const MONO = "'JetBrains Mono', monospace";

/**
 * Card 2 — one URGENT upgrade (docs/design/reference-screens/Urgent.html).
 * One card per URGENT upgrade; `position`/`total` feed the header pill.
 *
 * Missing-field rules (hide, never invent): the severity text hides without
 * `cve.severity` (the shipped API sends a plain CVE id); the panel sentence
 * renders only when both `fixingVersion` and `testerNote` are present; the
 * CTA renders only with `prUrl`; the whole panel hides when all three are
 * absent. Root padding-top 21px = 18px reference padding + 3px shell bar.
 */
export function UrgentCard({
  upgrade,
  position,
  total,
}: {
  upgrade: Upgrade;
  position: number;
  total: number;
}) {
  const cve = upgrade.cve;
  const hasSentence = Boolean(upgrade.fixingVersion && upgrade.testerNote);
  const testerNote = upgrade.testerNote ?? "";
  const note =
    testerNote.endsWith(".") || testerNote.endsWith("!") || testerNote.endsWith("?")
      ? testerNote
      : `${testerNote}.`;
  const prUrl = upgrade.prUrl && upgrade.prUrl.length > 0 ? upgrade.prUrl : undefined;
  const showPanel = Boolean(cve || hasSentence || prUrl);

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
              border: "1px solid #14161A",
              borderRadius: "999px",
              padding: "8px 12px",
            }}
          >
            {`${position} OF ${total} URGENT`}
          </span>
        }
      />
      <p
        style={{
          margin: "56px 0 0",
          fontFamily: MONO,
          fontSize: "11px",
          letterSpacing: "1.5px",
          fontWeight: 500,
        }}
      >
        URGENT · KNOWN VULNERABILITY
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
        First thing first. One package has a known security hole.
      </h1>
      <div
        style={{
          marginTop: "36px",
          fontSize: "104px",
          lineHeight: 0.9,
          fontWeight: 200,
          letterSpacing: "-4px",
          overflowWrap: "anywhere",
        }}
      >
        {upgrade.name}
      </div>
      <div
        style={{
          marginTop: "18px",
          display: "flex",
          alignItems: "center",
          gap: "12px",
          fontFamily: MONO,
          fontSize: "18px",
        }}
      >
        <span style={{ textDecoration: "line-through", opacity: 0.7 }}>
          {upgrade.from}
        </span>
        <svg aria-hidden="true" width={28} height={14} viewBox="0 0 28 14">
          <path
            d="M1 7h24M19 1l6 6-6 6"
            fill="none"
            stroke="#14161A"
            strokeWidth={2}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span
          style={{
            fontWeight: 500,
            background: "#14161A",
            color: "#FF5F52",
            borderRadius: "8px",
            padding: "4px 10px",
          }}
        >
          {upgrade.to}
        </span>
      </div>
      {showPanel ? (
        <div
          style={{
            marginTop: "auto",
            background: "#14161A",
            color: "#F2F2F0",
            borderRadius: "18px",
            padding: "20px",
            display: "flex",
            flexDirection: "column",
            gap: "12px",
          }}
        >
          {cve ? (
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontFamily: MONO,
                fontSize: "12px",
              }}
            >
              <span style={{ color: "#FF8A80" }}>{cve.id}</span>
              {cve.severity ? (
                <span style={{ color: "#FF8A80" }}>
                  {`SEVERITY: ${cve.severity.toUpperCase()}`}
                </span>
              ) : null}
            </div>
          ) : null}
          {hasSentence ? (
            <p
              style={{
                margin: 0,
                fontSize: "15px",
                lineHeight: 1.45,
                color: "#D4D6DA",
              }}
            >
              {"Lowest version that fixes it: "}
              <span style={{ color: "#F2F2F0", fontWeight: 600 }}>
                {upgrade.fixingVersion}
              </span>
              {`. Tester already tried it: ${note}`}
            </p>
          ) : null}
          {prUrl ? (
            <a
              href={prUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                minHeight: "48px",
                borderRadius: "999px",
                background: "#FF5F52",
                color: "#14161A",
                fontWeight: 600,
                fontSize: "15px",
                textDecoration: "none",
              }}
            >
              Open the fix PR
            </a>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
