'use client';

import { useState } from 'react';

export interface TrendPoint {
  day: string;
  runs: number;
  errors: number;
  fallbacks: number;
  avg_rating: number | null;
}

export function OverviewTelemetryChart({ trend }: { trend: TrendPoint[] }) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  if (trend.length === 0) {
    return (
      <div className="flex h-56 items-center justify-center text-[13px]" style={{ color: 'var(--muted)' }}>
        No recommendation runs recorded in this window yet.
      </div>
    );
  }

  const width = 880;
  const height = 220;
  const padL = 38;
  const padR = 38;
  const padT = 18;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxRuns = Math.max(4, ...trend.map((d) => d.runs));
  const yTicks = [0, Math.round(maxRuns * 0.5), maxRuns];
  const stepX = trend.length > 1 ? plotW / trend.length : plotW;
  const barW = Math.max(6, Math.min(26, stepX * 0.58));

  // Build rating polyline points across days that have ratings
  const ratingPts = trend
    .map((pt, i) => {
      if (pt.avg_rating === null) return null;
      const cx = padL + i * stepX + stepX / 2;
      const cy = padT + plotH - (Math.min(10, Math.max(0, pt.avg_rating)) / 10) * plotH;
      return { cx, cy, rating: pt.avg_rating, idx: i };
    })
    .filter((p): p is { cx: number; cy: number; rating: number; idx: number } => p !== null);

  const ratingPath =
    ratingPts.length >= 2
      ? ratingPts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.cx.toFixed(1)} ${p.cy.toFixed(1)}`).join(' ')
      : null;

  const activePoint = hoveredIdx !== null ? trend[hoveredIdx] : trend[trend.length - 1];

  return (
    <div className="flex flex-col gap-3">
      {/* Live Series Readout Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 text-[12px]">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--ink-soft)' }}>
            <span className="h-2 w-2 rounded-xs bg-[#7fb896]" />
            Direct / WebGPU+WASM runs
          </span>
          <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--ink-soft)' }}>
            <span className="h-2 w-2 rounded-xs bg-[#d9b36c]" />
            Rule fallbacks
          </span>
          <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--ink-soft)' }}>
            <span className="h-2 w-2 rounded-xs bg-[#e07a73]" />
            Errors
          </span>
          <span className="inline-flex items-center gap-1.5" style={{ color: 'var(--ink-soft)' }}>
            <span className="h-0.5 w-3 bg-[#7aa2c7]" />
            Avg rating (1–10)
          </span>
        </div>

        {activePoint ? (
          <div className="ah-mono flex flex-wrap items-center gap-3 text-[11px]" style={{ color: 'var(--ink-soft)' }}>
            <span style={{ color: 'var(--ink)' }}>{activePoint.day}</span>
            <span>runs={activePoint.runs}</span>
            <span style={{ color: '#d9b36c' }}>fallbacks={activePoint.fallbacks}</span>
            <span style={{ color: '#e07a73' }}>errors={activePoint.errors}</span>
            <span style={{ color: '#7aa2c7' }}>
              rating={activePoint.avg_rating !== null ? `${activePoint.avg_rating}/10` : '—'}
            </span>
          </div>
        ) : null}
      </div>

      {/* SVG Plot */}
      <div className="relative w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="h-[220px] w-full select-none"
          role="img"
          aria-label="Daily run volume, fallbacks, errors, and visitor rating chart"
          onMouseLeave={() => setHoveredIdx(null)}
        >
          {/* Horizontal gridlines & left Y axis ticks */}
          {yTicks.map((tick) => {
            const y = padT + plotH - (tick / maxRuns) * plotH;
            return (
              <g key={tick}>
                <line
                  x1={padL}
                  y1={y}
                  x2={width - padR}
                  y2={y}
                  stroke="rgba(238,240,236,0.07)"
                  strokeDasharray="3 3"
                />
                <text
                  x={padL - 8}
                  y={y + 3}
                  textAnchor="end"
                  fill="#7b8279"
                  fontSize="10"
                  fontFamily="var(--font-mono)"
                >
                  {tick}
                </text>
              </g>
            );
          })}

          {/* Right Y-axis rating markers (0, 5, 10) */}
          {[0, 5, 10].map((rt) => {
            const y = padT + plotH - (rt / 10) * plotH;
            return (
              <text
                key={rt}
                x={width - padR + 8}
                y={y + 3}
                textAnchor="start"
                fill="#7aa2c7"
                fontSize="10"
                fontFamily="var(--font-mono)"
                opacity="0.8"
              >
                {rt}
              </text>
            );
          })}

          {/* Stacked bars per day */}
          {trend.map((pt, i) => {
            const xCenter = padL + i * stepX + stepX / 2;
            const x = xCenter - barW / 2;

            const healthyRuns = Math.max(0, pt.runs - pt.fallbacks - pt.errors);
            const hTotal = (pt.runs / maxRuns) * plotH;
            const hErr = (pt.errors / maxRuns) * plotH;
            const hFb = (pt.fallbacks / maxRuns) * plotH;
            const hHealthy = Math.max(0, hTotal - hErr - hFb);

            const yBase = padT + plotH;
            const yHealthy = yBase - hHealthy;
            const yFb = yHealthy - hFb;
            const yErr = yFb - hErr;

            const isHovered = hoveredIdx === i;
            const showDateLabel =
              trend.length <= 12 ||
              i === 0 ||
              i === trend.length - 1 ||
              i % Math.ceil(trend.length / 8) === 0;

            return (
              <g
                key={pt.day}
                onMouseEnter={() => setHoveredIdx(i)}
                className="cursor-crosshair"
              >
                {isHovered ? (
                  <rect
                    x={padL + i * stepX}
                    y={padT}
                    width={stepX}
                    height={plotH}
                    fill="rgba(238,240,236,0.035)"
                  />
                ) : null}

                {healthyRuns > 0 ? (
                  <rect
                    x={x}
                    y={yHealthy}
                    width={barW}
                    height={Math.max(2, hHealthy)}
                    rx={1.5}
                    fill={isHovered ? '#96c9ab' : '#7fb896'}
                    fillOpacity={isHovered ? 0.95 : 0.78}
                  />
                ) : null}

                {pt.fallbacks > 0 ? (
                  <rect
                    x={x}
                    y={yFb}
                    width={barW}
                    height={Math.max(2, hFb)}
                    rx={1}
                    fill="#d9b36c"
                    fillOpacity={isHovered ? 0.95 : 0.8}
                  />
                ) : null}

                {pt.errors > 0 ? (
                  <rect
                    x={x}
                    y={yErr}
                    width={barW}
                    height={Math.max(2, hErr)}
                    rx={1}
                    fill="#e07a73"
                    fillOpacity={0.92}
                  />
                ) : null}

                {showDateLabel ? (
                  <text
                    x={xCenter}
                    y={height - 8}
                    textAnchor="middle"
                    fill={isHovered ? '#eef0ec' : '#7b8279'}
                    fontSize="10"
                    fontFamily="var(--font-mono)"
                  >
                    {pt.day.slice(5)}
                  </text>
                ) : null}
              </g>
            );
          })}

          {/* Avg rating overlay line */}
          {ratingPath ? (
            <path
              d={ratingPath}
              fill="none"
              stroke="#7aa2c7"
              strokeWidth="1.75"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ) : null}

          {ratingPts.map((p) => (
            <circle
              key={p.idx}
              cx={p.cx}
              cy={p.cy}
              r={hoveredIdx === p.idx ? 4 : 2.5}
              fill="#0b0d0b"
              stroke="#7aa2c7"
              strokeWidth="1.75"
            />
          ))}
        </svg>
      </div>
    </div>
  );
}
