import React, { useRef, useState } from 'react';
import { UploadCloud, FileText, CheckCircle2, AlertCircle, ShieldCheck } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { Candidate, Job, OrgSettings } from '../types';
import type { Translations } from '../i18n';
import { useToast } from './ui';

interface UploadOutcome {
  fileName: string;
  status: 'queued' | 'parsing' | 'scored' | 'duplicate' | 'failed';
  candidate?: Candidate;
  error?: string;
}

export function UploadView({
  t,
  jobs,
  selectedJobId,
  settings,
  canEdit,
  onSelectJob,
  onViewCandidate,
  onViewRankings,
}: {
  t: Translations;
  jobs: Job[];
  selectedJobId: string;
  settings: OrgSettings;
  canEdit: boolean;
  onSelectJob: (jobId: string) => void;
  onViewCandidate: (candidateId: string) => void;
  onViewRankings: (jobId: string) => void;
}) {
  const { notify } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [outcomes, setOutcomes] = useState<UploadOutcome[]>([]);
  const [uploading, setUploading] = useState(false);

  const activeJobId = selectedJobId || jobs[0]?.id || '';

  async function processFiles(files: File[]) {
    if (!canEdit) {
      notify('Viewer role cannot upload resumes.', 'error');
      return;
    }
    if (!activeJobId) {
      notify('Create or select a role before uploading.', 'error');
      return;
    }

    const valid: File[] = [];
    const immediateErrors: UploadOutcome[] = [];

    for (const file of files) {
      const ext = file.name.toLowerCase();
      if (!ext.endsWith('.pdf') && !ext.endsWith('.docx') && !ext.endsWith('.txt')) {
        immediateErrors.push({
          fileName: file.name,
          status: 'failed',
          error: 'Unsupported format (use PDF, DOCX, or TXT).',
        });
      } else if (file.size > 10 * 1024 * 1024) {
        immediateErrors.push({
          fileName: file.name,
          status: 'failed',
          error: 'Exceeds 10 MB per-file limit.',
        });
      } else {
        valid.push(file);
      }
    }

    if (valid.length === 0) {
      setOutcomes((prev) => [...immediateErrors, ...prev]);
      return;
    }

    setUploading(true);
    setOutcomes((prev) => [
      ...valid.map((f) => ({ fileName: f.name, status: 'parsing' as const })),
      ...immediateErrors,
      ...prev,
    ]);

    try {
      const formData = new FormData();
      valid.forEach((f) => formData.append('files', f));
      const res = await apiFetch<{
        results: Array<{
          fileName: string;
          status: 'scored' | 'duplicate' | 'failed';
          candidate?: Candidate;
          error?: string;
        }>;
      }>(`/api/v1/jobs/${activeJobId}/upload`, {
        method: 'POST',
        body: formData,
      });

      setOutcomes((prev) => {
        const updatedNames = new Set(res.results.map((r) => r.fileName));
        const kept = prev.filter(
          (item) => !(item.status === 'parsing' && updatedNames.has(item.fileName))
        );
        return [...res.results, ...kept];
      });

      const scoredCount = res.results.filter((r) => r.status === 'scored').length;
      if (scoredCount > 0) {
        notify(`Parsed and scored ${scoredCount} resume(s).`);
      } else {
        notify('Upload finished — check file notices below.', 'info');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Upload failed';
      setOutcomes((prev) =>
        prev.map((item) =>
          item.status === 'parsing' ? { ...item, status: 'failed', error: msg } : item
        )
      );
      notify(msg, 'error');
    } finally {
      setUploading(false);
    }
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length > 0) void processFiles(files);
  }

  function handleSampleResume() {
    const job = jobs.find((j) => j.id === activeJobId);
    const skills = job
      ? [...job.requiredSkills.slice(0, 5), ...(job.niceToHaveSkills.slice(0, 2))]
      : ['Kubernetes', 'Terraform', 'PostgreSQL', 'Go', 'AWS'];
    const sampleName = `Elena_Rostova_${Math.floor(Math.random() * 900 + 100)}`;
    const content = `${sampleName.replace(/_/g, ' ')}
elena.${Date.now().toString().slice(-4)}@example.org | +44 7700 900112 | London, UK

SUMMARY
Senior engineer with 8 years of experience delivering resilient production platforms using ${skills.join(', ')}.

SKILLS
${skills.join(', ')}, Docker, Linux, Architecture

EXPERIENCE
Senior Platform Engineer at Aurora Cloud (2021-01 - Present)
- Scaled production infrastructure to 99.99% availability with ${skills[0] || 'cloud'} automation.
- Mentored 6 engineers on reliability SLOs and CI/CD standards.

Software Engineer at Meridian Labs (2018-03 - 2020-12)
- Built APIs and observability pipelines reducing p95 latency by 44%.

EDUCATION
Master's in Computer Science, University of Cambridge (2017)
`;
    const file = new File([content], `${sampleName}_resume.txt`, { type: 'text/plain' });
    void processFiles([file]);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#f5cf7a]">
            {t.headings.uploadTitle}
          </h1>
          <p className="mt-1 text-sm text-[#cdbfe0]">
            Multi-file PDF, DOCX, and TXT intake with duplicate hash detection and deterministic scoring.
          </p>
        </div>
        <button
          type="button"
          onClick={() => activeJobId && onViewRankings(activeJobId)}
          className="btn-ghost-glass rounded-lg px-4 py-2 text-sm font-medium whitespace-nowrap shrink-0"
        >
          View Job Rankings
        </button>
      </div>

      {/* Role Selector + Privacy Indicator */}
      <div className="glass-card grid grid-cols-1 gap-4 rounded-2xl p-5 sm:grid-cols-2 sm:items-center">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-[#cdbfe0]">
            Target Role
          </label>
          <select
            value={activeJobId}
            onChange={(e) => onSelectJob(e.target.value)}
            className="hw-input w-full rounded-lg px-3 py-2 text-sm"
          >
            {jobs.map((job) => (
              <option key={job.id} value={job.id}>
                {job.title} ({job.location})
              </option>
            ))}
          </select>
        </div>
        <div className="flex items-start gap-2.5 text-xs text-[#cdbfe0] sm:justify-end">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#7ff3e1]" />
          <div>
            <p className="font-semibold text-[#fff8ea]">
              PII Redaction: {settings.ai.piiRedaction ? 'Enabled' : 'Disabled'}
            </p>
            <p className="text-[#cdbfe0]">
              Engine: {settings.ai.mockMode ? 'Offline Mock Mode' : settings.ai.model}
            </p>
          </div>
        </div>
      </div>

      {/* Futuristic Animated Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={`upload-dropzone-shell ${dragging ? 'upload-dropzone-shell-active scale-[1.005]' : ''}`}
      >
        <div className="ambient-grid flex flex-col items-center justify-center rounded-[1.15rem] bg-[#140826]/95 p-12 text-center backdrop-blur-xl">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-2xl border border-[#f5cf7a]/35 bg-gradient-to-br from-[#f5cf7a]/18 to-[#7ff3e1]/14 shadow-[0_0_28px_rgba(178, 92, 255,0.28)]">
            <UploadCloud className="h-8 w-8 text-[#f5cf7a]" />
          </div>
          <h2 className="font-display text-2xl font-bold text-[#f5cf7a]">
            Drop resumes here to screen &amp; rank
          </h2>
          <p className="mt-1.5 text-sm text-[#cdbfe0]">
            Supports PDF, DOCX, and TXT · Up to 10 MB per file · Up to 10 files per batch
          </p>

          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".pdf,.docx,.txt"
            className="hidden"
            onChange={(e) => {
              const files = e.target.files ? Array.from(e.target.files) : [];
              if (files.length > 0) void processFiles(files);
              e.target.value = '';
            }}
          />

          <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              disabled={uploading || !canEdit}
              onClick={() => inputRef.current?.click()}
              className="btn-coral-gold rounded-lg px-5 py-2.5 text-sm"
            >
              {uploading ? 'Processing…' : 'Browse Files'}
            </button>
            <button
              type="button"
              disabled={uploading || !canEdit}
              onClick={handleSampleResume}
              className="btn-ghost-glass rounded-lg px-5 py-2.5 text-sm font-medium"
            >
              Ingest Sample Resume
            </button>
          </div>
          {!canEdit && (
            <p className="mt-3 text-xs text-[#7ff3e1]">
              Your Viewer account is read-only. Switch to Admin or Recruiter to upload.
            </p>
          )}
        </div>
      </div>

      {/* Live Queue / Results */}
      {outcomes.length > 0 && (
        <div className="glass-card rounded-2xl p-6">
          <h3 className="font-display text-lg font-bold text-[#f5cf7a]">
            Intake Queue &amp; Results
          </h3>
          <div className="hw-divider my-3" />
          <div className="divide-y divide-white/[0.07]">
            {outcomes.map((item, idx) => (
              <div
                key={`${item.fileName}_${idx}`}
                className="flex flex-col justify-between gap-2 py-3 sm:flex-row sm:items-center"
              >
                <div className="flex items-center gap-3">
                  <FileText className="h-4 w-4 shrink-0 text-[#7ff3e1]" />
                  <div>
                    <div className="text-sm font-medium text-[#fff8ea]">
                      {item.fileName}
                    </div>
                    {item.error && (
                      <div className="text-xs text-[#7ff3e1]">
                        {item.error}
                      </div>
                    )}
                    {item.candidate && (
                      <div className="text-xs text-[#cdbfe0]">
                        {item.candidate.profile.name} · Score{' '}
                        <span className="font-mono font-semibold tabular-nums text-[#f5cf7a]">
                          {item.candidate.score.total.toFixed(1)}
                        </span>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  {item.status === 'parsing' && (
                    <span className="shimmer-skeleton rounded-md px-2.5 py-1 text-xs font-medium text-[#f5cf7a]">
                      Parsing &amp; scoring…
                    </span>
                  )}
                  {item.status === 'scored' && item.candidate && (
                    <>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#7ff3e1]">
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        Scored
                      </span>
                      <button
                        type="button"
                        onClick={() => onViewCandidate(item.candidate!.id)}
                        className="text-xs font-semibold text-[#f5cf7a] transition-colors hover:text-[#7ff3e1]"
                      >
                        Inspect
                      </button>
                    </>
                  )}
                  {(item.status === 'duplicate' || item.status === 'failed') && (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#f5cf7a]">
                      <AlertCircle className="h-3.5 w-3.5" />
                      {item.status === 'duplicate' ? 'Duplicate' : 'Failed'}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
