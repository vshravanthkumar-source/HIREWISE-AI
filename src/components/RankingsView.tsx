import { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Download,
  GitCompare,
  ArrowUpDown,
  Check,
  X,
} from 'lucide-react';
import { apiFetch, downloadWithAuth } from '../lib/api';
import type { Candidate, CandidateStatus, Job } from '../types';
import type { Translations } from '../i18n';
import {
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  ScoreRing,
  StatusLabel,
  useToast,
} from './ui';

export function RankingsView({
  t,
  jobs,
  selectedJobId,
  density,
  canEdit,
  onSelectJob,
  onOpenCandidate,
  onCompareSelected,
  onGoUpload,
}: {
  t: Translations;
  jobs: Job[];
  selectedJobId: string;
  density: 'comfortable' | 'compact';
  canEdit: boolean;
  onSelectJob: (jobId: string) => void;
  onOpenCandidate: (id: string) => void;
  onCompareSelected: (ids: string[]) => void;
  onGoUpload: () => void;
}) {
  const { notify } = useToast();
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | CandidateStatus>('all');
  const [clusterFilter, setClusterFilter] = useState('all');
  const [rankingMode, setRankingMode] = useState<'standard' | 'reranked'>('standard');
  const [minScore, setMinScore] = useState(0);
  const [sortBy, setSortBy] = useState<'score' | 'years' | 'name'>('score');
  const [sortDir, setSortDir] = useState<'desc' | 'asc'>('desc');
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const pageSize = 8;

  async function load() {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (selectedJobId && selectedJobId !== 'all') qs.set('jobId', selectedJobId);
      const res = await apiFetch<{ candidates: Candidate[] }>(
        `/api/v1/candidates?${qs.toString()}`
      );
      setCandidates(res.candidates);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load candidates');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
    setSelectedIds([]);
    setPage(1);
  }, [selectedJobId]);

  const availableClusters = useMemo(() => {
    const set = new Set<string>();
    candidates.forEach((c) => {
      if (c.clusterLabel) set.add(c.clusterLabel);
    });
    return Array.from(set).sort();
  }, [candidates]);

  const filtered = useMemo(() => {
    const q = search.toLowerCase();
    const list = candidates.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (clusterFilter !== 'all' && c.clusterLabel !== clusterFilter) return false;
      const activeScore = rankingMode === 'reranked' ? (c.rerankScore ?? c.score.total) : c.score.total;
      if (activeScore < minScore) return false;
      if (!q) return true;
      return (
        c.profile.name.toLowerCase().includes(q) ||
        c.profile.skills.some((s) => s.toLowerCase().includes(q)) ||
        (c.clusterLabel || '').toLowerCase().includes(q) ||
        c.insights.oneLineInsight.toLowerCase().includes(q)
      );
    });
    list.sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'score') {
        const sa = rankingMode === 'reranked' ? (a.rerankScore ?? a.score.total) : a.score.total;
        const sb = rankingMode === 'reranked' ? (b.rerankScore ?? b.score.total) : b.score.total;
        cmp = sa - sb;
      } else if (sortBy === 'years') cmp = a.profile.totalYears - b.profile.totalYears;
      else cmp = a.profile.name.localeCompare(b.profile.name);
      return sortDir === 'desc' ? -cmp : cmp;
    });
    return list;
  }, [candidates, search, statusFilter, clusterFilter, rankingMode, minScore, sortBy, sortDir]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const paged = filtered.slice((page - 1) * pageSize, page * pageSize);

  function toggleSort(col: typeof sortBy) {
    if (sortBy === col) {
      setSortDir((d) => (d === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortBy(col);
      setSortDir(col === 'name' ? 'asc' : 'desc');
    }
  }

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function bulkUpdate(status: CandidateStatus) {
    if (selectedIds.length === 0) return;
    try {
      await apiFetch('/api/v1/candidates/bulk-status', {
        method: 'POST',
        body: JSON.stringify({ ids: selectedIds, status }),
      });
      notify(`Updated ${selectedIds.length} candidate(s) to ${status}.`);
      setSelectedIds([]);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Bulk action failed', 'error');
    }
  }

  async function handleExportCsv() {
    try {
      const qs = selectedJobId && selectedJobId !== 'all' ? `&jobId=${selectedJobId}` : '';
      await downloadWithAuth(`/api/v1/export?format=csv${qs}`, 'hirewise-candidates.csv');
      notify('Exported candidates CSV.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Export failed', 'error');
    }
  }

  const rowPad = density === 'compact' ? 'py-2.5' : 'py-4';

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#f5cf7a]">
            {t.headings.rankingsTitle}
          </h1>
          <p className="mt-1 text-sm text-[#cdbfe0]">
            Explainable scores ordered by qualification fit. Select 2–4 candidates to compare side by side.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleExportCsv()}
          className="btn-ghost-glass inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium whitespace-nowrap shrink-0"
        >
          <Download className="h-4 w-4 text-[#f5cf7a]" />
          {t.actions.exportCsv}
        </button>
      </div>

      {/* Filter Toolbar */}
      <div className="glass-card space-y-3 rounded-2xl p-4">
        <div className="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-center">
          <div className="md:col-span-3">
            <select
              aria-label="Filter by role"
              value={selectedJobId}
              onChange={(e) => onSelectJob(e.target.value)}
              className="hw-input w-full rounded-lg px-3 py-2 text-sm"
            >
              <option value="all">All Roles</option>
              {jobs.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title}
                </option>
              ))}
            </select>
          </div>
          <div className="relative md:col-span-3">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#cdbfe0]" />
            <input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, skill, cluster…"
              className="hw-input w-full rounded-lg py-2 pl-9 pr-3 text-sm"
            />
          </div>
          <div className="md:col-span-2">
            <select
              aria-label="Filter by status"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value as 'all' | CandidateStatus);
                setPage(1);
              }}
              className="hw-input w-full rounded-lg px-3 py-2 text-sm"
            >
              <option value="all">All Statuses</option>
              <option value="new">New</option>
              <option value="screening">Screening</option>
              <option value="shortlisted">Shortlisted</option>
              <option value="interview">Interview</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>
          <div className="md:col-span-2">
            <select
              aria-label="Filter by cluster"
              value={clusterFilter}
              onChange={(e) => {
                setClusterFilter(e.target.value);
                setPage(1);
              }}
              className="hw-input w-full rounded-lg px-3 py-2 text-sm"
            >
              <option value="all">All Clusters</option>
              {availableClusters.map((cl) => (
                <option key={cl} value={cl}>
                  {cl}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2 md:col-span-2">
            <label className="whitespace-nowrap text-xs text-[#cdbfe0]">
              Min
            </label>
            <input
              type="range"
              min={0}
              max={90}
              step={5}
              value={minScore}
              onChange={(e) => {
                setMinScore(Number(e.target.value));
                setPage(1);
              }}
              className="w-full accent-[#f5cf7a]"
            />
            <span className="w-7 text-right font-mono text-xs tabular-nums text-[#f5cf7a]">
              {minScore}
            </span>
          </div>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-2.5 text-xs">
          <span className="text-[#cdbfe0]">
            Ranking mode:{' '}
            {rankingMode === 'reranked'
              ? 'Cross-Encoder-style second-stage reranking (adds quantified impact & full-coverage bonus)'
              : 'Standard deterministic weighted match score'}
          </span>
          <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#10061f]/70 p-0.5">
            <button
              type="button"
              onClick={() => setRankingMode('standard')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
                rankingMode === 'standard'
                  ? 'bg-gradient-to-r from-[#f5cf7a]/22 to-[#b25cff]/22 text-[#f5cf7a]'
                  : 'text-[#cdbfe0] hover:text-[#fff8ea]'
              }`}
            >
              Standard
            </button>
            <button
              type="button"
              onClick={() => setRankingMode('reranked')}
              className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
                rankingMode === 'reranked'
                  ? 'bg-gradient-to-r from-[#f5cf7a]/22 to-[#b25cff]/22 text-[#f5cf7a]'
                  : 'text-[#cdbfe0] hover:text-[#fff8ea]'
              }`}
            >
              Reranked
            </button>
          </div>
        </div>
      </div>

      {/* Bulk Action Bar */}
      {selectedIds.length > 0 && (
        <div className="glass-card flex flex-wrap items-center justify-between gap-3 rounded-xl border-[#f5cf7a]/45 bg-[#1f0e39]/90 px-4 py-3 text-sm text-[#fff8ea] shadow-[0_0_26px_rgba(178, 92, 255,0.16)]">
          <span className="font-mono text-xs tabular-nums text-[#f5cf7a]">
            {selectedIds.length} candidate(s) selected
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={selectedIds.length < 2 || selectedIds.length > 4}
              onClick={() => onCompareSelected(selectedIds)}
              className="btn-coral-gold inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs"
            >
              <GitCompare className="h-3.5 w-3.5" />
              Compare ({selectedIds.length})
            </button>
            {canEdit && (
              <>
                <button
                  type="button"
                  onClick={() => void bulkUpdate('shortlisted')}
                  className="inline-flex items-center gap-1 rounded-lg bg-[#7ff3e1] px-3 py-1.5 text-xs font-semibold text-[#10061f] hover:bg-[#a6faed]"
                >
                  <Check className="h-3.5 w-3.5" />
                  {t.actions.shortlist}
                </button>
                <button
                  type="button"
                  onClick={() => void bulkUpdate('rejected')}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-600/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-500"
                >
                  <X className="h-3.5 w-3.5" />
                  {t.actions.reject}
                </button>
              </>
            )}
          </div>
        </div>
      )}

      {loading ? (
        <LoadingSkeleton rows={6} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : paged.length === 0 ? (
        <EmptyState
          title="No candidates match these filters"
          description="Adjust your score threshold or upload resumes to populate this role's ranked slate."
          ctaLabel={canEdit ? t.actions.uploadResumes : undefined}
          onAction={canEdit ? onGoUpload : undefined}
        />
      ) : (
        <>
          {/* Desktop Table */}
          <div className="glass-card hidden overflow-x-auto rounded-2xl md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-white/[0.08] bg-[#10061f]/55 text-xs font-semibold uppercase tracking-wider text-[#cdbfe0]">
                <tr>
                  <th className="w-10 px-4 py-3.5">
                    <span className="sr-only">Select</span>
                  </th>
                  <th className="px-3 py-3.5">
                    <button
                      type="button"
                      onClick={() => toggleSort('score')}
                      className="inline-flex items-center gap-1 transition-colors hover:text-[#f5cf7a]"
                    >
                      Score
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-3.5">
                    <button
                      type="button"
                      onClick={() => toggleSort('name')}
                      className="inline-flex items-center gap-1 transition-colors hover:text-[#f5cf7a]"
                    >
                      Candidate
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-3.5">
                    <button
                      type="button"
                      onClick={() => toggleSort('years')}
                      className="inline-flex items-center gap-1 transition-colors hover:text-[#f5cf7a]"
                    >
                      Exp
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-3 py-3.5">Skills Alignment</th>
                  <th className="px-3 py-3.5">Insight</th>
                  <th className="px-4 py-3.5 text-right">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {paged.map((c) => (
                  <tr
                    key={c.id}
                    className="transition-colors hover:bg-[#f5cf7a]/[0.045]"
                  >
                    <td className={`px-4 ${rowPad}`}>
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(c.id)}
                        onChange={() => toggleSelect(c.id)}
                        aria-label={`Select ${c.profile.name}`}
                        className="h-4 w-4 rounded accent-[#f5cf7a]"
                      />
                    </td>
                    <td className={`px-3 ${rowPad}`}>
                      <ScoreRing
                        score={
                          rankingMode === 'reranked'
                            ? (c.rerankScore ?? c.score.total)
                            : c.score.total
                        }
                        size={42}
                      />
                    </td>
                    <td className={`px-3 ${rowPad}`}>
                      <button
                        type="button"
                        onClick={() => onOpenCandidate(c.id)}
                        className="text-left font-semibold text-[#fff8ea] transition-colors hover:text-[#f5cf7a]"
                      >
                        {c.profile.name}
                      </button>
                      <div className="text-xs text-[#cdbfe0]">
                        {c.profile.location} · {c.profile.education[0]?.degree ?? '—'}
                      </div>
                      {c.clusterLabel && (
                        <div className="mt-0.5 text-[11px] font-medium text-[#7ff3e1]">
                          {c.clusterLabel}
                          {rankingMode === 'reranked' &&
                            typeof c.rerankScore === 'number' &&
                            c.rerankScore > c.score.total && (
                              <span className="ml-1.5 font-mono tabular-nums text-[#7ff3e1]">
                                +{(c.rerankScore - c.score.total).toFixed(1)} rerank
                              </span>
                            )}
                        </div>
                      )}
                    </td>
                    <td className={`px-3 font-mono text-xs tabular-nums text-[#fff8ea]/85 ${rowPad}`}>
                      {c.profile.totalYears} yrs
                    </td>
                    <td className={`max-w-[230px] px-3 text-xs ${rowPad}`}>
                      <div className="text-[#7ff3e1]">
                        + {c.score.matchedSkills.slice(0, 3).join(', ') || 'None'}
                        {c.score.matchedSkills.length > 3 ? ` +${c.score.matchedSkills.length - 3}` : ''}
                      </div>
                      {c.score.missingSkills.length > 0 && (
                        <div className="mt-0.5 text-[#cdbfe0]/80">
                          − {c.score.missingSkills.slice(0, 2).join(', ')}
                        </div>
                      )}
                    </td>
                    <td className={`max-w-[280px] px-3 text-xs leading-relaxed text-[#cdbfe0] ${rowPad}`}>
                      {c.insights.oneLineInsight}
                    </td>
                    <td className={`px-4 text-right ${rowPad}`}>
                      <StatusLabel status={c.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Card View */}
          <div className="space-y-3 md:hidden">
            {paged.map((c) => (
              <div key={c.id} className="glass-card rounded-2xl p-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(c.id)}
                      onChange={() => toggleSelect(c.id)}
                      aria-label={`Select ${c.profile.name}`}
                      className="h-4 w-4 accent-[#f5cf7a]"
                    />
                    <ScoreRing
                      score={
                        rankingMode === 'reranked'
                          ? (c.rerankScore ?? c.score.total)
                          : c.score.total
                      }
                      size={40}
                    />
                    <div>
                      <button
                        type="button"
                        onClick={() => onOpenCandidate(c.id)}
                        className="text-left font-semibold text-[#fff8ea]"
                      >
                        {c.profile.name}
                      </button>
                      <div className="text-xs text-[#cdbfe0]">
                        {c.profile.totalYears} yrs · <StatusLabel status={c.status} />
                      </div>
                      {c.clusterLabel && (
                        <div className="text-[11px] text-[#7ff3e1]">
                          {c.clusterLabel}
                        </div>
                      )}
                    </div>
                  </div>
                </div>
                <p className="mt-3 text-xs leading-relaxed text-[#cdbfe0]">
                  {c.insights.oneLineInsight}
                </p>
                <div className="mt-2 text-xs text-[#7ff3e1]">
                  Matched: {c.score.matchedSkills.join(', ') || 'None'}
                </div>
              </div>
            ))}
          </div>

          {/* Pagination */}
          <div className="flex items-center justify-between text-xs text-[#cdbfe0]">
            <span className="font-mono tabular-nums">
              Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, filtered.length)} of{' '}
              {filtered.length}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => p - 1)}
                className="btn-ghost-glass rounded-lg px-3 py-1.5"
              >
                Previous
              </button>
              <span className="font-mono tabular-nums text-[#fff8ea]">
                {page} / {totalPages}
              </span>
              <button
                type="button"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="btn-ghost-glass rounded-lg px-3 py-1.5"
              >
                Next
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
