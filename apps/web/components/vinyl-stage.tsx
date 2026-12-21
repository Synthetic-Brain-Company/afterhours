'use client';

/**
 * Ambient turntable stage behind the minimal homepage composer.
 * Features a specular-lit spinning LP, mood-reactive lamp halo,
 * pivoting SVG tonearm needle, and vertical pressing edge rails.
 */
const MOOD_GLOW_MAP: Record<string, { primary: string; secondary: string }> = {
  nostalgia: { primary: 'rgba(223, 152, 82, 0.34)', secondary: 'rgba(168, 92, 58, 0.20)' },
  dreamy: { primary: 'rgba(128, 160, 202, 0.30)', secondary: 'rgba(84, 112, 156, 0.18)' },
  intimate: { primary: 'rgba(208, 128, 106, 0.30)', secondary: 'rgba(146, 82, 70, 0.18)' },
  tenderness: { primary: 'rgba(220, 164, 122, 0.30)', secondary: 'rgba(156, 106, 78, 0.18)' },
  peacefulness: { primary: 'rgba(116, 166, 134, 0.30)', secondary: 'rgba(70, 112, 92, 0.18)' },
  wonder: { primary: 'rgba(108, 170, 180, 0.30)', secondary: 'rgba(68, 114, 132, 0.18)' },
  sadness: { primary: 'rgba(104, 128, 162, 0.30)', secondary: 'rgba(62, 78, 108, 0.18)' },
  joyful_activation: { primary: 'rgba(236, 186, 88, 0.34)', secondary: 'rgba(182, 124, 52, 0.20)' },
  tension: { primary: 'rgba(210, 104, 72, 0.32)', secondary: 'rgba(136, 58, 44, 0.18)' },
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
      {/* Dynamic mood-reactive ambient lamp glow */}
      <div
        className="absolute left-1/2 top-[38%] h-[600px] w-[820px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-[110px] transition-all duration-1000"
        style={{
          background: `radial-gradient(circle, ${palette.primary} 0%, ${palette.secondary} 44%, transparent 72%)`,
        }}
      />

      {/* Slowly spinning LP + pivoting tonearm */}
      <div className="absolute left-1/2 top-[52%] h-[680px] w-[680px] -translate-x-1/2 -translate-y-1/2 opacity-[0.62] sm:h-[780px] sm:w-[780px]">
        <svg viewBox="0 0 600 600" className="h-full w-full overflow-visible">
          <defs>
            <radialGradient id="vinyl-sheen" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#1d1915" />
              <stop offset="68%" stopColor="#100e0c" />
              <stop offset="100%" stopColor="#070605" />
            </radialGradient>
            <linearGradient id="vinyl-lamp-arc" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="rgba(244, 238, 228, 0.24)" />
              <stop offset="30%" stopColor="rgba(223, 160, 94, 0.08)" />
              <stop offset="50%" stopColor="transparent" />
              <stop offset="72%" stopColor="rgba(223, 160, 94, 0.06)" />
              <stop offset="100%" stopColor="rgba(244, 238, 228, 0.16)" />
            </linearGradient>
          </defs>

          {/* Spinning disc */}
          <g
            className={`ah-vinyl-spin ${playing ? 'ah-vinyl-spin--active' : ''}`}
            style={{ transformOrigin: '300px 300px' }}
          >
            <circle
              cx="300"
              cy="300"
              r="288"
              fill="url(#vinyl-sheen)"
              stroke="rgba(244,238,228,0.16)"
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
                  stroke={isTrackGap ? 'rgba(244, 238, 228, 0.20)' : 'rgba(244, 238, 228, 0.09)'}
                  strokeWidth={isTrackGap ? '1.05' : '0.6'}
                  strokeDasharray={i % 6 === 0 ? '54 22 18 30' : 'none'}
                />
              );
            })}

            {/* Center label */}
            <circle
              cx="300"
              cy="300"
              r="86"
              fill="#191511"
              stroke="rgba(223,160,94,0.48)"
              strokeWidth="1.2"
            />
            <circle cx="300" cy="300" r="66" fill="none" stroke="rgba(244,238,228,0.14)" strokeWidth="0.7" />
            <text
              x="300"
              y="244"
              textAnchor="middle"
              fill="rgba(244,238,228,0.62)"
              fontSize="9"
              fontFamily="JetBrains Mono, monospace"
              letterSpacing="3"
            >
              AFTERHOURS
            </text>
            <text
              x="300"
              y="362"
              textAnchor="middle"
              fill="rgba(223,160,94,0.82)"
              fontSize="8.5"
              fontFamily="JetBrains Mono, monospace"
              letterSpacing="2.4"
            >
              33⅓ RPM · STEREO
            </text>
            <circle cx="300" cy="300" r="8" fill="#0c0b0a" stroke="rgba(244,238,228,0.34)" strokeWidth="1" />
          </g>

          {/* Minimalist pivoting tonearm (rests off rim when idle, swings onto groove when active) */}
          <g
            className="ah-tonearm"
            style={{ transform: playing ? 'rotate(16deg)' : 'rotate(-4deg)' }}
          >
            {/* Gimbal pivot mount */}
            <circle
              cx="492"
              cy="86"
              r="24"
              fill="#171411"
              stroke="rgba(244,238,228,0.22)"
              strokeWidth="1.2"
            />
            <circle cx="492" cy="86" r="10" fill="#231e19" stroke="rgba(223,160,94,0.55)" strokeWidth="1" />
            {/* Counterweight tail */}
            <line
              x1="492"
              y1="86"
              x2="492"
              y2="52"
              stroke="rgba(244,238,228,0.35)"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <rect x="484" y="42" width="16" height="12" rx="3" fill="#26211c" stroke="rgba(244,238,228,0.28)" strokeWidth="0.9" />
            {/* Arm wand */}
            <path
              d="M 492 86 L 492 222 Q 492 246 474 268 L 456 290"
              fill="none"
              stroke="rgba(244,238,228,0.44)"
              strokeWidth="2.4"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Headshell & cartridge needle */}
            <g transform="translate(456, 290) rotate(36)">
              <rect
                x="-6"
                y="-4"
                width="12"
                height="24"
                rx="2"
                fill="#1f1b17"
                stroke="rgba(223,160,94,0.72)"
                strokeWidth="1"
              />
              <circle cx="0" cy="18" r="2.2" fill="#dfa05e" />
            </g>
          </g>
        </svg>
      </div>

      {/* Vertical Japanese-pressing edge rails (desktop only) */}
      <span className="ah-rail fixed left-5 top-1/2 hidden -translate-y-1/2 rotate-180 xl:block">
        AH—001 / SIDE A
      </span>
      <span className="ah-rail fixed right-5 top-1/2 hidden -translate-y-1/2 xl:block">
        33⅓ RPM &middot; STEREO
      </span>
    </div>
  );
}
