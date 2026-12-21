'use client';

import { useState, type ReactNode } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowUpRight,
  BarChart3,
  Cpu,
  Database,
  Download,
  Layers,
  Menu,
  MessageSquare,
  ShieldCheck,
  X,
} from 'lucide-react';

export type AdminTabId =
  | 'overview'
  | 'runs'
  | 'models'
  | 'algorithms'
  | 'feedback'
  | 'tracks'
  | 'export';

interface NavGroup {
  heading: string;
  items: Array<{
    id: AdminTabId;
    label: string;
    icon: typeof Activity;
    badge?: string;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    heading: 'Observability',
    items: [
      { id: 'overview', label: 'Overview', icon: Activity },
      { id: 'runs', label: 'Runs & Traces', icon: Layers },
    ],
  },
  {
    heading: 'Evaluation',
    items: [
      { id: 'models', label: 'Browser AI Models', icon: Cpu },
      { id: 'algorithms', label: 'Ranking & Retrieval', icon: BarChart3 },
      { id: 'tracks', label: 'Catalogue Tracks', icon: Database },
    ],
  },
  {
    heading: 'Governance',
    items: [
      { id: 'feedback', label: 'Visitor Feedback', icon: MessageSquare },
      { id: 'export', label: 'Exports & Retention', icon: Download },
    ],
  },
];

export const ADMIN_SECTION_TITLES: Record<AdminTabId, { title: string; subtitle: string }> = {
  overview: {
    title: 'Telemetry Overview',
    subtitle: 'Pipeline throughput, visitor satisfaction, inference latency, and playlist delivery across local & server stages.',
  },
  runs: {
    title: 'Runs & Trace Ledger',
    subtitle: 'Searchable execution ledger linking browser intent extraction, pgvector retrieval, ranking, and sequencing.',
  },
  models: {
    title: 'Browser AI Telemetry',
    subtitle: 'On-device Transformers.js vs WebGPU, WASM, and deterministic rule-engine latency, fallback, and emotion output.',
  },
  algorithms: {
    title: 'Ranking & Retrieval Evaluation',
    subtitle: 'Algorithm version A/B metrics, retrieval channel attribution, listening mode quality, and catalogue coverage.',
  },
  tracks: {
    title: 'Catalogue Track Performance',
    subtitle: 'Track-level recommendation frequency, feature confidence, and human feedback distribution.',
  },
  feedback: {
    title: 'Visitor Feedback Inbox',
    subtitle: 'Redacted visitor ratings, thumbs votes, consented prompts, and surfaced playlists.',
  },
  export: {
    title: 'Dataset Exports & Privacy Retention',
    subtitle: 'Weekly anonymized JSON/JSONL/CSV pipeline exports and configurable TTL enforcement.',
  },
};

interface AdminShellProps {
  adminEmail: string;
  activeTab: AdminTabId;
  onSelectTab?: (tab: AdminTabId) => void;
  breadcrumb: string;
  topActions?: ReactNode;
  children: ReactNode;
}

