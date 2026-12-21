/**
 * Deterministic generative record-sleeve artwork derived from real track features.
 * On row hover, a dark mini vinyl disc slides out from the right edge.
 */
export function SleeveArt({
  position,
  valence,
  arousal,
  acousticness,
  tempoBpm,
}: {
  position: number;
  valence: number;
  arousal: number;
  acousticness: number;
  tempoBpm: number;
}) {
  // Cool studio analog sleeve palette: slate, sage, pine, teal, sea-glass, charcoal (no yellow, no violet).
  const palette = [
    { base: 152, accent: 144 },
    { base: 196, accent: 184 },
    { base: 168, accent: 156 },
    { base: 208, accent: 198 },
    { base: 140, accent: 154 },
    { base: 180, accent: 168 },
  ];
  const pick = palette[(position - 1 + Math.round(valence * 5)) % palette.length];
  const baseHue = pick.base;
  const accentHue = pick.accent;
  const sat = Math.round(28 + arousal * 32);
  const sunY = Math.round(58 - arousal * 28);
  const ringCount = Math.max(3, Math.min(6, Math.round(acousticness * 6)));
  const grooveAngle = (tempoBpm * 17 + position * 41) % 360;

  return (
    <div className="relative h-14 w-14 shrink-0 sm:h-16 sm:w-16" aria-hidden="true">
      {/* Peeking mini vinyl disc behind the square sleeve */}
      <div
        className="ah-sleeve-disc absolute inset-y-[5px] right-0 h-[calc(100%-10px)] w-[calc(100%-10px)] rounded-full border"
        style={{
          background:
            'radial-gradient(circle, #7fb896 0 11%, #161b18 12% 24%, #0c0d0c 25% 100%)',
          borderColor: 'rgba(238, 240, 236, 0.22)',
          boxShadow: 'inset 0 0 0 4px rgba(238, 240, 236, 0.04)',
        }}
      />

      {/* Square record sleeve */}
      <div
        className="relative z-10 h-full w-full overflow-hidden rounded-lg border"
        style={{
          borderColor: 'rgba(238, 240, 236, 0.18)',
          background: `linear-gradient(155deg, hsl(${baseHue} ${sat}% 16%), hsl(${accentHue} ${sat + 8}% 9%))`,
          boxShadow: '0 6px 18px rgba(0, 0, 0, 0.4)',
        }}
      >
        <svg viewBox="0 0 64 64" className="h-full w-full">
          <defs>
            <radialGradient id={`g-${position}-${baseHue}`} cx="50%" cy={`${sunY}%`} r="62%">
              <stop
                offset="0%"
                stopColor={`hsl(${accentHue} ${Math.min(72, sat + 28)}% 66%)`}
                stopOpacity="0.88"
              />
              <stop
                offset="48%"
                stopColor={`hsl(${baseHue} ${sat + 14}% 34%)`}
                stopOpacity="0.45"
              />
              <stop offset="100%" stopColor="transparent" />
            </radialGradient>
          </defs>
          <rect width="64" height="64" fill={`url(#g-${position}-${baseHue})`} />
          <g transform={`rotate(${grooveAngle} 32 32)`}>
            {Array.from({ length: ringCount }).map((_, idx) => {
              const r = 10 + idx * 4.5;
              return (
                <circle
                  key={idx}
                  cx="32"
                  cy="32"
                  r={r}
                  fill="none"
                  stroke="rgba(238, 240, 236, 0.16)"
                  strokeWidth="0.6"
                  strokeDasharray={idx % 2 === 0 ? 'none' : '14 8'}
                />
              );
            })}
          </g>
          <circle cx="32" cy="32" r="2.2" fill="#eef0ec" fillOpacity="0.85" />
        </svg>
        <span
          className="ah-mono absolute bottom-1 right-1.5 text-[10px] font-medium leading-none"
          style={{ color: 'rgba(238, 240, 236, 0.88)', textShadow: '0 1px 4px rgba(0,0,0,0.75)' }}
        >
          {String(position).padStart(2, '0')}
        </span>
      </div>
    </div>
  );
}
