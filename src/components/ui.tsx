import React, { createContext, useCallback, useContext, useState } from 'react';
import { CheckCircle2, AlertTriangle, Info, X } from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import type { CandidateStatus } from '../types';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

// ---------- TOASTS ----------
interface ToastItem {
  id: string;
  title: string;
  tone: 'success' | 'error' | 'info';
}

interface ToastContextValue {
  notify: (title: string, tone?: ToastItem['tone']) => void;
}

const ToastContext = createContext<ToastContextValue>({ notify: () => {} });

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const notify = useCallback((title: string, tone: ToastItem['tone'] = 'success') => {
    const id = `t_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    setItems((prev) => [...prev.slice(-3), { id, title, tone }]);
    setTimeout(() => {
      setItems((prev) => prev.filter((item) => item.id !== id));
    }, 3600);
  }, []);

  return (
    <ToastContext.Provider value={{ notify }}>
      {children}
      <div
        className="fixed bottom-20 right-4 z-50 flex flex-col gap-2 md:bottom-6 md:right-6"
        aria-live="polite"
      >
        {items.map((item) => (
          <div
            key={item.id}
            className={cn(
              'glass-card flex items-center gap-3 rounded-xl px-4 py-3 text-sm text-[#fff8ea] shadow-[0_14px_38px_rgba(4,1,12,0.58)]',
              item.tone === 'success' && 'border-[#7ff3e1]/40',
              item.tone === 'error' && 'border-[#ff5b73]/50',
              item.tone === 'info' && 'border-[#f5cf7a]/45'
            )}
          >
            {item.tone === 'success' && (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#7ff3e1]" />
            )}
            {item.tone === 'error' && (
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#ff5b73]" />
            )}
            {item.tone === 'info' && (
              <Info className="h-4 w-4 shrink-0 text-[#f5cf7a]" />
            )}
            <span>{item.title}</span>
            <button
              onClick={() => setItems((prev) => prev.filter((i) => i.id !== item.id))}
              aria-label="Dismiss notification"
              className="ml-1 text-[#cdbfe0] transition-colors hover:text-[#fff8ea]"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}

// ---------- CONFIRM DIALOG ----------
export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = 'Confirm',
  destructive = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  destructive?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#10061f]/80 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-title"
    >
      <div className="glass-card w-full max-w-md rounded-2xl border border-[#f5cf7a]/25 p-6 shadow-[0_24px_64px_rgba(3,0,12,0.72)]">
        <h3 id="confirm-title" className="font-display text-xl font-bold text-[#f5cf7a]">
          {title}
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-[#cdbfe0]">
          {description}
        </p>
        <div className="mt-6 flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="btn-ghost-glass rounded-lg px-4 py-2 text-sm font-medium whitespace-nowrap shrink-0"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={cn(
              'rounded-lg px-4 py-2 text-sm transition-all whitespace-nowrap shrink-0',
              destructive
                ? 'bg-rose-600 font-semibold text-white shadow-[0_8px_20px_rgba(225,29,72,0.35)] hover:bg-rose-500'
                : 'btn-gold-shimmer'
            )}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

// ---------- SCORE RING ----------
export function ScoreRing({ score, size = 44 }: { score: number; size?: number }) {
  const stroke = 3.5;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(100, score));
  const dashOffset = circ - (pct / 100) * circ;
  const color =
    pct >= 82
      ? '#f5cf7a'
      : pct >= 68
        ? '#7ff3e1'
        : pct >= 52
          ? '#b25cff'
          : '#ff5b73';
  const glow =
    pct >= 82
      ? 'drop-shadow(0 0 6px rgba(245, 207, 122, 0.50))'
      : pct >= 68
        ? 'drop-shadow(0 0 6px rgba(127, 243, 225, 0.48))'
        : pct >= 52
          ? 'drop-shadow(0 0 6px rgba(178, 92, 255, 0.42))'
          : 'none';

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      aria-label={`Score ${pct.toFixed(1)} out of 100`}
    >
      <svg width={size} height={size} className="-rotate-90" style={{ filter: glow }}>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="rgba(205, 191, 224, 0.16)"
          strokeWidth={stroke}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={circ}
          strokeDashoffset={dashOffset}
          className="transition-[stroke-dashoffset] duration-500 ease-out"
        />
      </svg>
      <span className="absolute font-mono text-[11px] font-medium tabular-nums text-[#fff8ea]">
        {Math.round(pct)}
      </span>
    </div>
  );
}

// ---------- CLEAN UNBOXED STATUS LABEL ----------
export function StatusLabel({ status }: { status: CandidateStatus }) {
  const styles: Record<CandidateStatus, { label: string; color: string }> = {
    new: { label: 'New', color: 'text-[#cdbfe0]' },
    screening: { label: 'Screening', color: 'text-[#b25cff]' },
    shortlisted: { label: 'Shortlisted', color: 'text-[#7ff3e1]' },
    interview: { label: 'Interview', color: 'text-[#f5cf7a]' },
    rejected: { label: 'Rejected', color: 'text-[#ff7b90]' },
  };
  const cfg = styles[status] ?? styles.new;
  return (
    <span className={cn('text-xs font-semibold tracking-wide whitespace-nowrap', cfg.color)}>
      {cfg.label}
    </span>
  );
}

// ---------- EMPTY STATE ----------
export function EmptyState({
  title,
  description,
  ctaLabel,
  onAction,
}: {
  title: string;
  description: string;
  ctaLabel?: string;
  onAction?: () => void;
}) {
  return (
    <div className="glass-card flex flex-col items-center justify-center rounded-2xl p-10 text-center">
      <div className="relative mb-5 w-full max-w-xs overflow-hidden rounded-xl border border-[#f5cf7a]/22">
        <img
          src="/src/assets/images/hirewise_empty_desk_1797679043350.jpg"
          alt="Minimalist recruitment desk still life"
          referrerPolicy="no-referrer"
          className="h-32 w-full object-cover opacity-70"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#10061f]/85 via-transparent to-[#b25cff]/14" />
      </div>
      <h3 className="font-display text-xl font-bold text-[#f5cf7a]">
        {title}
      </h3>
      <p className="mt-2 max-w-sm text-sm text-[#cdbfe0]">
        {description}
      </p>
      {ctaLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="btn-gold-shimmer mt-5 rounded-lg px-5 py-2.5 text-sm"
        >
          {ctaLabel}
        </button>
      )}
    </div>
  );
}

// ---------- LOADING SKELETON ----------
export function LoadingSkeleton({ rows = 4 }: { rows?: number }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="shimmer-skeleton h-14 w-full rounded-xl"
        />
      ))}
    </div>
  );
}

// ---------- ERROR STATE ----------
export function ErrorState({
  message,
  onRetry,
}: {
  message: string;
  onRetry: () => void;
}) {
  return (
    <div className="glass-card rounded-2xl border-[#ff5b73]/40 bg-[#ff5b73]/[0.07] p-8 text-center">
      <AlertTriangle className="mx-auto h-6 w-6 text-[#ff7b90]" />
      <p className="mt-3 text-sm font-medium text-[#fff8ea]">
        {message}
      </p>
      <button
        type="button"
        onClick={onRetry}
        className="btn-gold-shimmer mt-4 rounded-lg px-4 py-2 text-sm"
      >
        Retry
      </button>
    </div>
  );
}
