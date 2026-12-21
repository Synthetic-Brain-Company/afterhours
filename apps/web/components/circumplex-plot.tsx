'use client';

interface PlotPoint {
  label: string;
  valence: number;
  arousal: number;
  active?: boolean;
  labelDx?: number;
  labelDy?: number;
  labelAnchor?: 'start' | 'end' | 'middle';
}

export function CircumplexPlot({
  points,
  ariaLabel = 'Valence and arousal circumplex map',
}: {
  points: PlotPoint[];
  dark?: boolean;
  ariaLabel?: string;
}) {
  const stroke = 'rgba(244, 238, 228, 0.16)';
  const labelColor = '#988e81';
  const ink = '#f4eee4';
  const accent = '#dfa05e';

  return (
    <div
      className="rounded-2xl border p-4 sm:p-5"
      style={{
        borderColor: 'var(--line)',
        backgroundColor: 'rgba(20, 18, 15, 0.86)',
      }}
    >
      <svg
        viewBox="0 0 380 300"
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
          High arousal
        </text>
        <text
          x="190"
          y="295"
          textAnchor="middle"
          fill={labelColor}
          fontSize="11.5"
          fontFamily="JetBrains Mono, monospace"
        >
          Low arousal
        </text>
        <text
          x="10"
          y="154"
          textAnchor="start"
          fill={labelColor}
          fontSize="11.5"
          fontFamily="JetBrains Mono, monospace"
        >
          -Val
        </text>
        <text
          x="370"
          y="154"
          textAnchor="end"
          fill={labelColor}
          fontSize="11.5"
          fontFamily="JetBrains Mono, monospace"
        >
          +Val
        </text>

        {points.map((pt, idx) => {
          const cx = 84 + pt.valence * 212;
          const cy = 256 - pt.arousal * 212;
          const anchor = pt.labelAnchor ?? (pt.valence > 0.6 ? 'end' : 'start');
          const dx = pt.labelDx ?? (anchor === 'end' ? -10 : 10);
          const dy = pt.labelDy ?? (idx % 2 === 0 ? 4 : -6);

          return (
            <g key={`${pt.label}-${idx}`}>
              <circle
                cx={cx}
                cy={cy}
                r={pt.active ? 6.5 : 4.2}
                fill={pt.active ? accent : ink}
                fillOpacity={pt.active ? 1 : 0.72}
              />
              {pt.active ? (
                <circle
                  cx={cx}
                  cy={cy}
                  r={12}
                  fill="none"
                  stroke={accent}
                  strokeWidth="1.4"
                  strokeOpacity="0.55"
                />
              ) : null}
              <text
                x={cx + dx}
                y={cy + dy}
                textAnchor={anchor}
                fill={pt.active ? ink : labelColor}
                fontSize="12"
                fontFamily="DM Sans, sans-serif"
                fontWeight={pt.active ? '500' : '400'}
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
