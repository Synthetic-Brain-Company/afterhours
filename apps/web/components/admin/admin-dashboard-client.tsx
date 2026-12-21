'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  BarChart3,
  Cpu,
  Database,
  Download,
  ExternalLink,
  Layers,
  Loader2,
  MessageSquare,
  RefreshCw,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';

type TabId = 'overview' | 'runs' | 'models' | 'algorithms' | 'feedback' | 'tracks' | 'export';

interface OverviewData {
  totalRuns: number;
  runsToday: number;
  runsThisWeek: number;
  runsInRange: number;
  feedbackCount: number;
  positiveFeedbackPct: number | null;
  negativeFeedbackPct: number | null;
  avgVisitorRating: number | null;
  feedbackSubmissionRatePct: number;
  avgLatencyMs: number;
  errorRatePct: number;
  playlistSuccessRatePct: number;
  modelFallbackRatePct: number;
  trend: Array<{
    day: string;
    runs: number;
    errors: number;
    fallbacks: number;
    avg_rating: number | null;
  }>;
}

interface RunsData {
  runs: Array<{
    id: string;
    created_at: string;
    status: string;
    ai_provider: string | null;
    ai_model: string | null;
    inference_backend: string | null;
    fallback_triggered: boolean;
    algorithm_version: string;
    listening_mode: string | null;
    mood_regulation_mode: string | null;
    reference_resolved: boolean;
    prompt_consented: boolean;
    prompt_preview: string | null;
    candidate_count: number;
    result_count: number;
    playlist_status: string;
    latency_ms: number;
    warning_count: number;
    rating: number | null;
    thumbs: 'up' | 'down' | null;
  }>;
  total: number;
  page: number;
  pageSize: number;
  filterOptions: { algorithms: string[]; models: string[] };
}

interface AnalyticsData {
  byModel: Array<Record<string, unknown>>;
  byBackend: Array<Record<string, unknown>>;
  byAlgorithm: Array<Record<string, unknown>>;
  byListeningMode: Array<Record<string, unknown>>;
  byChannel: Array<Record<string, unknown>>;
  trackPerformance: Array<Record<string, unknown>>;
  catalogueCoverage: {
    active_catalogue_tracks: number;
    unique_tracks_recommended: number;
    unique_artists_recommended: number;
    coveragePct: number;
  };
  genreDistribution: Array<{ genre: string; count: number }>;
  emotionDistribution: Array<{ emotion: string; avg_intensity: number }>;
}

interface FeedbackData {
  feedback: Array<{
    id: string;
    run_id: string;
    thumbs: 'up' | 'down' | null;
    rating: number | null;
    comment: string | null;
    created_at: string;
    algorithm_version: string;
    ai_model: string | null;
    prompt_consented: boolean;
    prompt_preview: string | null;
    final_recommendations: Array<{ position: number; title: string; artist: string }>;
  }>;
  total: number;
  page: number;
  pageSize: number;
}

function isoDateDaysAgo(days: number): string {
  return new Date(Date.now() - days * 86_400_000).toISOString().slice(0, 10);
}

