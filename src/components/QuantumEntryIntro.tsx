import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';

export const QUANTUM_INTRO_KEY = 'quantum_hire_intro_seen_v1';

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export function readQuantumIntroSeen(): boolean {
  try {
    if (typeof window === 'undefined') return false;
    return window.sessionStorage.getItem(QUANTUM_INTRO_KEY) === '1';
  } catch {
    return false;
  }
}

export function writeQuantumIntroSeen(val = true): void {
  try {
    if (typeof window === 'undefined') return;
    if (val) {
      window.sessionStorage.setItem(QUANTUM_INTRO_KEY, '1');
    } else {
      window.sessionStorage.removeItem(QUANTUM_INTRO_KEY);
    }
  } catch {
    // Never block login if sessionStorage is unavailable
  }
}

/**
 * Reusable 3D Atom Logo with gold, aqua, and violet tilted orbit rings and glowing travelling dots.
 */
export function QuantumAtomLogo({ size = 148 }: { size?: number }) {
  return (
    <div
      className="relative flex items-center justify-center"
      style={{
        width: size,
        height: size,
        perspective: '720px',
        transformStyle: 'preserve-3d',
      }}
      aria-hidden="true"
    >
      {/* Orbit 1 — Champagne Gold */}
      <div
        className="q-orbit-ring-a absolute rounded-full border-[1.75px]"
        style={{
          width: size * 0.96,
          height: size * 0.96,
          borderColor: 'rgba(245, 207, 122, 0.85)',
          boxShadow: '0 0 18px rgba(245, 207, 122, 0.32)',
          transformStyle: 'preserve-3d',
        }}
      >
        <span
          className="absolute left-1/2 top-0 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            background: '#fff8ea',
            boxShadow: '0 0 12px 3px #f5cf7a, 0 0 24px 6px rgba(245, 207, 122, 0.55)',
          }}
        />
      </div>

      {/* Orbit 2 — Aqua */}
      <div
        className="q-orbit-ring-b absolute rounded-full border-[1.75px]"
        style={{
          width: size * 0.90,
          height: size * 0.90,
          borderColor: 'rgba(127, 243, 225, 0.82)',
          boxShadow: '0 0 18px rgba(127, 243, 225, 0.28)',
          transformStyle: 'preserve-3d',
        }}
      >
        <span
          className="absolute bottom-0 left-1/2 h-3 w-3 -translate-x-1/2 translate-y-1/2 rounded-full"
          style={{
            background: '#e8fffa',
            boxShadow: '0 0 12px 3px #7ff3e1, 0 0 24px 6px rgba(127, 243, 225, 0.55)',
          }}
        />
      </div>

      {/* Orbit 3 — Violet */}
      <div
        className="q-orbit-ring-c absolute rounded-full border-[1.75px]"
        style={{
          width: size * 0.84,
          height: size * 0.84,
          borderColor: 'rgba(178, 92, 255, 0.82)',
          boxShadow: '0 0 18px rgba(178, 92, 255, 0.30)',
          transformStyle: 'preserve-3d',
        }}
      >
        <span
          className="absolute right-0 top-1/2 h-2.5 w-2.5 translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{
            background: '#f6edff',
            boxShadow: '0 0 12px 3px #b25cff, 0 0 24px 6px rgba(178, 92, 255, 0.55)',
          }}
        />
      </div>

      {/* Glowing core nucleus */}
      <div
        className="relative flex items-center justify-center rounded-full"
        style={{
          width: size * 0.22,
          height: size * 0.22,
          background:
            'radial-gradient(circle at 32% 28%, #fff8ea 0%, #f5cf7a 36%, #b25cff 80%, #4a146b 100%)',
          boxShadow:
            '0 0 24px rgba(245, 207, 122, 0.65), 0 0 46px rgba(178, 92, 255, 0.45)',
        }}
      />
    </div>
  );
}

/** Error boundary so entry animation failure can NEVER block login. */
class IntroErrorBoundary extends React.Component<
  { onError: () => void; children: React.ReactNode },
  { hasError: boolean }
> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    if (this.state.hasError) return null;
    return this.props.children;
  }
}

