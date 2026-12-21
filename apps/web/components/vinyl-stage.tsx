'use client';

/**
 * Ambient turntable stage behind the minimal homepage composer.
 * Cool studio sage-mint default shifting softly with selected mood.
 */
const MOOD_GLOW_MAP: Record<string, { primary: string; secondary: string }> = {
  nostalgia: { primary: 'rgba(127, 184, 150, 0.28)', secondary: 'rgba(66, 114, 92, 0.16)' },
  dreamy: { primary: 'rgba(126, 162, 198, 0.28)', secondary: 'rgba(72, 102, 140, 0.16)' },
  intimate: { primary: 'rgba(148, 178, 166, 0.26)', secondary: 'rgba(76, 108, 98, 0.16)' },
  tenderness: { primary: 'rgba(136, 188, 158, 0.28)', secondary: 'rgba(72, 118, 96, 0.16)' },
  peacefulness: { primary: 'rgba(116, 176, 142, 0.30)', secondary: 'rgba(62, 108, 86, 0.18)' },
  wonder: { primary: 'rgba(104, 172, 184, 0.30)', secondary: 'rgba(60, 112, 128, 0.18)' },
  sadness: { primary: 'rgba(106, 132, 164, 0.28)', secondary: 'rgba(58, 76, 104, 0.16)' },
  joyful_activation: { primary: 'rgba(146, 204, 164, 0.30)', secondary: 'rgba(78, 132, 102, 0.18)' },
  tension: { primary: 'rgba(182, 122, 116, 0.26)', secondary: 'rgba(108, 66, 64, 0.16)' },
};

export function VinylStage({
  activeMood = 'nostalgia',
  playing = false,
}: {
  activeMood?: string;
  playing?: boolean;
}) {
  const palette = MOOD_GLOW_MAP[activeMood] ?? MOOD_GLOW_MAP.nostalgia;

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <div
        className="absolute left-1/2 top-[40%] h-[600px] w-[820px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-[115px] transition-all duration-1000"
        style={{
          background: `radial-gradient(circle, ${palette.primary} 0%, ${palette.secondary} 45%, transparent 72%)`,
        }}
      />

      <div className="absolute left-1/2 top-[52%] h-[680px] w-[680px] -translate-x-1/2 -translate-y-1/2 opacity-[0.6] sm:h-[780px] sm:w-[780px]">
        <svg viewBox="0 0 600 600" className="h-full w-full overflow-visible">
          <defs>
            <radialGradient id="vinyl-sheen" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#161a17" />
              <stop offset="68%" stopColor="#0e100e" />
              <stop offset="100%" stopColor="#070807" />
            </radialGradient>
            <linearGradient id="vinyl-lamp-arc" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="rgba(238, 240, 236, 0.22)" />
              <stop offset="30%" stopColor="rgba(127, 184, 150, 0.08)" />
              <stop offset="50%" stopColor="transparent" />
              <stop offset="72%" stopColor="rgba(127, 184, 150, 0.06)" />
              <stop offset="100%" stopColor="rgba(238, 240, 236, 0.14)" />
            </linearGradient>
          </defs>

          <g
            className={`ah-vinyl-spin ${playing ? 'ah-vinyl-spin--active' : ''}`}
            style={{ transformOrigin: '300px 300px' }}
          >
            <circle
              cx="300"
              cy="300"
              r="288"
              fill="url(#vinyl-sheen)"
              stroke="rgba(238,240,236,0.14)"
              strokeWidth="1"
            />
            <circle cx="300" cy="300" r="284" fill="url(#vinyl-lamp-arc)" />

            {Array.from({ length: 26 }).map((_, i) => {
              const r = 100 + i * 7.1;
              const isTrackGap = i % 5 === 0;
              return (
                <circle
                  key={i}
                  cx="300"
                  cy="300"
                  r={r}
                  fill="none"
                  stroke={isTrackGap ? 'rgba(238, 240, 236, 0.18)' : 'rgba(238, 240, 236, 0.08)'}
                  strokeWidth={isTrackGap ? '1.05' : '0.6'}
                  strokeDasharray={i % 6 === 0 ? '54 22 18 30' : 'none'}
                />
              );
            })}

            <circle
              cx="300"
              cy="300"
              r="86"
              fill="#131614"
              stroke="rgba(127,184,150,0.44)"
              strokeWidth="1.2"
            />
            <circle cx="300" cy="300" r="66" fill="none" stroke="rgba(238,240,236,0.12)" strokeWidth="0.7" />
            <circle cx="300" cy="300" r="8" fill="#0c0d0c" stroke="rgba(238,240,236,0.32)" strokeWidth="1" />
          </g>

          <g
            className="ah-tonearm"
            style={{ transform: playing ? 'rotate(16deg)' : 'rotate(-4deg)' }}
          >
            <circle
              cx="492"
              cy="86"
              r="24"
              fill="#141715"
              stroke="rgba(238,240,236,0.20)"
              strokeWidth="1.2"
            />
            <circle cx="492" cy="86" r="10" fill="#1d221e" stroke="rgba(127,184,150,0.55)" strokeWidth="1" />
            <line
              x1="492"
              y1="86"
              x2="492"
              y2="52"
              stroke="rgba(238,240,236,0.34)"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <rect x="484" y="42" width="16" height="12" rx="3" fill="#202522" stroke="rgba(238,240,236,0.26)" strokeWidth="0.9" />
            <path
              d="M 492 86 L 492 222 Q 492 246 474 268 L 456 290"
              fill="none"
              stroke="rgba(238,240,236,0.42)"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <g transform="translate(456, 290) rotate(36)">
              <rect
                x="-6"
                y="-4"
                width="12"
                height="24"
                rx="2"
                fill="#191d1a"
                stroke="rgba(127,184,150,0.72)"
                strokeWidth="1"
              />
              <circle cx="0" cy="18" r="2.2" fill="#7fb896" />
            </g>
          </g>
        </svg>
      </div>
    </div>
  );
}
