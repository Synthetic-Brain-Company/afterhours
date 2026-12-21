'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Copy,
  Lock,
  Search,
  ThumbsDown,
  ThumbsUp,
  XCircle,
} from 'lucide-react';
import { AdminShell } from '@/components/admin/admin-shell';

export interface RunInspectorPayload {
  run: Record<string, unknown>;
  trace: Record<string, unknown> | null;
  candidates: Array<Record<string, unknown>>;
  results: Array<Record<string, unknown>>;
  feedback: Record<string, unknown> | null;
  events: Array<Record<string, unknown>>;
}

export function RunInspectorClient({
  data,
  adminEmail = '',
}: {
  data: RunInspectorPayload;
  adminEmail?: string;
}) {
  const { run, trace, candidates, results, feedback, events } = data;
  const [candidateFilter, setCandidateFilter] = useState<'all' | 'selected' | 'rejected'>('all');
  const [candidateSearch, setCandidateSearch] = useState('');
  const [copiedId, setCopiedId] = useState(false);

  const reqJson = (trace?.request_payload_json as Record<string, unknown> | null) ?? {};
  const browserJson = (trace?.browser_ai_json as Record<string, unknown> | null) ?? {};
  const engineJson = (trace?.engine_input_json as Record<string, unknown> | null) ?? {};
  const playlistJson = (trace?.playlist_result_json as Record<string, unknown> | null) ?? {};

  const extractedEmotions = (browserJson.extracted_emotions as Record<string, number> | undefined) ?? {};
  const extractedMusic = (browserJson.extracted_musical_preferences as Record<string, number> | undefined) ?? {};
  const semanticScores = (browserJson.semantic_scores as Record<string, number> | undefined) ?? {};
  const keywordScores = (browserJson.keyword_scores as Record<string, number> | undefined) ?? {};
  const refRes = (engineJson.reference_resolution as Record<string, unknown> | undefined) ?? {};
  const channelCounts = (engineJson.channel_counts as Record<string, number> | undefined) ?? {};

  const filteredCandidates = candidates.filter((c) => {
    if (candidateFilter === 'selected' && !c.selected) return false;
    if (candidateFilter === 'rejected' && c.selected) return false;
    if (candidateSearch.trim()) {
      const q = candidateSearch.trim().toLowerCase();
      const hay = `${c.title ?? ''} ${c.artist ?? ''} ${c.rejection_reason ?? ''} ${c.diversity_decision ?? ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const selectedCandidates = candidates
    .filter((c) => Boolean(c.selected))
    .sort((a, b) => Number(a.final_position ?? 99) - Number(b.final_position ?? 99));

  const runIdStr = String(run.id);
  const fallbackTriggered = Boolean(
    (browserJson.fallback_status as Record<string, unknown> | undefined)?.triggered ?? run.fallback_triggered
  );
  const statusVal = String(run.status ?? 'completed');

  const handleCopyId = async () => {
    try {
      await navigator.clipboard.writeText(runIdStr);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 1600);
    } catch {
      // Clipboard unavailable
    }
  };

  const stages = [
    {
      step: '01',
      name: 'Browser AI',
      meta: `${String(browserJson.inference_backend ?? run.inference_backend ?? 'rules')} · ${String(browserJson.inference_time_ms ?? 0)}ms`,
      ok: !fallbackTriggered,
    },
    {
      step: '02',
      name: 'Reference',
      meta: refRes.requestedTitle ? (refRes.resolved ? 'Resolved' : 'Unresolved') : 'Mood / Open',
      ok: !refRes.requestedTitle || Boolean(refRes.resolved),
    },
    {
      step: '03',
      name: 'Retrieval',
      meta: `${String(run.candidate_count)} candidates`,
      ok: Number(run.candidate_count ?? 0) > 0,
    },
    {
      step: '04',
      name: 'Ranking',
      meta: `${candidates.filter((c) => c.hard_constraint_passed !== false).length} passed gates`,
      ok: true,
    },
    {
      step: '05',
      name: 'Sequencing',
      meta: `${results.length} arc tracks`,
      ok: results.length > 0,
    },
    {
      step: '06',
      name: 'Delivery',
      meta: String(playlistJson.playlist_status ?? run.playlist_status ?? 'fallback'),
      ok: statusVal !== 'failed',
    },
  ];

  const topActions = (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={handleCopyId}
        className="ah-console-input ah-mono inline-flex cursor-pointer items-center gap-1.5 text-[11.5px]"
      >
        {copiedId ? <Check className="h-3.5 w-3.5 text-[#7fb896]" /> : <Copy className="h-3.5 w-3.5 text-[#8c938a]" />}
        {copiedId ? 'Copied UUID' : runIdStr.slice(0, 8)}
      </button>
      <Link
        href="/admin?tab=runs"
        className="ah-console-input inline-flex items-center gap-1.5 text-[12px] no-underline hover:bg-white/[0.04]"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        All runs
      </Link>
    </div>
  );

  return (
    <AdminShell
      adminEmail={adminEmail || 'admin@afterhours'}
      activeTab="runs"
      breadcrumb={`Runs / ${runIdStr.slice(0, 8)}`}
      topActions={topActions}
    >
      <div className="flex flex-col gap-6">
        {/* Top Execution Header */}
        <header className="ah-console-panel p-5 sm:p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2.5">
                <h1 className="ah-mono text-[1.15rem] font-semibold tracking-tight text-[#eef0ec]">
                  Run {runIdStr}
                </h1>
                <span
                  className="ah-status-chip"
                  style={{
                    color: statusVal === 'failed' ? '#e07a73' : statusVal === 'partial' ? '#d9b36c' : '#7fb896',
                    borderColor:
                      statusVal === 'failed'
                        ? 'rgba(224,122,115,0.32)'
                        : statusVal === 'partial'
                        ? 'rgba(217,179,108,0.32)'
                        : 'rgba(127,184,150,0.32)',
                  }}
                >
                  {statusVal}
                </span>
              </div>
              <p className="ah-mono mt-1.5 text-[11.5px]" style={{ color: 'var(--muted)' }}>
                {String(run.created_at)} · latency={String(run.latency_ms)}ms · algo={String(run.algorithm_version)} · model={String(run.ai_model ?? 'deterministic-rules')}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              <span className="ah-status-chip" style={{ color: '#7fb896' }}>{String(run.algorithm_version)}</span>
              <span className="ah-status-chip" style={{ color: '#7aa2c7' }}>{String(run.inference_backend ?? 'rules')}</span>
              <span className="ah-status-chip">{String(run.listening_mode ?? '—')} · {String(run.mood_regulation_mode ?? '—')}</span>
            </div>
          </div>

          {/* 6-Stage Pipeline Stepper */}
          <div className="mt-5 grid grid-cols-2 gap-2 border-t pt-4 sm:grid-cols-3 lg:grid-cols-6" style={{ borderColor: 'var(--console-line)' }}>
            {stages.map((st) => (
              <div
                key={st.step}
                className="rounded-lg border px-3 py-2.5"
                style={{
                  borderColor: 'var(--console-line)',
                  backgroundColor: 'rgba(255,255,255,0.02)',
                }}
              >
                <div className="flex items-center justify-between">
                  <span className="ah-mono text-[10px]" style={{ color: 'var(--muted)' }}>{st.step}</span>
                  {st.ok ? (
                    <CheckCircle2 className="h-3.5 w-3.5 text-[#7fb896]" />
                  ) : (
                    <XCircle className="h-3.5 w-3.5 text-[#d9b36c]" />
                  )}
                </div>
                <p className="mt-1 text-[12.5px] font-medium text-[#eef0ec]">{st.name}</p>
                <p className="ah-mono mt-0.5 truncate text-[10.5px]" style={{ color: 'var(--muted)' }}>{st.meta}</p>
              </div>
            ))}
          </div>
        </header>

        {/* 1. Original Request & Reference/Retrieval Strip */}
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="ah-console-panel p-5 lg:col-span-5">
            <h2 className="text-[14px] font-semibold">Request & Consent</h2>
            <dl className="mt-3 divide-y text-[12.5px]" style={{ borderColor: 'var(--console-line)' }}>
              <div className="flex justify-between py-2" style={{ borderColor: 'var(--console-line)' }}>
                <dt style={{ color: 'var(--muted)' }}>Prompt retention</dt>
                <dd className="ah-mono inline-flex items-center gap-1.5 text-[11.5px]">
                  {!run.prompt_consented ? <Lock className="h-3 w-3 text-[#8c938a]" /> : null}
                  {run.prompt_consented ? 'Consented (30d TTL)' : 'Not retained'}
                </dd>
              </div>
              <div className="flex justify-between py-2" style={{ borderColor: 'var(--console-line)' }}>
                <dt style={{ color: 'var(--muted)' }}>Listening / Mood</dt>
                <dd className="ah-mono text-[11.5px]">
                  {String(reqJson.listening_mode ?? run.listening_mode ?? '—')} · {String(reqJson.mood_regulation_mode ?? run.mood_regulation_mode ?? '—')}
                </dd>
              </div>
              <div className="flex justify-between py-2" style={{ borderColor: 'var(--console-line)' }}>
                <dt style={{ color: 'var(--muted)' }}>Genres / Region / Era</dt>
                <dd className="ah-mono text-right text-[11.5px]">
                  {Array.isArray(reqJson.requested_genres) && reqJson.requested_genres.length ? reqJson.requested_genres.join(', ') : '—'}
                  {Array.isArray(reqJson.requested_languages) && reqJson.requested_languages.length ? ` · lang=${reqJson.requested_languages.join(',')}` : ''}
                  {reqJson.requested_era ? ` · ${reqJson.requested_era}s` : ''}
                </dd>
              </div>
            </dl>
            {trace?.raw_prompt ? (
              <blockquote
                className="mt-3 rounded-lg border px-3.5 py-2.5 text-[13px] leading-relaxed"
                style={{ borderColor: 'var(--console-line)', backgroundColor: 'rgba(255,255,255,0.02)', color: '#eef0ec' }}
              >
                “{String(trace.raw_prompt)}”
              </blockquote>
            ) : null}
          </section>

          <section className="ah-console-panel p-5 lg:col-span-3">
            <h2 className="text-[14px] font-semibold">Reference Resolution</h2>
            <dl className="mt-3 divide-y text-[12.5px]" style={{ borderColor: 'var(--console-line)' }}>
              <div className="flex flex-col gap-0.5 py-2" style={{ borderColor: 'var(--console-line)' }}>
                <dt className="text-[11px]" style={{ color: 'var(--muted)' }}>Requested track</dt>
                <dd className="font-medium">
                  {refRes.requestedTitle ? `${String(refRes.requestedTitle)} — ${String(refRes.requestedArtist ?? '?')}` : 'None'}
                </dd>
              </div>
              <div className="flex justify-between py-2" style={{ borderColor: 'var(--console-line)' }}>
                <dt style={{ color: 'var(--muted)' }}>Resolved</dt>
                <dd className="ah-mono text-[11.5px]" style={{ color: refRes.resolved ? '#7fb896' : 'var(--muted)' }}>
                  {refRes.resolved ? `yes (${String(refRes.source)})` : 'no'}
                </dd>
              </div>
              <div className="flex flex-col gap-0.5 py-2" style={{ borderColor: 'var(--console-line)' }}>
                <dt className="text-[11px]" style={{ color: 'var(--muted)' }}>Matched recording</dt>
                <dd className="text-[12px]" style={{ color: 'var(--ink-soft)' }}>
                  {refRes.resolvedTitle ? `${String(refRes.resolvedTitle)} — ${String(refRes.resolvedArtist ?? '')}` : '—'}
                </dd>
              </div>
            </dl>
          </section>

          <section className="ah-console-panel p-5 lg:col-span-4">
            <h2 className="text-[14px] font-semibold">Hybrid Retrieval Channels</h2>
            <p className="ah-mono mt-1 text-[11px]" style={{ color: 'var(--muted)' }}>
              strategy={String(engineJson.retrieval_strategy ?? '—')}
            </p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              {[
                { label: 'Vector KNN', val: channelCounts.vector_knn ?? 0 },
                { label: 'Facet Match', val: channelCounts.facet_match ?? 0 },
                { label: 'Layer A CF', val: channelCounts.layer_a_cf ?? 0 },
                { label: 'Direct Ref', val: channelCounts.reference_direct ?? 0 },
              ].map((ch) => (
                <div
                  key={ch.label}
                  className="rounded-lg border px-3 py-2"
                  style={{ borderColor: 'var(--console-line)', backgroundColor: 'rgba(255,255,255,0.02)' }}
                >
                  <span className="ah-mono block text-[10.5px]" style={{ color: 'var(--muted)' }}>{ch.label}</span>
                  <span className="ah-tabular text-[1.15rem] font-semibold">{ch.val}</span>
                </div>
              ))}
            </div>
          </section>
        </div>

        {/* 2. Browser AI Analysis & Extracted Vectors */}
        <div className="grid gap-6 lg:grid-cols-12">
          <section className="ah-console-panel p-5 lg:col-span-6">
            <div className="flex items-center justify-between">
              <h2 className="text-[14px] font-semibold">Browser Model Scoring Breakdown</h2>
              <span className="ah-mono text-[11px]" style={{ color: 'var(--muted)' }}>
                init {String(browserJson.init_time_ms ?? 0)}ms · infer {String(browserJson.inference_time_ms ?? 0)}ms
              </span>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-[12px]">
                <thead>
                  <tr className="border-b text-[11px] uppercase tracking-[0.04em]" style={{ borderColor: 'var(--console-line)', color: 'var(--muted)' }}>
                    <th className="py-2 font-medium">Dimension</th>
                    <th className="py-2 font-medium">Semantic</th>
                    <th className="py-2 font-medium">Keyword</th>
                    <th className="py-2 font-medium">Blended</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--console-line)' }}>
                  {Object.keys(extractedEmotions).map((dim) => (
                    <tr key={dim} style={{ borderColor: 'var(--console-line)' }}>
                      <td className="py-1.5 capitalize text-[#cfd4cd]">{dim}</td>
                      <td className="ah-mono ah-tabular py-1.5">{semanticScores[dim] !== undefined ? semanticScores[dim].toFixed(3) : '—'}</td>
                      <td className="ah-mono ah-tabular py-1.5">{keywordScores[dim] !== undefined ? keywordScores[dim].toFixed(3) : '—'}</td>
                      <td className="ah-mono ah-tabular py-1.5 font-medium" style={{ color: '#7fb896' }}>
                        {extractedEmotions[dim]?.toFixed(3) ?? '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section className="ah-console-panel p-5 lg:col-span-6">
            <h2 className="text-[14px] font-semibold">Preference Vector Profile</h2>
            <p className="mt-0.5 mb-3.5 text-[12px]" style={{ color: 'var(--muted)' }}>
              Active emotional target dimensions and musical texture weights sent to retrieval.
            </p>

            <div className="flex flex-col gap-2">
              {Object.entries(extractedEmotions).map(([k, v]) => (
                <div key={k} className="grid grid-cols-[125px_1fr_44px] items-center gap-3 text-[12px]">
                  <span className="capitalize" style={{ color: 'var(--ink-soft)' }}>{k}</span>
                  <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.round(Number(v) * 100)}%`,
                        backgroundColor: k === 'sadness' ? '#7b8279' : '#7fb896',
                      }}
                    />
                  </div>
                  <span className="ah-mono ah-tabular text-right">{Number(v).toFixed(2)}</span>
                </div>
              ))}
            </div>

            <div className="mt-5 border-t pt-4" style={{ borderColor: 'var(--console-line)' }}>
              <h3 className="ah-mono mb-2.5 text-[11px] uppercase tracking-[0.06em]" style={{ color: 'var(--muted)' }}>
                Musical Texture Overrides
              </h3>
              {Object.entries(extractedMusic).length === 0 ? (
                <p className="text-[12.5px]" style={{ color: 'var(--muted)' }}>
                  No explicit musical axis overrides; ranking relies on emotional vector & reference track profile.
                </p>
              ) : (
                <div className="flex flex-col gap-2">
                  {Object.entries(extractedMusic).map(([k, v]) => (
                    <div key={k} className="grid grid-cols-[125px_1fr_44px] items-center gap-3 text-[12px]">
                      <span style={{ color: 'var(--ink-soft)' }}>{k}</span>
                      <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          className="h-full rounded-full"
                          style={{ width: `${Math.round(Number(v) * 100)}%`, backgroundColor: '#7aa2c7' }}
                        />
                      </div>
                      <span className="ah-mono ah-tabular text-right">{Number(v).toFixed(2)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* 3. Candidate Matrix */}
        <section className="ah-console-panel overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4" style={{ borderColor: 'var(--console-line)' }}>
            <div>
              <h2 className="text-[14.5px] font-semibold">Candidate Ranking & Diversity Decisions ({candidates.length})</h2>
              <p className="text-[12px]" style={{ color: 'var(--muted)' }}>
                Inspect every retrieved candidate&apos;s channel, sub-scores, rank movement, and selection or rejection reason.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <label className="relative flex items-center">
                <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5" style={{ color: 'var(--muted)' }} />
                <input
                  type="text"
                  value={candidateSearch}
                  onChange={(e) => setCandidateSearch(e.target.value)}
                  placeholder="Filter title, artist, reason..."
                  className="ah-console-input w-52 pl-8"
                />
              </label>

              <div className="flex rounded-lg border p-0.5" style={{ borderColor: 'var(--console-line)', backgroundColor: '#101310' }}>
                {(['all', 'selected', 'rejected'] as const).map((f) => {
                  const active = candidateFilter === f;
                  return (
                    <button
                      key={f}
                      type="button"
                      onClick={() => setCandidateFilter(f)}
                      className="ah-mono cursor-pointer rounded-md border-0 px-2.5 py-1 text-[11px] capitalize transition-colors"
                      style={{
                        backgroundColor: active ? 'rgba(127,184,150,0.16)' : 'transparent',
                        color: active ? '#7fb896' : '#8c938a',
                      }}
                    >
                      {f}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12px]">
              <thead>
                <tr className="border-b text-[11px] uppercase tracking-[0.04em]" style={{ borderColor: 'var(--console-line)', color: 'var(--muted)', backgroundColor: 'rgba(255,255,255,0.015)' }}>
                  <th className="px-4 py-2.5 font-medium">Trajectory</th>
                  <th className="px-4 py-2.5 font-medium">Track</th>
                  <th className="px-4 py-2.5 font-medium">Channel · Source</th>
                  <th className="px-4 py-2.5 font-medium">Emo / Mus / Gen / Cult</th>
                  <th className="px-4 py-2.5 font-medium">Final Score</th>
                  <th className="px-4 py-2.5 font-medium">Decision</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--console-line)' }}>
                {filteredCandidates.map((c, idx) => (
                  <tr
                    key={idx}
                    className="hover:bg-white/[0.025]"
                    style={{
                      borderColor: 'var(--console-line)',
                      backgroundColor: c.selected ? 'rgba(127,184,150,0.045)' : 'transparent',
                    }}
                  >
                    <td className="ah-mono whitespace-nowrap px-4 py-2.5 text-[11.5px]">
                      <span>#{String(c.initial_rank ?? '—')}</span>
                      <span style={{ color: 'var(--muted)' }}> → </span>
                      <span>{c.reranked_rank ? `#${String(c.reranked_rank)}` : '—'}</span>
                      {c.final_position ? (
                        <span className="ml-1 font-semibold" style={{ color: '#7fb896' }}>
                          ⇒ #{String(c.final_position)}
                        </span>
                      ) : null}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="block font-medium text-[#eef0ec]">{String(c.title)}</span>
                      <span className="text-[11.5px]" style={{ color: 'var(--muted)' }}>{String(c.artist)}</span>
                    </td>
                    <td className="ah-mono px-4 py-2.5 text-[11px]" style={{ color: 'var(--muted)' }}>
                      {String(c.retrieval_channel)} · {String(c.data_source)}
                    </td>
                    <td className="ah-mono ah-tabular px-4 py-2.5 text-[11px]">
                      {c.emotional_similarity !== null ? Number(c.emotional_similarity).toFixed(2) : '—'} /{' '}
                      {c.musical_similarity !== null ? Number(c.musical_similarity).toFixed(2) : '—'} /{' '}
                      {c.genre_similarity !== null ? Number(c.genre_similarity).toFixed(2) : '—'} /{' '}
                      {c.language_region_match !== null ? Number(c.language_region_match).toFixed(2) : '—'}
                    </td>
                    <td className="ah-mono ah-tabular px-4 py-2.5 font-medium">
                      {c.final_score !== null ? Number(c.final_score).toFixed(3) : '—'}
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className="ah-status-chip"
                        style={{
                          color: c.selected ? '#7fb896' : '#d9b36c',
                          borderColor: c.selected ? 'rgba(127,184,150,0.28)' : 'rgba(217,179,108,0.28)',
                        }}
                      >
                        {c.selected ? String(c.diversity_decision) : String(c.rejection_reason ?? c.diversity_decision ?? 'rejected')}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 4. Final Sequenced Arc */}
        <section className="ah-console-panel p-5 sm:p-6">
          <h2 className="text-[14.5px] font-semibold">Sequenced Arc & Immutable Snapshot</h2>
          <p className="mt-0.5 mb-4 text-[12px]" style={{ color: 'var(--muted)' }}>
            Final track ordering with transition rationale preserved independently of future catalogue edits.
          </p>
          <div className="divide-y rounded-lg border" style={{ borderColor: 'var(--console-line)' }}>
            {results.map((res, idx) => {
              const matchedCand = selectedCandidates.find((c) => Number(c.final_position) === Number(res.position));
              return (
                <div
                  key={idx}
                  className="grid gap-3 px-4 py-3.5 sm:grid-cols-[44px_1fr_auto]"
                  style={{ borderColor: 'var(--console-line)' }}
                >
                  <span className="ah-mono pt-0.5 text-[12px] font-semibold" style={{ color: '#7fb896' }}>
                    #{String(res.position)}
                  </span>
                  <div>
                    <p className="text-[13.5px] font-medium text-[#eef0ec]">
                      {String(res.title)} <span style={{ color: 'var(--muted)' }}>— {String(res.artist)}</span>
                    </p>
                    <p className="mt-1 text-[12.5px]" style={{ color: 'var(--ink-soft)' }}>
                      {String(res.selection_reason)}
                    </p>
                    <p className="ah-mono mt-1 text-[11px]" style={{ color: 'var(--muted)' }}>
                      Transition: {String(res.transition_note)}
                      {matchedCand?.sequencing_decision ? ` · ${String(matchedCand.sequencing_decision)}` : ''}
                    </p>
                  </div>
                  <div className="ah-mono ah-tabular text-right text-[11.5px]">
                    <span className="block font-medium text-[#eef0ec]">score {Number(res.score).toFixed(3)}</span>
                    <span style={{ color: 'var(--muted)' }}>
                      {Math.round(Number(res.tempo_bpm ?? 0))} BPM · conf {Number(res.feature_confidence).toFixed(2)}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 5. Feedback & Events */}
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="ah-console-panel p-5">
            <h2 className="text-[14px] font-semibold">Visitor Feedback</h2>
            {!feedback ? (
              <p className="mt-3 text-[13px]" style={{ color: 'var(--muted)' }}>No visitor feedback submitted for this run.</p>
            ) : (
              <dl className="mt-3 divide-y text-[12.5px]" style={{ borderColor: 'var(--console-line)' }}>
                <div className="flex items-center justify-between py-2.5" style={{ borderColor: 'var(--console-line)' }}>
                  <dt style={{ color: 'var(--muted)' }}>Thumbs vote</dt>
                  <dd className="ah-mono inline-flex items-center gap-1.5">
                    {feedback.thumbs === 'up' ? (
                      <>
                        <ThumbsUp className="h-3.5 w-3.5 text-[#7fb896]" /> up
                      </>
                    ) : feedback.thumbs === 'down' ? (
                      <>
                        <ThumbsDown className="h-3.5 w-3.5 text-[#e07a73]" /> down
                      </>
                    ) : (
                      '—'
                    )}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-2.5" style={{ borderColor: 'var(--console-line)' }}>
                  <dt style={{ color: 'var(--muted)' }}>Rating (1–10)</dt>
                  <dd className="ah-mono">{feedback.rating !== null ? `${String(feedback.rating)}/10` : '—'}</dd>
                </div>
                <div className="py-2.5" style={{ borderColor: 'var(--console-line)' }}>
                  <dt className="mb-1 text-[11px]" style={{ color: 'var(--muted)' }}>Redacted comment</dt>
                  <dd className="text-[13px]">{feedback.comment ? String(feedback.comment) : '—'}</dd>
                </div>
              </dl>
            )}
          </section>

          <section className="ah-console-panel p-5">
            <h2 className="text-[14px] font-semibold">Events, Warnings & Delivery</h2>
            <p className="ah-mono mt-1.5 text-[11.5px]" style={{ color: 'var(--muted)' }}>
              playlist_status={String(playlistJson.playlist_status ?? run.playlist_status)} · fallback={String(playlistJson.spotify_fallback_status ?? 'none')}
            </p>
            {events.length === 0 ? (
              <p className="mt-4 text-[13px]" style={{ color: 'var(--muted)' }}>Zero warnings or errors recorded.</p>
            ) : (
              <ul className="mt-3 divide-y text-[12px]" style={{ borderColor: 'var(--console-line)' }}>
                {events.map((ev, i) => (
                  <li key={i} className="py-2.5" style={{ borderColor: 'var(--console-line)' }}>
                    <span
                      className="ah-mono font-medium"
                      style={{ color: ev.level === 'error' ? '#e07a73' : '#d9b36c' }}
                    >
                      [{String(ev.level).toUpperCase()} · {String(ev.stage)}] {String(ev.code)}
                    </span>
                    <p className="mt-0.5" style={{ color: 'var(--ink-soft)' }}>{String(ev.message)}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </AdminShell>
  );
}
