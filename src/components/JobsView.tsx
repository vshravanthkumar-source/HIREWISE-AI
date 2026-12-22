import React, { useEffect, useState } from 'react';
import { Plus, Search, Archive, Trash2, Edit3, Users, X, Wand2, FileUp, Sparkles } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { EducationLevel, Job, JobStatus, OrgSettings } from '../types';
import type { Translations } from '../i18n';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  useToast,
} from './ui';

type JobWithStats = Job & {
  candidateCount: number;
  shortlistedCount: number;
  avgScore: number;
};

function TagInput({
  label,
  values,
  onChange,
  placeholder,
}: {
  label: string;
  values: string[];
  onChange: (next: string[]) => void;
  placeholder: string;
}) {
  const [draft, setDraft] = useState('');

  function addTag() {
    const clean = draft.trim();
    if (!clean) return;
    if (!values.some((v) => v.toLowerCase() === clean.toLowerCase())) {
      onChange([...values, clean]);
    }
    setDraft('');
  }

  return (
    <div>
      <label className="mb-1.5 block text-xs font-medium text-[#cdbfe0]">
        {label}
      </label>
      <div className="flex gap-2">
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              addTag();
            }
          }}
          placeholder={placeholder}
          className="hw-input flex-1 rounded-lg px-3 py-2 text-sm"
        />
        <button
          type="button"
          onClick={addTag}
          className="btn-ghost-glass rounded-lg px-3 py-2 text-xs font-medium"
        >
          Add
        </button>
      </div>
      {values.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {values.map((tag) => (
            <span
              key={tag}
              className="inline-flex items-center gap-1 rounded-md border border-[#f5cf7a]/20 bg-[#f5cf7a]/[0.08] px-2.5 py-1 text-xs text-[#fff8ea]"
            >
              {tag}
              <button
                type="button"
                aria-label={`Remove ${tag}`}
                onClick={() => onChange(values.filter((v) => v !== tag))}
                className="text-[#cdbfe0] transition-colors hover:text-[#f5cf7a]"
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

export function JobsView({
  t,
  settings,
  canEdit,
  onSelectJobRankings,
  onJobsChanged,
}: {
  t: Translations;
  settings: OrgSettings;
  canEdit: boolean;
  onSelectJobRankings: (jobId: string) => void;
  onJobsChanged: () => void;
}) {
  const { notify } = useToast();
  const [jobs, setJobs] = useState<JobWithStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | JobStatus>('all');
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Job | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Job | null>(null);

  // Form state
  const [title, setTitle] = useState('');
  const [department, setDepartment] = useState('Engineering');
  const [location, setLocation] = useState('Hybrid');
  const [description, setDescription] = useState('');
  const [requiredSkills, setRequiredSkills] = useState<string[]>([]);
  const [niceToHaveSkills, setNiceToHaveSkills] = useState<string[]>([]);
  const [minYears, setMinYears] = useState(5);
  const [educationLevel, setEducationLevel] = useState<EducationLevel>("Bachelor's");
  const [wSkills, setWSkills] = useState(settings.scoring.defaultWeights.skills);
  const [wExp, setWExp] = useState(settings.scoring.defaultWeights.experience);
  const [wEdu, setWEdu] = useState(settings.scoring.defaultWeights.education);
  const [saving, setSaving] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [generatingJd, setGeneratingJd] = useState(false);

  async function handleGenerateJd() {
    if (title.trim().length < 2) {
      notify('Enter a role title first to generate a job description.', 'info');
      return;
    }
    setGeneratingJd(true);
    try {
      const res = await apiFetch<{ description: string; modelVersion: string }>(
        '/api/v1/jobs/generate-jd',
        {
          method: 'POST',
          body: JSON.stringify({
            title: title.trim(),
            department: department.trim() || 'Engineering',
            location: location.trim() || 'Hybrid',
            skills: requiredSkills,
            minYears: Number(minYears),
            educationLevel,
          }),
        }
      );
      setDescription(res.description);
      notify(`Generated job description (${res.modelVersion}).`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'JD generation failed', 'error');
    } finally {
      setGeneratingJd(false);
    }
  }

  async function handleAutoExtract() {
    if (description.trim().length < 20) {
      notify('Paste a job description (at least 20 characters) first.', 'info');
      return;
    }
    setExtracting(true);
    try {
      const res = await apiFetch<{
        extracted: {
          title: string;
          department: string;
          location: string;
          requiredSkills: string[];
          niceToHaveSkills: string[];
          minYears: number;
          educationLevel: EducationLevel;
        };
        modelVersion: string;
      }>('/api/v1/jobs/extract-requirements', {
        method: 'POST',
        body: JSON.stringify({ description }),
      });
      const ex = res.extracted;
      if (!title.trim()) setTitle(ex.title);
      setDepartment(ex.department);
      setLocation(ex.location);
      setRequiredSkills(ex.requiredSkills);
      setNiceToHaveSkills(ex.niceToHaveSkills);
      setMinYears(ex.minYears);
      setEducationLevel(ex.educationLevel);
      notify(`Extracted ${ex.requiredSkills.length} required skills (${res.modelVersion}).`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'JD extraction failed', 'error');
    } finally {
      setExtracting(false);
    }
  }

  async function handleLoadSampleJd() {
    try {
      const res = await apiFetch<{ description: string }>('/api/v1/jobs/sample-jd');
      setDescription(res.description);
      notify('Loaded sample job description. Click Auto-extract to populate fields.', 'info');
    } catch {
      notify('Unable to load sample JD.', 'error');
    }
  }

  async function loadJobs() {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch<{ jobs: JobWithStats[] }>('/api/v1/jobs');
      setJobs(res.jobs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to fetch jobs');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadJobs();
  }, []);

  function openCreate() {
    setEditing(null);
    setTitle('');
    setDepartment('Engineering');
    setLocation('Hybrid');
    setDescription('');
    setRequiredSkills([]);
    setNiceToHaveSkills([]);
    setMinYears(5);
    setEducationLevel("Bachelor's");
    setWSkills(settings.scoring.defaultWeights.skills);
    setWExp(settings.scoring.defaultWeights.experience);
    setWEdu(settings.scoring.defaultWeights.education);
    setModalOpen(true);
  }

  function openEdit(job: Job) {
    setEditing(job);
    setTitle(job.title);
    setDepartment(job.department);
    setLocation(job.location);
    setDescription(job.description);
    setRequiredSkills(job.requiredSkills);
    setNiceToHaveSkills(job.niceToHaveSkills);
    setMinYears(job.minYears);
    setEducationLevel(job.educationLevel);
    setWSkills(job.weights.skills);
    setWExp(job.weights.experience);
    setWEdu(job.weights.education);
    setModalOpen(true);
  }

  const weightSum = wSkills + wExp + wEdu;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (weightSum !== 100) {
      notify('Scoring weights must sum to exactly 100%.', 'error');
      return;
    }
    if (requiredSkills.length === 0) {
      notify('Add at least one required skill.', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title,
        department,
        location,
        description,
        requiredSkills,
        niceToHaveSkills,
        minYears: Number(minYears),
        educationLevel,
        weights: { skills: wSkills, experience: wExp, education: wEdu },
        status: editing?.status ?? 'open',
      };
      if (editing) {
        await apiFetch(`/api/v1/jobs/${editing.id}`, {
          method: 'PATCH',
          body: JSON.stringify(payload),
        });
        notify('Role updated and candidates rescored.');
      } else {
        await apiFetch('/api/v1/jobs', {
          method: 'POST',
          body: JSON.stringify(payload),
        });
        notify('New role created.');
      }
      setModalOpen(false);
      await loadJobs();
      onJobsChanged();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function toggleArchive(job: Job) {
    try {
      const next: JobStatus = job.status === 'archived' ? 'open' : 'archived';
      await apiFetch(`/api/v1/jobs/${job.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: next }),
      });
      notify(next === 'archived' ? 'Role archived.' : 'Role reopened.');
      await loadJobs();
      onJobsChanged();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  }

  async function handleDelete() {
    if (!confirmDelete) return;
    try {
      await apiFetch(`/api/v1/jobs/${confirmDelete.id}`, { method: 'DELETE' });
      notify('Role deleted.');
      setConfirmDelete(null);
      await loadJobs();
      onJobsChanged();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  }

  const filtered = jobs.filter((j) => {
    const matchStatus = statusFilter === 'all' || j.status === statusFilter;
    const q = search.toLowerCase();
    const matchSearch =
      !q ||
      j.title.toLowerCase().includes(q) ||
      j.department.toLowerCase().includes(q) ||
      j.requiredSkills.some((s) => s.toLowerCase().includes(q));
    return matchStatus && matchSearch;
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#f5cf7a]">
            {t.headings.jobsTitle}
          </h1>
          <p className="mt-1 text-sm text-[#cdbfe0]">
            Configure required skills and deterministic scoring weights per role.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={openCreate}
            className="btn-coral-gold inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            {t.actions.newJob}
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-sm flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#cdbfe0]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search roles or skills…"
            className="hw-input w-full rounded-lg py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#180b2d]/80 p-1">
          {(['all', 'open', 'paused', 'archived'] as const).map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-all whitespace-nowrap shrink-0 ${
                statusFilter === st
                  ? 'bg-gradient-to-r from-[#f5cf7a]/22 to-[#b25cff]/22 text-[#f5cf7a] ring-1 ring-[#f5cf7a]/35'
                  : 'text-[#cdbfe0] hover:text-[#fff8ea]'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={loadJobs} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No matching roles"
          description="Create a job requisition with scoring weights to start screening candidates."
          ctaLabel={canEdit ? t.actions.newJob : undefined}
          onAction={canEdit ? openCreate : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
          {filtered.map((job) => (
            <div
              key={job.id}
              className="glass-card glass-card-hover flex flex-col justify-between rounded-2xl p-6"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-xs text-[#cdbfe0]">
                      <span>{job.department}</span>
                      <span aria-hidden="true" className="mx-1.5 text-[#f5cf7a]">·</span>
                      <span>{job.location}</span>
                      <span aria-hidden="true" className="mx-1.5 text-[#f5cf7a]">·</span>
                      <span className="font-semibold capitalize text-[#f5cf7a]">
                        {job.status}
                      </span>
                    </div>
                    <h2 className="mt-1 font-display text-2xl font-bold text-[#f5cf7a]">
                      {job.title}
                    </h2>
                  </div>
                  <div className="text-right font-mono tabular-nums">
                    <div className="text-lg font-semibold text-[#7ff3e1] glow-coral">
                      {job.candidateCount}
                    </div>
                    <div className="text-[11px] text-[#cdbfe0]">
                      screened
                    </div>
                  </div>
                </div>

                <p className="mt-3 line-clamp-2 text-sm leading-relaxed text-[#cdbfe0]">
                  {job.description}
                </p>

                <div className="mt-4 text-xs text-[#cdbfe0]">
                  <span className="font-semibold text-[#fff8ea]">
                    Required:
                  </span>{' '}
                  {job.requiredSkills.join(' · ')}
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs tabular-nums text-[#cdbfe0]/80">
                  <span>{job.minYears}+ yrs</span>
                  <span aria-hidden="true">·</span>
                  <span>{job.educationLevel}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Weights {job.weights.skills}/{job.weights.experience}/{job.weights.education}
                  </span>
                </div>
              </div>

              <div className="hw-divider my-5" />

              <div className="flex flex-wrap items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onSelectJobRankings(job.id)}
                  className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#f5cf7a] transition-colors hover:text-[#7ff3e1]"
                >
                  <Users className="h-4 w-4" />
                  View rankings ({job.shortlistedCount} shortlisted)
                </button>
                {canEdit && (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => openEdit(job)}
                      aria-label={`Edit ${job.title}`}
                      className="rounded-lg p-2 text-[#cdbfe0] transition-colors hover:bg-white/[0.06] hover:text-[#f5cf7a]"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleArchive(job)}
                      aria-label={job.status === 'archived' ? 'Restore role' : 'Archive role'}
                      className="rounded-lg p-2 text-[#cdbfe0] transition-colors hover:bg-white/[0.06] hover:text-[#fff8ea]"
                    >
                      <Archive className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(job)}
                      aria-label={`Delete ${job.title}`}
                      className="rounded-lg p-2 text-[#cdbfe0] transition-colors hover:bg-[#f5cf7a]/15 hover:text-[#f5cf7a]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Create / Edit Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#10061f]/78 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSave}
            className="glass-card max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-white/15 p-6 shadow-[0_24px_72px_rgba(0,0,0,0.7)]"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold text-[#f5cf7a]">
                {editing ? 'Edit Role' : 'Create New Role'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Close modal"
                className="rounded-lg p-1.5 text-[#cdbfe0] transition-colors hover:bg-white/[0.06] hover:text-[#fff8ea]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="hw-divider my-4" />

            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="sm:col-span-2">
                  <label className="mb-1.5 block text-xs font-medium text-[#cdbfe0]">
                    Role title
                  </label>
                  <input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Principal Backend Engineer"
                    className="hw-input w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#cdbfe0]">
                    Department
                  </label>
                  <input
                    required
                    value={department}
                    onChange={(e) => setDepartment(e.target.value)}
                    className="hw-input w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#cdbfe0]">
                    Location
                  </label>
                  <input
                    required
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="hw-input w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                  <label className="text-xs font-medium text-[#cdbfe0]">
                    Description
                  </label>
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="btn-ghost-glass inline-flex cursor-pointer items-center gap-1 rounded-md px-2.5 py-1 text-[11px] font-medium">
                      <FileUp className="h-3 w-3" />
                      Upload TXT
                      <input
                        type="file"
                        accept=".txt,.md"
                        className="hidden"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          if (!f) return;
                          const text = await f.text();
                          setDescription(text);
                          notify(`Loaded ${f.name}.`, 'info');
                          e.target.value = '';
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => void handleLoadSampleJd()}
                      className="btn-ghost-glass rounded-md px-2.5 py-1 text-[11px] font-medium"
                    >
                      Sample JD
                    </button>
                    <button
                      type="button"
                      disabled={generatingJd}
                      onClick={() => void handleGenerateJd()}
                      className="inline-flex items-center gap-1 rounded-md border border-[#f5cf7a]/45 bg-[#f5cf7a]/10 px-2.5 py-1 text-[11px] font-medium text-[#f5cf7a] transition-colors hover:bg-[#f5cf7a]/20 disabled:opacity-50"
                    >
                      <Sparkles className="h-3 w-3" />
                      {generatingJd ? 'Generating…' : 'Generate JD'}
                    </button>
                    <button
                      type="button"
                      disabled={extracting}
                      onClick={() => void handleAutoExtract()}
                      className="inline-flex items-center gap-1 rounded-md bg-[#f5cf7a] px-2.5 py-1 text-[11px] font-semibold text-[#10061f] transition-colors hover:bg-[#7ff3e1] disabled:opacity-50"
                    >
                      <Wand2 className="h-3 w-3" />
                      {extracting ? 'Extracting…' : 'Auto-extract requirements'}
                    </button>
                  </div>
                </div>
                <textarea
                  required
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Paste or upload a full job description, then click Auto-extract requirements…"
                  className="hw-input w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>

              <TagInput
                label="Required skills"
                values={requiredSkills}
                onChange={setRequiredSkills}
                placeholder="Type a skill (e.g. Kubernetes) and press Enter"
              />
              <TagInput
                label="Nice-to-have skills"
                values={niceToHaveSkills}
                onChange={setNiceToHaveSkills}
                placeholder="Optional bonus skills"
              />

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#cdbfe0]">
                    Minimum years of experience
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={30}
                    value={minYears}
                    onChange={(e) => setMinYears(Number(e.target.value))}
                    className="hw-input w-full rounded-lg px-3 py-2 font-mono text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#cdbfe0]">
                    Education level
                  </label>
                  <select
                    value={educationLevel}
                    onChange={(e) => setEducationLevel(e.target.value as EducationLevel)}
                    className="hw-input w-full rounded-lg px-3 py-2 text-sm"
                  >
                    {(['High School', 'Associate', "Bachelor's", "Master's", 'PhD'] as const).map(
                      (lvl) => (
                        <option key={lvl} value={lvl}>
                          {lvl}
                        </option>
                      )
                    )}
                  </select>
                </div>
              </div>

              {/* Scoring weights sliders */}
              <div className="glass-subcard rounded-xl p-4">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-xs font-semibold text-[#fff8ea]">
                    Scoring Weights
                  </span>
                  <span
                    className={`font-mono text-xs font-medium tabular-nums ${
                      weightSum === 100 ? 'text-[#7ff3e1]' : 'text-[#f5cf7a]'
                    }`}
                  >
                    Total: {weightSum}% {weightSum !== 100 ? '(must equal 100%)' : ''}
                  </span>
                </div>
                <div className="space-y-3">
                  <div>
                    <div className="mb-1 flex justify-between text-xs text-[#cdbfe0]">
                      <span>Skills Match</span>
                      <span className="font-mono tabular-nums text-[#fff8ea]">{wSkills}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={wSkills}
                      onChange={(e) => setWSkills(Number(e.target.value))}
                      className="w-full accent-[#f5cf7a]"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-xs text-[#cdbfe0]">
                      <span>Experience Depth</span>
                      <span className="font-mono tabular-nums text-[#fff8ea]">{wExp}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={wExp}
                      onChange={(e) => setWExp(Number(e.target.value))}
                      className="w-full accent-[#f5cf7a]"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-xs text-[#cdbfe0]">
                      <span>Education Alignment</span>
                      <span className="font-mono tabular-nums text-[#fff8ea]">{wEdu}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={wEdu}
                      onChange={(e) => setWEdu(Number(e.target.value))}
                      className="w-full accent-[#7ff3e1]"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="btn-ghost-glass rounded-lg px-4 py-2 text-sm font-medium"
              >
                {t.actions.cancel}
              </button>
              <button
                type="submit"
                disabled={saving || weightSum !== 100}
                className="btn-coral-gold rounded-lg px-5 py-2 text-sm"
              >
                {saving ? 'Saving…' : t.actions.save}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={`Delete "${confirmDelete?.title}"?`}
        description="This permanently removes the role and every candidate resume scored under it. This action cannot be undone."
        confirmLabel="Delete Role"
        destructive
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
