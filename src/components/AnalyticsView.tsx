import { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
  Legend,
} from 'recharts';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Download, FileBarChart2, Bell, Sparkles, Network } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type {
  BulkJobMatchRow,
  FollowUpReminder,
  MonthlyReport,
  SkillDemandRow,
} from '../types';
import type { Translations } from '../i18n';
import { ErrorState, LoadingSkeleton, StatusLabel, useToast } from './ui';

interface OverviewPayload {
  skillDemand: SkillDemandRow[];
  bulkMatrix: BulkJobMatchRow[];
  openJobs: Array<{ id: string; title: string; department: string }>;
  reminders: FollowUpReminder[];
}

export function AnalyticsView({
  t,
  onOpenCandidate,
  onNavigate,
}: {
  t: Translations;
  onOpenCandidate: (id: string) => void;
  onNavigate: (view: 'upload' | 'jobs' | 'candidates' | 'compare' | 'interviews') => void;
}) {
  const { notify } = useToast();
  const [tab, setTab] = useState<'demand' | 'matrix' | 'reminders' | 'reports' | 'flow'>('demand');
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [report, setReport] = useState<MonthlyReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<OverviewPayload>('/api/v1/analytics/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load analytics');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleGenerateReport() {
    setGenerating(true);
    try {
      const res = await apiFetch<{ report: MonthlyReport }>('/api/v1/reports/generate', {
        method: 'POST',
      });
      setReport(res.report);
      notify(`Monthly report generated (${res.report.modelVersion}).`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Report generation failed', 'error');
    } finally {
      setGenerating(false);
    }
  }

  function downloadReport() {
    if (!report) return;
    const blob = new Blob([report.markdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `hirewise-monthly-report-${report.periodLabel.toLowerCase().replace(/\s+/g, '-')}.md`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  if (loading) return <LoadingSkeleton rows={6} />;
  if (error || !data) {
    return <ErrorState message={error || 'No analytics data'} onRetry={load} />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#f5cf7a]">
            {t.headings.analyticsTitle}
          </h1>
          <p className="mt-1 text-sm text-[#cdbfe0]">
            Skill demand bottlenecks, bulk multi-job matching, follow-up reminders, monthly reports, and workflow architecture.
          </p>
        </div>

        <div className="flex flex-wrap rounded-lg border border-white/[0.08] bg-[#180b2d]/80 p-1">
          {[
            { id: 'demand' as const, label: 'Skill Demand' },
            { id: 'matrix' as const, label: 'Bulk Job Match' },
            { id: 'reminders' as const, label: `Reminders (${data.reminders.length})` },
            { id: 'reports' as const, label: 'Monthly Report' },
            { id: 'flow' as const, label: 'Architecture' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
                tab === item.id
                  ? 'bg-gradient-to-r from-[#f5cf7a]/22 to-[#b25cff]/22 text-[#f5cf7a] ring-1 ring-[#f5cf7a]/35'
                  : 'text-[#cdbfe0] hover:text-[#fff8ea]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Skill Demand Analyzer */}
      {tab === 'demand' && (
        <div className="space-y-6">
          <div className="glass-card rounded-2xl p-6">
            <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
              Skill Demand vs. Candidate Supply
            </h2>
            <p className="mt-1 text-xs text-[#cdbfe0]">
              Aggregates required skills across open requisitions compared with candidate profiles listing each skill.
            </p>
            <div className="mt-4 h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={data.skillDemand.slice(0, 10)}
                  margin={{ top: 8, right: 16, left: -16, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(205, 191, 224,0.12)" />
                  <XAxis dataKey="skill" tick={{ fill: '#cdbfe0', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fill: '#cdbfe0', fontSize: 11 }} axisLine={false} tickLine={false} />
                  <Tooltip
                    cursor={{ fill: 'rgba(178, 92, 255,0.08)' }}
                    contentStyle={{
                      backgroundColor: '#180b2d',
                      borderColor: 'rgba(245, 207, 122,0.4)',
                      color: '#fff8ea',
                      borderRadius: '12px',
                      fontSize: '12px',
                      boxShadow: '0 12px 32px rgba(0,0,0,0.55)',
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: '12px' }} />
                  <Bar name="Open Roles Requiring" dataKey="jobsRequiring" fill="#f5cf7a" radius={[6, 6, 0, 0]} />
                  <Bar name="Candidates With Skill" dataKey="candidatesWithSkill" fill="#7ff3e1" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="glass-card rounded-2xl p-6">
            <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
              Skill Demand Table
            </h2>
            <div className="hw-divider my-4" />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[#cdbfe0]">
                  <tr>
                    <th className="py-2 pr-3">Skill</th>
                    <th className="py-2 pr-3 text-right">Required By</th>
                    <th className="py-2 pr-3 text-right">Nice-to-Have</th>
                    <th className="py-2 pr-3 text-right">Candidates Supply</th>
                    <th className="py-2 text-right">Target Gap</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {data.skillDemand.map((row) => (
                    <tr key={row.skill} className="hover:bg-[#f5cf7a]/[0.04]">
                      <td className="py-2.5 pr-3 font-medium text-[#fff8ea]">
                        {row.skill}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#fff8ea]">{row.jobsRequiring}</td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#cdbfe0]">{row.jobsNiceToHave}</td>
                      <td className="py-2.5 pr-3 text-right font-mono tabular-nums text-[#fff8ea]">{row.candidatesWithSkill}</td>
                      <td className="py-2.5 text-right font-mono tabular-nums text-[#f5cf7a]">
                        {row.gap === 0 ? 'Healthy' : `-${row.gap}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Bulk Job Matching Matrix */}
      {tab === 'matrix' && (
        <div className="glass-card rounded-2xl p-6">
          <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
            Bulk Multi-Job Matching Matrix
          </h2>
          <p className="mt-1 text-xs text-[#cdbfe0]">
            Evaluates every stored candidate against every open role simultaneously to surface hidden cross-role fits.
          </p>
          <div className="hw-divider my-4" />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-[#cdbfe0]">
                <tr>
                  <th className="py-2 pr-3">Candidate</th>
                  <th className="py-2 pr-3">Status</th>
                  {data.openJobs.map((j) => (
                    <th key={j.id} className="px-3 py-2 text-right">
                      {j.title}
                    </th>
                  ))}
                  <th className="py-2 pl-3 text-right">Best Fit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {data.bulkMatrix.map((row) => (
                  <tr key={row.candidateId} className="hover:bg-[#f5cf7a]/[0.045]">
                    <td className="py-2.5 pr-3">
                      <button
                        type="button"
                        onClick={() => onOpenCandidate(row.candidateId)}
                        className="font-semibold text-[#fff8ea] transition-colors hover:text-[#f5cf7a]"
                      >
                        {row.candidateName}
                      </button>
                      <div className="text-[11px] text-[#cdbfe0]/80">{row.clusterLabel}</div>
                    </td>
                    <td className="py-2.5 pr-3">
                      <StatusLabel status={row.status} />
                    </td>
                    {data.openJobs.map((j) => {
                      const val = row.scores[j.id] ?? 0;
                      const isBest = j.id === row.bestJobId;
                      return (
                        <td
                          key={j.id}
                          className={`px-3 py-2.5 text-right font-mono tabular-nums ${
                            isBest ? 'font-semibold text-[#7ff3e1]' : 'text-[#cdbfe0]'
                          }`}
                        >
                          {val.toFixed(1)}
                        </td>
                      );
                    })}
                    <td className="py-2.5 pl-3 text-right">
                      <span className="font-medium text-[#f5cf7a]">
                        {row.bestJobTitle}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Follow-up Reminders */}
      {tab === 'reminders' && (
        <div className="glass-card rounded-2xl p-6">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-[#f5cf7a]" />
            <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
              Candidate Follow-up Reminders
            </h2>
          </div>
          <p className="mt-1 text-xs text-[#cdbfe0]">
            Surfaces pending applications older than 3 days and scheduled interviews waiting for invite notifications.
          </p>
          <div className="hw-divider my-4" />
          {data.reminders.length === 0 ? (
            <p className="text-sm text-[#cdbfe0]">All candidates and interviews are up to date.</p>
          ) : (
            <div className="space-y-3 text-xs">
              {data.reminders.map((rem) => (
                <div
                  key={rem.id}
                  className="glass-subcard flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span
                        className={`font-semibold ${
                          rem.priority === 'high' ? 'text-[#f5cf7a]' : 'text-[#f5cf7a]'
                        }`}
                      >
                        {rem.priority === 'high' ? 'High Priority' : 'Reminder'}
                      </span>
                      <span aria-hidden="true" className="text-[#cdbfe0]/60">·</span>
                      <span className="font-medium text-[#fff8ea]">
                        {rem.title}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[#cdbfe0]">{rem.detail}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      rem.type === 'interview_notification'
                        ? onNavigate('interviews')
                        : onOpenCandidate(rem.candidateId)
                    }
                    className="btn-ghost-glass rounded-lg px-3 py-1.5 font-medium whitespace-nowrap shrink-0"
                  >
                    {rem.type === 'interview_notification' ? 'Open Interviews' : 'Review Candidate'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Monthly Recruitment Report */}
      {tab === 'reports' && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-sm text-[#cdbfe0]">
              <FileBarChart2 className="h-4 w-4 text-[#f5cf7a]" />
              Generate a monthly executive summary from live workspace metrics.
            </div>
            <div className="flex items-center gap-2">
              {report && (
                <button
                  type="button"
                  onClick={downloadReport}
                  className="btn-ghost-glass inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Report (.md)
                </button>
              )}
              <button
                type="button"
                disabled={generating}
                onClick={() => void handleGenerateReport()}
                className="btn-coral-gold inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {generating ? 'Generating…' : 'Generate Monthly Report'}
              </button>
            </div>
          </div>

          {report ? (
            <div className="space-y-6">
              <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
                {[
                  { label: 'Open Roles', value: String(report.metrics.openJobs), color: 'text-[#fff8ea]' },
                  { label: 'Screened', value: String(report.metrics.candidatesScreened), color: 'text-[#7ff3e1] glow-coral' },
                  { label: 'Shortlisted / Interview', value: String(report.metrics.shortlistedOrInterview), color: 'text-[#f5cf7a] glow-gold' },
                  { label: 'Avg Match Score', value: report.metrics.avgScore.toFixed(1), color: 'text-[#f5cf7a]' },
                ].map((k) => (
                  <div key={k.label} className="glass-card rounded-2xl p-5">
                    <div className="text-xs text-[#cdbfe0]">{k.label}</div>
                    <div className={`mt-2 font-mono text-2xl font-medium tabular-nums ${k.color}`}>
                      {k.value}
                    </div>
                  </div>
                ))}
              </div>
              <div className="glass-card rounded-2xl p-6">
                <div className="prose prose-sm prose-invert max-w-none text-[#cdbfe0]">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{report.markdown}</ReactMarkdown>
                </div>
                <div className="mt-4 font-mono text-[11px] text-[#cdbfe0]/75">
                  Generated {new Date(report.generatedAt).toLocaleString()} · Engine: {report.modelVersion}
                </div>
              </div>
            </div>
          ) : (
            <div className="glass-card rounded-2xl border-dashed border-white/15 p-10 text-center text-sm text-[#cdbfe0]">
              Click <strong className="text-[#fff8ea]">Generate Monthly Report</strong> to compile KPIs, skill demand bottlenecks, and recommended recruiter actions.
            </div>
          )}
        </div>
      )}

      {/* Architecture Flow Reference */}
      {tab === 'flow' && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="glass-card rounded-2xl p-6 lg:col-span-7">
            <div className="flex items-center gap-2">
              <Network className="h-4 w-4 text-[#f5cf7a]" />
              <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
                HireWise AI Architecture Flow
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#cdbfe0]">
              Visual workflow mapping resume intake, job scoring, semantic matching, deep analysis, and reporting.
            </p>
            <div className="hw-divider my-4" />
            <div className="overflow-hidden rounded-xl border border-[#f5cf7a]/15 bg-[#07040b] p-3">
              <img
                src="/assets/aistudio/image_bd7e783f.png"
                alt="HireWise AI system workflow flowchart"
                className="mx-auto max-h-[540px] w-auto object-contain"
              />
            </div>
          </div>

          <div className="glass-card rounded-2xl p-6 lg:col-span-5">
            <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
              Jump to Live Stage
            </h2>
            <div className="hw-divider my-4" />
            <div className="space-y-2.5 text-xs">
              {[
                { label: 'Resume Management & AI Parser', desc: 'Bulk PDF/DOCX/TXT upload with PII redaction', view: 'upload' as const },
                { label: 'Job Management & Change Analyzer', desc: 'JD generator, auto-extract & automatic rescoring', view: 'jobs' as const },
                { label: 'Semantic Matching & Rankings', desc: 'Weighted match score, clustering & reranking', view: 'candidates' as const },
                { label: 'Candidate Comparison', desc: 'Side-by-side radar chart and summary', view: 'compare' as const },
                { label: 'Interviews, Agendas & Summaries', desc: 'Scheduling, notifications & panel feedback', view: 'interviews' as const },
              ].map((step) => (
                <button
                  key={step.label}
                  type="button"
                  onClick={() => onNavigate(step.view)}
                  className="glass-subcard flex w-full items-center justify-between rounded-xl px-4 py-3 text-left transition-colors hover:border-[#f5cf7a]/40 hover:bg-[#f5cf7a]/[0.06]"
                >
                  <div>
                    <div className="font-semibold text-[#fff8ea]">{step.label}</div>
                    <div className="text-[#cdbfe0]">{step.desc}</div>
                  </div>
                  <span className="ml-2 whitespace-nowrap font-semibold text-[#f5cf7a]">
                    Open →
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
