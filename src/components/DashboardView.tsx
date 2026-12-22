import { useEffect, useState } from 'react';
import {
  ArrowUpRight,
  Upload,
  Plus,
  MessageSquare,
  Briefcase,
  Users,
  Award,
  Gauge,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { DashboardStats } from '../types';
import type { Translations } from '../i18n';
import { ErrorState, LoadingSkeleton, StatusLabel } from './ui';
import { TiltCard } from './TiltCard';

const BAR_COLORS = [
  {
    front: 'linear-gradient(180deg, #ff7b90 0%, #c82a45 100%)',
    top: '#ff9fae',
    side: 'linear-gradient(180deg, #a61e36 0%, #5c0f1d 100%)',
    glow: 'rgba(255, 91, 115, 0.34)',
  },
  {
    front: 'linear-gradient(180deg, #7ff3e1 0%, #179184 100%)',
    top: '#b9fff4',
    side: 'linear-gradient(180deg, #0e6f65 0%, #073d38 100%)',
    glow: 'rgba(127, 243, 225, 0.34)',
  },
  {
    front: 'linear-gradient(180deg, #c682ff 0%, #6d22b8 100%)',
    top: '#e1bcff',
    side: 'linear-gradient(180deg, #561896 0%, #2f0a54 100%)',
    glow: 'rgba(178, 92, 255, 0.36)',
  },
  {
    front: 'linear-gradient(180deg, #fae0a2 0%, #bd8622 100%)',
    top: '#fff2cf',
    side: 'linear-gradient(180deg, #986915 0%, #543807 100%)',
    glow: 'rgba(245, 207, 122, 0.36)',
  },
] as const;

function useCountUp(target: number, decimals = 0, durationMs = 780) {
  const [val, setVal] = useState(target);

  useEffect(() => {
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced) {
      setVal(target);
      return;
    }

    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - start) / durationMs));
      const eased = 1 - Math.pow(1 - p, 3);
      setVal(target * eased);
      if (p < 1) {
        raf = window.requestAnimationFrame(tick);
      } else {
        setVal(target);
      }
    };
    raf = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(raf);
  }, [target, durationMs]);

  return decimals > 0 ? val.toFixed(decimals) : Math.round(val).toString();
}

function KpiCard({
  label,
  rawTarget,
  decimals = 0,
  sub,
  icon: Icon,
  accentClass,
  glowColor,
  delayMs,
  onClick,
}: {
  label: string;
  rawTarget: number;
  decimals?: number;
  sub: string;
  icon: React.ComponentType<{ className?: string }>;
  accentClass: string;
  glowColor: string;
  delayMs: number;
  onClick: () => void;
}) {
  const animated = useCountUp(rawTarget, decimals);

  return (
    <div className="dash-card-enter" style={{ animationDelay: `${delayMs}ms` }}>
      <TiltCard
        as="button"
        maxTilt={6}
        onClick={onClick}
        className="glass-card glass-card-hover group relative flex h-full w-full flex-col justify-between overflow-hidden rounded-2xl p-5 text-left"
      >
        <div
          className="pointer-events-none absolute -right-8 -top-8 h-28 w-28 rounded-full opacity-55 blur-2xl transition-opacity group-hover:opacity-95"
          style={{ background: glowColor }}
          aria-hidden="true"
        />
        <div className="relative flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#f5cf7a]/25 bg-[#f5cf7a]/[0.09] text-[#f5cf7a] shadow-[0_0_16px_rgba(245,207,122,0.16)]">
              <Icon className="h-4 w-4" aria-hidden="true" />
            </span>
            <span className="text-xs font-medium text-[#cdbfe0]">{label}</span>
          </div>
          <ArrowUpRight className="h-4 w-4 text-[#cdbfe0] transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-[#f5cf7a]" />
        </div>
        <div className={`relative mt-4 font-mono text-3xl font-semibold tabular-nums ${accentClass}`}>
          {animated}
        </div>
        <p className="relative mt-1.5 text-xs text-[#cdbfe0]/85">{sub}</p>
      </TiltCard>
    </div>
  );
}

