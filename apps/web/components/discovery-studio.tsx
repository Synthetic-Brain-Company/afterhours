'use client';

import { useEffect, useState, type FormEvent, type PointerEvent } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Check, ChevronDown, Loader2, SlidersHorizontal } from 'lucide-react';
import {
  MAX_PROMPT_LENGTH,
  type DiscoveryRequestDraft,
  type MoodRegulationMode,
} from '@afterhours/shared';
import {
  EPHEMERAL_EXTRACTION_KEY,
  EPHEMERAL_SESSION_KEY,
  EXAMPLE_PROMPTS,
  MOOD_TAG_OPTIONS,
  REGULATION_MODE_META,
} from '@/lib/preview-catalogue';
import { analyseInBrowser } from '@/lib/browser-ai/factory';
import type { ModelLoadProgress } from '@/lib/browser-ai/provider';
import { toPreferenceProfile } from '@/lib/browser-ai/schemas';
import { VinylStage } from '@/components/vinyl-stage';

const LOADING_STAGES = [
  'Reading mood on device',
  'Searching pgvector',
  'Sequencing arc',
] as const;

const DEFAULT_DRAFT: DiscoveryRequestDraft = {
  prompt: '',
  moodTags: ['nostalgia', 'dreamy'],
  regulationMode: 'maintain',
  constraints: {
    avoidExcessiveSadness: true,
    avoidHighTempoPeaks: false,
    instrumentalFriendly: false,
  },
};

