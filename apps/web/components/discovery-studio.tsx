'use client';

import { useState, type FormEvent } from 'react';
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

const LOADING_STAGES = [
  'Reading mood and constraints',
  'Matching reference song',
  'Building emotion vector',
  'Sequencing listening arc',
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

export function DiscoveryStudio() {
  const router = useRouter();
  const [draft, setDraft] = useState<DiscoveryRequestDraft>(DEFAULT_DRAFT);
  const [showOptions, setShowOptions] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadingStage, setLoadingStage] = useState<number | null>(null);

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

    try {
      window.sessionStorage.setItem(
        EPHEMERAL_SESSION_KEY,
        JSON.stringify({ ...draft, prompt: trimmed })
      );
      window.sessionStorage.removeItem(EPHEMERAL_EXTRACTION_KEY);
    } catch {
      // sessionStorage may be disabled in strict private browsing; /results falls back safely.
    }

    try {
      const response = await fetch('/api/discover', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...draft, prompt: trimmed }),
      });

      const payload = (await response.json()) as { error?: string };

      if (!response.ok) {
        setLoadingStage(null);
        setError(payload.error ?? 'Could not process your description. Try again.');
        return;
      }

      setLoadingStage(1);
      try {
        window.sessionStorage.setItem(EPHEMERAL_EXTRACTION_KEY, JSON.stringify(payload));
      } catch {
        // noop
      }

      window.setTimeout(() => setLoadingStage(2), 180);
      window.setTimeout(() => setLoadingStage(3), 360);
      window.setTimeout(() => {
        router.push('/results');
      }, 540);
    } catch {
      setLoadingStage(null);
      setError('Network error while calling /api/discover. Try again.');
    }
  };

  const activeFilterCount =
    (draft.constraints.avoidExcessiveSadness ? 1 : 0) +
    (draft.constraints.avoidHighTempoPeaks ? 1 : 0) +
    (draft.constraints.instrumentalFriendly ? 1 : 0);

  return (
    <div className="flex flex-col gap-5">
      <form
        onSubmit={handleSubmit}
        noValidate
        className="rounded-2xl border p-5 sm:p-6"
        style={{
          backgroundColor: 'var(--surface-elevated)',
          borderColor: 'var(--line)',
          boxShadow: '0 8px 30px rgba(20, 20, 19, 0.04)',
        }}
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
          className="w-full resize-none border-0 bg-transparent text-[16.5px] leading-[1.5] outline-none placeholder:opacity-55 sm:text-[17.5px]"
          style={{ color: 'var(--ink)' }}
        />

        {error ? (
          <p
            id="ah-prompt-error"
            role="alert"
            className="mt-2 text-[14px] font-medium"
            style={{ color: '#991b1b' }}
          >
            {error}
          </p>
        ) : null}

        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Mood tags">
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
            className="mt-5 grid gap-5 border-t pt-5 sm:grid-cols-2"
            style={{ borderColor: 'var(--line)' }}
          >
            <div>
              <p className="mb-2.5 text-[12px] font-medium uppercase tracking-[0.04em]" style={{ color: 'var(--muted)' }}>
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
                      className="rounded-xl border px-3 py-2 text-left text-[13px] font-medium transition-colors"
                      style={{
                        borderColor: selected ? 'var(--accent)' : 'var(--line)',
                        backgroundColor: selected ? 'var(--accent-soft)' : 'var(--bg)',
                        color: 'var(--ink)',
                        cursor: 'pointer',
                      }}
                    >
                      {REGULATION_MODE_META[mode].label}
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-[13px]" style={{ color: 'var(--muted)' }}>
                {REGULATION_MODE_META[draft.regulationMode].description}
              </p>
            </div>

            <div>
              <p className="mb-2.5 text-[12px] font-medium uppercase tracking-[0.04em]" style={{ color: 'var(--muted)' }}>
                Constraints
              </p>
              <div className="flex flex-col gap-2.5 text-[14px]">
                <label className="inline-flex cursor-pointer items-center gap-2.5">
                  <input
                    type="checkbox"
                    checked={draft.constraints.avoidExcessiveSadness}
                    disabled={loadingStage !== null}
                    onChange={(e) =>
                      setDraft((prev) => ({
                        ...prev,
                        constraints: { ...prev.constraints, avoidExcessiveSadness: e.target.checked },
                      }))
                    }
                    className="h-4 w-4 accent-[#1f6b3a]"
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
                        constraints: { ...prev.constraints, avoidHighTempoPeaks: e.target.checked },
                      }))
                    }
                    className="h-4 w-4 accent-[#1f6b3a]"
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
                        constraints: { ...prev.constraints, instrumentalFriendly: e.target.checked },
                      }))
                    }
                    className="h-4 w-4 accent-[#1f6b3a]"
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
            className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 border-t pt-4 text-[13.5px]"
            style={{ borderColor: 'var(--line)' }}
          >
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
                borderColor: showOptions ? 'var(--ink)' : 'var(--line)',
                backgroundColor: 'transparent',
                color: 'var(--ink)',
              }}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" aria-hidden="true" />
              Preferences
              {activeFilterCount > 0 ? (
                <span className="ah-mono" style={{ color: 'var(--accent)' }}>
                  ({REGULATION_MODE_META[draft.regulationMode].label} · {activeFilterCount})
                </span>
              ) : null}
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform ${showOptions ? 'rotate-180' : ''}`}
                aria-hidden="true"
              />
            </button>
            <span className="ah-mono hidden sm:inline" style={{ color: 'var(--muted)' }}>
              {draft.prompt.length}/{MAX_PROMPT_LENGTH}
            </span>
          </div>

          <button className="ah-btn-primary w-full sm:w-auto" type="submit" disabled={loadingStage !== null}>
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
        <span style={{ color: 'var(--muted)' }}>Try:</span>
        {EXAMPLE_PROMPTS.map((example) => (
          <button
            key={example.id}
            type="button"
            onClick={() => applyExample(example)}
            className="cursor-pointer rounded-full border px-3 py-1.5 font-medium transition-colors hover:border-[#141413]"
            style={{
              borderColor: 'var(--line)',
              backgroundColor: 'transparent',
              color: 'var(--ink)',
            }}
          >
            {example.label}
          </button>
        ))}
      </div>
    </div>
  );
}