/** Pure CSS 3D isometric bar chart with front, top, and side faces */
function ScoreDistribution3DBars({
  data,
}: {
  data: Array<{ range: string; count: number }>;
}) {
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const maxVal = Math.max(1, ...data.map((d) => d.count));

  if (data.length === 0) {
    return (
      <div className="flex h-60 items-center justify-center text-sm text-[#cdbfe0]">
        No score data yet. Upload resumes to populate this chart.
      </div>
    );
  }

  return (
    <div className="relative pt-8">
      <div className="flex h-60 items-end justify-around gap-3 px-2 pb-9 sm:gap-6">
        {data.map((item, idx) => {
          const palette = BAR_COLORS[idx % BAR_COLORS.length];
          const heightPct = item.count === 0 ? 5 : Math.max(12, Math.round((item.count / maxVal) * 100));
          const isHovered = hoveredIdx === idx;
          return (
            <div
              key={item.range}
              className="relative flex h-full flex-1 flex-col items-center justify-end"
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              {/* Value label above bar */}
              <span
                className={`mb-2 font-mono text-xs font-semibold tabular-nums transition-transform duration-150 ${
                  isHovered ? '-translate-y-1 text-[#fff8ea]' : 'text-[#cdbfe0]'
                }`}
              >
                {item.count}
              </span>

              {/* 3D Bar Geometry (front + top + right-side faces) */}
              <div
                className="bar-3d-grow relative w-full max-w-[68px]"
                style={{
                  height: `${heightPct}%`,
                  animationDelay: `${120 + idx * 90}ms`,
                  filter: isHovered ? `drop-shadow(0 0 18px ${palette.glow})` : `drop-shadow(0 8px 16px rgba(0,0,0,0.45))`,
                  transition: 'filter 180ms ease, transform 180ms ease',
                }}
                aria-label={`Score range ${item.range}: ${item.count} candidates`}
              >
                {/* Top isometric face */}
                <div
                  className="pointer-events-none absolute left-0 right-0"
                  style={{
                    top: -12,
                    height: 12,
                    background: palette.top,
                    transform: 'skewX(-45deg)',
                    transformOrigin: 'bottom left',
                    borderTop: '1px solid rgba(255,255,255,0.42)',
                    borderLeft: '1px solid rgba(255,255,255,0.22)',
                  }}
                />
                {/* Front face */}
                <div
                  className="relative h-full w-full"
                  style={{
                    background: palette.front,
                    borderLeft: '1px solid rgba(255,255,255,0.22)',
                    borderTop: '1px solid rgba(255,255,255,0.28)',
                  }}
                />
                {/* Right side face */}
                <div
                  className="pointer-events-none absolute bottom-0 top-0"
                  style={{
                    right: -12,
                    width: 12,
                    background: palette.side,
                    transform: 'skewY(-45deg)',
                    transformOrigin: 'top left',
                    borderRight: '1px solid rgba(0,0,0,0.25)',
                  }}
                />
              </div>

              {/* Floor axis label */}
              <span className="mt-3 font-mono text-xs tabular-nums text-[#cdbfe0]">
                {item.range}
              </span>
            </div>
          );
        })}
      </div>
      {/* Subtle 3D shelf floor line */}
      <div
        className="pointer-events-none absolute bottom-9 left-0 right-0 h-px"
        style={{
          background:
            'linear-gradient(90deg, transparent, rgba(245,207,122,0.35), rgba(127,243,225,0.28), transparent)',
        }}
        aria-hidden="true"
      />
    </div>
  );
}