function QuantumEntryIntroInner({
  onFinish,
  forceShow = false,
}: {
  onFinish: () => void;
  forceShow?: boolean;
}) {
  const reducedMotion = useMemo(() => prefersReducedMotion(), []);
  const alreadySeen = useMemo(() => !forceShow && readQuantumIntroSeen(), [forceShow]);
  const shouldSkip = reducedMotion || alreadySeen;
  const [exiting, setExiting] = useState(false);

  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;
  const finishedRef = useRef(false);
  const exitingRef = useRef(false);
  const timerRef = useRef<number | null>(null);
  const exitTimerRef = useRef<number | null>(null);

  const complete = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    writeQuantumIntroSeen(true);
    onFinishRef.current();
  }, []);

  const triggerExit = useCallback(() => {
    if (exitingRef.current || finishedRef.current) return;
    exitingRef.current = true;
    setExiting(true);
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    exitTimerRef.current = window.setTimeout(complete, 520);
  }, [complete]);

  useEffect(() => {
    if (shouldSkip) {
      complete();
      return;
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    // ~3.0s play + ~0.5s zoom-and-fade exit ≈ 3.5s total
    timerRef.current = window.setTimeout(triggerExit, 2950);

    const onKeyDown = () => {
      triggerExit();
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', onKeyDown);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      if (exitTimerRef.current !== null) window.clearTimeout(exitTimerRef.current);
    };
  }, [shouldSkip, complete, triggerExit]);

  if (shouldSkip) return null;

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="Quantum Hire introduction"
      onClick={triggerExit}
      initial={{ opacity: 1, scale: 1 }}
      animate={exiting ? { opacity: 0, scale: 1.16 } : { opacity: 1, scale: 1 }}
      transition={{ duration: 0.52, ease: [0.16, 1, 0.3, 1] }}
      className="ambient-bg fixed inset-0 z-50 flex cursor-pointer flex-col items-center justify-center overflow-hidden px-6 text-center select-none"
    >
      {/* Background atmospheric halos */}
      <div
        className="pointer-events-none absolute left-1/2 top-1/2 h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full opacity-35 blur-[130px]"
        style={{
          background:
            'radial-gradient(circle, rgba(178,92,255,0.45) 0%, rgba(11,74,87,0.35) 55%, transparent 100%)',
        }}
        aria-hidden="true"
      />

      <motion.div
        initial={{ scale: 0.35, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        transition={{ duration: 0.85, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10"
      >
        <QuantumAtomLogo size={160} />
      </motion.div>

      <motion.h1
        initial={{ opacity: 0, letterSpacing: '0.38em', filter: 'blur(12px)', y: 12 }}
        animate={{ opacity: 1, letterSpacing: '0.14em', filter: 'blur(0px)', y: 0 }}
        transition={{ delay: 0.65, duration: 1.15, ease: [0.16, 1, 0.3, 1] }}
        className="gold-shimmer-text relative z-10 mt-8 font-display font-bold leading-tight whitespace-nowrap"
        style={{ fontSize: 'clamp(2.25rem, 6vw, 4.25rem)' }}
      >
        Quantum Hire
      </motion.h1>

      <motion.div
        initial={{ scaleX: 0, opacity: 0 }}
        animate={{ scaleX: 1, opacity: 1 }}
        transition={{ delay: 1.25, duration: 0.55, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 mt-4 h-px w-36 origin-center"
        style={{
          background:
            'linear-gradient(90deg, transparent, #f5cf7a 30%, #7ff3e1 70%, transparent)',
        }}
        aria-hidden="true"
      />

      <motion.p
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 1.45, duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
        className="relative z-10 mt-4 text-sm font-medium tracking-[0.26em] text-[#cdbfe0]"
      >
        Evidence-based hiring
      </motion.p>

      <motion.p
        initial={{ opacity: 0 }}
        animate={{ opacity: 0.72 }}
        transition={{ delay: 0.8, duration: 0.6 }}
        className="fixed bottom-6 left-1/2 -translate-x-1/2 text-xs tracking-wide text-[#cdbfe0]/80"
      >
        Click or press any key to skip
      </motion.p>
    </motion.div>
  );
}

export function QuantumEntryIntro(props: { onFinish: () => void; forceShow?: boolean }) {
  return (
    <IntroErrorBoundary onError={props.onFinish}>
      <QuantumEntryIntroInner {...props} />
    </IntroErrorBoundary>
  );
}

/**
 * 1-second post-sign-in orbit transition into the dashboard.
 */
export function QuantumTransitionLoader({ onComplete }: { onComplete: () => void }) {
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    const reduced = prefersReducedMotion();
    const id = window.setTimeout(() => onCompleteRef.current(), reduced ? 50 : 1000);
    return () => window.clearTimeout(id);
  }, []);

  return (
    <motion.div
      role="status"
      aria-live="polite"
      aria-label="Entering Quantum Hire dashboard"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0, scale: 1.06 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      className="ambient-bg fixed inset-0 z-50 flex flex-col items-center justify-center"
    >
      <QuantumAtomLogo size={112} />
      <p className="gold-shimmer-text mt-6 font-display text-xl font-bold tracking-[0.14em]">
        Quantum Hire
      </p>
      <p className="mt-1.5 text-xs tracking-[0.2em] text-[#cdbfe0]">
        Entering workspace…
      </p>
    </motion.div>
  );
}
