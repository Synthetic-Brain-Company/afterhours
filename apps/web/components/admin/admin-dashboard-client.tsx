'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  Info,
  Loader2,
  Lock,
  RefreshCw,
  RotateCcw,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { ADMIN_SECTION_TITLES, AdminShell, type AdminTabId } from '@/components/admin/admin-shell';
import { OverviewTelemetryChart } from '@/components/admin/overview-chart';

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

function StatusBadge({ status }: { status: string }) {
  const palette =
    status === 'failed'
      ? { dot: '#e07a73', text: '#e07a73', border: 'rgba(224,122,115,0.28)', bg: 'rgba(224,122,115,0.08)' }
      : status === 'partial'
      ? { dot: '#d9b36c', text: '#d9b36c', border: 'rgba(217,179,108,0.28)', bg: 'rgba(217,179,108,0.08)' }
      : { dot: '#7fb896', text: '#7fb896', border: 'rgba(127,184,150,0.28)', bg: 'rgba(127,184,150,0.08)' };

  return (
    <span
      className="ah-status-chip"
      style={{ borderColor: palette.border, backgroundColor: palette.bg, color: palette.text }}
    >
      <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: palette.dot }} />
      {status}
    </span>
  );
}

function BackendBadge({ backend }: { backend: string | null }) {
  const val = backend ?? 'rules';
  const color =
    val === 'webgpu' ? '#7fb896' : val === 'wasm' ? '#7aa2c7' : '#d9b36c';
  return (
    <span
      className="ah-status-chip"
      style={{
        borderColor: 'rgba(238,240,236,0.1)',
        backgroundColor: 'rgba(238,240,236,0.025)',
        color,
      }}
    >
      {val}
    </span>
  );
}