export function DiscoveryExperience() {
  const router = useRouter();
  const [draft, setDraft] = useState<DiscoveryRequestDraft>(DEFAULT_DRAFT);
  const [showOptions, setShowOptions] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingStage, setLoadingStage] = useState<number | null>(null);
  const [modelStatus, setModelStatus] = useState<string | null>(null);

  const activeMood = draft.moodTags[draft.moodTags.length - 1] ?? 'nostalgia';
  const isTurntableActive = draft.prompt.trim().length > 0 || loadingStage !== null;

  // Tie header equalizer cadence gently to selected mood.
  useEffect(() => {
    const slowMoods = new Set(['peacefulness', 'tenderness', 'intimate', 'sadness']);
    const briskMoods = new Set(['joyful_activation', 'tension']);
    const tempo = briskMoods.has(activeMood)
      ? 'brisk'
      : slowMoods.has(activeMood)
      ? 'slow'
      : 'normal';
    document.documentElement.dataset.moodTempo = tempo;
    return () => {
      delete document.documentElement.dataset.moodTempo;
    };
  }, [activeMood]);

  const handleCardPointerMove = (event: PointerEvent<HTMLFormElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    event.currentTarget.style.setProperty('--mx', `${x}px`);
    event.currentTarget.style.setProperty('--my', `${y}px`);
  };

  const toggleTag = (tagId: string) => {
    setDraft((prev) => {
      const exists = prev.moodTags.includes(tagId);
      return {
        ...prev,
        moodTags: exists ? prev.moodTags.filter((t) => t !== tagId) : [...prev.moodTags, tagId],
      };
    });
  };

  const applyExample = (example: (typeof EXAMPLE_PROMPTS)[number]) => {
    setDraft({
      prompt: example.prompt,
      moodTags: [...example.moodTags],
      regulationMode: example.regulationMode,
      constraints: { ...example.constraints },
    });
    setError(null);
  };

  const setMode = (mode: MoodRegulationMode) => {
    setDraft((prev) => ({ ...prev, regulationMode: mode }));
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = draft.prompt.trim();

    if (trimmed.length < 4) {
      setError('Describe a song, artist, or feeling first.');
      return;
    }

    if (trimmed.length > MAX_PROMPT_LENGTH) {
      setError(`Keep descriptions under ${MAX_PROMPT_LENGTH} characters.`);
      return;
    }

    setError(null);
    setLoadingStage(0);
    setModelStatus('Preparing local model');

    try {
      window.sessionStorage.setItem(
        EPHEMERAL_SESSION_KEY,
        JSON.stringify({ ...draft, prompt: trimmed })
      );
      window.sessionStorage.removeItem(EPHEMERAL_EXTRACTION_KEY);
    } catch {
      // sessionStorage may be disabled; /results falls back safely.
    }

    try {
      // Step 1: Parse natural language fully inside the browser.
      const { preferences } = await analyseInBrowser(trimmed, {
        onProgress: (p: ModelLoadProgress) => {
          if (p.message) setModelStatus(p.message);
        },
      });
      const profile = toPreferenceProfile(preferences);

      // Step 2: Send ONLY compact structured preferences (never the raw prompt).
      setLoadingStage(1);
      setModelStatus(
        preferences.engine_used === 'transformers-webgpu'
          ? 'Analyzed on device · WebGPU'
          : preferences.engine_used === 'transformers-wasm'
          ? 'Analyzed on device · WASM'
          : 'Analyzed on device · Rules'
      );

      const response = await fetch('/api/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          moodTags: draft.moodTags,
          regulationMode: draft.regulationMode,
          constraints: draft.constraints,
          profile,
          engineUsed: preferences.engine_used,
          modelId: preferences.model_id,
        }),
      });

      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        setLoadingStage(null);
        setModelStatus(null);
        setError(payload.error ?? 'Could not retrieve recommendations. Try again.');
        return;
      }

      setLoadingStage(2);
      try {
        window.sessionStorage.setItem(EPHEMERAL_EXTRACTION_KEY, JSON.stringify(payload));
      } catch {
        // noop
      }

      window.setTimeout(() => {
        router.push('/results');
      }, 260);
    } catch (err) {
      setLoadingStage(null);
      setModelStatus(null);
      setError(
        err instanceof Error
          ? err.message
          : 'Could not process your description. Try again.'
      );
    }
  };

  const activeFilterCount =
    (draft.constraints.avoidExcessiveSadness ? 1 : 0) +
    (draft.constraints.avoidHighTempoPeaks ? 1 : 0) +
    (draft.constraints.instrumentalFriendly ? 1 : 0);

  return (
    <main id="top" className="relative flex min-h-[calc(100vh-134px)] items-center py-8 sm:py-12">
      <VinylStage activeMood={activeMood} playing={isTurntableActive} />

      <div className="ah-wrap-narrow relative z-10 flex flex-col gap-6">
        <div className="flex flex-col items-center text-center">
          <h1
            className="ah-serif text-[clamp(2.9rem,6.8vw,5.2rem)] leading-[0.98] tracking-[-0.025em]"
            style={{ color: 'var(--ink)' }}
          >
            Find music by{' '}
            <em className="italic" style={{ color: 'var(--accent)' }}>
              how it feels.
            </em>
          </h1>

          <p
            className="mt-3 max-w-[44ch] text-[15.5px] leading-[1.55] sm:text-[17px]"
            style={{ color: 'var(--muted)' }}
          >
            Describe a song, artist, or mood.
          </p>
        </div>

        <form
          onSubmit={handleSubmit}
          onPointerMove={handleCardPointerMove}
          noValidate
          className="ah-sleeve-card p-5 sm:p-6"
        >
          <label htmlFor="ah-prompt-input" className="sr-only">
            Describe a song, artist, or desired mood
          </label>
          <textarea
            id="ah-prompt-input"
            rows={2}
            value={draft.prompt}
            maxLength={MAX_PROMPT_LENGTH}
            onChange={(e) => {
              setDraft((prev) => ({ ...prev, prompt: e.target.value }));
              if (error) setError(null);
            }}
            placeholder="Long Blue Light by Leif Vollebekk — nostalgic, dreamy, not too depressing..."
            disabled={loadingStage !== null}
            aria-invalid={error ? 'true' : undefined}
            aria-describedby={error ? 'ah-prompt-error' : undefined}
            className="w-full resize-none border-0 bg-transparent text-[16.5px] leading-[1.55] outline-none placeholder:text-[#6e756d] sm:text-[18px]"
            style={{ color: 'var(--ink)' }}
          />

          {error ? (
            <p
              id="ah-prompt-error"
              role="alert"
              className="mt-2 text-[13.5px] font-medium"
              style={{ color: '#f28b82' }}
            >
              {error}
            </p>
          ) : null}

          <div className="mt-4 flex flex-wrap justify-center gap-1.5" role="group" aria-label="Mood tags">
            {MOOD_TAG_OPTIONS.map((tag) => (
              <button
                key={tag.id}
                type="button"
                className="ah-pill"
                aria-pressed={draft.moodTags.includes(tag.id)}
                disabled={loadingStage !== null}
                onClick={() => toggleTag(tag.id)}
              >
                {tag.label}
              </button>
            ))}
          </div>

          {showOptions ? (
            <div
              className="ah-drawer-enter mt-5 grid gap-5 border-t pt-5 sm:grid-cols-2"
              style={{ borderColor: 'var(--line)' }}
            >
              <div>
                <p
                  className="mb-2.5 text-[13px] font-medium"
                  style={{ color: 'var(--muted)' }}
                >
                  Mood direction
                </p>
                <div className="grid grid-cols-2 gap-2" role="group" aria-label="Mood regulation mode">
                  {(Object.keys(REGULATION_MODE_META) as MoodRegulationMode[]).map((mode) => {
                    const selected = draft.regulationMode === mode;
                    return (
                      <button
                        key={mode}
                        type="button"
                        aria-pressed={selected}
                        disabled={loadingStage !== null}
                        onClick={() => setMode(mode)}
                        className="cursor-pointer rounded-xl border px-3 py-2 text-left text-[13px] font-medium transition-colors"
                        style={{
                          borderColor: selected ? 'var(--accent)' : 'var(--line)',
                          backgroundColor: selected
                            ? 'var(--accent-soft)'
                            : 'rgba(238, 240, 236, 0.03)',
                          color: 'var(--ink)',
                        }}
                      >
                        {REGULATION_MODE_META[mode].label}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-2 text-[12.5px]" style={{ color: 'var(--muted)' }}>
                  {REGULATION_MODE_META[draft.regulationMode].description}
                </p>
              </div>

              <div>
                <p
                  className="mb-2.5 text-[13px] font-medium"
                  style={{ color: 'var(--muted)' }}
                >
                  Constraints
                </p>
                <div className="flex flex-col gap-2.5 text-[14px]" style={{ color: 'var(--ink-soft)' }}>
                  <label className="inline-flex cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={draft.constraints.avoidExcessiveSadness}
                      disabled={loadingStage !== null}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          constraints: {
                            ...prev.constraints,
                            avoidExcessiveSadness: e.target.checked,
                          },
                        }))
                      }
                      className="h-4 w-4 accent-[#7fb896]"
                    />
                    <span>Avoid excessive sadness</span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={draft.constraints.avoidHighTempoPeaks}
                      disabled={loadingStage !== null}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          constraints: {
                            ...prev.constraints,
                            avoidHighTempoPeaks: e.target.checked,
                          },
                        }))
                      }
                      className="h-4 w-4 accent-[#7fb896]"
                    />
                    <span>No high-tempo peaks</span>
                  </label>
                  <label className="inline-flex cursor-pointer items-center gap-2.5">
                    <input
                      type="checkbox"
                      checked={draft.constraints.instrumentalFriendly}
                      disabled={loadingStage !== null}
                      onChange={(e) =>
                        setDraft((prev) => ({
                          ...prev,
                          constraints: {
                            ...prev.constraints,
                            instrumentalFriendly: e.target.checked,
                          },
                        }))
                      }
                      className="h-4 w-4 accent-[#7fb896]"
                    />
                    <span>Instrumental friendly</span>
                  </label>
                </div>
              </div>
            </div>
          ) : null}

          {loadingStage !== null ? (
            <div
              role="status"
              aria-live="polite"
              className="mt-5 flex flex-col gap-2 border-t pt-4 text-[13px]"
              style={{ borderColor: 'var(--line)' }}
            >
              <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
                {LOADING_STAGES.map((label, idx) => {
                  const isDone = idx < loadingStage;
                  const isActive = idx === loadingStage;
                  return (
                    <span
                      key={label}
                      className="inline-flex items-center gap-1.5"
                      style={{
                        color: isDone ? 'var(--accent)' : isActive ? 'var(--ink)' : 'var(--muted)',
                        fontWeight: isActive ? 500 : 400,
                      }}
                    >
                      {isDone ? (
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : isActive ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                      ) : null}
                      {label}
                    </span>
                  );
                })}
              </div>
              {modelStatus ? (
                <p className="ah-mono text-[11.5px]" style={{ color: 'var(--muted)' }}>
                  {modelStatus}
                </p>
              ) : null}
            </div>
          ) : null}

          <div
            className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t pt-4"
            style={{ borderColor: 'var(--line)' }}
          >
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowOptions((v) => !v)}
                aria-expanded={showOptions}
                className="inline-flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-2 text-[13px] font-medium transition-colors"
                style={{
                  borderColor: showOptions ? 'var(--accent)' : 'var(--line)',
                  backgroundColor: 'rgba(238, 240, 236, 0.03)',
                  color: 'var(--ink-soft)',
                }}
              >
                <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
                Preferences
                <span className="ah-mono" style={{ color: 'var(--accent)' }}>
                  {REGULATION_MODE_META[draft.regulationMode].label}
                  {activeFilterCount > 0 ? ` · ${activeFilterCount}` : ''}
                </span>
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform ${showOptions ? 'rotate-180' : ''}`}
                  aria-hidden="true"
                />
              </button>
              <span className="ah-mono hidden sm:inline" style={{ color: 'var(--muted)' }}>
                {draft.prompt.length}/{MAX_PROMPT_LENGTH}
              </span>
            </div>

            <button
              className="ah-btn-primary w-full sm:w-auto"
              type="submit"
              disabled={loadingStage !== null}
            >
              {loadingStage !== null ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Building
                </>
              ) : (
                <>
                  Build sequence
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </>
              )}
            </button>
          </div>
        </form>

        <div className="flex flex-wrap items-center justify-center gap-2 text-[13px]">
          {EXAMPLE_PROMPTS.map((example) => (
            <button
              key={example.id}
              type="button"
              onClick={() => applyExample(example)}
              className="cursor-pointer rounded-full border px-3 py-1.5 font-medium transition-colors hover:border-[#7fb896]/60 hover:text-[#eef0ec]"
              style={{
                borderColor: 'var(--line)',
                backgroundColor: 'rgba(238, 240, 236, 0.03)',
                color: 'var(--ink-soft)',
              }}
            >
              {example.label}
            </button>
          ))}
        </div>
      </div>
    </main>
  );
}