/** Stacked Gold 3D Discs Hiring Funnel narrowing downward from real API pipeline data */
function HiringFunnel3DDiscs({
  statusBreakdown,
  totalScreened,
}: {
  statusBreakdown: DashboardStats['statusBreakdown'];
  totalScreened: number;
}) {
  // Ordered funnel progression from broadest stage down to finalists
  const stageOrder: Array<DashboardStats['statusBreakdown'][number]['status']> = [
    'new',
    'screening',
    'shortlisted',
    'interview',
    'rejected',
  ];

  const ordered = stageOrder
    .map((key) => statusBreakdown.find((s) => s.status === key))
    .filter((x): x is DashboardStats['statusBreakdown'][number] => Boolean(x));

  const funnelRows = ordered.length > 0 ? ordered : statusBreakdown;

  return (
    <div className="flex flex-col gap-3 py-1">
      {funnelRows.map((row, idx) => {
        const pct = totalScreened > 0 ? Math.round((row.count / totalScreened) * 100) : 0;
        // Narrowing downward visually from 100% width to 46% width
        const widthPct = Math.max(46, 100 - idx * 13);
        const shadeTop = idx === 0 ? '#fff0c4' : idx === 1 ? '#fae09e' : idx === 2 ? '#f5cf7a' : idx === 3 ? '#e4b451' : '#c99335';
        const shadeSide =
          idx === 0
            ? 'linear-gradient(90deg, #7b5514 0%, #e5b858 38%, #f8db95 55%, #b67e20 82%, #593b0b 100%)'
            : idx === 1
              ? 'linear-gradient(90deg, #6e4b10 0%, #d9aa4a 38%, #f3cf7b 55%, #a8731b 82%, #4f3308 100%)'
              : 'linear-gradient(90deg, #5e3e0c 0%, #c6963a 38%, #e6be63 55%, #956414 82%, #402806 100%)';

        return (
          <div
            key={row.status}
            className="funnel-disc-enter flex items-center gap-4"
            style={{ animationDelay: `${140 + idx * 110}ms` }}
          >
            {/* 3D Gold Disc */}
            <div className="flex flex-1 justify-center">
              <div
                className="relative"
                style={{
                  width: `${widthPct}%`,
                  minWidth: '92px',
                  height: '30px',
                }}
              >
                {/* Disc cylinder side body */}
                <div
                  className="absolute inset-x-0 bottom-0 top-[9px] rounded-b-[999px] shadow-[0_8px_18px_rgba(0,0,0,0.52)]"
                  style={{
                    background: shadeSide,
                    borderBottom: '1px solid rgba(255, 240, 196, 0.35)',
                  }}
                />
                {/* Disc elliptical top face */}
                <div
                  className="absolute inset-x-0 top-0 flex h-[18px] items-center justify-center rounded-[999px]"
                  style={{
                    background: `radial-gradient(ellipse at 40% 30%, #fff8ea 0%, ${shadeTop} 48%, #b98222 100%)`,
                    boxShadow: 'inset 0 1px 2px rgba(255,255,255,0.7), 0 0 14px rgba(245,207,122,0.22)',
                  }}
                >
                  <span className="font-mono text-[11px] font-bold tabular-nums text-[#10061f]">
                    {row.count}
                  </span>
                </div>
              </div>
            </div>

            {/* Clean unboxed stage label + real share */}
            <div className="flex w-32 shrink-0 flex-col items-end text-right">
              <StatusLabel status={row.status} />
              <span className="font-mono text-[11px] tabular-nums text-[#cdbfe0]">
                {pct}% of total
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function DashboardView({
  t,
  canEdit,
  onNavigate,
}: {
  t: Translations;
  canEdit: boolean;
  onNavigate: (view: 'jobs' | 'upload' | 'candidates' | 'compare' | 'assistant') => void;
}) {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const data = await apiFetch<DashboardStats>('/api/v1/dashboard');
      setStats(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  if (loading) return <LoadingSkeleton rows={6} />;
  if (error || !stats) {
    return <ErrorState message={error || 'No dashboard data available.'} onRetry={load} />;
  }

  const kpis = [
    {
      label: t.kpi.openJobs,
      rawTarget: stats.openJobs,
      decimals: 0,
      sub: `${stats.totalJobs} total in workspace`,
      icon: Briefcase,
      accentClass: 'text-[#fff8ea]',
      glowColor: 'rgba(178, 92, 255, 0.42)',
      action: () => onNavigate('jobs'),
    },
    {
      label: t.kpi.screened,
      rawTarget: stats.candidatesScreened,
      decimals: 0,
      sub: `${stats.highScoreCount} above shortlist threshold`,
      icon: Users,
      accentClass: 'text-[#7ff3e1] glow-aqua',
      glowColor: 'rgba(127, 243, 225, 0.36)',
      action: () => onNavigate('candidates'),
    },
    {
      label: t.kpi.shortlisted,
      rawTarget: stats.shortlisted,
      decimals: 0,
      sub: 'Ready for hiring team review',
      icon: Award,
      accentClass: 'text-[#f5cf7a] glow-gold',
      glowColor: 'rgba(245, 207, 122, 0.42)',
      action: () => onNavigate('candidates'),
    },
    {
      label: t.kpi.avgScore,
      rawTarget: stats.avgScore,
      decimals: 1,
      sub: 'Out of 100 · weighted formula',
      icon: Gauge,
      accentClass: 'text-[#f5cf7a] glow-gold',
      glowColor: 'rgba(245, 207, 122, 0.34)',
      action: () => onNavigate('compare'),
    },
  ];

  return (
    <div className="space-y-8">
      <div className="dash-card-enter flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#f5cf7a] sm:text-4xl">
            {t.headings.dashboardTitle}
          </h1>
          <p className="mt-1.5 text-sm text-[#cdbfe0]">
            Live pipeline metrics across active requisitions and scored resumes.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {canEdit && (
            <>
              <button
                type="button"
                onClick={() => onNavigate('upload')}
                className="btn-ghost-glass inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium whitespace-nowrap shrink-0"
              >
                <Upload className="h-4 w-4 text-[#7ff3e1]" />
                {t.actions.uploadResumes}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('jobs')}
                className="btn-gold-shimmer inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm whitespace-nowrap shrink-0"
              >
                <Plus className="h-4 w-4" />
                {t.actions.newJob}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => onNavigate('assistant')}
            className="inline-flex items-center gap-2 rounded-lg border border-[#7ff3e1]/35 bg-[#7ff3e1]/10 px-4 py-2 text-sm font-medium text-[#7ff3e1] transition-colors hover:border-[#f5cf7a]/55 hover:bg-[#f5cf7a]/10 hover:text-[#f5cf7a] whitespace-nowrap shrink-0"
          >
            <MessageSquare className="h-4 w-4" />
            {t.actions.askAssistant}
          </button>
        </div>
      </div>

      {/* 4 Stat Cards with icons, 3D mouse tilt, gold glow, count-up numbers */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {kpis.map((item, idx) => (
          <KpiCard
            key={item.label}
            label={item.label}
            rawTarget={item.rawTarget}
            decimals={item.decimals}
            sub={item.sub}
            icon={item.icon}
            accentClass={item.accentClass}
            glowColor={item.glowColor}
            delayMs={80 + idx * 75}
            onClick={item.action}
          />
        ))}
      </div>

      {/* 3D Bar Score Distribution + Stacked Gold 3D Discs Funnel */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div
          className="glass-card dash-card-enter rounded-2xl p-6 lg:col-span-7"
          style={{ animationDelay: '360ms' }}
        >
          <div className="mb-2 flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
                Score Distribution
              </h2>
              <p className="mt-0.5 text-xs text-[#cdbfe0]">
                Qualification scores across all active candidate records
              </p>
            </div>
          </div>
          <ScoreDistribution3DBars data={stats.scoreDistribution} />
        </div>

        <div
          className="glass-card dash-card-enter rounded-2xl p-6 lg:col-span-5"
          style={{ animationDelay: '440ms' }}
        >
          <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
            Hiring Funnel
          </h2>
          <p className="mt-0.5 text-xs text-[#cdbfe0]">
            Candidate counts by current pipeline stage
          </p>
          <div className="hw-divider my-4" />
          <HiringFunnel3DDiscs
            statusBreakdown={stats.statusBreakdown}
            totalScreened={stats.candidatesScreened}
          />
        </div>
      </div>

      {/* Recent Activity */}
      <div
        className="glass-card dash-card-enter rounded-2xl p-6"
        style={{ animationDelay: '520ms' }}
      >
        <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
          Recent Activity
        </h2>
        <div className="hw-divider my-4" />
        <div className="divide-y divide-[#cdbfe0]/[0.10]">
          {stats.recentActivity.length === 0 ? (
            <p className="py-4 text-sm text-[#cdbfe0]">
              No activity logged yet.
            </p>
          ) : (
            stats.recentActivity.map((item) => (
              <div
                key={item.id}
                className="flex flex-col justify-between gap-1 py-3 text-sm transition-colors hover:bg-[#fff8ea]/[0.025] sm:flex-row sm:items-center sm:px-2"
              >
                <div>
                  <span className="font-semibold text-[#fff8ea]">
                    {item.actorName}
                  </span>
                  <span className="mx-2 text-[#f5cf7a]">·</span>
                  <span className="text-[#cdbfe0]">{item.details}</span>
                </div>
                <span className="font-mono text-xs tabular-nums text-[#cdbfe0]/80 whitespace-nowrap shrink-0">
                  {new Date(item.createdAt).toLocaleDateString()}
                </span>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