export function AdminShell({
  adminEmail,
  activeTab,
  onSelectTab,
  breadcrumb,
  topActions,
  children,
}: AdminShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col justify-between">
      <div>
        {/* Console Brand */}
        <div
          className="flex h-14 items-center justify-between border-b px-4"
          style={{ borderColor: 'var(--console-line)' }}
        >
          <Link
            href="/admin"
            onClick={() => setMobileOpen(false)}
            className="flex items-center gap-2.5 text-[14px] font-semibold tracking-[-0.02em] no-underline"
            style={{ color: 'var(--ink)' }}
          >
            <span className="ah-eq scale-90" aria-hidden="true">
              <span />
              <span />
              <span />
              <span />
            </span>
            <span>Afterhours</span>
            <span
              className="ah-mono rounded border px-1.5 py-0.5 text-[9.5px] font-medium uppercase tracking-[0.06em]"
              style={{
                borderColor: 'rgba(127, 184, 150, 0.3)',
                backgroundColor: 'rgba(127, 184, 150, 0.09)',
                color: 'var(--accent)',
              }}
            >
              Lab
            </span>
          </Link>

          <button
            type="button"
            onClick={() => setMobileOpen(false)}
            className="rounded-md p-1 text-[#8c938a] hover:bg-white/5 hover:text-[#eef0ec] lg:hidden"
            aria-label="Close navigation"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Groups */}
        <nav className="flex flex-col gap-5 px-3 py-5" aria-label="Intelligence workspace navigation">
          {NAV_GROUPS.map((group) => (
            <div key={group.heading}>
              <p
                className="ah-mono mb-1.5 px-2.5 text-[10px] font-medium uppercase tracking-[0.08em]"
                style={{ color: 'var(--muted)' }}
              >
                {group.heading}
              </p>
              <div className="flex flex-col gap-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  const baseClasses =
                    'group flex w-full items-center justify-between rounded-lg px-2.5 py-2 text-left text-[13px] font-medium transition-colors';

                  const style = {
                    backgroundColor: active ? 'rgba(127, 184, 150, 0.11)' : 'transparent',
                    color: active ? '#eef0ec' : '#9ca39a',
                    boxShadow: active ? 'inset 2px 0 0 var(--accent)' : 'none',
                  };

                  if (onSelectTab) {
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          onSelectTab(item.id);
                          setMobileOpen(false);
                        }}
                        aria-current={active ? 'page' : undefined}
                        className={`${baseClasses} cursor-pointer border-0 hover:bg-white/[0.04] hover:text-[#eef0ec]`}
                        style={style}
                      >
                        <span className="flex items-center gap-2.5">
                          <Icon
                            className="h-3.5 w-3.5 shrink-0"
                            style={{ color: active ? 'var(--accent)' : '#7b8279' }}
                          />
                          {item.label}
                        </span>
                      </button>
                    );
                  }

                  return (
                    <Link
                      key={item.id}
                      href={`/admin?tab=${item.id}`}
                      onClick={() => setMobileOpen(false)}
                      aria-current={active ? 'page' : undefined}
                      className={`${baseClasses} no-underline hover:bg-white/[0.04] hover:text-[#eef0ec]`}
                      style={style}
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon
                          className="h-3.5 w-3.5 shrink-0"
                          style={{ color: active ? 'var(--accent)' : '#7b8279' }}
                        />
                        {item.label}
                      </span>
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>
      </div>

      {/* Sidebar Bottom Operator & Public Link */}
      <div className="border-t p-3" style={{ borderColor: 'var(--console-line)' }}>
        <Link
          href="/"
          className="mb-2.5 flex items-center justify-between rounded-lg border px-3 py-2 text-[12px] font-medium no-underline transition-colors hover:bg-white/[0.04]"
          style={{ borderColor: 'var(--console-line)', color: 'var(--ink-soft)' }}
        >
          <span>Open Discovery Studio</span>
          <ArrowUpRight className="h-3.5 w-3.5" style={{ color: 'var(--muted)' }} />
        </Link>

        <div
          className="rounded-lg border px-3 py-2.5"
          style={{
            borderColor: 'var(--console-line)',
            backgroundColor: 'rgba(255, 255, 255, 0.02)',
          }}
        >
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
            <span className="ah-mono text-[10.5px] uppercase tracking-[0.06em]" style={{ color: 'var(--accent)' }}>
              Verified Admin
            </span>
          </div>
          <p className="mt-1 truncate text-[12px] font-medium" style={{ color: 'var(--ink)' }}>
            {adminEmail}
          </p>
          <Link
            href="/account"
            className="mt-1.5 inline-block text-[11px] no-underline hover:underline"
            style={{ color: 'var(--muted)' }}
          >
            Session & account settings →
          </Link>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex min-h-screen bg-[#080908] text-[#eef0ec]">
      {/* Desktop Fixed Rail */}
      <aside
        className="hidden w-[244px] shrink-0 border-r bg-[#0b0d0b] lg:sticky lg:top-0 lg:block lg:h-screen"
        style={{ borderColor: 'var(--console-line)' }}
      >
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <aside
            className="relative z-10 h-full w-[264px] border-r bg-[#0b0d0b]"
            style={{ borderColor: 'var(--console-line)' }}
          >
            {renderSidebarContent()}
          </aside>
        </div>
      ) : null}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Sticky Top Command Bar */}
        <header
          className="sticky top-0 z-30 flex min-h-14 flex-wrap items-center justify-between gap-3 border-b bg-[#0b0d0b]/90 px-4 py-2 backdrop-blur-md sm:px-6"
          style={{ borderColor: 'var(--console-line)' }}
        >
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="inline-flex h-8 w-8 items-center justify-center rounded-md border text-[#cfd4cd] hover:bg-white/5 lg:hidden"
              style={{ borderColor: 'var(--console-line)' }}
              aria-label="Open workspace navigation"
            >
              <Menu className="h-4 w-4" />
            </button>
            <div className="flex items-center gap-2 text-[12.5px]">
              <span className="hidden sm:inline" style={{ color: 'var(--muted)' }}>
                Afterhours Intelligence
              </span>
              <span className="hidden sm:inline" style={{ color: 'rgba(238,240,236,0.22)' }}>
                /
              </span>
              <span className="font-medium text-[#eef0ec]">{breadcrumb}</span>
            </div>
          </div>

          {topActions ? <div className="flex flex-wrap items-center gap-2">{topActions}</div> : null}
        </header>

        {/* Main Workspace Canvas */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 lg:px-8">
          {children}
        </main>
      </div>
    </div>
  );
}