export function AdminDashboardClient({
  adminEmail,
  initialOverview,
  initialRuns,
  retentionConfig,
  initialTab = 'overview',
}: {
  adminEmail: string;
  initialOverview: OverviewData;
  initialRuns: RunsData;
  retentionConfig: { traceDays: number; promptDays: number; feedbackDays: number };
  initialTab?: AdminTabId;
}) {
  const [tab, setTab] = useState<AdminTabId>(initialTab);
  const [presetDays, setPresetDays] = useState<number | null>(30);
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

  const fetchRuns = useCallback(
    async (targetPage = runPage) => {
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
    },
    [rangeParams, runPage, runQuery, runAlgo, runModel, runBackend, runStatus, runMode, runHasRef, runMinRating]
  );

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

  const fetchFeedback = useCallback(
    async (targetPage = fbPage) => {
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
    },
    [rangeParams, fbPage, fbThumbs, fbMinRating, fbGenre, runAlgo]
  );

  useEffect(() => {
    if (tab === 'overview') void fetchOverview();
    else if (tab === 'runs') void fetchRuns(runPage);
    else if (tab === 'models' || tab === 'algorithms' || tab === 'tracks') void fetchAnalytics();
    else if (tab === 'feedback') void fetchFeedback(fbPage);
  }, [tab, fromDate, toDate, modelFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  const applyPreset = (days: number) => {
    setPresetDays(days);
    setFromDate(isoDateDaysAgo(days));
    setToDate(new Date().toISOString().slice(0, 10));
  };

  const resetRunFilters = () => {
    setRunQuery('');
    setRunAlgo('');
    setRunModel('');
    setRunBackend('');
    setRunStatus('');
    setRunMode('');
    setRunHasRef('');
    setRunMinRating('');
    setRunPage(1);
  };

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

  const sectionMeta = ADMIN_SECTION_TITLES[tab];

  const topActions = (
    <>
      <div
        className="flex items-center rounded-lg border p-0.5"
        style={{ borderColor: 'var(--console-line)', backgroundColor: '#101310' }}
      >
        {[
          { label: '24h', days: 1 },
          { label: '7d', days: 7 },
          { label: '30d', days: 30 },
          { label: '90d', days: 90 },
        ].map((p) => {
          const active = presetDays === p.days;
          return (
            <button
              key={p.days}
              type="button"
              onClick={() => applyPreset(p.days)}
              className="ah-mono cursor-pointer rounded-md border-0 px-2.5 py-1 text-[11px] font-medium transition-colors"
              style={{
                backgroundColor: active ? 'rgba(127,184,150,0.16)' : 'transparent',
                color: active ? '#7fb896' : '#8c938a',
              }}
            >
              {p.label}
            </button>
          );
        })}
      </div>

      <div className="hidden items-center gap-1.5 sm:flex">
        <input
          type="date"
          aria-label="From date"
          value={fromDate}
          onChange={(e) => {
            setPresetDays(null);
            setFromDate(e.target.value);
          }}
          className="ah-console-input ah-mono w-[124px] text-[11.5px]"
        />
        <span className="text-[11px]" style={{ color: 'var(--muted)' }}>
          →
        </span>
        <input
          type="date"
          aria-label="To date"
          value={toDate}
          onChange={(e) => {
            setPresetDays(null);
            setToDate(e.target.value);
          }}
          className="ah-console-input ah-mono w-[124px] text-[11.5px]"
        />
      </div>

      <button
        type="button"
        onClick={() => {
          if (tab === 'overview') void fetchOverview();
          else if (tab === 'runs') void fetchRuns(runPage);
          else if (tab === 'feedback') void fetchFeedback(fbPage);
          else void fetchAnalytics();
        }}
        className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-3 text-[12px] font-medium transition-colors hover:bg-white/[0.05]"
        style={{
          borderColor: 'rgba(238,240,236,0.14)',
          backgroundColor: '#121512',
          color: '#eef0ec',
        }}
      >
        {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
        <span className="hidden sm:inline">Refresh</span>
      </button>

      <a
        href={`/api/admin/export?format=json&from=${encodeURIComponent(`${fromDate}T00:00:00.000Z`)}&to=${encodeURIComponent(`${toDate}T23:59:59.999Z`)}`}
        className="inline-flex h-8 items-center gap-1.5 rounded-lg border px-3 text-[12px] font-medium no-underline transition-colors hover:opacity-90"
        style={{
          borderColor: 'rgba(127,184,150,0.35)',
          backgroundColor: 'rgba(127,184,150,0.14)',
          color: '#7fb896',
        }}
      >
        <Download className="h-3.5 w-3.5" />
        <span className="hidden md:inline">Export JSON</span>
      </a>
    </>
  );

  // Derived algorithm comparison rows
  const algoRows = analytics?.byAlgorithm ?? [];
  const rowA = algoRows.find((a) => String(a.algorithm_version) === compareA) ?? algoRows[0] ?? null;
  const rowB = algoRows.find((a) => String(a.algorithm_version) === compareB) ?? algoRows[1] ?? null;

  const totalBackendRuns = Math.max(
    1,
    (analytics?.byBackend ?? []).reduce((sum, b) => sum + Number(b.runs ?? 0), 0)
  );
  const maxGenreCount = Math.max(1, ...(analytics?.genreDistribution ?? []).map((g) => g.count));

  return (
    <AdminShell
      adminEmail={adminEmail}
      activeTab={tab}
      onSelectTab={setTab}
      breadcrumb={sectionMeta.title}
      topActions={topActions}
    >
      <div className="flex flex-col gap-6">
        {/* Page Heading */}
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-[1.45rem] font-semibold tracking-[-0.025em] text-[#eef0ec]">
              {sectionMeta.title}
            </h1>
            <p className="mt-1 text-[13px]" style={{ color: 'var(--muted)' }}>
              {sectionMeta.subtitle}
            </p>
          </div>
          <div className="ah-mono flex items-center gap-2 text-[11px]" style={{ color: 'var(--muted)' }}>
            <span>Window:</span>
            <span className="text-[#cfd4cd]">
              {fromDate} → {toDate}
            </span>
          </div>
        </div>

        {error ? (
          <div
            role="alert"
            className="flex items-center gap-2.5 rounded-lg border px-3.5 py-2.5 text-[13px]"
            style={{
              borderColor: 'rgba(224,122,115,0.35)',
              backgroundColor: 'rgba(224,122,115,0.08)',
              color: '#e07a73',
            }}
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        ) : null}

        {/* A. OVERVIEW */}
        {tab === 'overview' ? (
          <section className="flex flex-col gap-6">
            {/* Unified 4-Cell Metric Strip */}
            <div className="ah-console-panel overflow-hidden">
              <div className="grid grid-cols-1 divide-y sm:grid-cols-2 sm:divide-x xl:grid-cols-4 xl:divide-y-0" style={{ borderColor: 'var(--console-line)' }}>
                {/* Cell 1: Run Throughput */}
                <div className="flex flex-col justify-between p-5" style={{ borderColor: 'var(--console-line)' }}>
                  <div className="flex items-center justify-between">
                    <span className="ah-mono text-[10.5px] uppercase tracking-[0.07em]" style={{ color: 'var(--muted)' }}>
                      Total runs
                    </span>
                    <span className="ah-status-chip" style={{ color: '#7fb896' }}>
                      +{overview.runsToday} today
                    </span>
                  </div>
                  <div className="mt-3 flex items-baseline gap-2.5">
                    <span className="ah-tabular text-[1.9rem] font-semibold tracking-[-0.03em]">
                      {overview.totalRuns.toLocaleString()}
                    </span>
                    <span className="ah-mono text-[11px]" style={{ color: 'var(--muted)' }}>
                      ({overview.runsInRange} in window)
                    </span>
                  </div>
                  <p className="ah-mono mt-2.5 text-[11px]" style={{ color: 'var(--ink-soft)' }}>
                    7d rolling: {overview.runsThisWeek} sessions
                  </p>
                </div>

                {/* Cell 2: Visitor Rating & Satisfaction */}
                <div className="flex flex-col justify-between p-5" style={{ borderColor: 'var(--console-line)' }}>
                  <div className="flex items-center justify-between">
                    <span className="ah-mono text-[10.5px] uppercase tracking-[0.07em]" style={{ color: 'var(--muted)' }}>
                      Visitor satisfaction
                    </span>
                    <span className="ah-mono text-[11px]" style={{ color: 'var(--muted)' }}>
                      n={overview.feedbackCount}
                    </span>
                  </div>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="ah-tabular text-[1.9rem] font-semibold tracking-[-0.03em]">
                      {overview.avgVisitorRating !== null ? overview.avgVisitorRating.toFixed(2) : '—'}
                    </span>
                    {overview.avgVisitorRating !== null ? (
                      <span className="ah-mono text-[12px]" style={{ color: 'var(--muted)' }}>
                        / 10
                      </span>
                    ) : null}
                    {overview.positiveFeedbackPct !== null ? (
                      <span className="ah-status-chip ml-auto" style={{ color: '#7fb896' }}>
                        {overview.positiveFeedbackPct}% positive
                      </span>
                    ) : null}
                  </div>
                  <div className="mt-2.5 flex items-center gap-2">
                    <div className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-white/[0.06]">
                      <div
                        style={{
                          width: `${overview.positiveFeedbackPct ?? 0}%`,
                          backgroundColor: '#7fb896',
                        }}
                      />
                      <div
                        style={{
                          width: `${overview.negativeFeedbackPct ?? 0}%`,
                          backgroundColor: '#e07a73',
                        }}
                      />
                    </div>
                    <span className="ah-mono text-[10.5px]" style={{ color: 'var(--muted)' }}>
                      {overview.feedbackSubmissionRatePct}% rate
                    </span>
                  </div>
                </div>

                {/* Cell 3: Latency & Reliability */}
                <div className="flex flex-col justify-between p-5" style={{ borderColor: 'var(--console-line)' }}>
                  <div className="flex items-center justify-between">
                    <span className="ah-mono text-[10.5px] uppercase tracking-[0.07em]" style={{ color: 'var(--muted)' }}>
                      Avg latency & errors
                    </span>
                    <span
                      className="ah-status-chip"
                      style={{
                        color: overview.errorRatePct > 5 ? '#e07a73' : '#7fb896',
                      }}
                    >
                      {overview.errorRatePct}% error
                    </span>
                  </div>
                  <div className="mt-3 flex items-baseline gap-1.5">
                    <span className="ah-tabular text-[1.9rem] font-semibold tracking-[-0.03em]">
                      {overview.avgLatencyMs}
                    </span>
                    <span className="ah-mono text-[12px]" style={{ color: 'var(--muted)' }}>
                      ms
                    </span>
                  </div>
                  <p className="ah-mono mt-2.5 text-[11px]" style={{ color: 'var(--ink-soft)' }}>
                    End-to-end discovery API
                  </p>
                </div>

                {/* Cell 4: Model Fallback & Playlist Delivery */}
                <div className="flex flex-col justify-between p-5" style={{ borderColor: 'var(--console-line)' }}>
                  <div className="flex items-center justify-between">
                    <span className="ah-mono text-[10.5px] uppercase tracking-[0.07em]" style={{ color: 'var(--muted)' }}>
                      Rule fallback / Spotify
                    </span>
                    <span className="ah-mono text-[11px]" style={{ color: '#7aa2c7' }}>
                      local AI
                    </span>
                  </div>
                  <div className="mt-3 flex items-baseline gap-2.5">
                    <span className="ah-tabular text-[1.9rem] font-semibold tracking-[-0.03em]">
                      {overview.modelFallbackRatePct}%
                    </span>
                    <span className="ah-mono text-[11px]" style={{ color: 'var(--muted)' }}>
                      fallback
                    </span>
                  </div>
                  <p className="ah-mono mt-2.5 text-[11px]" style={{ color: 'var(--ink-soft)' }}>
                    Spotify playlists created: {overview.playlistSuccessRatePct}%
                  </p>
                </div>
              </div>
            </div>

            {/* Interactive SVG Telemetry Chart */}
            <div className="ah-console-panel p-5 sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b pb-3.5" style={{ borderColor: 'var(--console-line)' }}>
                <div>
                  <h2 className="text-[14.5px] font-semibold tracking-[-0.015em]">
                    Execution Volume, Rule Fallbacks & Quality Trend
                  </h2>
                  <p className="text-[12px]" style={{ color: 'var(--muted)' }}>
                    Hover bars to inspect daily throughput, deterministic fallback share, failures, and mean rating.
                  </p>
                </div>
                <span className="ah-status-chip">
                  {overview.trend.length} active days
                </span>
              </div>
              <OverviewTelemetryChart trend={overview.trend} />
            </div>

            {/* Split Bottom Row: Recent Execution Traces + Governance Snapshot */}
            <div className="grid gap-6 lg:grid-cols-12">
              <div className="ah-console-panel overflow-hidden lg:col-span-8">
                <div className="flex items-center justify-between border-b px-5 py-3.5" style={{ borderColor: 'var(--console-line)' }}>
                  <div>
                    <h2 className="text-[14px] font-semibold">Recent Recommendation Runs</h2>
                    <p className="text-[11.5px]" style={{ color: 'var(--muted)' }}>
                      Click any trace ID to open stage-by-stage retrieval and scoring telemetry.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setTab('runs')}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-md border-0 bg-transparent px-2 py-1 text-[12px] font-medium hover:bg-white/5"
                    style={{ color: '#7fb896' }}
                  >
                    View all traces
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </div>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-[12px]">
                    <thead>
                      <tr className="border-b text-[11px]" style={{ borderColor: 'var(--console-line)', color: 'var(--muted)' }}>
                        <th className="px-4 py-2.5 font-medium">Trace</th>
                        <th className="px-4 py-2.5 font-medium">Time</th>
                        <th className="px-4 py-2.5 font-medium">Backend</th>
                        <th className="px-4 py-2.5 font-medium">Pipeline</th>
                        <th className="px-4 py-2.5 font-medium">Rating</th>
                        <th className="px-4 py-2.5 font-medium">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y" style={{ borderColor: 'var(--console-line)' }}>
                      {runsData.runs.slice(0, 6).map((r) => (
                        <tr key={r.id} className="hover:bg-white/[0.025]" style={{ borderColor: 'var(--console-line)' }}>
                          <td className="ah-mono px-4 py-2.5">
                            <Link
                              href={`/admin/runs/${r.id}`}
                              className="inline-flex items-center gap-1 font-medium no-underline hover:underline"
                              style={{ color: '#7fb896' }}
                            >
                              {r.id.slice(0, 8)}
                              <ExternalLink className="h-3 w-3" />
                            </Link>
                          </td>
                          <td className="ah-mono whitespace-nowrap px-4 py-2.5 text-[11px]" style={{ color: 'var(--muted)' }}>
                            {r.created_at.slice(5, 16).replace('T', ' ')}
                          </td>
                          <td className="px-4 py-2.5">
                            <BackendBadge backend={r.inference_backend} />
                          </td>
                          <td className="ah-mono ah-tabular px-4 py-2.5 text-[11.5px]" style={{ color: 'var(--ink-soft)' }}>
                            {r.candidate_count}→{r.result_count} · {r.latency_ms}ms
                          </td>
                          <td className="ah-mono px-4 py-2.5">
                            {r.rating !== null ? `${r.rating}/10` : '—'}
                          </td>
                          <td className="px-4 py-2.5">
                            <StatusBadge status={r.status} />
                          </td>
                        </tr>
                      ))}
                      {runsData.runs.length === 0 ? (
                        <tr>
                          <td colSpan={6} className="px-4 py-8 text-center" style={{ color: 'var(--muted)' }}>
                            No runs recorded yet.
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="ah-console-panel flex flex-col justify-between p-5 lg:col-span-4">
                <div>
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-4 w-4" style={{ color: '#7fb896' }} />
                    <h2 className="text-[14px] font-semibold">Privacy & Inference Guardrails</h2>
                  </div>
                  <p className="mt-1.5 text-[12px] leading-relaxed" style={{ color: 'var(--muted)' }}>
                    Visitor preference parsing runs inside the client browser. External AI inference APIs are disabled.
                  </p>

                  <dl className="mt-4 divide-y border-y text-[12.5px]" style={{ borderColor: 'var(--console-line)' }}>
                    <div className="flex items-center justify-between py-2.5" style={{ borderColor: 'var(--console-line)' }}>
                      <dt style={{ color: 'var(--muted)' }}>External LLM calls</dt>
                      <dd className="ah-status-chip" style={{ color: '#7fb896' }}>0 (in-browser)</dd>
                    </div>
                    <div className="flex items-center justify-between py-2.5" style={{ borderColor: 'var(--console-line)' }}>
                      <dt style={{ color: 'var(--muted)' }}>Trace retention TTL</dt>
                      <dd className="ah-mono">{retentionConfig.traceDays} days</dd>
                    </div>
                    <div className="flex items-center justify-between py-2.5" style={{ borderColor: 'var(--console-line)' }}>
                      <dt style={{ color: 'var(--muted)' }}>Consented prompt TTL</dt>
                      <dd className="ah-mono">{retentionConfig.promptDays} days</dd>
                    </div>
                    <div className="flex items-center justify-between py-2.5" style={{ borderColor: 'var(--console-line)' }}>
                      <dt style={{ color: 'var(--muted)' }}>Feedback retention</dt>
                      <dd className="ah-mono">{retentionConfig.feedbackDays} days</dd>
                    </div>
                  </dl>
                </div>

                <div className="mt-4 flex gap-2">
                  <button
                    type="button"
                    onClick={() => setTab('export')}
                    className="flex-1 cursor-pointer rounded-lg border py-2 text-[12px] font-medium transition-colors hover:bg-white/[0.04]"
                    style={{
                      borderColor: 'var(--console-line)',
                      backgroundColor: 'rgba(255,255,255,0.02)',
                      color: 'var(--ink)',
                    }}
                  >
                    Export & Retention →
                  </button>
                </div>
              </div>
            </div>
          </section>
        ) : null}

        {/* B. RUNS TABLE */}
        {tab === 'runs' ? (
          <section className="flex flex-col gap-4">
            <div className="ah-console-panel p-4">
              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                <label className="relative flex items-center">
                  <Search className="pointer-events-none absolute left-2.5 h-3.5 w-3.5" style={{ color: 'var(--muted)' }} />
                  <input
                    type="text"
                    value={runQuery}
                    onChange={(e) => setRunQuery(e.target.value)}
                    placeholder="Run UUID or consented prompt..."
                    className="ah-console-input w-full pl-8"
                  />
                </label>

                <select
                  value={runAlgo}
                  onChange={(e) => setRunAlgo(e.target.value)}
                  className="ah-console-select"
                >
                  <option value="">All algorithm versions</option>
                  {runsData.filterOptions.algorithms.map((a) => (
                    <option key={a} value={a}>{a}</option>
                  ))}
                </select>

                <select
                  value={runModel}
                  onChange={(e) => setRunModel(e.target.value)}
                  className="ah-console-select"
                >
                  <option value="">All models</option>
                  {runsData.filterOptions.models.map((m) => (
                    <option key={m} value={m}>{m}</option>
                  ))}
                </select>

                <select
                  value={runBackend}
                  onChange={(e) => setRunBackend(e.target.value)}
                  className="ah-console-select"
                >
                  <option value="">All backends</option>
                  <option value="webgpu">webgpu</option>
                  <option value="wasm">wasm</option>
                  <option value="rules">rules</option>
                </select>

                <select
                  value={runStatus}
                  onChange={(e) => setRunStatus(e.target.value)}
                  className="ah-console-select"
                >
                  <option value="">All statuses</option>
                  <option value="completed">completed</option>
                  <option value="partial">partial</option>
                  <option value="failed">failed</option>
                </select>

                <select
                  value={runMode}
                  onChange={(e) => setRunMode(e.target.value)}
                  className="ah-console-select"
                >
                  <option value="">All listening modes</option>
                  <option value="reference">reference</option>
                  <option value="mood">mood</option>
                  <option value="hybrid">hybrid</option>
                </select>

                <select
                  value={runHasRef}
                  onChange={(e) => setRunHasRef(e.target.value)}
                  className="ah-console-select"
                >
                  <option value="">Any reference resolution</option>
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
                    className="ah-console-input w-full"
                  />
                  <button
                    type="button"
                    onClick={resetRunFilters}
                    title="Reset filters"
                    className="inline-flex h-8 shrink-0 cursor-pointer items-center justify-center rounded-lg border px-2.5 text-[12px] hover:bg-white/5"
                    style={{
                      borderColor: 'var(--console-line)',
                      backgroundColor: '#121512',
                      color: 'var(--muted)',
                    }}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRunPage(1);
                      void fetchRuns(1);
                    }}
                    className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg border-0 px-3 text-[12px] font-semibold"
                    style={{ backgroundColor: '#7fb896', color: '#0b140f' }}
                  >
                    <SlidersHorizontal className="h-3.5 w-3.5" />
                    Apply
                  </button>
                </div>
              </div>
            </div>

            <div className="ah-console-panel overflow-x-auto">
              <table className="w-full border-collapse text-left text-[12.5px]">
                <thead>
                  <tr
                    className="border-b text-[11px] uppercase tracking-[0.04em]"
                    style={{ borderColor: 'var(--console-line)', color: 'var(--muted)', backgroundColor: 'rgba(255,255,255,0.015)' }}
                  >
                    <th className="px-4 py-3 font-medium">Run ID</th>
                    <th className="px-4 py-3 font-medium">Timestamp</th>
                    <th className="px-4 py-3 font-medium">Prompt</th>
                    <th className="px-4 py-3 font-medium">Model / Backend</th>
                    <th className="px-4 py-3 font-medium">Algorithm</th>
                    <th className="px-4 py-3 font-medium">Funnel</th>
                    <th className="px-4 py-3 font-medium">Latency</th>
                    <th className="px-4 py-3 font-medium">Feedback</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--console-line)' }}>
                  {runsData.runs.map((r) => (
                    <tr key={r.id} className="transition-colors hover:bg-white/[0.03]" style={{ borderColor: 'var(--console-line)' }}>
                      <td className="ah-mono px-4 py-3">
                        <Link
                          href={`/admin/runs/${r.id}`}
                          className="inline-flex items-center gap-1 font-medium no-underline hover:underline"
                          style={{ color: '#7fb896' }}
                        >
                          {r.id.slice(0, 8)}
                          <ExternalLink className="h-3 w-3" />
                        </Link>
                      </td>
                      <td className="ah-mono whitespace-nowrap px-4 py-3 text-[11.5px]" style={{ color: 'var(--muted)' }}>
                        {r.created_at.slice(0, 16).replace('T', ' ')}
                      </td>
                      <td className="max-w-[240px] px-4 py-3">
                        {r.prompt_preview ? (
                          <span className="block truncate text-[#cfd4cd]" title={r.prompt_preview}>
                            {r.prompt_preview}
                          </span>
                        ) : (
                          <span className="ah-mono inline-flex items-center gap-1 text-[11px]" style={{ color: 'var(--muted)' }}>
                            <Lock className="h-3 w-3" />
                            {r.prompt_consented ? 'Empty prompt' : 'Not retained'}
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="max-w-[140px] truncate text-[12px]">{r.ai_model ?? 'deterministic-rules'}</span>
                          <BackendBadge backend={r.inference_backend} />
                        </div>
                      </td>
                      <td className="ah-mono px-4 py-3 text-[11.5px]" style={{ color: 'var(--ink-soft)' }}>
                        {r.algorithm_version}
                      </td>
                      <td className="ah-mono ah-tabular px-4 py-3 text-[12px]">
                        {r.candidate_count} → {r.result_count}
                      </td>
                      <td className="ah-mono ah-tabular px-4 py-3 text-[12px]" style={{ color: r.latency_ms > 4500 ? '#d9b36c' : 'var(--ink-soft)' }}>
                        {r.latency_ms} ms
                      </td>
                      <td className="ah-mono px-4 py-3">
                        <div className="inline-flex items-center gap-1.5">
                          <span>{r.rating !== null ? `${r.rating}/10` : '—'}</span>
                          {r.thumbs === 'up' ? (
                            <ThumbsUp className="h-3.5 w-3.5" style={{ color: '#7fb896' }} />
                          ) : r.thumbs === 'down' ? (
                            <ThumbsDown className="h-3.5 w-3.5" style={{ color: '#e07a73' }} />
                          ) : null}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <StatusBadge status={r.status} />
                      </td>
                    </tr>
                  ))}
                  {runsData.runs.length === 0 ? (
                    <tr>
                      <td colSpan={9} className="px-4 py-10 text-center" style={{ color: 'var(--muted)' }}>
                        No matching runs found in this date window.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>

            <div className="flex items-center justify-between text-[12.5px]" style={{ color: 'var(--muted)' }}>
              <span className="ah-mono text-[11.5px]">
                Page {runsData.page} of {Math.max(1, Math.ceil(runsData.total / runsData.pageSize))} · {runsData.total} runs
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={runPage <= 1}
                  onClick={() => {
                    const p = runPage - 1;
                    setRunPage(p);
                    void fetchRuns(p);
                  }}
                  className="ah-console-input cursor-pointer px-3 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={runPage * runsData.pageSize >= runsData.total}
                  onClick={() => {
                    const p = runPage + 1;
                    setRunPage(p);
                    void fetchRuns(p);
                  }}
                  className="ah-console-input cursor-pointer px-3 disabled:cursor-not-allowed disabled:opacity-40"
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
              <div className="flex items-center gap-2 text-[12.5px]" style={{ color: 'var(--muted)' }}>
                <Cpu className="h-4 w-4" style={{ color: '#7fb896' }} />
                <span>Filter all model telemetry by active client runtime</span>
              </div>
              <select
                value={modelFilter}
                onChange={(e) => setModelFilter(e.target.value)}
                className="ah-console-select min-w-[200px]"
              >
                <option value="">All models</option>
                {runsData.filterOptions.models.map((m) => (
                  <option key={m} value={m}>{m}</option>
                ))}
              </select>
            </div>

            {!analytics ? (
              <div className="ah-console-panel p-8 text-center text-[13px]" style={{ color: 'var(--muted)' }}>
                Loading model telemetry...
              </div>
            ) : (
              <>
                {/* Backend cards */}
                <div className="grid gap-4 sm:grid-cols-3">
                  {analytics.byBackend.map((b, idx) => {
                    const runs = Number(b.runs ?? 0);
                    const pct = Math.round((runs / totalBackendRuns) * 100);
                    const backendName = String(b.backend ?? 'unknown');
                    return (
                      <div key={idx} className="ah-console-panel p-4">
                        <div className="flex items-center justify-between">
                          <BackendBadge backend={backendName} />
                          <span className="ah-mono text-[11px]" style={{ color: 'var(--muted)' }}>
                            {pct}% share
                          </span>
                        </div>
                        <div className="mt-3 flex items-baseline justify-between">
                          <span className="ah-tabular text-[1.6rem] font-semibold">{runs}</span>
                          <span className="ah-mono text-[11.5px]" style={{ color: 'var(--ink-soft)' }}>
                            {String(b.avg_latency_ms)} ms avg
                          </span>
                        </div>
                        <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${pct}%`,
                              backgroundColor:
                                backendName === 'webgpu' ? '#7fb896' : backendName === 'wasm' ? '#7aa2c7' : '#d9b36c',
                            }}
                          />
                        </div>
                        <p className="ah-mono mt-2 text-[11px]" style={{ color: 'var(--muted)' }}>
                          Fallbacks triggered: {String(b.fallback_runs)}
                        </p>
                      </div>
                    );
                  })}
                </div>

                {/* Model Comparison Table */}
                <div className="ah-console-panel overflow-x-auto">
                  <table className="w-full text-left text-[12.5px]">
                    <thead>
                      <tr className="border-b text-[11px] uppercase tracking-[0.04em]" style={{ borderColor: 'var(--console-line)', color: 'var(--muted)' }}>
                        <th className="px-4 py-3 font-medium">Model</th>
                        <th className="px-4 py-3 font-medium">Version</th>
                        <th className="px-4 py-3 font-medium">Runs</th>
                        <th className="px-4 py-3 font-medium">Avg Init</th>
                        <th className="px-4 py-3 font-medium">Avg Infer</th>
                        <th className="px-4 py-3 font-medium">Fallbacks</th>
                        <th className="px-4 py-3 font-medium">Failed</th>
                        <th className="px-4 py-3 font-medium">Rating (n)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y" style={{ borderColor: 'var(--console-line)' }}>
                      {analytics.byModel.map((m, i) => (
                        <tr key={i} className="hover:bg-white/[0.025]" style={{ borderColor: 'var(--console-line)' }}>
                          <td className="px-4 py-3 font-medium">{String(m.model)}</td>
                          <td className="ah-mono px-4 py-3 text-[11.5px]" style={{ color: 'var(--muted)' }}>{String(m.model_version)}</td>
                          <td className="ah-mono ah-tabular px-4 py-3">{String(m.runs)}</td>
                          <td className="ah-mono ah-tabular px-4 py-3">{m.avg_init_ms != null ? `${m.avg_init_ms} ms` : '—'}</td>
                          <td className="ah-mono ah-tabular px-4 py-3">{m.avg_inference_ms != null ? `${m.avg_inference_ms} ms` : '—'}</td>
                          <td className="ah-mono ah-tabular px-4 py-3" style={{ color: Number(m.fallback_runs) > 0 ? '#d9b36c' : 'var(--muted)' }}>{String(m.fallback_runs)}</td>
                          <td className="ah-mono ah-tabular px-4 py-3" style={{ color: Number(m.failed_runs) > 0 ? '#e07a73' : 'var(--muted)' }}>{String(m.failed_runs)}</td>
                          <td className="ah-mono px-4 py-3">
                            {m.avg_rating !== null && m.avg_rating !== undefined
                              ? `${m.avg_rating} (n=${m.feedback_n})`
                              : `— (n=${m.feedback_n})`}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* GEMS-9 Emotions + Genres Distribution */}
                <div className="grid gap-6 lg:grid-cols-2">
                  <div className="ah-console-panel p-5">
                    <h3 className="text-[14px] font-semibold">Mean Extracted GEMS-9 Vector</h3>
                    <p className="mt-0.5 mb-4 text-[12px]" style={{ color: 'var(--muted)' }}>
                      Average affective intensity across completed browser inference runs.
                    </p>
                    <div className="flex flex-col gap-2.5">
                      {analytics.emotionDistribution.map((em) => (
                        <div key={em.emotion} className="grid grid-cols-[120px_1fr_48px] items-center gap-3 text-[12px]">
                          <span className="capitalize" style={{ color: 'var(--ink-soft)' }}>{em.emotion}</span>
                          <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.round(em.avg_intensity * 100)}%`,
                                backgroundColor: em.emotion === 'sadness' ? '#7b8279' : '#7fb896',
                              }}
                            />
                          </div>
                          <span className="ah-mono ah-tabular text-right">{em.avg_intensity.toFixed(2)}</span>
                        </div>
                      ))}
                      {analytics.emotionDistribution.length === 0 ? (
                        <p className="text-[12.5px]" style={{ color: 'var(--muted)' }}>No emotion traces recorded yet.</p>
                      ) : null}
                    </div>
                  </div>

                  <div className="ah-console-panel p-5">
                    <h3 className="text-[14px] font-semibold">Extracted Genre Frequency</h3>
                    <p className="mt-0.5 mb-4 text-[12px]" style={{ color: 'var(--muted)' }}>
                      Top genre signals parsed from visitor natural-language requests.
                    </p>
                    <div className="flex flex-col gap-2.5">
                      {analytics.genreDistribution.map((g) => (
                        <div key={g.genre} className="grid grid-cols-[120px_1fr_36px] items-center gap-3 text-[12px]">
                          <span className="truncate capitalize" style={{ color: 'var(--ink-soft)' }}>{g.genre}</span>
                          <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.06]">
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.round((g.count / maxGenreCount) * 100)}%`,
                                backgroundColor: '#7aa2c7',
                              }}
                            />
                          </div>
                          <span className="ah-mono ah-tabular text-right">{g.count}</span>
                        </div>
                      ))}
                      {analytics.genreDistribution.length === 0 ? (
                        <p className="text-[12.5px]" style={{ color: 'var(--muted)' }}>No genre signals detected yet.</p>
                      ) : null}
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
            <div
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3 text-[12.5px]"
              style={{
                borderColor: 'rgba(217,179,108,0.28)',
                backgroundColor: 'rgba(217,179,108,0.06)',
                color: '#d9b36c',
              }}
            >
              <span className="flex items-center gap-2">
                <Info className="h-4 w-4 shrink-0" />
                Sample sizes (n) are displayed alongside every metric. Cohorts with n &lt; 20 are observational only and should not drive weight tuning alone.
              </span>
              <span className="ah-status-chip" style={{ color: '#7fb896', borderColor: 'rgba(127,184,150,0.3)' }}>
                Coverage: {analytics?.catalogueCoverage.unique_tracks_recommended ?? 0} / {analytics?.catalogueCoverage.active_catalogue_tracks ?? 0} tracks ({analytics?.catalogueCoverage.coveragePct ?? 0}%)
              </span>
            </div>

            {!analytics ? (
              <div className="ah-console-panel p-8 text-center text-[13px]" style={{ color: 'var(--muted)' }}>
                Loading algorithm telemetry...
              </div>
            ) : (
              <>
                {/* Version Comparator + Catalogue Coverage */}
                <div className="grid gap-6 lg:grid-cols-12">
                  <div className="ah-console-panel p-5 lg:col-span-8">
                    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                      <h2 className="text-[14px] font-semibold">Side-by-Side Version Comparator</h2>
                      {algoRows.length >= 2 ? (
                        <div className="flex items-center gap-2">
                          <select
                            value={String(rowA?.algorithm_version ?? '')}
                            onChange={(e) => setCompareA(e.target.value)}
                            className="ah-console-select ah-mono text-[11.5px]"
                          >
                            {algoRows.map((a, idx) => (
                              <option key={idx} value={String(a.algorithm_version)}>{String(a.algorithm_version)}</option>
                            ))}
                          </select>
                          <span className="ah-mono text-[11px]" style={{ color: 'var(--muted)' }}>vs</span>
                          <select
                            value={String(rowB?.algorithm_version ?? '')}
                            onChange={(e) => setCompareB(e.target.value)}
                            className="ah-console-select ah-mono text-[11.5px]"
                          >
                            {algoRows.map((a, idx) => (
                              <option key={idx} value={String(a.algorithm_version)}>{String(a.algorithm_version)}</option>
                            ))}
                          </select>
                        </div>
                      ) : null}
                    </div>

                    {algoRows.length === 0 ? (
                      <p className="text-[13px]" style={{ color: 'var(--muted)' }}>No algorithm runs recorded in this window.</p>
                    ) : (
                      <div className="grid gap-4 sm:grid-cols-2">
                        {[rowA, rowB].filter((x): x is Record<string, unknown> => Boolean(x)).map((alg, idx) => {
                          const fbN = Number(alg.feedback_n ?? 0);
                          return (
                            <div
                              key={idx}
                              className="rounded-lg border p-4"
                              style={{ borderColor: 'var(--console-line)', backgroundColor: 'rgba(255,255,255,0.02)' }}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="ah-mono text-[12.5px] font-medium" style={{ color: '#7fb896' }}>
                                  {String(alg.algorithm_version)}
                                </span>
                                {fbN < 20 ? (
                                  <span className="ah-status-chip" style={{ color: '#d9b36c' }}>
                                    low-n ({fbN})
                                  </span>
                                ) : null}
                              </div>
                              <dl className="mt-3 divide-y text-[12px]" style={{ borderColor: 'var(--console-line)' }}>
                                <div className="flex justify-between py-1.5" style={{ borderColor: 'var(--console-line)' }}>
                                  <dt style={{ color: 'var(--muted)' }}>Runs / Feedback</dt>
                                  <dd className="ah-mono ah-tabular">{String(alg.runs)} / {fbN}</dd>
                                </div>
                                <div className="flex justify-between py-1.5" style={{ borderColor: 'var(--console-line)' }}>
                                  <dt style={{ color: 'var(--muted)' }}>Avg Rating</dt>
                                  <dd className="ah-mono ah-tabular">{alg.avg_rating != null ? `${alg.avg_rating} / 10` : '—'}</dd>
                                </div>
                                <div className="flex justify-between py-1.5" style={{ borderColor: 'var(--console-line)' }}>
                                  <dt style={{ color: 'var(--muted)' }}>Thumbs Up / Down</dt>
                                  <dd className="ah-mono ah-tabular">{String(alg.thumbs_up)} / {String(alg.thumbs_down)}</dd>
                                </div>
                                <div className="flex justify-between py-1.5" style={{ borderColor: 'var(--console-line)' }}>
                                  <dt style={{ color: 'var(--muted)' }}>Avg Candidates / Latency</dt>
                                  <dd className="ah-mono ah-tabular">{String(alg.avg_candidates)} · {String(alg.avg_latency_ms)} ms</dd>
                                </div>
                              </dl>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="ah-console-panel flex flex-col justify-between p-5 lg:col-span-4">
                    <div>
                      <h2 className="text-[14px] font-semibold">Catalogue Coverage</h2>
                      <p className="mt-1 text-[12px]" style={{ color: 'var(--muted)' }}>
                        Distinct tracks and artists surfaced relative to the active enriched catalogue.
                      </p>

                      <div className="mt-5 flex items-baseline gap-2">
                        <span className="ah-tabular text-[2rem] font-semibold">
                          {analytics.catalogueCoverage.coveragePct}%
                        </span>
                        <span className="ah-mono text-[11.5px]" style={{ color: 'var(--muted)' }}>
                          of {analytics.catalogueCoverage.active_catalogue_tracks} active tracks
                        </span>
                      </div>

                      <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-white/[0.06]">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, Math.max(2, analytics.catalogueCoverage.coveragePct))}%`,
                            backgroundColor: '#7fb896',
                          }}
                        />
                      </div>
                    </div>

                    <dl className="mt-5 divide-y border-t text-[12.5px]" style={{ borderColor: 'var(--console-line)' }}>
                      <div className="flex justify-between py-2" style={{ borderColor: 'var(--console-line)' }}>
                        <dt style={{ color: 'var(--muted)' }}>Unique tracks surfaced</dt>
                        <dd className="ah-mono ah-tabular">{analytics.catalogueCoverage.unique_tracks_recommended}</dd>
                      </div>
                      <div className="flex justify-between py-2" style={{ borderColor: 'var(--console-line)' }}>
                        <dt style={{ color: 'var(--muted)' }}>Unique artists surfaced</dt>
                        <dd className="ah-mono ah-tabular">{analytics.catalogueCoverage.unique_artists_recommended}</dd>
                      </div>
                    </dl>
                  </div>
                </div>

                {/* Retrieval Channel & Listening Modes */}
                <div className="grid gap-6 lg:grid-cols-2">
                  <div className="ah-console-panel overflow-x-auto">
                    <div className="border-b px-5 py-3.5" style={{ borderColor: 'var(--console-line)' }}>
                      <h3 className="text-[14px] font-semibold">Retrieval Channel Attribution</h3>
                    </div>
                    <table className="w-full text-left text-[12.5px]">
                      <thead>
                        <tr className="border-b text-[11px] uppercase tracking-[0.04em]" style={{ borderColor: 'var(--console-line)', color: 'var(--muted)' }}>
                          <th className="px-4 py-2.5 font-medium">Channel</th>
                          <th className="px-4 py-2.5 font-medium">Seen</th>
                          <th className="px-4 py-2.5 font-medium">Selected</th>
                          <th className="px-4 py-2.5 font-medium">Rejected</th>
                          <th className="px-4 py-2.5 font-medium">Mean Score</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y" style={{ borderColor: 'var(--console-line)' }}>
                        {analytics.byChannel.map((ch, idx) => (
                          <tr key={idx} style={{ borderColor: 'var(--console-line)' }}>
                            <td className="ah-mono px-4 py-2.5 font-medium" style={{ color: '#7fb896' }}>{String(ch.retrieval_channel)}</td>
                            <td className="ah-mono ah-tabular px-4 py-2.5">{String(ch.candidates_seen)}</td>
                            <td className="ah-mono ah-tabular px-4 py-2.5">{String(ch.selected_count)}</td>
                            <td className="ah-mono ah-tabular px-4 py-2.5" style={{ color: '#d9b36c' }}>{String(ch.constraint_rejections)}</td>
                            <td className="ah-mono ah-tabular px-4 py-2.5">{ch.avg_score != null ? String(ch.avg_score) : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <div className="ah-console-panel overflow-x-auto">
                    <div className="border-b px-5 py-3.5" style={{ borderColor: 'var(--console-line)' }}>
                      <h3 className="text-[14px] font-semibold">Quality by Listening & Regulation Mode</h3>
                    </div>
                    <table className="w-full text-left text-[12.5px]">
                      <thead>
                        <tr className="border-b text-[11px] uppercase tracking-[0.04em]" style={{ borderColor: 'var(--console-line)', color: 'var(--muted)' }}>
                          <th className="px-4 py-2.5 font-medium">Listening Mode</th>
                          <th className="px-4 py-2.5 font-medium">Regulation</th>
                          <th className="px-4 py-2.5 font-medium">Runs</th>
                          <th className="px-4 py-2.5 font-medium">Feedback (n)</th>
                          <th className="px-4 py-2.5 font-medium">Avg Rating</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y" style={{ borderColor: 'var(--console-line)' }}>
                        {analytics.byListeningMode.map((lm, idx) => (
                          <tr key={idx} style={{ borderColor: 'var(--console-line)' }}>
                            <td className="ah-mono px-4 py-2.5 font-medium">{String(lm.listening_mode)}</td>
                            <td className="ah-mono px-4 py-2.5" style={{ color: 'var(--ink-soft)' }}>{String(lm.mood_regulation_mode)}</td>
                            <td className="ah-mono ah-tabular px-4 py-2.5">{String(lm.runs)}</td>
                            <td className="ah-mono ah-tabular px-4 py-2.5">{String(lm.feedback_n)}</td>
                            <td className="ah-mono ah-tabular px-4 py-2.5">{lm.avg_rating != null ? String(lm.avg_rating) : '—'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              </>
            )}
          </section>
        ) : null}

        {/* F. FEEDBACK INBOX */}
        {tab === 'feedback' ? (
          <section className="flex flex-col gap-4">
            <div className="ah-console-panel flex flex-wrap items-center gap-2.5 p-3.5">
              <select
                value={fbThumbs}
                onChange={(e) => setFbThumbs(e.target.value)}
                className="ah-console-select"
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
                placeholder="Min rating (1-10)"
                className="ah-console-input w-36"
              />
              <input
                type="text"
                value={fbGenre}
                onChange={(e) => setFbGenre(e.target.value)}
                placeholder="Filter genre tag..."
                className="ah-console-input w-48"
              />
              <button
                type="button"
                onClick={() => {
                  setFbPage(1);
                  void fetchFeedback(1);
                }}
                className="inline-flex h-8 cursor-pointer items-center rounded-lg border-0 px-3.5 text-[12px] font-semibold"
                style={{ backgroundColor: '#7fb896', color: '#0b140f' }}
              >
                Filter
              </button>
            </div>

            <div className="flex flex-col gap-3">
              {(feedbackData?.feedback ?? []).map((fb) => (
                <div key={fb.id} className="ah-console-panel p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-3" style={{ borderColor: 'var(--console-line)' }}>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="ah-status-chip" style={{ color: '#7fb896', borderColor: 'rgba(127,184,150,0.3)' }}>
                        {fb.rating !== null ? `${fb.rating}/10` : 'No rating'}
                      </span>
                      {fb.thumbs === 'up' ? (
                        <span className="ah-status-chip" style={{ color: '#7fb896' }}>
                          <ThumbsUp className="h-3 w-3" /> Positive
                        </span>
                      ) : fb.thumbs === 'down' ? (
                        <span className="ah-status-chip" style={{ color: '#e07a73' }}>
                          <ThumbsDown className="h-3 w-3" /> Missed
                        </span>
                      ) : null}
                      <span className="ah-mono text-[11px]" style={{ color: 'var(--muted)' }}>
                        {fb.algorithm_version} · {fb.created_at.slice(0, 16).replace('T', ' ')}
                      </span>
                    </div>
                    <Link
                      href={`/admin/runs/${fb.run_id}`}
                      className="ah-mono inline-flex items-center gap-1 text-[11.5px] font-medium no-underline hover:underline"
                      style={{ color: '#7fb896' }}
                    >
                      Inspect trace ({fb.run_id.slice(0, 8)})
                      <ExternalLink className="h-3 w-3" />
                    </Link>
                  </div>

                  <div className="mt-3">
                    {fb.comment ? (
                      <p className="text-[13.5px] leading-relaxed text-[#eef0ec]">{fb.comment}</p>
                    ) : (
                      <p className="text-[12.5px] italic" style={{ color: 'var(--muted)' }}>No written comment provided</p>
                    )}

                    {fb.prompt_preview ? (
                      <p
                        className="mt-2.5 rounded-md border px-3 py-2 text-[12px]"
                        style={{ borderColor: 'var(--console-line)', backgroundColor: 'rgba(255,255,255,0.02)', color: 'var(--ink-soft)' }}
                      >
                        Consented prompt: “{fb.prompt_preview}”
                      </p>
                    ) : null}

                    {fb.final_recommendations.length > 0 ? (
                      <div className="mt-3 flex flex-wrap gap-1.5">
                        {fb.final_recommendations.map((t) => (
                          <span
                            key={t.position}
                            className="ah-mono rounded border px-2 py-0.5 text-[10.5px]"
                            style={{ borderColor: 'var(--console-line)', color: 'var(--muted)' }}
                          >
                            #{t.position} {t.title} — {t.artist}
                          </span>
                        ))}
                      </div>
                    ) : null}
                  </div>
                </div>
              ))}
              {feedbackData && feedbackData.feedback.length === 0 ? (
                <div className="ah-console-panel p-10 text-center text-[13px]" style={{ color: 'var(--muted)' }}>
                  No feedback entries match these filters yet.
                </div>
              ) : null}
            </div>
          </section>
        ) : null}

        {/* G. TRACK PERFORMANCE */}
        {tab === 'tracks' ? (
          <section className="flex flex-col gap-4">
            <div
              className="flex items-center gap-2 rounded-xl border px-4 py-3 text-[12.5px]"
              style={{ borderColor: 'var(--console-line)', backgroundColor: '#101310', color: 'var(--muted)' }}
            >
              <Info className="h-4 w-4 shrink-0" style={{ color: '#7aa2c7' }} />
              Tracks with low feature confidence (&lt; 0.60) or isolated negative ratings are surfaced for audit only — Afterhours never auto-suppresses tracks without manual review.
            </div>

            <div className="ah-console-panel overflow-x-auto">
              <table className="w-full text-left text-[12.5px]">
                <thead>
                  <tr className="border-b text-[11px] uppercase tracking-[0.04em]" style={{ borderColor: 'var(--console-line)', color: 'var(--muted)' }}>
                    <th className="px-4 py-3 font-medium">Track</th>
                    <th className="px-4 py-3 font-medium">Artist</th>
                    <th className="px-4 py-3 font-medium">Appearances</th>
                    <th className="px-4 py-3 font-medium">Feature Confidence</th>
                    <th className="px-4 py-3 font-medium">Avg Rating (n)</th>
                    <th className="px-4 py-3 font-medium">Thumbs Up / Down</th>
                  </tr>
                </thead>
                <tbody className="divide-y" style={{ borderColor: 'var(--console-line)' }}>
                  {(analytics?.trackPerformance ?? []).map((t, i) => {
                    const conf = t.avg_confidence != null ? Number(t.avg_confidence) : null;
                    const up = Number(t.thumbs_up ?? 0);
                    const down = Number(t.thumbs_down ?? 0);
                    const totalVotes = up + down;
                    return (
                      <tr key={i} className="hover:bg-white/[0.025]" style={{ borderColor: 'var(--console-line)' }}>
                        <td className="px-4 py-3 font-medium">{String(t.title)}</td>
                        <td className="px-4 py-3" style={{ color: 'var(--ink-soft)' }}>{String(t.artist)}</td>
                        <td className="ah-mono ah-tabular px-4 py-3">{String(t.appearances)}</td>
                        <td className="px-4 py-3">
                          {conf !== null ? (
                            <div className="flex items-center gap-2">
                              <div className="h-1.5 w-16 overflow-hidden rounded-full bg-white/[0.06]">
                                <div
                                  className="h-full rounded-full"
                                  style={{
                                    width: `${Math.round(conf * 100)}%`,
                                    backgroundColor: conf < 0.6 ? '#d9b36c' : '#7fb896',
                                  }}
                                />
                              </div>
                              <span className="ah-mono text-[11.5px]" style={{ color: conf < 0.6 ? '#d9b36c' : 'var(--ink-soft)' }}>
                                {conf.toFixed(2)}
                              </span>
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="ah-mono px-4 py-3">
                          {t.avg_rating !== null && t.avg_rating !== undefined ? `${t.avg_rating} (n=${t.feedback_n})` : '—'}
                        </td>
                        <td className="ah-mono px-4 py-3">
                          <div className="flex items-center gap-2">
                            <span>{up} / {down}</span>
                            {totalVotes > 0 ? (
                              <div className="flex h-1.5 w-14 overflow-hidden rounded-full bg-white/[0.06]">
                                <div style={{ width: `${(up / totalVotes) * 100}%`, backgroundColor: '#7fb896' }} />
                                <div style={{ width: `${(down / totalVotes) * 100}%`, backgroundColor: '#e07a73' }} />
                              </div>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}

        {/* H. EXPORT & RETENTION */}
        {tab === 'export' ? (
          <section className="grid gap-6 lg:grid-cols-2">
            <div className="ah-console-panel flex flex-col justify-between gap-5 p-6">
              <div>
                <h2 className="text-[15.5px] font-semibold">Weekly Dataset Export</h2>
                <p className="mt-1.5 text-[13px] leading-relaxed" style={{ color: 'var(--muted)' }}>
                  Downloads anonymized runs, extracted preference profiles, candidate retrieval funnels, ranking score components, sequencing notes, redacted feedback, and a schema manifest for offline LLM analysis.
                </p>

                <ul className="mt-4 flex flex-col gap-2 text-[12px]" style={{ color: 'var(--ink-soft)' }}>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" style={{ color: '#7fb896' }} />
                    Emails, phone numbers, URLs, and handles redacted server-side
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" style={{ color: '#7fb896' }} />
                    Zero IPs, cookies, fingerprints, or user identities included
                  </li>
                  <li className="flex items-center gap-2">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" style={{ color: '#7fb896' }} />
                    Every export recorded in <code className="ah-mono">admin_audit_logs</code>
                  </li>
                </ul>
              </div>

              <div className="border-t pt-4" style={{ borderColor: 'var(--console-line)' }}>
                <p className="ah-mono mb-3 text-[11px]" style={{ color: 'var(--muted)' }}>
                  Active window: {fromDate} → {toDate}
                </p>
                <div className="flex flex-wrap gap-2.5">
                  {(['json', 'jsonl', 'csv'] as const).map((fmt) => (
                    <a
                      key={fmt}
                      href={`/api/admin/export?format=${fmt}&from=${encodeURIComponent(`${fromDate}T00:00:00.000Z`)}&to=${encodeURIComponent(`${toDate}T23:59:59.999Z`)}`}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border px-3.5 text-[12.5px] font-medium no-underline transition-colors hover:bg-white/[0.06]"
                      style={{
                        borderColor: 'rgba(127,184,150,0.32)',
                        backgroundColor: 'rgba(127,184,150,0.08)',
                        color: '#eef0ec',
                      }}
                    >
                      <Download className="h-3.5 w-3.5" style={{ color: '#7fb896' }} />
                      Download {fmt.toUpperCase()}
                    </a>
                  ))}
                </div>
              </div>
            </div>

            <div className="ah-console-panel flex flex-col justify-between gap-5 p-6">
              <div>
                <h2 className="text-[15.5px] font-semibold">Privacy & Retention Enforcement</h2>
                <p className="mt-1.5 text-[13px] leading-relaxed" style={{ color: 'var(--muted)' }}>
                  Configurable data lifecycle policies prevent raw user text from outliving diagnostic usefulness while preserving anonymized aggregate evaluation series.
                </p>

                <dl className="mt-4 divide-y border-y text-[12.5px]" style={{ borderColor: 'var(--console-line)' }}>
                  <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--console-line)' }}>
                    <dt style={{ color: 'var(--muted)' }}>Detailed execution traces</dt>
                    <dd className="ah-mono">{retentionConfig.traceDays} days</dd>
                  </div>
                  <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--console-line)' }}>
                    <dt style={{ color: 'var(--muted)' }}>Consented raw prompts</dt>
                    <dd className="ah-mono">{retentionConfig.promptDays} days</dd>
                  </div>
                  <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--console-line)' }}>
                    <dt style={{ color: 'var(--muted)' }}>Written visitor comments</dt>
                    <dd className="ah-mono">{retentionConfig.feedbackDays} days</dd>
                  </div>
                  <div className="flex justify-between py-2.5" style={{ borderColor: 'var(--console-line)' }}>
                    <dt style={{ color: 'var(--muted)' }}>Non-identifying run metrics</dt>
                    <dd className="ah-mono" style={{ color: '#7fb896' }}>Retained</dd>
                  </div>
                </dl>
              </div>

              <div className="flex flex-wrap items-center gap-3 border-t pt-4" style={{ borderColor: 'var(--console-line)' }}>
                <button
                  type="button"
                  onClick={handleTriggerRetention}
                  disabled={cleaning}
                  className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border px-3.5 text-[12.5px] font-medium transition-colors hover:bg-white/[0.06] disabled:opacity-50"
                  style={{
                    borderColor: 'rgba(238,240,236,0.16)',
                    backgroundColor: '#121512',
                    color: '#eef0ec',
                  }}
                >
                  {cleaning ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
                  Run retention cleanup now
                </button>
                {retentionResult ? (
                  <p className="ah-mono text-[11.5px]" style={{ color: '#7fb896' }}>
                    {retentionResult}
                  </p>
                ) : null}
              </div>
            </div>
          </section>
        ) : null}
      </div>
    </AdminShell>
  );
}
