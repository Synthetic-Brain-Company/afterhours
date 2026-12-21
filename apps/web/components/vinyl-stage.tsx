'use client';

/**
 * Ambient atmospheric vinyl-groove stage behind the minimal homepage composer.
 * Shifts warm halo hue subtly based on the listener's selected mood tag.
 */
const MOOD_GLOW_MAP: Record<string, { primary: string; secondary: string }> = {
  nostalgia: { primary: 'rgba(223, 152, 82, 0.30)', secondary: 'rgba(168, 92, 58, 0.18)' },
  dreamy: { primary: 'rgba(130, 158, 198, 0.28)', secondary: 'rgba(92, 114, 158, 0.18)' },
  intimate: { primary: 'rgba(204, 128, 108, 0.28)', secondary: 'rgba(148, 86, 74, 0.18)' },
  tenderness: { primary: 'rgba(218, 162, 122, 0.28)', secondary: 'rgba(156, 106, 78, 0.18)' },
  peacefulness: { primary: 'rgba(116, 164, 134, 0.28)', secondary: 'rgba(72, 112, 92, 0.18)' },
  wonder: { primary: 'rgba(112, 168, 178, 0.28)', secondary: 'rgba(72, 116, 134, 0.18)' },
  sadness: { primary: 'rgba(110, 128, 162, 0.28)', secondary: 'rgba(66, 76, 106, 0.18)' },
  joyful_activation: { primary: 'rgba(232, 184, 88, 0.32)', secondary: 'rgba(182, 124, 52, 0.18)' },
  tension: { primary: 'rgba(206, 102, 74, 0.28)', secondary: 'rgba(136, 58, 44, 0.18)' },
};

export function VinylStage({ activeMood = 'nostalgia' }: { activeMood?: string }) {
  const palette = MOOD_GLOW_MAP[activeMood] ?? MOOD_GLOW_MAP.nostalgia;

  return (
    <div
      className="pointer-events-none absolute inset-0 overflow-hidden"
      aria-hidden="true"
    >
      {/* Dynamic mood-reactive ambient lamp glow */}
      <div
        className="absolute left-1/2 top-[34%] h-[560px] w-[760px] -translate-x-1/2 -translate-y-1/2 rounded-full blur-[110px] transition-all duration-1000"
        style={{
          background: `radial-gradient(circle, ${palette.primary} 0%, ${palette.secondary} 45%, transparent 72%)`,
        }}
      />

      {/* Slowly turning concentric vinyl record rising behind the composer */}
      <div className="absolute left-1/2 top-[52%] h-[680px] w-[680px] -translate-x-1/2 -translate-y-1/2 opacity-[0.42] sm:h-[780px] sm:w-[780px]">
        <svg viewBox="0 0 600 600" className="ah-vinyl-spin h-full w-full">
          <defs>
            <radialGradient id="vinyl-sheen" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#1b1814" />
              <stop offset="68%" stopColor="#0f0e0c" />
              <stop offset="100%" stopColor="#080706" />
            </radialGradient>
            <linearGradient id="vinyl-light" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="rgba(244, 238, 228, 0.14)" />
              <stop offset="48%" stopColor="transparent" />
              <stop offset="52%" stopColor="transparent" />
              <stop offset="100%" stopColor="rgba(244, 238, 228, 0.10)" />
            </linearGradient>
          </defs>

          <circle cx="300" cy="300" r="290" fill="url(#vinyl-sheen)" stroke="rgba(244,238,228,0.12)" strokeWidth="1" />
          <circle cx="300" cy="300" r="286" fill="url(#vinyl-light)" />

          {Array.from({ length: 24 }).map((_, i) => {
            const r = 104 + i * 7.6;
            const subtle = i % 5 === 0 ? 0.18 : 0.08;
            return (
              <circle
                key={i}
                cx="300"
                cy="300"
                r={r}
                fill="none"
                stroke={`rgba(244, 238, 228, ${subtle})`}
                strokeWidth={i % 6 === 0 ? '1' : '0.6'}
                strokeDasharray={i % 7 === 0 ? '42 18 12 24' : 'none'}
              />
            );
          })}

          {/* Center label ring */}
          <circle cx="300" cy="300" r="88" fill="#181410" stroke="rgba(223,160,94,0.38)" strokeWidth="1.2" />
          <circle cx="300" cy="300" r="68" fill="none" stroke="rgba(244,238,228,0.12)" strokeWidth="0.7" />
          <text
            x="300"
            y="246"
            textAnchor="middle"
            fill="rgba(244,238,228,0.55)"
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
            fill="rgba(223,160,94,0.75)"
            fontSize="8.5"
            fontFamily="JetBrains Mono, monospace"
            letterSpacing="2.4"
          >
            33⅓ RPM · STEREO
          </text>
          <circle cx="300" cy="300" r="8" fill="#0c0b0a" stroke="rgba(244,238,228,0.28)" strokeWidth="1" />
        </svg>
      </div>

      {/* Subtle corner edge catalog stamps */}
      <div
        className="ah-mono hidden justify-between px-8 pt-6 text-[10.5px] uppercase tracking-[0.14em] opacity-45 lg:flex"
        style={{ color: 'var(--muted)' }}
      >
        <span>AH—001 / SIDE A</span>
        <span>GEMS-9 &middot; CIRCUMPLEX &middot; MUSIC-5</span>
      </div>
    </div>
  );
}