export function AdminDashboardClient({
  adminEmail,
  initialOverview,
  initialRuns,
  retentionConfig,
}: {
  adminEmail: string;
  initialOverview: OverviewData;
  initialRuns: RunsData;
  retentionConfig: { traceDays: number; promptDays: number; feedbackDays: number };
}) {
  const [tab, setTab] = useState<TabId>('overview');
  const [fromDate, setFromDate] = useState<string>(() => isoDateDaysAgo(30));
  const [toDate, setToDate] = useState<string>(() => new Date().toISOString().slice(0, 10));

  const [overview, setOverview] = useState<OverviewData>(initialOverview);
  const [runsData, setRunsData] = useState<RunsData>(initialRuns);
  const [analytics, setAnalytics] = useState<AnalyticsData | null>(null);
  const [feedbackData, setFeedbackData] = useState<FeedbackData | null>(null);

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Run filters
  const [runQuery, setRunQuery] = useState('');
  const [runAlgo, setRunAlgo] = useState('');
  const [runModel, setRunModel] = useState('');
  const [runBackend, setRunBackend] = useState('');
  const [runStatus, setRunStatus] = useState('');
  const [runMode, setRunMode] = useState('');
  const [runHasRef, setRunHasRef] = useState('');
  const [runMinRating, setRunMinRating] = useState('');
  const [runPage, setRunPage] = useState(1);

  // Model filter & feedback filters
  const [modelFilter, setModelFilter] = useState('');
  const [fbThumbs, setFbThumbs] = useState('');
  const [fbMinRating, setFbMinRating] = useState('');
  const [fbGenre, setFbGenre] = useState('');
  const [fbPage, setFbPage] = useState(1);

  // Algorithm comparison
  const [compareA, setCompareA] = useState('');
  const [compareB, setCompareB] = useState('');

  // Retention cleanup result
  const [retentionResult, setRetentionResult] = useState<string | null>(null);
  const [cleaning, setCleaning] = useState(false);

  const rangeParams = useCallback(() => {
    const p = new URLSearchParams();
    p.set('from', `${fromDate}T00:00:00.000Z`);
    p.set('to', `${toDate}T23:59:59.999Z`);
    return p;
  }, [fromDate, toDate]);

  const fetchOverview = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/admin/overview?${rangeParams().toString()}`);
      if (!res.ok) throw new Error('Failed to load overview metrics.');
      setOverview((await res.json()) as OverviewData);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to refresh overview.');
    } finally {
      setLoading(false);
    }
  }, [rangeParams]);

  const fetchRuns = useCallback(async (targetPage = runPage) => {
    setLoading(true);
    setError(null);
    try {
      const p = rangeParams();
      p.set('page', String(targetPage));
      p.set('pageSize', '20');
      if (runQuery.trim()) p.set('q', runQuery.trim());
      if (runAlgo) p.set('algorithmVersion', runAlgo);
      if (runModel) p.set('model', runModel);
      if (runBackend) p.set('backend', runBackend);
      if (runStatus) p.set('status', runStatus);
      if (runMode) p.set('listeningMode', runMode);
      if (runHasRef) p.set('hasReference', runHasRef);
      if (runMinRating) p.set('minRating', runMinRating);
      const res = await fetch(`/api/admin/runs?${p.toString()}`);
      if (!res.ok) throw new Error('Failed to load recommendation runs.');
      setRunsData((await res.json()) as RunsData);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load runs.');
    } finally {
      setLoading(false);
    }
  }, [rangeParams, runPage, runQuery, runAlgo, runModel, runBackend, runStatus, runMode, runHasRef, runMinRating]);

  const fetchAnalytics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const p = rangeParams();
      if (modelFilter) p.set('model', modelFilter);
      const res = await fetch(`/api/admin/analytics?${p.toString()}`);
      if (!res.ok) throw new Error('Failed to load analytics.');
      const data = (await res.json()) as AnalyticsData;
      setAnalytics(data);
      if (data.byAlgorithm.length >= 1 && !compareA) {
        setCompareA(String(data.byAlgorithm[0].algorithm_version ?? ''));
      }
      if (data.byAlgorithm.length >= 2 && !compareB) {
        setCompareB(String(data.byAlgorithm[1].algorithm_version ?? ''));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load analytics.');
    } finally {
      setLoading(false);
    }
  }, [rangeParams, modelFilter, compareA, compareB]);

  const fetchFeedback = useCallback(async (targetPage = fbPage) => {
    setLoading(true);
    setError(null);
    try {
      const p = rangeParams();
      p.set('page', String(targetPage));
      p.set('pageSize', '20');
      if (fbThumbs) p.set('thumbs', fbThumbs);
      if (fbMinRating) p.set('minRating', fbMinRating);
      if (fbGenre.trim()) p.set('genre', fbGenre.trim());
      if (runAlgo) p.set('algorithmVersion', runAlgo);
      const res = await fetch(`/api/admin/feedback?${p.toString()}`);
      if (!res.ok) throw new Error('Failed to load feedback.');
      setFeedbackData((await res.json()) as FeedbackData);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load feedback.');
    } finally {
      setLoading(false);
    }
  }, [rangeParams, fbPage, fbThumbs, fbMinRating, fbGenre, runAlgo]);

  useEffect(() => {
    if (tab === 'overview') void fetchOverview();
    else if (tab === 'runs') void fetchRuns(runPage);
    else if (tab === 'models' || tab === 'algorithms' || tab === 'tracks') void fetchAnalytics();
    else if (tab === 'feedback') void fetchFeedback(fbPage);
  }, [tab, fromDate, toDate]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleTriggerRetention = async () => {
    setCleaning(true);
    setRetentionResult(null);
    try {
      const res = await fetch('/api/admin/retention', { method: 'POST' });
      const data = (await res.json()) as {
        ok?: boolean;
        summary?: {
          promptsPurged: number;
          tracesDeleted: number;
          candidatesDeleted: number;
          eventsDeleted: number;
          feedbackDeleted: number;
        };
        error?: string;
      };
      if (!res.ok || !data.summary) {
        setRetentionResult(data.error ?? 'Cleanup failed.');
      } else {
        const s = data.summary;
        setRetentionResult(
          `Purged ${s.promptsPurged} expired prompts, ${s.tracesDeleted} traces, ${s.candidatesDeleted} candidate rows, ${s.eventsDeleted} events, ${s.feedbackDeleted} feedback rows.`
        );
      }
    } catch {
      setRetentionResult('Network error during cleanup.');
    } finally {
      setCleaning(false);
    }
  };

  const maxTrendRuns = Math.max(1, ...overview.trend.map((t) => t.runs));

  const tabs: Array<{ id: TabId; label: string; icon: typeof Activity }> = [
    { id: 'overview', label: 'Overview', icon: Activity },
    { id: 'runs', label: 'Runs', icon: Layers },
    { id: 'models', label: 'Models', icon: Cpu },
    { id: 'algorithms', label: 'Algorithms', icon: BarChart3 },
    { id: 'feedback', label: 'Feedback', icon: MessageSquare },
    { id: 'tracks', label: 'Tracks', icon: Database },
    { id: 'export', label: 'Export & Retention', icon: Download },
  ];

  return (
    <div className="flex flex-col gap-8">
      {/* Header + Date Controls */}
      <header
        className="flex flex-wrap items-end justify-between gap-4 border-b pb-6"
        style={{ borderColor: 'var(--line)' }}
      >
        <div>
          <p className="ah-mono text-[11.5px] uppercase tracking-[0.08em]" style={{ color: 'var(--accent)' }}>
            Recommendation Intelligence · {adminEmail}
          </p>
          <h1 className="ah-serif mt-1.5 text-[clamp(2rem,4vw,3rem)] leading-[1.04] tracking-[-0.02em]">
            Observability & Evaluation
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-[13px]">
          <label className="flex items-center gap-1.5">
            <span style={{ color: 'var(--muted)' }}>From</span>
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="rounded-lg border px-2.5 py-1.5 text-[12.5px]"
              style={{ borderColor: 'var(--line-strong)', backgroundColor: 'var(--surface)', color: 'var(--ink)' }}
            />
          </label>
          <label className="flex items-center gap-1.5">
            <span style={{ color: 'var(--muted)' }}>To</span>
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="rounded-lg border px-2.5 py-1.5 text-[12.5px]"
              style={{ borderColor: 'var(--line-strong)', backgroundColor: 'var(--surface)', color: 'var(--ink)' }}
            />
          </label>
          <button
            type="button"
            onClick={() => {
              if (tab === 'overview') void fetchOverview();
              else if (tab === 'runs') void fetchRuns(runPage);
              else if (tab === 'feedback') void fetchFeedback(fbPage);
              else void fetchAnalytics();
            }}
            className="ah-btn-secondary h-9 px-3"
          >
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Refresh
          </button>
        </div>
      </header>

      {/* Navigation Tabs */}
      <nav className="flex flex-wrap gap-1.5 border-b pb-4" style={{ borderColor: 'var(--line)' }} aria-label="Dashboard sections">
        {tabs.map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className="ah-pill h-9 px-3.5"
              aria-pressed={active}
            >
              <Icon className="h-3.5 w-3.5" />
              {item.label}
            </button>
          );
        })}
      </nav>

      {error ? (
        <p role="alert" className="rounded-xl border px-4 py-3 text-[13.5px]" style={{ borderColor: 'rgba(242,139,130,0.4)', color: '#f28b82' }}>
          {error}
        </p>
      ) : null}

      {/* A. OVERVIEW */}
      {tab === 'overview' ? (
        <section className="flex flex-col gap-8">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[
              { label: 'Total runs (all time)', value: String(overview.totalRuns), sub: `${overview.runsToday} today · ${overview.runsThisWeek} past 7d` },
              {
                label: 'Average rating',
                value: overview.avgVisitorRating !== null ? `${overview.avgVisitorRating} / 10` : '—',
                sub: `${overview.feedbackCount} feedback (${overview.feedbackSubmissionRatePct}% submission rate)`,
              },
              {
                label: 'Positive vs negative',
                value: overview.positiveFeedbackPct !== null ? `${overview.positiveFeedbackPct}% up` : '—',
                sub: overview.negativeFeedbackPct !== null ? `${overview.negativeFeedbackPct}% missed` : 'Awaiting thumbs votes',
              },
              { label: 'Avg latency', value: `${overview.avgLatencyMs} ms`, sub: `In range: ${overview.runsInRange} runs` },
              { label: 'Error rate', value: `${overview.errorRatePct}%`, sub: 'Engine failures' },
              { label: 'Model fallback rate', value: `${overview.modelFallbackRatePct}%`, sub: 'Fell back to deterministic rules' },
              { label: 'Playlist creation rate', value: `${overview.playlistSuccessRatePct}%`, sub: 'Direct Spotify playlists vs links' },
              { label: 'Feedback submissions', value: String(overview.feedbackCount), sub: `${overview.feedbackSubmissionRatePct}% of runs in range` },
            ].map((card) => (
              <div
                key={card.label}
                className="rounded-2xl border p-5"
                style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}
              >
                <p className="text-[12.5px]" style={{ color: 'var(--muted)' }}>{card.label}</p>
                <p className="ah-serif mt-1.5 text-[2rem] leading-none tracking-[-0.02em]">{card.value}</p>
                <p className="mt-2 text-[12px]" style={{ color: 'var(--ink-soft)' }}>{card.sub}</p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border p-6" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}>
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-[15.5px] font-medium">Daily run volume & fallback trend</h2>
              <span className="ah-mono text-[11.5px]" style={{ color: 'var(--muted)' }}>
                {overview.trend.length} days with traffic
              </span>
            </div>
            {overview.trend.length === 0 ? (
              <p className="text-[13.5px]" style={{ color: 'var(--muted)' }}>No recommendation runs recorded in this window yet.</p>
            ) : (
              <div className="flex h-40 items-end gap-1.5 overflow-x-auto pt-4">
                {overview.trend.map((pt) => {
                  const pct = Math.max(6, Math.round((pt.runs / maxTrendRuns) * 100));
                  return (
                    <div key={pt.day} className="group flex min-w-[24px] flex-1 flex-col items-center gap-1.5">
                      <span className="ah-mono text-[10px]" style={{ color: 'var(--muted)' }}>
                        {pt.runs}
                      </span>
                      <div className="flex h-24 w-full items-end rounded-sm bg-white/5 px-0.5">
                        <div
                          className="w-full rounded-t-sm transition-all"
                          style={{
                            height: `${pct}%`,
                            backgroundColor: pt.errors > 0 ? '#f28b82' : 'var(--accent)',
                          }}
                          title={`${pt.day}: ${pt.runs} runs, ${pt.errors} errors, ${pt.fallbacks} fallbacks, avg rating ${pt.avg_rating ?? 'n/a'}`}
                        />
                      </div>
                      <span className="ah-mono text-[9.5px]" style={{ color: 'var(--muted)' }}>
                        {pt.day.slice(5)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      ) : null}

      {/* B. RUNS TABLE */}
      {tab === 'runs' ? (
        <section className="flex flex-col gap-5">
          <div className="grid gap-3 rounded-2xl border p-4 sm:grid-cols-2 lg:grid-cols-4" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}>
            <label className="flex items-center gap-2 rounded-lg border px-3 py-1.5" style={{ borderColor: 'var(--line-strong)' }}>
              <Search className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--muted)' }} />
              <input
                type="text"
                value={runQuery}
                onChange={(e) => setRunQuery(e.target.value)}
                placeholder="Run UUID or consented prompt..."
                className="w-full bg-transparent text-[13px] outline-none"
              />
            </label>

            <select
              value={runAlgo}
              onChange={(e) => setRunAlgo(e.target.value)}
              className="rounded-lg border px-3 py-1.5 text-[13px]"
              style={{ borderColor: 'var(--line-strong)', backgroundColor: 'var(--bg-elevated)', color: 'var(--ink)' }}
            >
              <option value="">All algorithm versions</option>
              {runsData.filterOptions.algorithms.map((a) => (
                <option key={a} value={a}>{a}</option>
              ))}
            </select>

            <select
              value={runModel}
              onChange={(e) => setRunModel(e.target.value)}
              className="rounded-lg border px-3 py-1.5 text-[13px]"
              style={{ borderColor: 'var(--line-strong)', backgroundColor: 'var(--bg-elevated)', color: 'var(--ink)' }}
            >
              <option value="">All models</option>
              {runsData.filterOptions.models.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>

            <select
              value={runBackend}
              onChange={(e) => setRunBackend(e.target.value)}
              className="rounded-lg border px-3 py-1.5 text-[13px]"
              style={{ borderColor: 'var(--line-strong)', backgroundColor: 'var(--bg-elevated)', color: 'var(--ink)' }}
            >
              <option value="">All backends</option>
              <option value="webgpu">webgpu</option>
              <option value="wasm">wasm</option>
              <option value="rules">rules</option>
            </select>

            <select
              value={runStatus}
              onChange={(e) => setRunStatus(e.target.value)}
              className="rounded-lg border px-3 py-1.5 text-[13px]"
              style={{ borderColor: 'var(--line-strong)', backgroundColor: 'var(--bg-elevated)', color: 'var(--ink)' }}
            >
              <option value="">All statuses</option>
              <option value="completed">completed</option>
              <option value="partial">partial</option>
              <option value="failed">failed</option>
            </select>

            <select
              value={runMode}
              onChange={(e) => setRunMode(e.target.value)}
              className="rounded-lg border px-3 py-1.5 text-[13px]"
              style={{ borderColor: 'var(--line-strong)', backgroundColor: 'var(--bg-elevated)', color: 'var(--ink)' }}
            >
              <option value="">All listening modes</option>
              <option value="reference">reference</option>
              <option value="mood">mood</option>
              <option value="hybrid">hybrid</option>
            </select>

            <select
              value={runHasRef}
              onChange={(e) => setRunHasRef(e.target.value)}
              className="rounded-lg border px-3 py-1.5 text-[13px]"
              style={{ borderColor: 'var(--line-strong)', backgroundColor: 'var(--bg-elevated)', color: 'var(--ink)' }}
            >
              <option value="">Any reference track status</option>
              <option value="true">Reference resolved</option>
              <option value="false">No reference resolved</option>
            </select>

            <div className="flex items-center gap-2">
              <input
                type="number"
                min={1}
                max={10}
                value={runMinRating}
                onChange={(e) => setRunMinRating(e.target.value)}
                placeholder="Min rating (1-10)"
                className="w-full rounded-lg border px-3 py-1.5 text-[13px]"
                style={{ borderColor: 'var(--line-strong)', backgroundColor: 'var(--bg-elevated)', color: 'var(--ink)' }}
              />
              <button
                type="button"
                onClick={() => { setRunPage(1); void fetchRuns(1); }}
                className="ah-btn-primary h-9 px-4 text-[13px]"
              >
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Apply
              </button>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl border" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}>
            <table className="w-full border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b text-[11.5px]" style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}>
                  <th className="px-4 py-3 font-medium">Run ID</th>
                  <th className="px-4 py-3 font-medium">Timestamp</th>
                  <th className="px-4 py-3 font-medium">Prompt (consented)</th>
                  <th className="px-4 py-3 font-medium">Model / Backend</th>
                  <th className="px-4 py-3 font-medium">Algorithm</th>
                  <th className="px-4 py-3 font-medium">Cand / Out</th>
                  <th className="px-4 py-3 font-medium">Latency</th>
                  <th className="px-4 py-3 font-medium">Feedback</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--line)' }}>
                {runsData.runs.map((r) => (
                  <tr key={r.id} className="hover:bg-white/[0.03]" style={{ borderColor: 'var(--line)' }}>
                    <td className="ah-mono px-4 py-3">
                      <Link href={`/admin/runs/${r.id}`} className="inline-flex items-center gap-1 font-medium no-underline hover:underline" style={{ color: 'var(--accent)' }}>
                        {r.id.slice(0, 8)}
                        <ExternalLink className="h-3 w-3" />
                      </Link>
                    </td>
                    <td className="ah-mono whitespace-nowrap px-4 py-3 text-[11.5px]" style={{ color: 'var(--muted)' }}>
                      {r.created_at.slice(0, 16).replace('T', ' ')}
                    </td>
                    <td className="max-w-[220px] truncate px-4 py-3" style={{ color: r.prompt_preview ? 'var(--ink-soft)' : 'var(--muted)' }}>
                      {r.prompt_preview ?? (r.prompt_consented ? 'Consented (empty)' : 'Not retained')}
                    </td>
                    <td className="px-4 py-3">
                      <span className="block truncate max-w-[160px]">{r.ai_model ?? 'deterministic-rules'}</span>
                      <span className="ah-mono text-[11px]" style={{ color: 'var(--muted)' }}>{r.inference_backend ?? 'rules'}</span>
                    </td>
                    <td className="ah-mono px-4 py-3 text-[11.5px]">{r.algorithm_version}</td>
                    <td className="ah-mono px-4 py-3 tabular-nums">{r.candidate_count} / {r.result_count}</td>
                    <td className="ah-mono px-4 py-3 tabular-nums">{r.latency_ms} ms</td>
                    <td className="ah-mono px-4 py-3">
                      {r.rating !== null ? `${r.rating}/10` : '—'}{' '}
                      {r.thumbs ? (r.thumbs === 'up' ? '👍' : '👎') : ''}
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className="ah-mono text-[11.5px]"
                        style={{
                          color: r.status === 'failed' ? '#f28b82' : r.status === 'partial' ? '#e6c875' : 'var(--accent)',
                        }}
                      >
                        {r.status}
                      </span>
                    </td>
                  </tr>
                ))}
                {runsData.runs.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-8 text-center" style={{ color: 'var(--muted)' }}>
                      No matching runs in this window.
                    </td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>

          <div className="flex items-center justify-between text-[13px]" style={{ color: 'var(--muted)' }}>
            <span>
              Showing page {runsData.page} of {Math.max(1, Math.ceil(runsData.total / runsData.pageSize))} ({runsData.total} total)
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={runPage <= 1}
                onClick={() => { const p = runPage - 1; setRunPage(p); void fetchRuns(p); }}
                className="ah-btn-secondary h-8 px-3 disabled:opacity-40"
              >
                Previous
              </button>
              <button
                type="button"
                disabled={runPage * runsData.pageSize >= runsData.total}
                onClick={() => { const p = runPage + 1; setRunPage(p); void fetchRuns(p); }}
                className="ah-btn-secondary h-8 px-3 disabled:opacity-40"
              >
                Next
              </button>
            </div>
          </div>
        </section>
      ) : null}

      {/* D. MODELS */}
      {tab === 'models' ? (
        <section className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="ah-serif text-[1.6rem]">Browser AI Model & Backend Comparison</h2>
            <select
              value={modelFilter}
              onChange={(e) => { setModelFilter(e.target.value); }}
              className="rounded-lg border px-3 py-1.5 text-[13px]"
              style={{ borderColor: 'var(--line-strong)', backgroundColor: 'var(--bg-elevated)', color: 'var(--ink)' }}
            >
              <option value="">All models</option>
              {runsData.filterOptions.models.map((m) => (
                <option key={m} value={m}>{m}</option>
              ))}
            </select>
          </div>

          {!analytics ? (
            <p style={{ color: 'var(--muted)' }}>Loading model metrics...</p>
          ) : (
            <>
              <div className="overflow-x-auto rounded-2xl border" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}>
                <table className="w-full text-left text-[13px]">
                  <thead>
                    <tr className="border-b text-[11.5px]" style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}>
                      <th className="px-4 py-3">Model</th>
                      <th className="px-4 py-3">Version</th>
                      <th className="px-4 py-3">Runs</th>
                      <th className="px-4 py-3">Avg Init (ms)</th>
                      <th className="px-4 py-3">Avg Infer (ms)</th>
                      <th className="px-4 py-3">Fallbacks</th>
                      <th className="px-4 py-3">Failed</th>
                      <th className="px-4 py-3">Avg Rating (n)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--line)' }}>
                    {analytics.byModel.map((m, i) => (
                      <tr key={i} style={{ borderColor: 'var(--line)' }}>
                        <td className="px-4 py-3 font-medium">{String(m.model)}</td>
                        <td className="ah-mono px-4 py-3 text-[11.5px]">{String(m.model_version)}</td>
                        <td className="ah-mono px-4 py-3">{String(m.runs)}</td>
                        <td className="ah-mono px-4 py-3">{m.avg_init_ms != null ? String(m.avg_init_ms) : '—'}</td>
                        <td className="ah-mono px-4 py-3">{m.avg_inference_ms != null ? String(m.avg_inference_ms) : '—'}</td>
                        <td className="ah-mono px-4 py-3">{String(m.fallback_runs)}</td>
                        <td className="ah-mono px-4 py-3">{String(m.failed_runs)}</td>
                        <td className="ah-mono px-4 py-3">
                          {m.avg_rating !== null && m.avg_rating !== undefined ? `${m.avg_rating} (n=${m.feedback_n})` : `— (n=${m.feedback_n})`}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <div className="rounded-2xl border p-5" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}>
                  <h3 className="text-[15px] font-medium mb-3">Runs by inference backend</h3>
                  <dl className="divide-y text-[13.5px]" style={{ borderColor: 'var(--line)' }}>
                    {analytics.byBackend.map((b, idx) => (
                      <div key={idx} className="flex items-center justify-between py-2.5" style={{ borderColor: 'var(--line)' }}>
                        <dt className="ah-mono">{String(b.backend)}</dt>
                        <dd className="ah-mono text-[12px]" style={{ color: 'var(--muted)' }}>
                          {String(b.runs)} runs · {String(b.fallback_runs)} fallbacks · {String(b.avg_latency_ms)} ms avg
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>

                <div className="rounded-2xl border p-5" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}>
                  <h3 className="text-[15px] font-medium mb-3">Extracted genres & emotions</h3>
                  <div className="flex flex-wrap gap-1.5 mb-4">
                    {analytics.genreDistribution.map((g) => (
                      <span key={g.genre} className="ah-meta-pill">
                        {g.genre} ({g.count})
                      </span>
                    ))}
                    {analytics.genreDistribution.length === 0 ? (
                      <span className="text-[13px]" style={{ color: 'var(--muted)' }}>No genre hints extracted yet.</span>
                    ) : null}
                  </div>
                  <div className="flex flex-col gap-2">
                    {analytics.emotionDistribution.slice(0, 6).map((em) => (
                      <div key={em.emotion} className="grid grid-cols-[110px_1fr_44px] items-center gap-3 text-[12.5px]">
                        <span style={{ color: 'var(--ink-soft)' }}>{em.emotion}</span>
                        <div className="h-[3px] rounded-full bg-white/10">
                          <div className="h-full rounded-full" style={{ width: `${Math.round(em.avg_intensity * 100)}%`, backgroundColor: 'var(--accent)' }} />
                        </div>
                        <span className="ah-mono text-right">{em.avg_intensity.toFixed(2)}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </section>
      ) : null}

      {/* E. ALGORITHMS */}
      {tab === 'algorithms' ? (
        <section className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="ah-serif text-[1.6rem]">Algorithm & Retrieval Evaluation</h2>
              <p className="text-[13px]" style={{ color: 'var(--muted)' }}>
                Sample sizes (n) are shown explicitly. Groups with n &lt; 20 are observational only — do not treat small samples as statistically significant.
              </p>
            </div>
            <div className="ah-meta-pill ah-meta-pill--accent">
              Catalogue coverage: {analytics?.catalogueCoverage.unique_tracks_recommended ?? 0} / {analytics?.catalogueCoverage.active_catalogue_tracks ?? 0} tracks ({analytics?.catalogueCoverage.coveragePct ?? 0}%)
            </div>
          </div>

          {!analytics ? (
            <p style={{ color: 'var(--muted)' }}>Loading algorithm metrics...</p>
          ) : (
            <>
              <div className="overflow-x-auto rounded-2xl border" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}>
                <table className="w-full text-left text-[13px]">
                  <thead>
                    <tr className="border-b text-[11.5px]" style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}>
                      <th className="px-4 py-3">Algorithm Version</th>
                      <th className="px-4 py-3">Runs (n)</th>
                      <th className="px-4 py-3">Feedback (n)</th>
                      <th className="px-4 py-3">Avg Rating</th>
                      <th className="px-4 py-3">Thumbs Up / Down</th>
                      <th className="px-4 py-3">Avg Candidates</th>
                      <th className="px-4 py-3">Avg Latency</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y" style={{ borderColor: 'var(--line)' }}>
                    {analytics.byAlgorithm.map((a, idx) => {
                      const fbN = Number(a.feedback_n ?? 0);
                      return (
                        <tr key={idx} style={{ borderColor: 'var(--line)' }}>
                          <td className="ah-mono px-4 py-3 font-medium">
                            {String(a.algorithm_version)}
                            {fbN < 20 ? (
                              <span className="ml-2 text-[10.5px]" style={{ color: '#e6c875' }}>low-n</span>
                            ) : null}
                          </td>
                          <td className="ah-mono px-4 py-3">{String(a.runs)}</td>
                          <td className="ah-mono px-4 py-3">{fbN}</td>
                          <td className="ah-mono px-4 py-3">{a.avg_rating != null ? String(a.avg_rating) : '—'}</td>
                          <td className="ah-mono px-4 py-3">{String(a.thumbs_up)} / {String(a.thumbs_down)}</td>
                          <td className="ah-mono px-4 py-3">{String(a.avg_candidates)}</td>
                          <td className="ah-mono px-4 py-3">{String(a.avg_latency_ms)} ms</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <div className="rounded-2xl border p-5" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}>
                  <h3 className="text-[15px] font-medium mb-3">Retrieval channel contribution</h3>
                  <dl className="divide-y text-[13px]" style={{ borderColor: 'var(--line)' }}>
                    {analytics.byChannel.map((ch, idx) => (
                      <div key={idx} className="flex flex-wrap items-center justify-between gap-2 py-2.5" style={{ borderColor: 'var(--line)' }}>
                        <dt className="ah-mono">{String(ch.retrieval_channel)}</dt>
                        <dd className="ah-mono text-[12px]" style={{ color: 'var(--muted)' }}>
                          {String(ch.candidates_seen)} seen · {String(ch.selected_count)} selected · {String(ch.constraint_rejections)} rejected · score {ch.avg_score != null ? String(ch.avg_score) : '—'}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>

                <div className="rounded-2xl border p-5" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}>
                  <h3 className="text-[15px] font-medium mb-3">Quality by listening & mood mode</h3>
                  <dl className="divide-y text-[13px]" style={{ borderColor: 'var(--line)' }}>
                    {analytics.byListeningMode.map((lm, idx) => (
                      <div key={idx} className="flex flex-wrap items-center justify-between gap-2 py-2.5" style={{ borderColor: 'var(--line)' }}>
                        <dt className="ah-mono">{String(lm.listening_mode)} · {String(lm.mood_regulation_mode)}</dt>
                        <dd className="ah-mono text-[12px]" style={{ color: 'var(--muted)' }}>
                          runs={String(lm.runs)} · fb={String(lm.feedback_n)} · avg={lm.avg_rating != null ? String(lm.avg_rating) : '—'}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>
            </>
          )}
        </section>
      ) : null}

      {/* F. FEEDBACK INBOX */}
      {tab === 'feedback' ? (
        <section className="flex flex-col gap-5">
          <div className="flex flex-wrap gap-3 rounded-2xl border p-4" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}>
            <select
              value={fbThumbs}
              onChange={(e) => setFbThumbs(e.target.value)}
              className="rounded-lg border px-3 py-1.5 text-[13px]"
              style={{ borderColor: 'var(--line-strong)', backgroundColor: 'var(--bg-elevated)', color: 'var(--ink)' }}
            >
              <option value="">All thumbs votes</option>
              <option value="up">Positive (up)</option>
              <option value="down">Negative (down)</option>
            </select>
            <input
              type="number"
              min={1}
              max={10}
              value={fbMinRating}
              onChange={(e) => setFbMinRating(e.target.value)}
              placeholder="Min rating"
              className="w-32 rounded-lg border px-3 py-1.5 text-[13px]"
              style={{ borderColor: 'var(--line-strong)', backgroundColor: 'var(--bg-elevated)', color: 'var(--ink)' }}
            />
            <input
              type="text"
              value={fbGenre}
              onChange={(e) => setFbGenre(e.target.value)}
              placeholder="Filter genre tag..."
              className="rounded-lg border px-3 py-1.5 text-[13px]"
              style={{ borderColor: 'var(--line-strong)', backgroundColor: 'var(--bg-elevated)', color: 'var(--ink)' }}
            />
            <button
              type="button"
              onClick={() => { setFbPage(1); void fetchFeedback(1); }}
              className="ah-btn-primary h-9 px-4 text-[13px]"
            >
              Filter
            </button>
          </div>

          <div className="divide-y rounded-2xl border" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}>
            {(feedbackData?.feedback ?? []).map((fb) => (
              <div key={fb.id} className="flex flex-col gap-2 p-5" style={{ borderColor: 'var(--line)' }}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-3">
                    <span className="ah-meta-pill ah-meta-pill--accent">
                      {fb.rating !== null ? `${fb.rating}/10` : 'No score'} {fb.thumbs ? `· ${fb.thumbs}` : ''}
                    </span>
                    <span className="ah-mono text-[11.5px]" style={{ color: 'var(--muted)' }}>
                      {fb.algorithm_version} · {fb.created_at.slice(0, 16).replace('T', ' ')}
                    </span>
                  </div>
                  <Link href={`/admin/runs/${fb.run_id}`} className="ah-mono text-[12px] no-underline hover:underline" style={{ color: 'var(--accent)' }}>
                    Inspect trace ({fb.run_id.slice(0, 8)}) →
                  </Link>
                </div>

                {fb.comment ? (
                  <p className="text-[14.5px]" style={{ color: 'var(--ink)' }}>{fb.comment}</p>
                ) : (
                  <p className="text-[13px] italic" style={{ color: 'var(--muted)' }}>No written comment</p>
                )}

                {fb.prompt_preview ? (
                  <p className="text-[12.5px]" style={{ color: 'var(--muted)' }}>
                    Consented prompt: “{fb.prompt_preview}”
                  </p>
                ) : null}

                <p className="text-[12px]" style={{ color: 'var(--ink-soft)' }}>
                  Tracks: {fb.final_recommendations.map((t) => `${t.title} — ${t.artist}`).join(' · ')}
                </p>
              </div>
            ))}
            {feedbackData && feedbackData.feedback.length === 0 ? (
              <p className="p-8 text-center text-[13.5px]" style={{ color: 'var(--muted)' }}>
                No feedback entries match these filters yet.
              </p>
            ) : null}
          </div>
        </section>
      ) : null}

      {/* G. TRACK PERFORMANCE */}
      {tab === 'tracks' ? (
        <section className="flex flex-col gap-5">
          <div className="rounded-xl border px-4 py-3 text-[13px]" style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}>
            Tracks with low sample counts or isolated negative votes are highlighted for review only — Afterhours never automatically suppresses catalogue tracks without investigation.
          </div>

          <div className="overflow-x-auto rounded-2xl border" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}>
            <table className="w-full text-left text-[13px]">
              <thead>
                <tr className="border-b text-[11.5px]" style={{ borderColor: 'var(--line)', color: 'var(--muted)' }}>
                  <th className="px-4 py-3">Track</th>
                  <th className="px-4 py-3">Artist</th>
                  <th className="px-4 py-3">Appearances</th>
                  <th className="px-4 py-3">Feature Confidence</th>
                  <th className="px-4 py-3">Avg Rating (n)</th>
                  <th className="px-4 py-3">Thumbs Up / Down</th>
                </tr>
              </thead>
              <tbody className="divide-y" style={{ borderColor: 'var(--line)' }}>
                {(analytics?.trackPerformance ?? []).map((t, i) => (
                  <tr key={i} style={{ borderColor: 'var(--line)' }}>
                    <td className="px-4 py-3 font-medium">{String(t.title)}</td>
                    <td className="px-4 py-3" style={{ color: 'var(--ink-soft)' }}>{String(t.artist)}</td>
                    <td className="ah-mono px-4 py-3">{String(t.appearances)}</td>
                    <td className="ah-mono px-4 py-3" style={{ color: Number(t.avg_confidence ?? 1) < 0.6 ? '#e6c875' : 'var(--ink-soft)' }}>
                      {t.avg_confidence != null ? String(t.avg_confidence) : '—'}
                    </td>
                    <td className="ah-mono px-4 py-3">{t.avg_rating !== null && t.avg_rating !== undefined ? `${t.avg_rating} (n=${t.feedback_n})` : '—'}</td>
                    <td className="ah-mono px-4 py-3">{String(t.thumbs_up)} / {String(t.thumbs_down)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}

      {/* H. EXPORT & RETENTION */}
      {tab === 'export' ? (
        <section className="grid gap-6 lg:grid-cols-2">
          <div className="flex flex-col gap-5 rounded-2xl border p-6" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}>
            <div>
              <h2 className="ah-serif text-[1.7rem]">Weekly Dataset Export</h2>
              <p className="mt-1.5 text-[13.5px] leading-[1.55]" style={{ color: 'var(--muted)' }}>
                Downloads anonymized runs, extracted preference profiles, candidate breakdowns, sequencing decisions, feedback, and a schema manifest for external weekly LLM review. Emails, phone numbers, URLs, and handles in prompts/comments are redacted before export.
              </p>
            </div>

            <div className="ah-mono text-[12px]" style={{ color: 'var(--ink-soft)' }}>
              Active export window: {fromDate} → {toDate}
            </div>

            <div className="flex flex-wrap gap-3">
              {(['json', 'jsonl', 'csv'] as const).map((fmt) => (
                <a
                  key={fmt}
                  href={`/api/admin/export?format=${fmt}&from=${encodeURIComponent(`${fromDate}T00:00:00.000Z`)}&to=${encodeURIComponent(`${toDate}T23:59:59.999Z`)}`}
                  className="ah-btn-secondary no-underline"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download {fmt.toUpperCase()}
                </a>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-5 rounded-2xl border p-6" style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}>
            <div className="flex items-center gap-2">
              <ShieldAlert className="h-4 w-4" style={{ color: 'var(--accent)' }} />
              <h2 className="ah-serif text-[1.7rem]">Privacy & Retention Policy</h2>
            </div>

            <dl className="divide-y border-y text-[13.5px]" style={{ borderColor: 'var(--line)' }}>
              <div className="flex justify-between py-3" style={{ borderColor: 'var(--line)' }}>
                <dt style={{ color: 'var(--muted)' }}>Detailed traces</dt>
                <dd className="ah-mono">{retentionConfig.traceDays} days</dd>
              </div>
              <div className="flex justify-between py-3" style={{ borderColor: 'var(--line)' }}>
                <dt style={{ color: 'var(--muted)' }}>Consented raw prompts</dt>
                <dd className="ah-mono">{retentionConfig.promptDays} days</dd>
              </div>
              <div className="flex justify-between py-3" style={{ borderColor: 'var(--line)' }}>
                <dt style={{ color: 'var(--muted)' }}>Written feedback</dt>
                <dd className="ah-mono">{retentionConfig.feedbackDays} days</dd>
              </div>
              <div className="flex justify-between py-3" style={{ borderColor: 'var(--line)' }}>
                <dt style={{ color: 'var(--muted)' }}>Non-identifying run aggregates</dt>
                <dd className="ah-mono">Retained</dd>
              </div>
            </dl>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleTriggerRetention}
                disabled={cleaning}
                className="ah-btn-secondary"
              >
                {cleaning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                Run retention cleanup now
              </button>
              {retentionResult ? (
                <p className="text-[12.5px]" style={{ color: 'var(--accent)' }}>{retentionResult}</p>
              ) : null}
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
