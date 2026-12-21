'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';

export interface RunInspectorPayload {
  run: Record<string, unknown>;
  trace: Record<string, unknown> | null;
  candidates: Array<Record<string, unknown>>;
  results: Array<Record<string, unknown>>;
  feedback: Record<string, unknown> | null;
  events: Array<Record<string, unknown>>;
}

export function RunInspectorClient({ data }: { data: RunInspectorPayload }) {
  const { run, trace, candidates, results, feedback, events } = data;
  const [candidateFilter, setCandidateFilter] = useState<'all' | 'selected' | 'rejected'>('all');

  const reqJson = (trace?.request_payload_json as Record<string, unknown> | null) ?? {};
  const browserJson = (trace?.browser_ai_json as Record<string, unknown> | null) ?? {};
  const engineJson = (trace?.engine_input_json as Record<string, unknown> | null) ?? {};
  const playlistJson = (trace?.playlist_result_json as Record<string, unknown> | null) ?? {};

  const extractedEmotions = (browserJson.extracted_emotions as Record<string, number> | undefined) ?? {};
  const extractedMusic = (browserJson.extracted_musical_preferences as Record<string, number> | undefined) ?? {};
  const semanticScores = (browserJson.semantic_scores as Record<string, number> | undefined) ?? {};
  const keywordScores = (browserJson.keyword_scores as Record<string, number> | undefined) ?? {};
  const blendedScores = (browserJson.blended_scores as Record<string, number> | undefined) ?? {};
  const refRes = (engineJson.reference_resolution as Record<string, unknown> | undefined) ?? {};
  const channelCounts = (engineJson.channel_counts as Record<string, number> | undefined) ?? {};

  const filteredCandidates = candidates.filter((c) => {
    if (candidateFilter === 'selected') return Boolean(c.selected);
    if (candidateFilter === 'rejected') return !c.selected;
    return true;
  });

  const selectedCandidates = candidates
    .filter((c) => Boolean(c.selected))
    .sort((a, b) => Number(a.final_position ?? 99) - Number(b.final_position ?? 99));

  return (
    <div className="flex flex-col gap-10">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b pb-6" style={{ borderColor: 'var(--line)' }}>
        <div>
          <Link href="/admin" className="inline-flex items-center gap-1.5 text-[13.5px] no-underline hover:underline" style={{ color: 'var(--muted)' }}>
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to dashboard
          </Link>
          <h1 className="ah-serif mt-3 text-[clamp(1.9rem,3.6vw,2.8rem)] leading-tight">
            Run {String(run.id).slice(0, 8)}
          </h1>
          <p className="ah-mono mt-1 text-[12px]" style={{ color: 'var(--muted)' }}>
            {String(run.id)} · {String(run.created_at)} · status={String(run.status)} · {String(run.latency_ms)} ms
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <span className="ah-meta-pill ah-meta-pill--accent">{String(run.algorithm_version)}</span>
          <span className="ah-meta-pill">{String(run.ai_model ?? 'deterministic-rules')}</span>
          <span className="ah-meta-pill">{String(run.inference_backend ?? 'rules')}</span>
        </div>
      </header>

      {/* 1. Original Request */}
      <section className="rounded-2xl border p-6" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}>
        <h2 className="ah-serif text-[1.5rem] mb-4">1. Original Request & Consent</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 text-[13.5px]">
          <div>
            <span className="block text-[12px]" style={{ color: 'var(--muted)' }}>Prompt retention</span>
            <span>{run.prompt_consented ? 'Consented (30d TTL)' : 'Not retained (no visitor consent)'}</span>
          </div>
          <div>
            <span className="block text-[12px]" style={{ color: 'var(--muted)' }}>Listening / Regulation mode</span>
            <span className="ah-mono">{String(reqJson.listening_mode ?? run.listening_mode ?? '—')} · {String(reqJson.mood_regulation_mode ?? run.mood_regulation_mode ?? '—')}</span>
          </div>
          <div>
            <span className="block text-[12px]" style={{ color: 'var(--muted)' }}>Requested genres / region / era</span>
            <span className="ah-mono">
              {Array.isArray(reqJson.requested_genres) && reqJson.requested_genres.length ? reqJson.requested_genres.join(', ') : '—'}
              {Array.isArray(reqJson.requested_languages) && reqJson.requested_languages.length ? ` · lang=${reqJson.requested_languages.join(',')}` : ''}
              {reqJson.requested_era ? ` · ${reqJson.requested_era}s` : ''}
            </span>
          </div>
        </div>
        {trace?.raw_prompt ? (
          <p className="mt-4 rounded-xl border p-3.5 text-[14px]" style={{ borderColor: 'var(--line)', color: 'var(--ink)' }}>
            “{String(trace.raw_prompt)}”
          </p>
        ) : null}
      </section>

      {/* 2. Browser AI Analysis & 3. Extracted Preference Profile */}
      <section className="grid gap-6 lg:grid-cols-12">
        <div className="rounded-2xl border p-6 lg:col-span-6" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}>
          <h2 className="ah-serif text-[1.5rem] mb-4">2. Browser Model Analysis</h2>
          <dl className="divide-y text-[13px] mb-5" style={{ borderColor: 'var(--line)' }}>
            <div className="flex justify-between py-2" style={{ borderColor: 'var(--line)' }}>
              <dt style={{ color: 'var(--muted)' }}>Provider / Model / Backend</dt>
              <dd className="ah-mono">{String(browserJson.model_provider ?? '—')} / {String(browserJson.model_name ?? 'rules')} / {String(browserJson.inference_backend ?? '—')}</dd>
            </div>
            <div className="flex justify-between py-2" style={{ borderColor: 'var(--line)' }}>
              <dt style={{ color: 'var(--muted)' }}>Init / Inference time</dt>
              <dd className="ah-mono">{String(browserJson.init_time_ms ?? 0)} ms / {String(browserJson.inference_time_ms ?? 0)} ms</dd>
            </div>
            <div className="flex justify-between py-2" style={{ borderColor: 'var(--line)' }}>
              <dt style={{ color: 'var(--muted)' }}>Fallback triggered</dt>
              <dd className="ah-mono">{Boolean((browserJson.fallback_status as Record<string, unknown> | undefined)?.triggered) ? `yes (${String((browserJson.fallback_status as Record<string, unknown>).reason ?? 'fallback')})` : 'no'}</dd>
            </div>
          </dl>

          <h3 className="text-[13px] font-medium mb-2" style={{ color: 'var(--muted)' }}>Semantic vs Keyword vs Blended Emotion Scores</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead>
                <tr className="border-b" style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}>
                  <th className="py-1.5">Dimension</th>
                  <th className="py-1.5">Semantic</th>
                  <th className="py-1.5">Keyword</th>
                  <th className="py-1.5">Blended</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--line)' }}>
                {Object.keys(extractedEmotions).map((dim) => (
                  <tr key={dim} style={{ borderColor: 'var(--line)' }}>
                    <td className="py-1.5">{dim}</td>
                    <td className="ah-mono py-1.5">{semanticScores[dim] !== undefined ? semanticScores[dim].toFixed(3) : '—'}</td>
                    <td className="ah-mono py-1.5">{keywordScores[dim] !== undefined ? keywordScores[dim].toFixed(3) : '—'}</td>
                    <td className="ah-mono py-1.5" style={{ color: 'var(--accent)' }}>{extractedEmotions[dim]?.toFixed(3) ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-2xl border p-6 lg:col-span-6" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}>
          <h2 className="ah-serif text-[1.5rem] mb-4">3. Extracted Preference Profile</h2>
          <div className="flex flex-col gap-2.5 mb-6">
            {Object.entries(extractedEmotions).map(([k, v]) => (
              <div key={k} className="grid grid-cols-[130px_1fr_46px] items-center gap-3 text-[12.5px]">
                <span style={{ color: 'var(--ink-soft)' }}>{k}</span>
                <div className="h-[4px] rounded-full bg-white/10">
                  <div className="h-full rounded-full" style={{ width: `${Math.round(v * 100)}%`, backgroundColor: k === 'sadness' ? '#687069' : 'var(--accent)' }} />
                </div>
                <span className="ah-mono text-right">{Number(v).toFixed(2)}</span>
              </div>
            ))}
          </div>

          <h3 className="text-[13px] font-medium mb-2.5" style={{ color: 'var(--muted)' }}>Musical Texture Preferences</h3>
          <div className="flex flex-col gap-2">
            {Object.entries(extractedMusic).length === 0 ? (
              <p className="text-[13px]" style={{ color: 'var(--muted)' }}>No explicit musical axis overrides; driven by reference or mood.</p>
            ) : (
              Object.entries(extractedMusic).map(([k, v]) => (
                <div key={k} className="grid grid-cols-[130px_1fr_46px] items-center gap-3 text-[12.5px]">
                  <span style={{ color: 'var(--ink-soft)' }}>{k}</span>
                  <div className="h-[4px] rounded-full bg-white/10">
                    <div className="h-full rounded-full" style={{ width: `${Math.round(Number(v) * 100)}%`, backgroundColor: '#96c9ab' }} />
                  </div>
                  <span className="ah-mono text-right">{Number(v).toFixed(2)}</span>
                </div>
              ))
            )}
          </div>
          {Object.keys(blendedScores).length === 0 ? null : null}
        </div>
      </section>

      {/* 4. Reference Resolution & 5. Candidate Retrieval */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border p-6" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}>
          <h2 className="ah-serif text-[1.5rem] mb-4">4. Reference-Track Resolution</h2>
          <dl className="divide-y text-[13.5px]" style={{ borderColor: 'var(--line)' }}>
            <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--line)' }}>
              <dt style={{ color: 'var(--muted)' }}>Requested</dt>
              <dd>{refRes.requestedTitle ? `${String(refRes.requestedTitle)} — ${String(refRes.requestedArtist ?? '?')}` : 'None'}</dd>
            </div>
            <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--line)' }}>
              <dt style={{ color: 'var(--muted)' }}>Resolved</dt>
              <dd className="ah-mono">{refRes.resolved ? `yes (${String(refRes.source)})` : 'no'}</dd>
            </div>
            <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--line)' }}>
              <dt style={{ color: 'var(--muted)' }}>Matched recording</dt>
              <dd>{refRes.resolvedTitle ? `${String(refRes.resolvedTitle)} — ${String(refRes.resolvedArtist ?? '')}` : '—'}</dd>
            </div>
          </dl>
        </div>

        <div className="rounded-2xl border p-6" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}>
          <h2 className="ah-serif text-[1.5rem] mb-4">5. Candidate Retrieval</h2>
          <dl className="divide-y text-[13.5px]" style={{ borderColor: 'var(--line)' }}>
            <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--line)' }}>
              <dt style={{ color: 'var(--muted)' }}>Strategy</dt>
              <dd className="ah-mono">{String(engineJson.retrieval_strategy ?? '—')}</dd>
            </div>
            <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--line)' }}>
              <dt style={{ color: 'var(--muted)' }}>Vector KNN / Facets / Layer A CF / Direct Ref</dt>
              <dd className="ah-mono">
                {channelCounts.vector_knn ?? 0} / {channelCounts.facet_match ?? 0} / {channelCounts.layer_a_cf ?? 0} / {channelCounts.reference_direct ?? 0}
              </dd>
            </div>
            <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--line)' }}>
              <dt style={{ color: 'var(--muted)' }}>Total unique retrieved</dt>
              <dd className="ah-mono">{String(run.candidate_count)} candidates → {String(run.result_count)} final</dd>
            </div>
          </dl>
        </div>
      </section>

      {/* 6. Candidate Ranking & 7. Diversity Selection */}
      <section className="rounded-2xl border p-6" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}>
        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
          <h2 className="ah-serif text-[1.5rem]">6–7. Candidate Ranking & Diversity Selection ({candidates.length})</h2>
          <div className="flex gap-2">
            {(['all', 'selected', 'rejected'] as const).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={candidateFilter === f}
                onClick={() => setCandidateFilter(f)}
                className="ah-pill h-8 px-3 capitalize"
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12px]">
            <thead>
              <tr className="border-b" style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}>
                <th className="py-2 pr-3">Init</th>
                <th className="py-2 pr-3">Rerank</th>
                <th className="py-2 pr-3">Final</th>
                <th className="py-2 pr-3">Track</th>
                <th className="py-2 pr-3">Channel / Source</th>
                <th className="py-2 pr-3">Emo / Mus / Gen / Cult</th>
                <th className="py-2 pr-3">Score</th>
                <th className="py-2">Decision / Rejection</th>
              </tr>
            </thead>
            <tbody className="divide-y" style={{ borderColor: 'var(--line)' }}>
              {filteredCandidates.map((c, idx) => (
                <tr key={idx} style={{ borderColor: 'var(--line)', backgroundColor: c.selected ? 'rgba(127,184,150,0.06)' : 'transparent' }}>
                  <td className="ah-mono py-2 pr-3">#{String(c.initial_rank ?? '—')}</td>
                  <td className="ah-mono py-2 pr-3">{c.reranked_rank ? `#${String(c.reranked_rank)}` : '—'}</td>
                  <td className="ah-mono py-2 pr-3" style={{ color: 'var(--accent)' }}>{c.final_position ? `#${String(c.final_position)}` : '—'}</td>
                  <td className="py-2 pr-3">
                    <span className="font-medium block">{String(c.title)}</span>
                    <span style={{ color: 'var(--muted)' }}>{String(c.artist)}</span>
                  </td>
                  <td className="ah-mono py-2 pr-3 text-[11px]" style={{ color: 'var(--muted)' }}>
                    {String(c.retrieval_channel)} · {String(c.data_source)}
                  </td>
                  <td className="ah-mono py-2 pr-3 text-[11px]">
                    {c.emotional_similarity !== null ? Number(c.emotional_similarity).toFixed(2) : '—'} /{' '}
                    {c.musical_similarity !== null ? Number(c.musical_similarity).toFixed(2) : '—'} /{' '}
                    {c.genre_similarity !== null ? Number(c.genre_similarity).toFixed(2) : '—'} /{' '}
                    {c.language_region_match !== null ? Number(c.language_region_match).toFixed(2) : '—'}
                  </td>
                  <td className="ah-mono py-2 pr-3">{c.final_score !== null ? Number(c.final_score).toFixed(3) : '—'}</td>
                  <td className="ah-mono py-2 text-[11px]" style={{ color: c.selected ? 'var(--accent)' : '#e6c875' }}>
                    {c.selected ? String(c.diversity_decision) : String(c.rejection_reason ?? c.diversity_decision ?? 'rejected')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* 8. Playlist Sequencing & 9. Final Recommendations */}
      <section className="rounded-2xl border p-6" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}>
        <h2 className="ah-serif text-[1.5rem] mb-4">8–9. Playlist Sequencing & Immutable Result Snapshot</h2>
        <div className="divide-y" style={{ borderColor: 'var(--line)' }}>
          {results.map((res, idx) => {
            const matchedCand = selectedCandidates.find((c) => Number(c.final_position) === Number(res.position));
            return (
              <div key={idx} className="grid gap-3 py-3.5 sm:grid-cols-[44px_1fr_auto]" style={{ borderColor: 'var(--line)' }}>
                <span className="ah-mono pt-0.5" style={{ color: 'var(--accent)' }}>#{String(res.position)}</span>
                <div>
                  <p className="font-medium">{String(res.title)} — <span style={{ color: 'var(--ink-soft)' }}>{String(res.artist)}</span></p>
                  <p className="text-[12.5px] mt-0.5" style={{ color: 'var(--muted)' }}>{String(res.selection_reason)}</p>
                  <p className="ah-mono text-[11px] mt-1" style={{ color: 'var(--muted)' }}>
                    Transition: {String(res.transition_note)}
                    {matchedCand?.sequencing_decision ? ` · Sequencing step: ${String(matchedCand.sequencing_decision)}` : ''}
                  </p>
                </div>
                <div className="ah-mono text-right text-[12px]">
                  <span className="block">score {Number(res.score).toFixed(3)}</span>
                  <span style={{ color: 'var(--muted)' }}>{Math.round(Number(res.tempo_bpm ?? 0))} BPM · conf {Number(res.feature_confidence).toFixed(2)}</span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 10. Visitor Feedback & 11. Errors/Warnings */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border p-6" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}>
          <h2 className="ah-serif text-[1.5rem] mb-4">10. Visitor Feedback</h2>
          {!feedback ? (
            <p className="text-[13.5px]" style={{ color: 'var(--muted)' }}>No visitor feedback submitted for this run.</p>
          ) : (
            <dl className="divide-y text-[13.5px]" style={{ borderColor: 'var(--line)' }}>
              <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--line)' }}>
                <dt style={{ color: 'var(--muted)' }}>Thumbs</dt>
                <dd className="ah-mono">{String(feedback.thumbs ?? '—')}</dd>
              </div>
              <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--line)' }}>
                <dt style={{ color: 'var(--muted)' }}>Rating (1–10)</dt>
                <dd className="ah-mono">{feedback.rating !== null ? `${String(feedback.rating)}/10` : '—'}</dd>
              </div>
              <div className="py-2.5" style={{ borderColor: 'var(--line)' }}>
                <dt className="mb-1" style={{ color: 'var(--muted)' }}>Comment</dt>
                <dd>{feedback.comment ? String(feedback.comment) : '—'}</dd>
              </div>
            </dl>
          )}
        </div>

        <div className="rounded-2xl border p-6" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}>
          <h2 className="ah-serif text-[1.5rem] mb-4">11. Events, Warnings & Delivery</h2>
          <p className="ah-mono text-[12px] mb-3" style={{ color: 'var(--muted)' }}>
            Playlist delivery: {String(playlistJson.playlist_status ?? run.playlist_status)} (fallback={String(playlistJson.spotify_fallback_status ?? 'none')})
          </p>
          {events.length === 0 ? (
            <p className="text-[13.5px]" style={{ color: 'var(--muted)' }}>Zero errors or warnings recorded.</p>
          ) : (
            <ul className="divide-y text-[12.5px]" style={{ borderColor: 'var(--line)' }}>
              {events.map((ev, i) => (
                <li key={i} className="py-2.5" style={{ borderColor: 'var(--line)' }}>
                  <span className="ah-mono font-medium" style={{ color: ev.level === 'error' ? '#f28b82' : '#e6c875' }}>
                    [{String(ev.level).toUpperCase()} · {String(ev.stage)}] {String(ev.code)}
                  </span>
                  <p className="mt-0.5" style={{ color: 'var(--ink-soft)' }}>{String(ev.message)}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>
    </div>
  );
}
