import { ImageResponse } from "next/og";
import { formatPercent, formatUsd } from "../format";
import { type ReportOgData } from "./data";

export { extractOgData, type ReportOgData } from "./data";

export const OG_IMAGE_SIZE = { width: 1200, height: 630 };
export const OG_IMAGE_CONTENT_TYPE = "image/png";

const COLORS = {
  ink: "#0b1f17",
  ink2: "#16362b",
  paper: "#f6f7f2",
  mint: "#8cf0c7",
  white: "#ffffff",
  mutedOnDark: "rgba(255,255,255,0.62)",
  amber: "#f5b04d",
};

function BrandRow({ dark = true }: { dark?: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
      <div
        style={{
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          gap: 5,
          width: 44,
          height: 44,
          borderRadius: 12,
          background: dark ? COLORS.mint : COLORS.ink,
          paddingLeft: 10,
          boxSizing: "border-box",
        }}
      >
        <div
          style={{
            width: 24,
            height: 4,
            borderRadius: 2,
            background: dark ? COLORS.ink : COLORS.mint,
          }}
        />
        <div
          style={{
            width: 18,
            height: 4,
            borderRadius: 2,
            background: dark ? COLORS.ink : COLORS.mint,
          }}
        />
        <div
          style={{
            width: 10,
            height: 4,
            borderRadius: 2,
            background: dark ? COLORS.ink : COLORS.mint,
          }}
        />
      </div>
      <div
        style={{
          display: "flex",
          fontSize: 30,
          fontWeight: 700,
          letterSpacing: -1,
          color: dark ? COLORS.white : COLORS.ink,
        }}
      >
        Token
        <span style={{ color: dark ? COLORS.mint : "#0e7a5f" }}>Trim</span>
      </div>
    </div>
  );
}

function GridLines() {
  return (
    <div
      style={{
        position: "absolute",
        top: 0,
        left: 0,
        width: 1200,
        height: 630,
        display: "flex",
        backgroundImage:
          "linear-gradient(to right, rgba(140,240,199,0.07) 1px, transparent 1px), linear-gradient(to bottom, rgba(140,240,199,0.07) 1px, transparent 1px)",
        backgroundSize: "48px 48px",
      }}
    />
  );
}

/** Generic card used when a report cannot be found or is unreadable. */
export function buildFallbackOgImage(): ImageResponse {
  return new ImageResponse(
    (
      <div
        style={{
          position: "relative",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: 1200,
          height: 630,
          background: COLORS.ink,
          color: COLORS.white,
          padding: "64px 72px",
          boxSizing: "border-box",
          fontFamily: "sans-serif",
        }}
      >
        <GridLines />
        <div style={{ display: "flex" }}>
          <BrandRow />
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div
            style={{
              display: "flex",
              fontSize: 76,
              fontWeight: 700,
              letterSpacing: -3,
              lineHeight: 1.05,
              maxWidth: 900,
            }}
          >
            Find out what your LLM bill should be.
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 28,
              color: COLORS.mutedOnDark,
            }}
          >
            Sourced prices · Deterministic cost engine · 5 levers, no
            double-counting
          </div>
        </div>
        <div
          style={{
            display: "flex",
            fontSize: 22,
            color: COLORS.mint,
            letterSpacing: 0.5,
          }}
        >
          Free LLM cost report
        </div>
      </div>
    ),
    OG_IMAGE_SIZE,
  );
}

/**
 * Dynamic social preview for a shared report. Contains only aggregate numbers
 * and the model count — no workload details, email, company or role.
 */
export function buildReportOgImage(data: ReportOgData): ImageResponse {
  const { savingsMonthly, savingsRate, currentMonthly, optimizedMonthly } =
    data;
  const isNegative = savingsMonthly < 0;
  const isZero = Math.abs(savingsMonthly) < 0.5;

  const figure = isZero
    ? "$0"
    : `${isNegative ? "+" : ""}${formatUsd(Math.abs(savingsMonthly), { decimals: 0 })}`;
  const label = isZero
    ? "No monthly saving at list prices"
    : isNegative
      ? "more per month on the cheapest qualifying stack"
      : "a month in LLM savings";
  const rateBadge = isZero
    ? "Already lean or quality-bound"
    : isNegative
      ? `${formatPercent(Math.abs(savingsRate))} higher than today`
      : `${formatPercent(savingsRate)} lower than today`;
  const accent = isNegative ? COLORS.amber : COLORS.mint;

  return new ImageResponse(
    (
      <div
        style={{
          position: "relative",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          width: 1200,
          height: 630,
          background: COLORS.ink,
          color: COLORS.white,
          padding: "56px 72px",
          boxSizing: "border-box",
          fontFamily: "sans-serif",
        }}
      >
        <GridLines />
        <div
          style={{
            position: "relative",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <BrandRow />
          <div
            style={{
              display: "flex",
              alignItems: "center",
              borderRadius: 999,
              border: "1px solid rgba(140,240,199,0.35)",
              background: "rgba(140,240,199,0.08)",
              padding: "10px 22px",
              fontSize: 22,
              color: COLORS.mint,
            }}
          >
            {rateBadge}
          </div>
        </div>

        <div
          style={{
            position: "relative",
            display: "flex",
            alignItems: "flex-end",
            gap: 28,
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: 168,
              fontWeight: 700,
              letterSpacing: -7,
              lineHeight: 0.95,
              color: accent,
            }}
          >
            {figure}
          </div>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              paddingBottom: 18,
              gap: 6,
            }}
          >
            <div
              style={{
                display: "flex",
                fontSize: 34,
                fontWeight: 600,
                letterSpacing: -1,
              }}
            >
              {label}
            </div>
            <div
              style={{
                display: "flex",
                fontSize: 24,
                color: COLORS.mutedOnDark,
              }}
            >
              Modelled with sourced list prices and five levers
            </div>
          </div>
        </div>

        <div
          style={{
            position: "relative",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            borderTop: "1px solid rgba(255,255,255,0.14)",
            paddingTop: 24,
            fontSize: 26,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <div style={{ display: "flex", color: COLORS.mutedOnDark }}>
              Current
            </div>
            <div style={{ display: "flex", fontWeight: 600 }}>
              {formatUsd(currentMonthly)}
              <span style={{ color: COLORS.mutedOnDark, fontWeight: 400 }}>
                /mo
              </span>
            </div>
            <div style={{ display: "flex", color: COLORS.mint }}>→</div>
            <div style={{ display: "flex", color: COLORS.mutedOnDark }}>
              Optimised
            </div>
            <div style={{ display: "flex", fontWeight: 600, color: COLORS.mint }}>
              {formatUsd(optimizedMonthly)}
              <span
                style={{
                  color: COLORS.mutedOnDark,
                  fontWeight: 400,
                }}
              >
                /mo
              </span>
            </div>
          </div>
          <div
            style={{
              display: "flex",
              fontSize: 20,
              color: COLORS.mutedOnDark,
            }}
          >
            {data.lineCount} {data.lineCount === 1 ? "workload" : "workloads"}{" "}
            · engine v{data.engineVersion}
          </div>
        </div>
      </div>
    ),
    OG_IMAGE_SIZE,
  );
}
