import React, { useEffect, useState } from 'react';
import {
  Calendar,
  Plus,
  Mail,
  CheckCircle2,
  XCircle,
  Trash2,
  Video,
  X,
  ListChecks,
  FileText,
} from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { Candidate, InterviewSchedule } from '../types';
import type { Translations } from '../i18n';
import {
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  useToast,
} from './ui';

const STAGES: InterviewSchedule['stage'][] = [
  'Phone Screen',
  'Technical',
  'System Design',
  'Hiring Manager',
  'Final Panel',
];

export function InterviewsView({
  t,
  canEdit,
  onOpenCandidate,
  onChanged,
}: {
  t: Translations;
  canEdit: boolean;
  onOpenCandidate: (candidateId: string) => void;
  onChanged: () => void;
}) {
  const { notify } = useToast();
  const [interviews, setInterviews] = useState<InterviewSchedule[]>([]);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | InterviewSchedule['status']>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<InterviewSchedule | null>(null);

  // Schedule form
  const [candidateId, setCandidateId] = useState('');
  const [stage, setStage] = useState<InterviewSchedule['stage']>('Technical');
  const [scheduledLocal, setScheduledLocal] = useState(() => {
    const d = new Date(Date.now() + 48 * 3600_000);
    return d.toISOString().slice(0, 16);
  });
  const [durationMins, setDurationMins] = useState(45);
  const [interviewer, setInterviewer] = useState('');
  const [meetingLink, setMeetingLink] = useState('');
  const [notes, setNotes] = useState('');
  const [sendNotification, setSendNotification] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyAgendaId, setBusyAgendaId] = useState<string | null>(null);
  const [openFeedbackId, setOpenFeedbackId] = useState<string | null>(null);
  const [feedbackDraft, setFeedbackDraft] = useState('');
  const [summarizingId, setSummarizingId] = useState<string | null>(null);

  async function handleGenerateAgenda(item: InterviewSchedule) {
    setBusyAgendaId(item.id);
    try {
      const res = await apiFetch<{ interview: InterviewSchedule; modelVersion: string }>(
        `/api/v1/interviews/${item.id}/agenda`,
        { method: 'POST' }
      );
      setInterviews((prev) => prev.map((x) => (x.id === item.id ? res.interview : x)));
      notify(`Generated structured agenda (${res.modelVersion}).`);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Agenda generation failed', 'error');
    } finally {
      setBusyAgendaId(null);
    }
  }

  async function handleSummarizeFeedback(item: InterviewSchedule) {
    if (feedbackDraft.trim().length < 10) {
      notify('Paste at least 10 characters of interviewer feedback first.', 'info');
      return;
    }
    setSummarizingId(item.id);
    try {
      const res = await apiFetch<{ interview: InterviewSchedule }>(
        `/api/v1/interviews/${item.id}/summarize-feedback`,
        {
          method: 'POST',
          body: JSON.stringify({ rawNotes: feedbackDraft.trim() }),
        }
      );
      setInterviews((prev) => prev.map((x) => (x.id === item.id ? res.interview : x)));
      setOpenFeedbackId(null);
      setFeedbackDraft('');
      notify('Interview feedback summarized.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Summarization failed', 'error');
    } finally {
      setSummarizingId(null);
    }
  }

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [intRes, candRes] = await Promise.all([
        apiFetch<{ interviews: InterviewSchedule[] }>('/api/v1/interviews'),
        apiFetch<{ candidates: Candidate[] }>('/api/v1/candidates'),
      ]);
      setInterviews(intRes.interviews);
      setCandidates(candRes.candidates);
      if (!candidateId && candRes.candidates[0]) {
        setCandidateId(candRes.candidates[0].id);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load interviews');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!candidateId || !interviewer.trim()) {
      notify('Select a candidate and enter an interviewer name.', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiFetch('/api/v1/interviews', {
        method: 'POST',
        body: JSON.stringify({
          candidateId,
          stage,
          scheduledAt: new Date(scheduledLocal).toISOString(),
          durationMins: Number(durationMins),
          interviewer: interviewer.trim(),
          meetingLink: meetingLink.trim(),
          notes: notes.trim(),
          sendNotification,
        }),
      });
      notify(
        sendNotification
          ? 'Interview scheduled and email notification queued.'
          : 'Interview scheduled.'
      );
      setModalOpen(false);
      setNotes('');
      setMeetingLink('');
      await load();
      onChanged();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Scheduling failed', 'error');
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdate(
    item: InterviewSchedule,
    payload: Partial<Pick<InterviewSchedule, 'status'>> & { sendNotification?: boolean }
  ) {
    try {
      await apiFetch(`/api/v1/interviews/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      notify(
        payload.sendNotification
          ? `Email invite notification queued for ${item.candidateEmail} (SMTP stub).`
          : `Interview marked ${payload.status}.`
      );
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  }

  async function handleDelete() {
    if (!confirmDelete) return;
    try {
      await apiFetch(`/api/v1/interviews/${confirmDelete.id}`, { method: 'DELETE' });
      notify('Interview removed.');
      setConfirmDelete(null);
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  }

  const filtered = interviews.filter(
    (i) => statusFilter === 'all' || i.status === statusFilter
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#f5cf7a]">
            {t.headings.interviewsTitle}
          </h1>
          <p className="mt-1 text-sm text-[#cdbfe0]">
            Coordinate panel interviews and trigger recruiter/candidate email notification stubs logged to the audit trail.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => setModalOpen(true)}
            className="btn-coral-gold inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm whitespace-nowrap shrink-0"
          >
            <Plus className="h-4 w-4" />
            Schedule Interview
          </button>
        )}
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#180b2d]/80 p-1">
          {(['all', 'scheduled', 'completed', 'cancelled'] as const).map((st) => (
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
        <span className="font-mono text-xs tabular-nums text-[#cdbfe0]">
          {filtered.length} interview(s)
        </span>
      </div>

      {loading ? (
        <LoadingSkeleton rows={4} />
      ) : error ? (
        <ErrorState message={error} onRetry={load} />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No interviews scheduled"
          description="Schedule a candidate panel interview to track dates, links, and notification status."
          ctaLabel={canEdit ? 'Schedule Interview' : undefined}
          onAction={canEdit ? () => setModalOpen(true) : undefined}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="glass-card glass-card-hover rounded-2xl p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-[#cdbfe0]">
                    <span>{item.stage}</span>
                    <span aria-hidden="true" className="mx-1.5 text-[#f5cf7a]">·</span>
                    <span className="font-semibold capitalize text-[#f5cf7a]">
                      {item.status}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={() => onOpenCandidate(item.candidateId)}
                    className="mt-1 text-left font-display text-xl font-bold text-[#f5cf7a] transition-colors hover:text-[#f5cf7a]"
                  >
                    {item.candidateName}
                  </button>
                  <div className="text-xs text-[#cdbfe0]">
                    {item.jobTitle} · Interviewer: {item.interviewer}
                  </div>
                </div>
                <div className="text-right font-mono text-xs tabular-nums text-[#fff8ea] shrink-0">
                  <div className="flex items-center justify-end gap-1">
                    <Calendar className="h-3.5 w-3.5 text-[#f5cf7a]" />
                    {new Date(item.scheduledAt).toLocaleDateString()}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[#cdbfe0]">
                    {new Date(item.scheduledAt).toLocaleTimeString([], {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}{' '}
                    · {item.durationMins}m
                  </div>
                </div>
              </div>

              {item.notes && (
                <p className="mt-3 text-xs leading-relaxed text-[#cdbfe0]">
                  {item.notes}
                </p>
              )}

              <div className="mt-3 flex flex-wrap items-center gap-3 text-xs text-[#cdbfe0]">
                {item.meetingLink && (
                  <a
                    href={item.meetingLink}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-[#f5cf7a] transition-colors hover:text-[#7ff3e1]"
                  >
                    <Video className="h-3.5 w-3.5" />
                    Meeting link
                  </a>
                )}
                {item.notificationSentAt ? (
                  <span className="text-[#7ff3e1]">
                    Email queued {new Date(item.notificationSentAt).toLocaleDateString()}
                  </span>
                ) : (
                  <span className="text-[#7ff3e1]">Notification not sent</span>
                )}
              </div>

              {/* Generated Interview Agenda */}
              {item.agenda && item.agenda.length > 0 && (
                <div className="glass-subcard mt-4 rounded-xl p-3.5 text-xs">
                  <div className="font-semibold text-[#fff8ea]">
                    Interview Agenda ({item.durationMins} mins)
                  </div>
                  <ol className="mt-2 space-y-1.5">
                    {item.agenda.map((step, i) => (
                      <li key={i} className="flex gap-2">
                        <span className="w-9 shrink-0 font-mono tabular-nums text-[#f5cf7a]">
                          {step.minutes}m
                        </span>
                        <div>
                          <span className="font-medium text-[#fff8ea]">
                            {step.topic}:
                          </span>{' '}
                          <span className="text-[#cdbfe0]">{step.prompt}</span>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {/* Summarized Interview Feedback */}
              {item.feedbackSummary && (
                <div className="glass-subcard mt-3 rounded-xl p-3.5 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[#fff8ea]">
                      Feedback Summary
                    </span>
                    <span className="font-mono text-[10px] text-[#cdbfe0]/80">
                      {item.feedbackSummary.modelVersion}
                    </span>
                  </div>
                  <p className="mt-1 text-[#fff8ea]/90">
                    {item.feedbackSummary.summary}
                  </p>
                  <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <div className="text-[#cdbfe0]">
                      <span className="font-semibold text-[#7ff3e1]">
                        Positives:
                      </span>{' '}
                      {item.feedbackSummary.strengths.join(' · ')}
                    </div>
                    <div className="text-[#cdbfe0]">
                      <span className="font-semibold text-[#7ff3e1]">
                        Concerns:
                      </span>{' '}
                      {item.feedbackSummary.concerns.join(' · ')}
                    </div>
                  </div>
                  <div className="mt-1.5 font-medium text-[#f5cf7a]">
                    Next step: {item.feedbackSummary.recommendation}
                  </div>
                </div>
              )}

              {/* Inline Feedback Input Drawer */}
              {openFeedbackId === item.id && (
                <div className="glass-subcard mt-3 space-y-2 rounded-xl border-[#f5cf7a]/25 p-3">
                  <textarea
                    rows={3}
                    value={feedbackDraft}
                    onChange={(e) => setFeedbackDraft(e.target.value)}
                    placeholder="Paste raw interviewer notes here to generate a concise structured summary…"
                    className="hw-input w-full rounded-lg px-2.5 py-2 text-xs"
                  />
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setOpenFeedbackId(null);
                        setFeedbackDraft('');
                      }}
                      className="rounded-md px-2.5 py-1 text-xs text-[#cdbfe0] hover:text-[#fff8ea]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={summarizingId === item.id}
                      onClick={() => void handleSummarizeFeedback(item)}
                      className="btn-coral-gold rounded-md px-3 py-1 text-xs"
                    >
                      {summarizingId === item.id ? 'Summarizing…' : 'Summarize Feedback'}
                    </button>
                  </div>
                </div>
              )}

              {canEdit && (
                <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void handleUpdate(item, { sendNotification: true })}
                      className="btn-ghost-glass inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium"
                    >
                      <Mail className="h-3.5 w-3.5 text-[#f5cf7a]" />
                      {item.notificationSentAt ? 'Resend' : 'Send Invite'}
                    </button>
                    <button
                      type="button"
                      disabled={busyAgendaId === item.id}
                      onClick={() => void handleGenerateAgenda(item)}
                      className="btn-ghost-glass inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium"
                    >
                      <ListChecks className="h-3.5 w-3.5 text-[#7ff3e1]" />
                      {busyAgendaId === item.id ? 'Building…' : item.agenda ? 'Regenerate Agenda' : 'Auto Agenda'}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenFeedbackId((prev) => (prev === item.id ? null : item.id));
                        setFeedbackDraft(item.feedbackSummary?.rawNotes ?? '');
                      }}
                      className="btn-ghost-glass inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium"
                    >
                      <FileText className="h-3.5 w-3.5" />
                      Feedback Summary
                    </button>
                    {item.status === 'scheduled' && (
                      <>
                        <button
                          type="button"
                          onClick={() => void handleUpdate(item, { status: 'completed' })}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-400/35 bg-[#7ff3e1]/10 px-2.5 py-1.5 text-xs font-medium text-[#7ff3e1] transition-colors hover:bg-[#a6faed]/20"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Complete
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleUpdate(item, { status: 'cancelled' })}
                          className="btn-ghost-glass inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-[#cdbfe0] hover:text-[#f5cf7a]"
                        >
                          <XCircle className="h-3.5 w-3.5" />
                          Cancel
                        </button>
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label={`Delete interview for ${item.candidateName}`}
                    onClick={() => setConfirmDelete(item)}
                    className="rounded-lg p-1.5 text-[#cdbfe0] transition-colors hover:bg-[#f5cf7a]/15 hover:text-[#f5cf7a]"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Schedule Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#10061f]/78 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCreate}
            className="glass-card w-full max-w-lg rounded-2xl border border-white/15 p-6 shadow-[0_24px_72px_rgba(0,0,0,0.7)]"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold text-[#f5cf7a]">
                Schedule Interview
              </h2>
              <button
                type="button"
                aria-label="Close modal"
                onClick={() => setModalOpen(false)}
                className="rounded-lg p-1.5 text-[#cdbfe0] transition-colors hover:bg-white/[0.06] hover:text-[#fff8ea]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="hw-divider my-4" />
            <div className="space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#cdbfe0]">
                  Candidate
                </label>
                <select
                  required
                  value={candidateId}
                  onChange={(e) => setCandidateId(e.target.value)}
                  className="hw-input w-full rounded-lg px-3 py-2 text-sm"
                >
                  {candidates.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.profile.name} ({c.score.total.toFixed(1)})
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#cdbfe0]">
                    Stage
                  </label>
                  <select
                    value={stage}
                    onChange={(e) => setStage(e.target.value as InterviewSchedule['stage'])}
                    className="hw-input w-full rounded-lg px-3 py-2 text-sm"
                  >
                    {STAGES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1.5 block text-xs font-medium text-[#cdbfe0]">
                    Duration (mins)
                  </label>
                  <input
                    type="number"
                    min={15}
                    max={240}
                    step={15}
                    value={durationMins}
                    onChange={(e) => setDurationMins(Number(e.target.value))}
                    className="hw-input w-full rounded-lg px-3 py-2 font-mono text-sm tabular-nums"
                  />
                </div>
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#cdbfe0]">
                  Date &amp; Time
                </label>
                <input
                  required
                  type="datetime-local"
                  value={scheduledLocal}
                  onChange={(e) => setScheduledLocal(e.target.value)}
                  className="hw-input w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#cdbfe0]">
                  Interviewer
                </label>
                <input
                  required
                  value={interviewer}
                  onChange={(e) => setInterviewer(e.target.value)}
                  placeholder="Rohan Kulkarni"
                  className="hw-input w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#cdbfe0]">
                  Meeting Link (optional)
                </label>
                <input
                  value={meetingLink}
                  onChange={(e) => setMeetingLink(e.target.value)}
                  placeholder="https://meet.meridiansystems.io/..."
                  className="hw-input w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#cdbfe0]">
                  Focus Notes
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Topics to verify during the conversation…"
                  className="hw-input w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-[#cdbfe0]">
                <input
                  type="checkbox"
                  checked={sendNotification}
                  onChange={(e) => setSendNotification(e.target.checked)}
                  className="h-4 w-4 accent-[#f5cf7a]"
                />
                Queue email notification stub to candidate &amp; move status to Interview
              </label>
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="btn-ghost-glass rounded-lg px-4 py-2 text-sm font-medium"
              >
                {t.actions.cancel}
              </button>
              <button
                type="submit"
                disabled={saving}
                className="btn-coral-gold rounded-lg px-5 py-2 text-sm"
              >
                {saving ? 'Scheduling…' : 'Schedule'}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(confirmDelete)}
        title={`Remove interview for ${confirmDelete?.candidateName}?`}
        description="This removes the scheduled entry from the calendar. The candidate profile remains intact."
        confirmLabel="Remove"
        destructive
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirmDelete(null)}
      />
    </div>
  );
}
