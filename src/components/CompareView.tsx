import { useEffect, useState } from 'react';
import {
  Radar,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  ResponsiveContainer,
  Legend,
  Tooltip,
} from 'recharts';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { apiFetch } from '../lib/api';
import type { Candidate, Job } from '../types';
import type { Translations } from '../i18n';
import { EmptyState, ErrorState, LoadingSkeleton, ScoreRing, StatusLabel } from './ui';

const SERIES_COLORS = ['#f5cf7a', '#7ff3e1', '#b25cff', '#ff5b73'];

export function CompareView({
  t,
  jobs,
  selectedJobId,
  initialIds,
  onSelectJob,
  onOpenCandidate,
}: {
  t: Translations;
  jobs: Job[];
  selectedJobId: string;
  initialIds: string[];
  onSelectJob: (jobId: string) => void;
  onOpenCandidate: (id: string) => void;
}) {
  const [pool, setPool] = useState<Candidate[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>(initialIds);
  const [summary, setSummary] = useState('');
  const [loadingPool, setLoadingPool] = useState(true);
  const [loadingSummary, setLoadingSummary] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    async function loadPool() {
      setLoadingPool(true);
      setError('');
      try {
        const qs = selectedJobId && selectedJobId !== 'all' ? `?jobId=${selectedJobId}` : '';
        const res = await apiFetch<{ candidates: Candidate[] }>(`/api/v1/candidates${qs}`);
        setPool(res.candidates);
        if (initialIds.length >= 2 && res.candidates.some((c) => initialIds.includes(c.id))) {
          setSelectedIds(initialIds.slice(0, 4));
        } else {
          setSelectedIds(res.candidates.slice(0, Math.min(3, res.candidates.length)).map((c) => c.id));
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to load candidates');
      } finally {
        setLoadingPool(false);
      }
    }
    void loadPool();
  }, [selectedJobId]);

  const compared = pool.filter((c) => selectedIds.includes(c.id));

  useEffect(() => {
    if (compared.length < 2) {
      setSummary('');
      return;
    }
    let active = true;
    async function runCompare() {
      setLoadingSummary(true);
      try {
        const res = await apiFetch<{ summary: string }>('/api/v1/compare', {
          method: 'POST',
          body: JSON.stringify({ ids: compared.map((c) => c.id) }),
        });
        if (active) setSummary(res.summary);
      } catch (err) {
        if (active) setSummary(err instanceof Error ? err.message : 'Unable to generate comparison.');
      } finally {
        if (active) setLoadingSummary(false);
      }
    }
    void runCompare();
    return () => {
      active = false;
    };
  }, [selectedIds.join(',')]);

  function toggle(id: string) {
    setSelectedIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 4) return prev;
      return [...prev, id];
    });
  }

  const radarData = [
    {
      metric: 'Overall',
      ...Object.fromEntries(compared.map((c) => [c.id, Math.round(c.score.total)])),
    },
    {
      metric: 'Skills',
      ...Object.fromEntries(compared.map((c) => [c.id, c.score.skills])),
    },
    {
      metric: 'Exact Match',
      ...Object.fromEntries(compared.map((c) => [c.id, c.score.exactSkillScore])),
    },
    {
      metric: 'Experience',
      ...Object.fromEntries(compared.map((c) => [c.id, c.score.experience])),
    },
    {
      metric: 'Education',
      ...Object.fromEntries(compared.map((c) => [c.id, c.score.education])),
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#f5cf7a]">
            {t.headings.compareTitle}
          </h1>
          <p className="mt-1 text-sm text-[#cdbfe0]">
            Select 2 to 4 candidates to contrast scores, competency coverage, and AI trade-off analysis.
          </p>
        </div>
        <select
          aria-label="Filter comparison role"
          value={selectedJobId}
          onChange={(e) => onSelectJob(e.target.value)}
          className="hw-input rounded-lg px-3 py-2 text-sm"
        >
          {jobs.map((j) => (
            <option key={j.id} value={j.id}>
              {j.title}
            </option>
          ))}
        </select>
      </div>

      {/* Candidate Picker */}
      <div className="glass-card rounded-2xl p-5">
        <div className="mb-3 flex items-center justify-between text-xs text-[#cdbfe0]">
          <span className="font-semibold text-[#fff8ea]">
            Pick candidates ({selectedIds.length} / 4 selected)
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {pool.map((c) => {
            const active = selectedIds.includes(c.id);
            return (
              <button
                key={c.id}
                type="button"
                onClick={() => toggle(c.id)}
                className={`rounded-lg border px-3 py-1.5 text-xs font-medium transition-all ${
                  active
                    ? 'border-[#f5cf7a]/60 bg-gradient-to-r from-[#f5cf7a] to-[#7ff3e1] font-semibold text-[#10061f] shadow-[0_0_16px_rgba(178, 92, 255,0.28)]'
                    : 'border-white/[0.12] bg-[#10061f]/50 text-[#fff8ea] hover:border-[#f5cf7a]/50'
                }`}
              >
                {c.profile.name} ·{' '}
                <span className="font-mono tabular-nums">{c.score.total.toFixed(0)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {loadingPool ? (
        <LoadingSkeleton rows={5} />
      ) : error ? (
        <ErrorState message={error} onRetry={() => onSelectJob(selectedJobId)} />
      ) : compared.length < 2 ? (
        <EmptyState
          title="Select at least 2 candidates"
          description="Choose two to four candidates above to render the comparison radar chart and trade-off summary."
        />
      ) : (
        <>
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Radar Chart */}
            <div className="glass-card rounded-2xl p-6 lg:col-span-6">
              <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
                Competency Radar
              </h2>
              <div className="mt-4 h-72 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <RadarChart data={radarData}>
                    <PolarGrid stroke="rgba(205, 191, 224,0.2)" />
                    <PolarAngleAxis
                      dataKey="metric"
                      tick={{ fill: '#fff8ea', fontSize: 12 }}
                    />
                    <PolarRadiusAxis
                      angle={30}
                      domain={[0, 100]}
                      tick={{ fill: '#cdbfe0', fontSize: 10 }}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#180b2d',
                        borderColor: 'rgba(245, 207, 122,0.4)',
                        color: '#fff8ea',
                        borderRadius: '12px',
                        fontSize: '12px',
                        boxShadow: '0 12px 32px rgba(0,0,0,0.55)',
                      }}
                    />
                    <Legend wrapperStyle={{ fontSize: '12px', color: '#fff8ea' }} />
                    {compared.map((c, i) => (
                      <Radar
                        key={c.id}
                        name={c.profile.name}
                        dataKey={c.id}
                        stroke={SERIES_COLORS[i % SERIES_COLORS.length]}
                        strokeWidth={2}
                        fill={SERIES_COLORS[i % SERIES_COLORS.length]}
                        fillOpacity={0.16}
                      />
                    ))}
                  </RadarChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* AI Comparison Summary */}
            <div className="glass-card rounded-2xl p-6 lg:col-span-6">
              <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
                AI Comparison Summary
              </h2>
              <div className="hw-divider my-4" />
              {loadingSummary ? (
                <LoadingSkeleton rows={4} />
              ) : (
                <div className="prose prose-sm prose-invert max-w-none text-[#cdbfe0]">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{summary}</ReactMarkdown>
                </div>
              )}
            </div>
          </div>

          {/* Side-by-side Matrix */}
          <div className="glass-card overflow-x-auto rounded-2xl">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/[0.08] bg-[#10061f]/55">
                <tr>
                  <th className="px-4 py-3.5 text-xs font-semibold uppercase tracking-wider text-[#cdbfe0]">
                    Dimension
                  </th>
                  {compared.map((c) => (
                    <th key={c.id} className="px-4 py-3.5">
                      <button
                        type="button"
                        onClick={() => onOpenCandidate(c.id)}
                        className="font-semibold text-[#fff8ea] transition-colors hover:text-[#f5cf7a]"
                      >
                        {c.profile.name}
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                <tr>
                  <td className="px-4 py-3.5 text-xs font-medium text-[#cdbfe0]">Total Score</td>
                  {compared.map((c) => (
                    <td key={c.id} className="px-4 py-3.5">
                      <ScoreRing score={c.score.total} size={40} />
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-3.5 text-xs font-medium text-[#cdbfe0]">Status</td>
                  {compared.map((c) => (
                    <td key={c.id} className="px-4 py-3.5">
                      <StatusLabel status={c.status} />
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-3.5 text-xs font-medium text-[#cdbfe0]">Experience</td>
                  {compared.map((c) => (
                    <td key={c.id} className="px-4 py-3.5 font-mono text-xs tabular-nums text-[#fff8ea]">
                      {c.profile.totalYears} yrs ({c.score.experience}/100)
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-3.5 text-xs font-medium text-[#cdbfe0]">Education</td>
                  {compared.map((c) => (
                    <td key={c.id} className="px-4 py-3.5 text-xs text-[#fff8ea]">
                      {c.profile.education[0]?.degree ?? '—'} ·{' '}
                      <span className="font-mono tabular-nums text-[#f5cf7a]">{c.score.education}/100</span>
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-3.5 text-xs font-medium text-[#cdbfe0]">Matched Skills</td>
                  {compared.map((c) => (
                    <td key={c.id} className="px-4 py-3.5 text-xs text-[#7ff3e1]">
                      {c.score.matchedSkills.join(', ') || 'None'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="px-4 py-3.5 text-xs font-medium text-[#cdbfe0]">Missing Skills</td>
                  {compared.map((c) => (
                    <td key={c.id} className="px-4 py-3.5 text-xs text-[#cdbfe0]">
                      {c.score.missingSkills.join(', ') || 'None'}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
