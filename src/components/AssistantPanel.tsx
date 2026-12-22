import React, { useEffect, useRef, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  Send,
  Square,
  Plus,
  Copy,
  RotateCcw,
  Trash2,
  X,
  CheckCircle2,
  AlertCircle,
  Wrench,
} from 'lucide-react';
import { apiFetch, getStoredToken } from '../lib/api';
import type {
  Candidate,
  ChatMessage,
  ChatThread,
  Job,
  PendingAiAction,
  ToolCallChip,
} from '../types';
import { useToast } from './ui';

export function AssistantPanel({
  mode,
  jobs,
  activeJobId,
  activeCandidate,
  canEdit,
  onClose,
  onCandidateMutated,
}: {
  mode: 'full' | 'drawer';
  jobs: Job[];
  activeJobId?: string;
  activeCandidate?: Candidate | null;
  canEdit: boolean;
  onClose?: () => void;
  onCandidateMutated?: () => void;
}) {
  const { notify } = useToast();
  const [threads, setThreads] = useState<ChatThread[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [prompt, setPrompt] = useState('');
  const [scopeType, setScopeType] = useState<'job' | 'candidate' | 'all'>(
    activeCandidate ? 'candidate' : activeJobId && activeJobId !== 'all' ? 'job' : 'all'
  );
  const [streaming, setStreaming] = useState(false);
  const [streamText, setStreamText] = useState('');
  const [streamTools, setStreamTools] = useState<ToolCallChip[]>([]);
  const [streamPending, setStreamPending] = useState<PendingAiAction | undefined>(undefined);
  const [error, setError] = useState('');
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (activeCandidate) setScopeType('candidate');
    else if (activeJobId && activeJobId !== 'all') setScopeType('job');
  }, [activeCandidate?.id, activeJobId]);

  async function loadThreads() {
    try {
      const res = await apiFetch<{ threads: ChatThread[] }>('/api/v1/chat/threads');
      setThreads(res.threads);
      if (mode === 'full' && !activeThreadId && res.threads[0]) {
        await selectThread(res.threads[0].id);
      }
    } catch {
      // ignore initial error
    }
  }

  async function selectThread(id: string) {
    setActiveThreadId(id);
    setError('');
    try {
      const res = await apiFetch<{ thread: ChatThread; messages: ChatMessage[] }>(
        `/api/v1/chat/threads/${id}/messages`
      );
      setMessages(res.messages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load thread');
    }
  }

  useEffect(() => {
    void loadThreads();
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, streamText]);

  function startNewThread() {
    setActiveThreadId(null);
    setMessages([]);
    setError('');
    setStreamText('');
    setStreamTools([]);
    setStreamPending(undefined);
  }

  async function deleteThread(id: string) {
    try {
      await apiFetch(`/api/v1/chat/threads/${id}`, { method: 'DELETE' });
      setThreads((prev) => prev.filter((t) => t.id !== id));
      if (activeThreadId === id) startNewThread();
      notify('Conversation deleted.');
    } catch {
      notify('Could not delete thread.', 'error');
    }
  }

  async function sendPrompt(textToSend: string) {
    const clean = textToSend.trim();
    if (!clean || streaming) return;
    setError('');
    setPrompt('');
    setStreaming(true);
    setStreamText('');
    setStreamTools([]);
    setStreamPending(undefined);

    const optimisticUser: ChatMessage = {
      id: `tmp_u_${Date.now()}`,
      threadId: activeThreadId || 'pending',
      role: 'user',
      content: clean,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUser]);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      const token = getStoredToken();
      const res = await fetch('/api/v1/chat/stream', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          threadId: activeThreadId || undefined,
          prompt: clean,
          scopeType,
          scopeJobId:
            scopeType === 'job'
              ? activeJobId && activeJobId !== 'all'
                ? activeJobId
                : jobs[0]?.id
              : activeCandidate?.jobId,
          scopeCandidateId: scopeType === 'candidate' ? activeCandidate?.id : undefined,
        }),
        signal: controller.signal,
      });

      if (!res.ok || !res.body) {
        const body = await res.json().catch(() => ({ error: 'Stream failed' }));
        throw new Error((body as { error?: string }).error || 'Assistant unavailable');
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let assembled = '';
      let capturedTools: ToolCallChip[] = [];
      let capturedPending: PendingAiAction | undefined;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const events = buffer.split('\n\n');
        buffer = events.pop() || '';

        for (const evtBlock of events) {
          const lines = evtBlock.split('\n');
          const eventLine = lines.find((l) => l.startsWith('event:'));
          const dataLine = lines.find((l) => l.startsWith('data:'));
          if (!eventLine || !dataLine) continue;
          const eventName = eventLine.replace('event:', '').trim();
          const data = JSON.parse(dataLine.replace('data:', '').trim());

          if (eventName === 'thread' && data.thread) {
            setActiveThreadId(data.thread.id);
            setThreads((prev) => {
              if (prev.some((t) => t.id === data.thread.id)) return prev;
              return [data.thread, ...prev];
            });
          } else if (eventName === 'tool_calls') {
            capturedTools = data.toolCalls || [];
            setStreamTools(capturedTools);
          } else if (eventName === 'pending_action') {
            capturedPending = data.pendingAction;
            setStreamPending(capturedPending);
          } else if (eventName === 'delta') {
            assembled += data.text || '';
            setStreamText(assembled);
          } else if (eventName === 'done' && data.message) {
            setMessages((prev) => [...prev, data.message as ChatMessage]);
            setStreamText('');
            setStreamTools([]);
            setStreamPending(undefined);
          } else if (eventName === 'error') {
            throw new Error(data.error || 'Assistant error');
          }
        }
      }
    } catch (err) {
      if ((err as { name?: string }).name === 'AbortError') {
        setStreamText('');
        notify('Generation stopped.', 'info');
      } else {
        const msg = err instanceof Error ? err.message : 'Assistant request failed';
        setError(msg);
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  }

  async function resolveAction(messageId: string, decision: 'confirm' | 'cancel') {
    try {
      const res = await apiFetch<{ message: ChatMessage }>(
        `/api/v1/chat/actions/${messageId}/resolve`,
        {
          method: 'POST',
          body: JSON.stringify({ decision }),
        }
      );
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? res.message : m))
      );
      notify(
        decision === 'confirm'
          ? 'Status change confirmed and logged.'
          : 'Action cancelled.',
        decision === 'confirm' ? 'success' : 'info'
      );
      if (decision === 'confirm') onCandidateMutated?.();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Action failed', 'error');
    }
  }

  const promptChips = activeCandidate
    ? [
        `Explain ${activeCandidate.profile.name}'s score`,
        `Generate 5 interview questions for ${activeCandidate.profile.name}`,
        `Draft an invite email for ${activeCandidate.profile.name}`,
        `Shortlist ${activeCandidate.profile.name}`,
      ]
    : [
        'Top 5 candidates for this job',
        'Compare the top 2 and draft an invite for the best one',
        'Who lacks Kubernetes?',
        'Shortlist the top ranked candidate',
      ];

  const lastUserPrompt = [...messages].reverse().find((m) => m.role === 'user')?.content;

  return (
    <div
      className={
        mode === 'full'
          ? 'glass-card grid h-[calc(100vh-11rem)] min-h-[540px] grid-cols-1 overflow-hidden rounded-2xl lg:grid-cols-12'
          : 'flex h-full flex-col bg-[#120724]/95'
      }
    >
      {/* Thread Sidebar (Full Page Mode) */}
      {mode === 'full' && (
        <aside className="hidden flex-col border-r border-white/[0.08] bg-[#10061f]/60 lg:col-span-3 lg:flex">
          <div className="p-4">
            <button
              type="button"
              onClick={startNewThread}
              className="btn-coral-gold flex w-full items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs"
            >
              <Plus className="h-3.5 w-3.5" />
              New Conversation
            </button>
          </div>
          <div className="flex-1 space-y-1 overflow-y-auto px-3 pb-4">
            {threads.map((thr) => (
              <div
                key={thr.id}
                className={`group flex items-center justify-between rounded-lg px-3 py-2 text-xs transition-all ${
                  activeThreadId === thr.id
                    ? 'bg-gradient-to-r from-[#f5cf7a]/20 to-[#f5cf7a]/10 font-semibold text-[#f5cf7a] ring-1 ring-[#f5cf7a]/30'
                    : 'text-[#cdbfe0] hover:bg-white/[0.045] hover:text-[#fff8ea]'
                }`}
              >
                <button
                  type="button"
                  onClick={() => void selectThread(thr.id)}
                  className="flex-1 truncate text-left"
                >
                  {thr.title}
                </button>
                <button
                  type="button"
                  onClick={() => void deleteThread(thr.id)}
                  aria-label="Delete thread"
                  className="ml-2 text-[#cdbfe0] opacity-0 transition-opacity hover:text-[#f5cf7a] group-hover:opacity-100"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        </aside>
      )}

      {/* Main Chat Pane */}
      <div
        className={`flex h-full min-h-0 flex-col ${
          mode === 'full' ? 'lg:col-span-9' : ''
        }`}
      >
        {/* Top Context Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-3.5">
          <div>
            <h2 className="font-display text-lg font-bold text-[#f5cf7a]">
              HireWise Assistant
            </h2>
            <p className="text-[11px] text-[#cdbfe0]">
              Grounded in live pipeline data · Human review required
            </p>
          </div>

          <div className="flex items-center gap-2">
            <select
              aria-label="Assistant scope"
              value={scopeType}
              onChange={(e) => setScopeType(e.target.value as 'job' | 'candidate' | 'all')}
              className="hw-input rounded-lg px-2.5 py-1.5 text-xs"
            >
              {activeCandidate && (
                <option value="candidate">This Candidate</option>
              )}
              <option value="job">Current Job</option>
              <option value="all">All Jobs</option>
            </select>
            {mode === 'drawer' && onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label="Close assistant"
                className="rounded-lg p-1.5 text-[#cdbfe0] transition-colors hover:bg-white/[0.06] hover:text-[#fff8ea]"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-5">
          {messages.length === 0 && !streaming && (
            <div className="py-6">
              <p className="text-sm text-[#cdbfe0]">
                Ask questions about rankings, score breakdowns, missing skills, or request draft emails and shortlist confirmations.
              </p>
              <div className="mt-4 flex flex-wrap gap-2">
                {promptChips.map((chip) => (
                  <button
                    key={chip}
                    type="button"
                    onClick={() => void sendPrompt(chip)}
                    className="btn-ghost-glass rounded-lg px-3 py-2 text-left text-xs font-medium"
                  >
                    {chip}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((m) => (
            <div
              key={m.id}
              className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              {m.toolCalls && m.toolCalls.length > 0 && (
                <div className="mb-1.5 flex flex-wrap gap-2">
                  {m.toolCalls.map((tc, i) => (
                    <span
                      key={i}
                      className="inline-flex items-center gap-1 rounded-md border border-[#f5cf7a]/25 bg-[#f5cf7a]/[0.08] px-2 py-0.5 font-mono text-[11px] text-[#f5cf7a]"
                    >
                      <Wrench className="h-3 w-3" />
                      {tc.label}
                    </span>
                  ))}
                </div>
              )}

              <div
                className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-gradient-to-br from-[#f5cf7a] to-[#ff8c52] font-medium text-[#10061f] shadow-[0_8px_22px_rgba(178, 92, 255,0.28)]'
                    : 'glass-subcard border-white/[0.1] text-[#fff8ea]'
                }`}
              >
                {m.role === 'assistant' ? (
                  <div className="prose prose-sm prose-invert max-w-none">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{m.content}</ReactMarkdown>
                  </div>
                ) : (
                  m.content
                )}
              </div>

              {/* Interactive Action Confirmation Card */}
              {m.pendingAction && (
                <div className="glass-card mt-2 w-full max-w-sm rounded-xl border-[#f5cf7a]/45 p-4">
                  <div className="text-xs font-semibold text-[#f5cf7a]">
                    Confirm {m.pendingAction.action === 'shortlist' ? 'Shortlist' : 'Reject'} Action
                  </div>
                  <p className="mt-1 text-xs text-[#cdbfe0]">
                    Candidate: <strong className="text-[#fff8ea]">{m.pendingAction.candidateName}</strong>
                  </p>
                  <p className="mt-1 text-[11px] text-[#cdbfe0]/85">
                    {m.pendingAction.reason}
                  </p>
                  {m.pendingAction.status === 'pending' ? (
                    <div className="mt-3 flex items-center gap-2">
                      <button
                        type="button"
                        disabled={!canEdit}
                        onClick={() => void resolveAction(m.id, 'confirm')}
                        className="btn-coral-gold rounded-lg px-3 py-1.5 text-xs"
                      >
                        Confirm {m.pendingAction.action}
                      </button>
                      <button
                        type="button"
                        onClick={() => void resolveAction(m.id, 'cancel')}
                        className="btn-ghost-glass rounded-lg px-3 py-1.5 text-xs font-medium"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[#7ff3e1]">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      {m.pendingAction.status === 'confirmed'
                        ? 'Action confirmed'
                        : 'Action cancelled'}
                    </div>
                  )}
                </div>
              )}

              {m.role === 'assistant' && (
                <div className="mt-1.5 flex items-center gap-3 text-[11px] text-[#cdbfe0]">
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(m.content);
                      notify('Copied response to clipboard.');
                    }}
                    className="inline-flex items-center gap-1 transition-colors hover:text-[#f5cf7a]"
                  >
                    <Copy className="h-3 w-3" />
                    Copy
                  </button>
                  {lastUserPrompt && (
                    <button
                      type="button"
                      onClick={() => void sendPrompt(lastUserPrompt)}
                      className="inline-flex items-center gap-1 transition-colors hover:text-[#f5cf7a]"
                    >
                      <RotateCcw className="h-3 w-3" />
                      Regenerate
                    </button>
                  )}
                </div>
              )}
            </div>
          ))}

          {streaming && (
            <div className="flex flex-col items-start">
              {streamTools.length > 0 && (
                <div className="mb-1.5 flex flex-wrap gap-2">
                  {streamTools.map((tc, i) => (
                    <span
                      key={i}
                      className="inline-flex items-center gap-1 rounded-md border border-[#f5cf7a]/25 bg-[#f5cf7a]/[0.08] px-2 py-0.5 font-mono text-[11px] text-[#f5cf7a]"
                    >
                      <Wrench className="h-3 w-3" />
                      {tc.label}
                    </span>
                  ))}
                </div>
              )}
              <div className="glass-subcard max-w-[88%] rounded-2xl border-white/[0.1] px-4 py-3 text-sm text-[#fff8ea]">
                {streamText ? (
                  <div className="prose prose-sm prose-invert max-w-none">
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{streamText}</ReactMarkdown>
                  </div>
                ) : (
                  <span className="shimmer-skeleton inline-block rounded px-2 py-0.5 text-xs text-[#f5cf7a]">
                    Reviewing pipeline data…
                  </span>
                )}
              </div>
              {streamPending && (
                <span className="mt-1 text-[11px] text-[#f5cf7a]">
                  Preparing confirmation card…
                </span>
              )}
            </div>
          )}

          {error && (
            <div className="flex items-start gap-2 rounded-xl border border-[#f5cf7a]/45 bg-[#f5cf7a]/12 px-3 py-2 text-xs text-[#7ff3e1]">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendPrompt(prompt);
          }}
          className="border-t border-white/[0.08] p-4"
        >
          <div className="flex items-center gap-2">
            <input
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Ask about rankings, compare top 2, or draft an email…"
              className="hw-input flex-1 rounded-xl px-4 py-2.5 text-sm"
            />
            {streaming ? (
              <button
                type="button"
                onClick={() => abortRef.current?.abort()}
                aria-label="Stop generation"
                className="rounded-xl bg-rose-600 p-2.5 text-white hover:bg-rose-500"
              >
                <Square className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={!prompt.trim()}
                aria-label="Send message"
                className="btn-coral-gold rounded-xl p-2.5"
              >
                <Send className="h-4 w-4" />
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
