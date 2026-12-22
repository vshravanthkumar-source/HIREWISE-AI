import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  MessageSquare,
  Download,
  Trash2,
  FileText,
  Send,
  Info,
  HelpCircle,
  Compass,
  Lightbulb,
  CheckSquare,
  History,
  UploadCloud,
  CalendarClock,
  FolderGit2,
  AlertTriangle,
  TrendingUp,
  Map as MapIcon,
  Award,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type {
  Candidate,
  CandidateStatus,
  CareerPathStep,
  CareerRecommendation,
  CertificationCheck,
  ConsistencyIssue,
  Job,
  ProjectRelevanceItem,
  SkillRoadmapStep,
  TimelineItem,
  VerificationItem,
} from '../types';
import {
  ConfirmDialog,
  ErrorState,
  LoadingSkeleton,
  ScoreRing,
  StatusLabel,
  useToast,
} from './ui';

export function CandidateDetailView({
  candidateId,
  canEdit,
  onBack,
  onAskAi,
  onDeleted,
}: {
  candidateId: string;
  canEdit: boolean;
  onBack: () => void;
  onAskAi: (cand: Candidate) => void;
  onDeleted: () => void;
}) {
  const { notify } = useToast();
  const [candidate, setCandidate] = useState<Candidate | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [careerRecs, setCareerRecs] = useState<CareerRecommendation[]>([]);
  const [timeline, setTimeline] = useState<TimelineItem[]>([]);
  const [projectRelevance, setProjectRelevance] = useState<ProjectRelevanceItem[]>([]);
  const [consistencyIssues, setConsistencyIssues] = useState<ConsistencyIssue[]>([]);
  const [careerPaths, setCareerPaths] = useState<CareerPathStep[]>([]);
  const [skillRoadmap, setSkillRoadmap] = useState<SkillRoadmapStep[]>([]);
  const [certifications, setCertifications] = useState<CertificationCheck[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [noteText, setNoteText] = useState('');
  const [showRedacted, setShowRedacted] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [qaQuestion, setQaQuestion] = useState('');
  const [qaLoading, setQaLoading] = useState(false);
  const [qaAnswer, setQaAnswer] = useState<{
    answer: string;
    citations: string[];
    modelVersion: string;
  } | null>(null);
  const [uploadingVersion, setUploadingVersion] = useState(false);

  async function load() {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{
        candidate: Candidate;
        job: Job;
        careerRecommendations?: CareerRecommendation[];
        timeline?: TimelineItem[];
        projectRelevance?: ProjectRelevanceItem[];
        consistencyIssues?: ConsistencyIssue[];
        careerPaths?: CareerPathStep[];
        skillRoadmap?: SkillRoadmapStep[];
        certifications?: CertificationCheck[];
      }>(`/api/v1/candidates/${candidateId}`);
      setCandidate(res.candidate);
      setJob(res.job);
      setCareerRecs(res.careerRecommendations ?? []);
      setTimeline(res.timeline ?? []);
      setProjectRelevance(res.projectRelevance ?? []);
      setConsistencyIssues(res.consistencyIssues ?? []);
      setCareerPaths(res.careerPaths ?? []);
      setSkillRoadmap(res.skillRoadmap ?? []);
      setCertifications(res.certifications ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load candidate');
    } finally {
      setLoading(false);
    }
  }

  async function handleAskResumeQa(e: React.FormEvent) {
    e.preventDefault();
    if (!candidate || qaQuestion.trim().length < 3) return;
    setQaLoading(true);
    try {
      const res = await apiFetch<{
        answer: string;
        citations: string[];
        modelVersion: string;
      }>(`/api/v1/candidates/${candidate.id}/qa`, {
        method: 'POST',
        body: JSON.stringify({ question: qaQuestion.trim() }),
      });
      setQaAnswer(res);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Resume Q&A failed', 'error');
    } finally {
      setQaLoading(false);
    }
  }

  async function handleUpdateVerification(
    itemId: string,
    status: VerificationItem['status']
  ) {
    if (!candidate) return;
    try {
      const res = await apiFetch<{ candidate: Candidate }>(
        `/api/v1/candidates/${candidate.id}/verification/${itemId}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        }
      );
      setCandidate(res.candidate);
      notify(`Verification marked as ${status.replace('_', ' ')}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  }

  async function handleUploadVersion(file: File | undefined) {
    if (!file || !candidate) return;
    setUploadingVersion(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiFetch<{
        candidate: Candidate;
        careerRecommendations?: CareerRecommendation[];
      }>(`/api/v1/candidates/${candidate.id}/versions`, {
        method: 'POST',
        body: fd,
      });
      setCandidate(res.candidate);
      setCareerRecs(res.careerRecommendations ?? []);
      notify(`Uploaded resume version v${res.candidate.resumeVersions?.length ?? 2} and rescored.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Version upload failed', 'error');
    } finally {
      setUploadingVersion(false);
    }
  }

  useEffect(() => {
    void load();
  }, [candidateId]);

  async function changeStatus(status: CandidateStatus) {
    if (!candidate) return;
    try {
      const res = await apiFetch<{ candidate: Candidate }>(
        `/api/v1/candidates/${candidate.id}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status, reason: 'Updated on candidate dossier' }),
        }
      );
      setCandidate(res.candidate);
      notify(`Status updated to ${status}.`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  }

  async function addNote(e: React.FormEvent) {
    e.preventDefault();
    if (!candidate || !noteText.trim()) return;
    try {
      const res = await apiFetch<{ note: Candidate['notes'][0] }>(
        `/api/v1/candidates/${candidate.id}/notes`,
        {
          method: 'POST',
          body: JSON.stringify({ content: noteText }),
        }
      );
      setCandidate({ ...candidate, notes: [res.note, ...candidate.notes] });
      setNoteText('');
      notify('Note added.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Failed to add note', 'error');
    }
  }

  function downloadResumeText() {
    if (!candidate) return;
    const text = showRedacted ? candidate.resume.redactedText : candidate.resume.rawText;
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${candidate.profile.name.replace(/\s+/g, '_')}_${showRedacted ? 'redacted' : 'resume'}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function handleDelete() {
    if (!candidate) return;
    try {
      await apiFetch(`/api/v1/candidates/${candidate.id}`, { method: 'DELETE' });
      notify('Candidate record permanently deleted.');
      onDeleted();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  }

  if (loading) return <LoadingSkeleton rows={6} />;
  if (error || !candidate) {
    return <ErrorState message={error || 'Candidate not found'} onRetry={load} />;
  }

  const { profile, score, insights } = candidate;

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-[#cdbfe0] transition-colors hover:text-[#f5cf7a]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Rankings
          </button>
          <div className="flex flex-wrap items-center gap-4">
            <ScoreRing score={score.total} size={58} />
            <div>
              <h1 className="font-display text-3xl font-bold tracking-tight text-[#f5cf7a]">
                {profile.name}
              </h1>
              <div className="mt-1 flex flex-wrap items-center gap-x-2 text-xs text-[#cdbfe0]">
                <span>{job?.title ?? 'Role'}</span>
                <span aria-hidden="true" className="text-[#f5cf7a]">·</span>
                <span>{profile.location}</span>
                <span aria-hidden="true" className="text-[#f5cf7a]">·</span>
                <span className="font-mono tabular-nums text-[#fff8ea]">{profile.totalYears} yrs</span>
                {candidate.detectedLanguage && (
                  <>
                    <span aria-hidden="true" className="text-[#f5cf7a]">·</span>
                    <span>{candidate.detectedLanguage}</span>
                  </>
                )}
                {candidate.clusterLabel && (
                  <>
                    <span aria-hidden="true" className="text-[#f5cf7a]">·</span>
                    <span className="font-semibold text-[#7ff3e1]">
                      {candidate.clusterLabel}
                    </span>
                  </>
                )}
                <span aria-hidden="true" className="text-[#f5cf7a]">·</span>
                <StatusLabel status={candidate.status} />
              </div>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => onAskAi(candidate)}
            className="btn-coral-gold inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm whitespace-nowrap shrink-0"
          >
            <MessageSquare className="h-4 w-4" />
            Ask AI about candidate
          </button>
          {canEdit && (
            <>
              <select
                aria-label="Change candidate status"
                value={candidate.status}
                onChange={(e) => void changeStatus(e.target.value as CandidateStatus)}
                className="hw-input rounded-lg px-3 py-2 text-sm"
              >
                <option value="new">New</option>
                <option value="screening">Screening</option>
                <option value="shortlisted">Shortlisted</option>
                <option value="interview">Interview</option>
                <option value="rejected">Rejected</option>
              </select>
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label="Delete candidate data"
                className="btn-ghost-glass rounded-lg p-2 text-[#cdbfe0] hover:border-[#f5cf7a]/60 hover:text-[#f5cf7a]"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </>
          )}
        </div>
      </div>

      {/* Main 2-Column Dossier */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Left: Summary, Breakdown, Profile, Resume */}
        <div className="space-y-6 lg:col-span-7">
          {/* Score Breakdown */}
          <div className="glass-card rounded-2xl p-6">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
                Explainable Score Breakdown
              </h2>
              <span className="font-mono text-xs tabular-nums text-[#cdbfe0]">
                {score.modelVersion}{insights.promptVersion ? ` · ${insights.promptVersion}` : ''}
              </span>
            </div>
            {insights.needsHumanReview && (
              <div className="mt-3 rounded-lg border border-[#f5cf7a]/40 bg-[#f5cf7a]/10 px-3 py-2 text-xs text-[#ffe599]">
                Flagged for extra human review (low extraction confidence or sensitive-term check).
              </div>
            )}
            <p className="mt-2.5 text-sm leading-relaxed text-[#cdbfe0]">
              {insights.summary}
            </p>
            <div className="hw-divider my-5" />

            <div className="space-y-4">
              {[
                {
                  label: `Skills Match (${score.weightsSnapshot.skills}% weight)`,
                  val: score.skills,
                  meta: `60% exact/synonym (${score.exactSkillScore}) · 40% semantic (${score.semanticSkillScore})`,
                  bar: 'bg-gradient-to-r from-[#f5cf7a] to-[#ff9352]',
                },
                {
                  label: `Experience Depth (${score.weightsSnapshot.experience}% weight)`,
                  val: score.experience,
                  meta: `${profile.totalYears} yrs vs. ${job?.minYears ?? 0} yrs target`,
                  bar: 'bg-gradient-to-r from-[#7ff3e1] to-[#f5cf7a]',
                },
                {
                  label: `Education Alignment (${score.weightsSnapshot.education}% weight)`,
                  val: score.education,
                  meta: `${profile.education[0]?.degree ?? 'Listed'} vs. ${job?.educationLevel ?? "Bachelor's"}`,
                  bar: 'bg-gradient-to-r from-[#f5cf7a] to-[#ffe599]',
                },
              ].map((row) => (
                <div key={row.label}>
                  <div className="mb-1.5 flex items-center justify-between text-xs">
                    <span className="font-medium text-[#fff8ea]">
                      {row.label}
                    </span>
                    <span className="font-mono font-semibold tabular-nums text-[#f5cf7a]">
                      {row.val} / 100
                    </span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-white/[0.08]">
                    <div
                      className={`h-full rounded-full ${row.bar} transition-all duration-500`}
                      style={{ width: `${row.val}%` }}
                    />
                  </div>
                  <p className="mt-1 text-[11px] text-[#cdbfe0]/85">
                    {row.meta}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-5 grid grid-cols-1 gap-4 border-t border-white/[0.07] pt-4 text-xs sm:grid-cols-2">
              <div>
                <span className="font-semibold text-[#7ff3e1]">
                  Matched Required Skills
                </span>
                <p className="mt-1 text-[#fff8ea]/90">
                  {score.matchedSkills.join(' · ') || 'None detected'}
                </p>
              </div>
              <div>
                <span className="font-semibold text-[#7ff3e1]">
                  Missing Required Skills
                </span>
                <p className="mt-1 text-[#cdbfe0]">
                  {score.missingSkills.join(' · ') || 'None — full coverage'}
                </p>
              </div>
            </div>

            {insights.evidenceSnippets && insights.evidenceSnippets.length > 0 && (
              <div className="mt-5 border-t border-white/[0.07] pt-4">
                <h3 className="text-xs font-semibold text-[#fff8ea]">
                  Grounded Resume Evidence Snippets
                </h3>
                <div className="mt-2.5 space-y-2">
                  {insights.evidenceSnippets.map((sn, i) => (
                    <div key={i} className="glass-subcard rounded-lg px-3 py-2 text-xs">
                      <span className="font-semibold text-[#f5cf7a]">
                        {sn.skill}:
                      </span>{' '}
                      <span className="italic text-[#cdbfe0]">
                        “{sn.quote}”
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {candidate.skillCategories && candidate.skillCategories.length > 0 && (
              <div className="mt-5 border-t border-white/[0.07] pt-4">
                <h3 className="text-xs font-semibold text-[#fff8ea]">
                  Skill Categories (Zero-Shot Grouped)
                </h3>
                <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {candidate.skillCategories.map((grp) => (
                    <div key={grp.category} className="glass-subcard rounded-lg px-3 py-2 text-xs">
                      <div className="font-semibold text-[#7ff3e1]">
                        {grp.category}
                      </div>
                      <div className="mt-0.5 text-[#cdbfe0]">
                        {grp.skills.join(' · ')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Grounded Resume Q&A */}
          <div className="glass-card rounded-2xl p-6">
            <div className="flex items-center gap-2">
              <HelpCircle className="h-4 w-4 text-[#f5cf7a]" />
              <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
                Resume Question Answering
              </h2>
            </div>
            <p className="mt-1 text-xs text-[#cdbfe0]">
              Ask a specific question about this resume to extract cited lines. Protected attributes are blocked.
            </p>
            <form onSubmit={handleAskResumeQa} className="mt-3 flex gap-2">
              <input
                value={qaQuestion}
                onChange={(e) => setQaQuestion(e.target.value)}
                placeholder="e.g. What Kubernetes or Terraform scale did they manage?"
                className="hw-input flex-1 rounded-lg px-3 py-2 text-sm"
              />
              <button
                type="submit"
                disabled={qaLoading}
                className="btn-coral-gold rounded-lg px-4 py-2 text-xs whitespace-nowrap shrink-0"
              >
                {qaLoading ? 'Searching…' : 'Ask Resume'}
              </button>
            </form>
            {qaAnswer && (
              <div className="glass-subcard mt-4 rounded-xl p-4 text-xs leading-relaxed text-[#fff8ea]/90">
                <div className="whitespace-pre-wrap">{qaAnswer.answer}</div>
                {qaAnswer.citations.length > 0 && (
                  <div className="mt-2.5 border-t border-white/[0.08] pt-2">
                    <span className="font-semibold text-[#f5cf7a]">
                      Citations:
                    </span>
                    <ul className="mt-1 space-y-1 italic text-[#cdbfe0]">
                      {qaAnswer.citations.map((c, i) => (
                        <li key={i}>“{c}”</li>
                      ))}
                    </ul>
                  </div>
                )}
                <div className="mt-2 font-mono text-[10px] text-[#cdbfe0]/75">
                  Engine: {qaAnswer.modelVersion}
                </div>
              </div>
            )}
          </div>

          {/* Parsed Experience & Education */}
          <div className="glass-card rounded-2xl p-6">
            <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
              Parsed Career Profile
            </h2>
            <p className="mt-1 text-xs text-[#cdbfe0]">
              {profile.email} · {profile.phone}
            </p>
            <div className="hw-divider my-4" />

            <div className="space-y-5">
              {profile.experience.map((exp, idx) => (
                <div key={idx}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-sm font-semibold text-[#fff8ea]">
                      {exp.title} — {exp.company}
                    </h3>
                    <span className="font-mono text-xs tabular-nums text-[#f5cf7a]">
                      {exp.startDate} – {exp.endDate}
                    </span>
                  </div>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-[#cdbfe0]">
                    {exp.highlights.map((h, i) => (
                      <li key={i}>{h}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>

            {profile.education.length > 0 && (
              <div className="mt-6 border-t border-white/[0.07] pt-4">
                <h3 className="text-xs font-semibold text-[#cdbfe0]">
                  Education
                </h3>
                <div className="mt-2 space-y-1 text-sm text-[#fff8ea]">
                  {profile.education.map((ed, i) => (
                    <div key={i}>
                      {ed.degree} in {ed.field} · {ed.institution} ({ed.year})
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Resume Timeline Extractor */}
          {timeline.length > 0 && (
            <div className="glass-card rounded-2xl p-6">
              <div className="flex items-center gap-2">
                <CalendarClock className="h-4 w-4 text-[#f5cf7a]" />
                <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
                  Extracted Career Timeline
                </h2>
              </div>
              <p className="mt-1 text-xs text-[#cdbfe0]">
                Chronological view spanning work history, key project milestones, and education.
              </p>
              <div className="hw-divider my-4" />
              <ol className="relative space-y-4 border-l border-[#f5cf7a]/35 pl-5">
                {timeline.map((item) => (
                  <li key={item.id} className="relative text-xs">
                    <span
                      className={`absolute -left-[25px] top-1 h-2.5 w-2.5 rounded-full ${
                        item.kind === 'experience'
                          ? 'bg-[#f5cf7a] shadow-[0_0_8px_rgba(178, 92, 255,0.7)]'
                          : item.kind === 'project'
                            ? 'bg-[#f5cf7a] shadow-[0_0_8px_rgba(245, 207, 122,0.7)]'
                            : 'bg-[#fff8ea]'
                      }`}
                    />
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className="font-semibold text-[#fff8ea]">
                        {item.title}
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-[#cdbfe0]">
                        {item.startDate === item.endDate
                          ? item.startDate
                          : `${item.startDate} – ${item.endDate}`}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[#cdbfe0]">
                      <span className="capitalize text-[#7ff3e1]">{item.kind}</span>
                      <span aria-hidden="true" className="mx-1.5">·</span>
                      <span>{item.subtitle}</span>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          )}

          {/* Project Relevance Analyzer */}
          {projectRelevance.length > 0 && (
            <div className="glass-card rounded-2xl p-6">
              <div className="flex items-center gap-2">
                <FolderGit2 className="h-4 w-4 text-[#f5cf7a]" />
                <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
                  Project Relevance Analyzer
                </h2>
              </div>
              <p className="mt-1 text-xs text-[#cdbfe0]">
                Measures how strongly each listed project/achievement maps to {job?.title ?? 'target role'} skills.
              </p>
              <div className="hw-divider my-4" />
              <div className="space-y-3 text-xs">
                {projectRelevance.map((p) => (
                  <div key={p.id} className="glass-subcard rounded-lg p-3">
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-medium text-[#fff8ea]">{p.title}</p>
                      <span className="font-mono font-semibold tabular-nums text-[#f5cf7a] shrink-0">
                        {p.relevanceScore}%
                      </span>
                    </div>
                    <div className="mt-1 text-[#cdbfe0]">
                      {p.source} · {p.note}
                    </div>
                    {p.matchedSkills.length > 0 && (
                      <div className="mt-1 font-medium text-[#7ff3e1]">
                        Matched: {p.matchedSkills.join(' · ')}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Resume Consistency Checker */}
          {consistencyIssues.length > 0 && (
            <div className="glass-card rounded-2xl p-6">
              <div className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 text-[#f5cf7a]" />
                <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
                  Resume Consistency Check
                </h2>
              </div>
              <div className="hw-divider my-4" />
              <ul className="space-y-2.5 text-xs">
                {consistencyIssues.map((iss) => (
                  <li
                    key={iss.id}
                    className={`rounded-lg border px-3 py-2 ${
                      iss.severity === 'warning'
                        ? 'border-[#f5cf7a]/35 bg-[#f5cf7a]/10 text-[#ffe599]'
                        : 'border-white/[0.07] bg-[#10061f]/48 text-[#cdbfe0]'
                    }`}
                  >
                    <span className="font-semibold capitalize">{iss.category.replace('_', ' ')}:</span>{' '}
                    {iss.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Resume Preview */}
          <div className="glass-card rounded-2xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-[#f5cf7a]" />
                <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
                  Source Resume
                </h2>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowRedacted((v) => !v)}
                  className="btn-ghost-glass rounded-lg px-3 py-1.5 text-xs font-medium"
                >
                  {showRedacted ? 'Show Original' : 'Show PII-Redacted'}
                </button>
                <button
                  type="button"
                  onClick={downloadResumeText}
                  className="btn-ghost-glass inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-medium"
                >
                  <Download className="h-3.5 w-3.5" />
                  Download
                </button>
              </div>
            </div>
            <pre className="mt-4 max-h-72 overflow-y-auto whitespace-pre-wrap rounded-xl border border-white/[0.07] bg-[#07040b] p-4 font-mono text-xs leading-relaxed text-[#fff8ea]/85">
              {showRedacted ? candidate.resume.redactedText : candidate.resume.rawText}
            </pre>
          </div>

          {/* Resume Version History */}
          {candidate.resumeVersions && candidate.resumeVersions.length > 0 && (
            <div className="glass-card rounded-2xl p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 text-[#f5cf7a]" />
                  <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
                    Resume Version History
                  </h2>
                </div>
                {canEdit && (
                  <label className="btn-ghost-glass inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium">
                    <UploadCloud className="h-3.5 w-3.5 text-[#f5cf7a]" />
                    {uploadingVersion ? 'Uploading…' : 'Upload New Version'}
                    <input
                      type="file"
                      accept=".pdf,.docx,.txt"
                      className="hidden"
                      disabled={uploadingVersion}
                      onChange={(e) => {
                        void handleUploadVersion(e.target.files?.[0]);
                        e.target.value = '';
                      }}
                    />
                  </label>
                )}
              </div>
              <div className="hw-divider my-4" />
              <div className="space-y-3 text-xs">
                {[...candidate.resumeVersions].reverse().map((v, idx, arr) => {
                  const prev = arr[idx + 1];
                  const delta = prev ? v.scoreTotal - prev.scoreTotal : 0;
                  return (
                    <div
                      key={v.version}
                      className="glass-subcard flex flex-wrap items-start justify-between gap-2 rounded-lg px-3 py-2.5"
                    >
                      <div>
                        <div className="font-medium text-[#fff8ea]">
                          v{v.version} · {v.fileName}
                        </div>
                        {v.note && <div className="text-[#cdbfe0]">{v.note}</div>}
                        {v.addedSkills.length > 0 && v.version > 1 && (
                          <div className="mt-1 text-[#7ff3e1]">
                            Added skills: {v.addedSkills.join(', ')}
                          </div>
                        )}
                      </div>
                      <div className="text-right font-mono tabular-nums">
                        <div className="font-semibold text-[#f5cf7a]">
                          {v.scoreTotal.toFixed(1)}
                          {prev && (
                            <span
                              className={`ml-1.5 ${
                                delta >= 0 ? 'text-[#7ff3e1]' : 'text-[#f5cf7a]'
                              }`}
                            >
                              ({delta >= 0 ? '+' : ''}
                              {delta.toFixed(1)})
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-[#cdbfe0]/80">
                          {new Date(v.uploadedAt).toLocaleDateString()}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right: Insights, Questions, Notes, Timeline */}
        <div className="space-y-6 lg:col-span-5">
          {/* Strengths, Gaps, Neutral Flags */}
          <div className="glass-card rounded-2xl p-6">
            <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
              Strengths &amp; Gaps
            </h2>
            <div className="hw-divider my-4" />
            <div className="space-y-4">
              <div>
                <h3 className="text-xs font-semibold text-[#7ff3e1]">
                  Key Strengths
                </h3>
                <ul className="mt-2 list-disc space-y-1.5 pl-4 text-sm text-[#fff8ea]/90">
                  {insights.strengths.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>
              </div>
              <div>
                <h3 className="text-xs font-semibold text-[#7ff3e1]">
                  Areas to Clarify
                </h3>
                <ul className="mt-2 list-disc space-y-1.5 pl-4 text-sm text-[#cdbfe0]">
                  {insights.gaps.map((g, i) => (
                    <li key={i}>{g}</li>
                  ))}
                </ul>
              </div>
              {insights.neutralFlags.length > 0 && (
                <div className="glass-subcard rounded-xl border-[#f5cf7a]/20 p-3.5 text-xs text-[#cdbfe0]">
                  <div className="flex items-center gap-1.5 font-semibold text-[#fff8ea]">
                    <Info className="h-3.5 w-3.5 text-[#f5cf7a]" />
                    Neutral Context Notes (Zero Penalty)
                  </div>
                  {insights.neutralFlags.map((flag, i) => (
                    <p key={i} className="mt-1.5 leading-relaxed">
                      <strong className="text-[#fff8ea]">{flag.label}:</strong> {flag.detail}
                    </p>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* 5 Interview Questions */}
          <div className="glass-card rounded-2xl p-6">
            <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
              5 Suggested Interview Questions
            </h2>
            <div className="hw-divider my-4" />
            <ol className="space-y-3 text-sm leading-relaxed text-[#cdbfe0]">
              {insights.interviewQuestions.map((q, idx) => (
                <li key={idx} className="flex gap-3">
                  <span className="font-mono text-xs font-semibold tabular-nums text-[#f5cf7a]">
                    0{idx + 1}.
                  </span>
                  <span className="text-[#fff8ea]/90">{q}</span>
                </li>
              ))}
            </ol>
          </div>

          {/* Career Role Recommendations */}
          {careerRecs.length > 0 && (
            <div className="glass-card rounded-2xl p-6">
              <div className="flex items-center gap-2">
                <Compass className="h-4 w-4 text-[#f5cf7a]" />
                <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
                  Career Role Recommendations
                </h2>
              </div>
              <div className="hw-divider my-4" />
              <div className="space-y-3 text-xs">
                {careerRecs.map((rec, i) => (
                  <div
                    key={`${rec.role}_${i}`}
                    className="glass-subcard flex items-start justify-between gap-3 rounded-lg px-3 py-2.5"
                  >
                    <div>
                      <div className="font-semibold text-[#fff8ea]">
                        {rec.role}
                        {!rec.jobId && (
                          <span className="ml-1.5 font-normal text-[#cdbfe0]">
                            · adjacent track
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-[#cdbfe0]">{rec.rationale}</p>
                    </div>
                    <span className="font-mono text-xs font-semibold tabular-nums text-[#f5cf7a] shrink-0">
                      {rec.matchScore.toFixed(1)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* AI Career Path Predictor */}
          {careerPaths.length > 0 && (
            <div className="glass-card rounded-2xl p-6">
              <div className="flex items-center gap-2">
                <TrendingUp className="h-4 w-4 text-[#f5cf7a]" />
                <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
                  Career Path Predictor
                </h2>
              </div>
              <div className="hw-divider my-4" />
              <div className="space-y-3 text-xs">
                {careerPaths.map((step) => (
                  <div key={step.horizon} className="glass-subcard rounded-lg p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] uppercase tracking-wider text-[#cdbfe0]">
                        {step.horizon}
                      </span>
                      <span className="font-mono font-semibold tabular-nums text-[#f5cf7a]">
                        {step.readinessPct}% ready
                      </span>
                    </div>
                    <div className="mt-1 font-semibold text-[#fff8ea]">
                      {step.role}
                    </div>
                    <div className="mt-1 text-[#cdbfe0]">
                      Focus: {step.focusSkills.join(' · ')}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Personalized Skill Roadmap */}
          {skillRoadmap.length > 0 && (
            <div className="glass-card rounded-2xl p-6">
              <div className="flex items-center gap-2">
                <MapIcon className="h-4 w-4 text-[#f5cf7a]" />
                <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
                  Personalized Skill Roadmap
                </h2>
              </div>
              <div className="hw-divider my-4" />
              <div className="space-y-3 text-xs">
                {skillRoadmap.map((step) => (
                  <div key={step.skill} className="glass-subcard rounded-lg p-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#fff8ea]">
                        {step.skill}
                      </span>
                      <span className="font-mono tabular-nums text-[#7ff3e1]">
                        {step.priority} · ~{step.estimatedWeeks} wks
                      </span>
                    </div>
                    <p className="mt-1 text-[#cdbfe0]">{step.milestone}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Certification Validator */}
          {certifications.length > 0 && (
            <div className="glass-card rounded-2xl p-6">
              <div className="flex items-center gap-2">
                <Award className="h-4 w-4 text-[#f5cf7a]" />
                <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
                  Certification Validator
                </h2>
              </div>
              <div className="hw-divider my-4" />
              <div className="space-y-2.5 text-xs">
                {certifications.map((cert) => (
                  <div key={cert.id} className="glass-subcard rounded-lg p-3">
                    <div className="font-semibold text-[#fff8ea]">
                      {cert.name}
                    </div>
                    <div className="mt-0.5 text-[#cdbfe0]">
                      Issuer: {cert.issuerHint} · {cert.note}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Resume Improvement Suggestions */}
          {candidate.improvementSuggestions && candidate.improvementSuggestions.length > 0 && (
            <div className="glass-card rounded-2xl p-6">
              <div className="flex items-center gap-2">
                <Lightbulb className="h-4 w-4 text-[#f5cf7a]" />
                <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
                  Resume Improvement Suggestions
                </h2>
              </div>
              <div className="hw-divider my-4" />
              <ul className="list-disc space-y-2 pl-4 text-xs leading-relaxed text-[#cdbfe0]">
                {candidate.improvementSuggestions.map((tip, i) => (
                  <li key={i}>{tip}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Experience Verification Assistant */}
          {candidate.verificationChecklist && candidate.verificationChecklist.length > 0 && (
            <div className="glass-card rounded-2xl p-6">
              <div className="flex items-center gap-2">
                <CheckSquare className="h-4 w-4 text-[#f5cf7a]" />
                <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
                  Experience Verification Checklist
                </h2>
              </div>
              <div className="hw-divider my-4" />
              <div className="space-y-3 text-xs">
                {candidate.verificationChecklist.map((item) => (
                  <div key={item.id} className="glass-subcard rounded-lg p-3">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium text-[#fff8ea]">
                        {item.claim}
                      </span>
                      {canEdit ? (
                        <select
                          aria-label={`Verification status for ${item.claim}`}
                          value={item.status}
                          onChange={(e) =>
                            void handleUpdateVerification(
                              item.id,
                              e.target.value as VerificationItem['status']
                            )
                          }
                          className="hw-input rounded px-2 py-0.5 text-[11px] shrink-0"
                        >
                          <option value="pending">Pending</option>
                          <option value="verified">Verified</option>
                          <option value="follow_up">Follow up</option>
                        </select>
                      ) : (
                        <span className="capitalize text-[#cdbfe0]">{item.status.replace('_', ' ')}</span>
                      )}
                    </div>
                    <p className="mt-1 text-[#cdbfe0]">
                      {item.category} · {item.suggestedCheck}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Notes */}
          <div className="glass-card rounded-2xl p-6">
            <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
              Recruiter Notes
            </h2>
            {canEdit && (
              <form onSubmit={addNote} className="mt-3 flex gap-2">
                <input
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  placeholder="Add structured interview feedback…"
                  className="hw-input flex-1 rounded-lg px-3 py-2 text-sm"
                />
                <button
                  type="submit"
                  aria-label="Save note"
                  className="btn-coral-gold rounded-lg px-3 py-2"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            )}
            <div className="mt-4 space-y-3">
              {candidate.notes.length === 0 ? (
                <p className="text-xs text-[#cdbfe0]">
                  No notes recorded yet.
                </p>
              ) : (
                candidate.notes.map((n) => (
                  <div key={n.id} className="glass-subcard rounded-xl p-3 text-sm">
                    <p className="text-[#fff8ea]">{n.content}</p>
                    <p className="mt-1.5 text-[11px] text-[#cdbfe0]/80">
                      {n.authorName} · {new Date(n.createdAt).toLocaleString()}
                    </p>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Status Timeline */}
          <div className="glass-card rounded-2xl p-6">
            <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
              Status Timeline
            </h2>
            <div className="hw-divider my-4" />
            <div className="space-y-3 text-xs">
              {candidate.statusEvents.map((ev) => (
                <div key={ev.id} className="flex items-start justify-between gap-3">
                  <div>
                    <div className="font-medium text-[#fff8ea]">
                      {ev.fromStatus ? `${ev.fromStatus} → ${ev.toStatus}` : `Entered as ${ev.toStatus}`}
                      {ev.viaAi ? ' · AI proposal confirmed' : ''}
                    </div>
                    {ev.reason && (
                      <div className="text-[#cdbfe0]">{ev.reason}</div>
                    )}
                    <div className="text-[#cdbfe0]/70">by {ev.actorName}</div>
                  </div>
                  <span className="font-mono tabular-nums text-[#cdbfe0] whitespace-nowrap">
                    {new Date(ev.createdAt).toLocaleDateString()}
                  </span>
                </div>
              ))}
            </div>
          </div>

          {/* 10-Node Screening Workflow Trace */}
          {insights.pipelineTrace && insights.pipelineTrace.length > 0 && (
            <div className="glass-card rounded-2xl p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
                  Screening Pipeline Trace
                </h2>
                <span
                  className={`text-xs font-semibold ${
                    insights.ethicsPassed === false ? 'text-[#f5cf7a]' : 'text-[#7ff3e1]'
                  }`}
                >
                  {insights.ethicsPassed === false ? 'Ethics Flagged' : 'Ethics Cleared'}
                </span>
              </div>
              <div className="hw-divider my-4" />
              <div className="space-y-2.5 text-xs">
                {insights.pipelineTrace.map((step) => (
                  <div key={step.node} className="flex items-start justify-between gap-2">
                    <div>
                      <span className="font-mono font-medium text-[#fff8ea]">
                        {step.node}
                      </span>
                      <span className="mx-1.5 text-[#f5cf7a]">·</span>
                      <span className="text-[#cdbfe0]">{step.note}</span>
                    </div>
                    <span
                      className={`font-mono tabular-nums whitespace-nowrap shrink-0 ${
                        step.status === 'passed'
                          ? 'text-[#7ff3e1]'
                          : step.status === 'flagged'
                            ? 'text-[#f5cf7a]'
                            : 'text-[#cdbfe0]'
                      }`}
                    >
                      {step.status} · {step.durationMs}ms
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmDelete}
        title={`Delete ${profile.name}'s data?`}
        description="This permanently erases the parsed profile, scores, notes, and source resume in compliance with GDPR deletion requests."
        confirmLabel="Delete Candidate"
        destructive
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirmDelete(false)}
      />
    </div>
  );
}
