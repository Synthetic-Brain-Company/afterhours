'use client';

interface ArcTrackPoint {
  id: string;
  position: number;
  title: string;
  artist: string;
  valence: number;
  arousal: number;
  tempoBpm: number;
}

export function EmotionalArcRibbon({
  tracks,
  activeTrackId,
  onSelectTrack,
}: {
  tracks: ArcTrackPoint[];
  activeTrackId: string | null;
  onSelectTrack: (trackId: string) => void;
}) {
  if (tracks.length < 2) return null;

  const w = 860;
  const h = 108;
  const padX = 36;
  const padY = 20;
  const usableW = w - padX * 2;
  const usableH = h - padY * 2;

  const xAt = (idx: number) => padX + (idx / (tracks.length - 1)) * usableW;
  const yAt = (val: number) => padY + (1 - Math.max(0, Math.min(1, val))) * usableH;

  const valPath = tracks
    .map((t, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(t.valence).toFixed(1)}`)
    .join(' ');

  const aroPath = tracks
    .map((t, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i).toFixed(1)} ${yAt(t.arousal).toFixed(1)}`)
    .join(' ');

  const areaPath = `${valPath} L ${xAt(tracks.length - 1).toFixed(1)} ${h - 10} L ${padX} ${h - 10} Z`;

  return (
    <div
      className="rounded-2xl border p-4 sm:p-5"
      style={{
        borderColor: 'var(--line)',
        backgroundColor: 'rgba(18, 20, 18, 0.72)',
      }}
    >
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[12.5px]">
        <span style={{ color: 'var(--ink-soft)' }}>Emotional arc</span>
        <div className="ah-mono flex items-center gap-4 text-[11px]" style={{ color: 'var(--muted)' }}>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-1.5 w-3 rounded-full" style={{ backgroundColor: 'var(--accent)' }} />
            Valence
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="h-0.5 w-3 border-t border-dashed"
              style={{ borderColor: 'rgba(238,240,236,0.5)' }}
            />
            Arousal
          </span>
        </div>
      </div>

      <svg
        viewBox={`0 0 ${w} ${h}`}
        className="h-auto w-full"
        role="img"
        aria-label="Listening arc showing valence and arousal progression across tracks"
      >
        <defs>
          <linearGradient id="arc-fill" x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="rgba(127, 184, 150, 0.22)" />
            <stop offset="100%" stopColor="rgba(127, 184, 150, 0)" />
          </linearGradient>
        </defs>

        <line
          x1={padX}
          y1={yAt(0.5)}
          x2={w - padX}
          y2={yAt(0.5)}
          stroke="rgba(238, 240, 236, 0.08)"
          strokeDasharray="3 5"
        />

        <path d={areaPath} fill="url(#arc-fill)" />
        <path
          d={aroPath}
          fill="none"
          stroke="rgba(238, 240, 236, 0.42)"
          strokeWidth="1.4"
          strokeDasharray="4 4"
        />
        <path d={valPath} fill="none" stroke="#7fb896" strokeWidth="2.1" strokeLinejoin="round" />

        {tracks.map((t, i) => {
          const cx = xAt(i);
          const cy = yAt(t.valence);
          const isActive = activeTrackId === t.id;
          return (
            <g
              key={t.id}
              role="button"
              tabIndex={0}
              aria-label={`Track ${t.position}: ${t.title} by ${t.artist}, valence ${t.valence.toFixed(2)}`}
              onClick={() => onSelectTrack(t.id)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onSelectTrack(t.id);
                }
              }}
              style={{ cursor: 'pointer', outline: 'none' }}
            >
              <circle cx={cx} cy={cy} r={14} fill="transparent" />
              {isActive ? (
                <circle cx={cx} cy={cy} r={9} fill="none" stroke="#7fb896" strokeWidth="1.5" opacity="0.7" />
              ) : null}
              <circle
                cx={cx}
                cy={cy}
                r={isActive ? 5.2 : 3.8}
                fill={isActive ? '#eef0ec' : '#7fb896'}
              />
              <text
                x={cx}
                y={h - 1}
                textAnchor="middle"
                fill={isActive ? '#eef0ec' : '#8c938a'}
                fontSize="10.5"
                fontFamily="JetBrains Mono, monospace"
              >
                {String(t.position).padStart(2, '0')}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}
