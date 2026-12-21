'use client';

import { useMemo, useState } from 'react';

interface PlotPoint {
  label: string;
  valence: number;
  arousal: number;
  active?: boolean;
  labelDx?: number;
  labelDy?: number;
  labelAnchor?: 'start' | 'end' | 'middle';
  detail?: string;
}

interface PlacedPoint extends PlotPoint {
  cx: number;
  cy: number;
  lx: number;
  ly: number;
  anchor: 'start' | 'end' | 'middle';
  needsLeader: boolean;
}

interface Box {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function boxForLabel(lx: number, ly: number, width: number, anchor: 'start' | 'end' | 'middle'): Box {
  const height = 13;
  if (anchor === 'end') {
    return { x1: lx - width, y1: ly - height + 2, x2: lx, y2: ly + 2 };
  }
  if (anchor === 'middle') {
    return { x1: lx - width / 2, y1: ly - height + 2, x2: lx + width / 2, y2: ly + 2 };
  }
  return { x1: lx, y1: ly - height + 2, x2: lx + width, y2: ly + 2 };
}

function boxesOverlap(a: Box, b: Box, pad = 3): boolean {
  return !(
    a.x2 + pad < b.x1 ||
    a.x1 - pad > b.x2 ||
    a.y2 + pad < b.y1 ||
    a.y1 - pad > b.y2
  );
}

function layoutPoints(points: PlotPoint[]): PlacedPoint[] {
  const dots = points.map((pt) => ({
    cx: 84 + pt.valence * 212,
    cy: 256 - pt.arousal * 212,
  }));

  const placedBoxes: Box[] = [];
  const candidateAngles = [
    -Math.PI / 6,
    Math.PI / 6,
    -Math.PI / 2,
    Math.PI / 2,
    -(5 * Math.PI) / 6,
    (5 * Math.PI) / 6,
    0,
    Math.PI,
    -Math.PI / 3,
    Math.PI / 3,
    -(2 * Math.PI) / 3,
    (2 * Math.PI) / 3,
  ];
  const radii = [14, 24, 36, 48];

  return points.map((pt, idx) => {
    const { cx, cy } = dots[idx];
    const width = Math.max(11, pt.label.length * 7.2);

    if (pt.labelDx !== undefined && pt.labelDy !== undefined) {
      const anchor = pt.labelAnchor ?? (pt.valence > 0.6 ? 'end' : 'start');
      const lx = cx + pt.labelDx;
      const ly = cy + pt.labelDy;
      placedBoxes.push(boxForLabel(lx, ly, width, anchor));
      const dist = Math.hypot(pt.labelDx, pt.labelDy);
      return { ...pt, cx, cy, lx, ly, anchor, needsLeader: dist > 20 };
    }

    let best: { lx: number; ly: number; anchor: 'start' | 'end' | 'middle'; score: number; box: Box } | null = null;

    for (const r of radii) {
      for (const angle of candidateAngles) {
        const anchor: 'start' | 'end' | 'middle' = 'middle';
        const lx = cx + Math.cos(angle) * r;
        const ly = cy + Math.sin(angle) * r + 4;
        const box = boxForLabel(lx, ly, width, anchor);

        let penalty = r * 0.15;

        // Keep labels inside the SVG safe area (away from axis text).
        if (box.x1 < 36 || box.x2 > 344 || box.y1 < 22 || box.y2 > 280) {
          penalty += 1000;
        }

        // Penalize overlap with previously placed labels.
        for (const existing of placedBoxes) {
          if (boxesOverlap(box, existing, 4)) {
            penalty += 500;
          }
        }

        // Penalize overlap with any dot center.
        for (let d = 0; d < dots.length; d++) {
          const dotBox: Box = {
            x1: dots[d].cx - 8,
            y1: dots[d].cy - 8,
            x2: dots[d].cx + 8,
            y2: dots[d].cy + 8,
          };
          if (boxesOverlap(box, dotBox, 1)) {
            penalty += d === idx ? 900 : 350;
          }
        }

        if (!best || penalty < best.score) {
          best = { lx, ly, anchor, score: penalty, box };
        }
      }
      if (best && best.score < 100) break;
    }

    const chosen = best!;
    placedBoxes.push(chosen.box);
    const dist = Math.hypot(chosen.lx - cx, chosen.ly - 4 - cy);
    return {
      ...pt,
      cx,
      cy,
      lx: chosen.lx,
      ly: chosen.ly,
      anchor: chosen.anchor,
      needsLeader: dist > 18,
    };
  });
}

export function CircumplexPlot({
  points,
  ariaLabel = 'Valence and arousal circumplex map',
  humanLabels = false,
}: {
  points: PlotPoint[];
  dark?: boolean;
  ariaLabel?: string;
  humanLabels?: boolean;
}) {
  const [hovered, setHovered] = useState<PlacedPoint | null>(null);
  const placed = useMemo(() => layoutPoints(points), [points]);

  const stroke = 'rgba(238, 240, 236, 0.15)';
  const labelColor = '#8c938a';
  const ink = '#eef0ec';
  const accent = '#7fb896';

  return (
    <div className="relative py-2">
      <div
        className="ah-mono mb-2 flex min-h-[18px] items-center justify-between text-[11px]"
        style={{ color: 'var(--accent)' }}
      >
        <span>{hovered ? (hovered.detail ?? hovered.label) : ''}</span>
        {!humanLabels ? (
          <span>
            {hovered ? `Val ${hovered.valence.toFixed(2)} · Aro ${hovered.arousal.toFixed(2)}` : ''}
          </span>
        ) : null}
      </div>

      <svg
        viewBox={`0 0 380 300`}
        role="img"
        aria-label={ariaLabel}
        style={{ width: '100%', height: 'auto', display: 'block' }}
      >
        <circle cx="190" cy="150" r="106" fill="none" stroke={stroke} strokeWidth="1" />
        <circle cx="190" cy="150" r="53" fill="none" stroke={stroke} strokeDasharray="3 4" />
        <line x1="56" y1="150" x2="324" y2="150" stroke={stroke} strokeWidth="1" />
        <line x1="190" y1="22" x2="190" y2="278" stroke={stroke} strokeWidth="1" />

        <text
          x="190"
          y="14"
          textAnchor="middle"
          fill={labelColor}
          fontSize="11.5"
          fontFamily="JetBrains Mono, monospace"
        >
          {humanLabels ? 'High energy' : 'High arousal'}
        </text>
        <text
          x="190"
          y="295"
          textAnchor="middle"
          fill={labelColor}
          fontSize="11.5"
          fontFamily="JetBrains Mono, monospace"
        >
          {humanLabels ? 'Calm' : 'Low arousal'}
        </text>
        <text
          x="10"
          y="154"
          textAnchor="start"
          fill={labelColor}
          fontSize="11.5"
          fontFamily="JetBrains Mono, monospace"
        >
          {humanLabels ? 'Dark' : '-Val'}
        </text>
        <text
          x="370"
          y="154"
          textAnchor="end"
          fill={labelColor}
          fontSize="11.5"
          fontFamily="JetBrains Mono, monospace"
        >
          {humanLabels ? 'Bright' : '+Val'}
        </text>

        {placed.map((pt, idx) => {
          const isHov = hovered?.label === pt.label;
          return (
            <g
              key={`${pt.label}-${idx}`}
              onMouseEnter={() => setHovered(pt)}
              onMouseLeave={() => setHovered(null)}
              style={{ cursor: 'pointer' }}
            >
              {pt.needsLeader ? (
                <line
                  x1={pt.cx}
                  y1={pt.cy}
                  x2={pt.lx}
                  y2={pt.ly - 4}
                  stroke={isHov || pt.active ? 'rgba(127, 184, 150, 0.55)' : 'rgba(238, 240, 236, 0.2)'}
                  strokeWidth="0.9"
                />
              ) : null}
              <circle cx={pt.cx} cy={pt.cy} r={12} fill="transparent" />
              <circle
                cx={pt.cx}
                cy={pt.cy}
                r={isHov ? 7.5 : pt.active ? 6 : 4}
                fill={isHov || pt.active ? accent : ink}
                fillOpacity={isHov || pt.active ? 1 : 0.78}
              />
              {pt.active || isHov ? (
                <circle
                  cx={pt.cx}
                  cy={pt.cy}
                  r={11.5}
                  fill="none"
                  stroke={accent}
                  strokeWidth="1.3"
                  strokeOpacity={isHov ? '0.85' : '0.45'}
                />
              ) : null}
              <text
                x={pt.lx}
                y={pt.ly}
                textAnchor={pt.anchor}
                fill={isHov || pt.active ? ink : labelColor}
                fontSize="11.5"
                fontFamily="DM Sans, sans-serif"
                fontWeight={isHov || pt.active ? '600' : '400'}
              >
                {pt.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
