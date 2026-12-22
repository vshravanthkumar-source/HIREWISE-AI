import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { readIntroSeen, writeIntroSeen } from '../hooks/useIntroSeen';

/**
 * Single source of truth for all IntroSplash animation timings.
 * Sequence values are in seconds; lifecycle timeouts are in milliseconds.
 */
export const TIMELINE = {
  // Resume stack fly-in (seconds)
  card1Start: 0.3,
  card1Duration: 0.8,
  card2Start: 0.5,
  card2Duration: 0.8,
  card3Start: 0.7,
  card3Duration: 0.8,

  // Gold scan beam sweep (seconds)
  scanStart: 1.6,
  scanDuration: 1.1,

  // Skill chips spring pop-in (seconds)
  chipDelays: [1.9, 2.1, 2.3, 2.5] as const,

  // Circular score ring draw & count-up (seconds)
  scoreStart: 2.8,
  scoreDuration: 1.0,
  targetScore: 92,

  // Winner highlight & non-winner dim (seconds)
  winnerStart: 3.6,
  winnerDuration: 0.8,
  badgeStart: 4.0,

  // Stage exit before brand reveal (seconds)
  stageExitStart: 4.7,
  stageExitDuration: 0.7,

  // Brand logo, rule, tagline, CTA (seconds)
  logoStart: 5.1,
  logoDuration: 1.1,
  ruleStart: 5.6,
  ruleDuration: 0.5,
  taglineStart: 5.9,
  taglineDuration: 0.45,
  enterButtonStart: 6.4,
  enterButtonDuration: 0.45,

  // Overlay lifecycle (milliseconds)
  fontTimeoutMs: 1500,
  autoExitMs: 10500,
  exitFadeMs: 800,
} as const;

const EASE_ROYAL = [0.2, 0.8, 0.2, 1] as const;

const RING_SIZE = 96;
const RING_STROKE = 5;
const RING_RADIUS = (RING_SIZE - RING_STROKE) / 2;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

const SKILL_CHIPS = [
  {
    label: 'React',
    className: 'bg-royal-blue text-white shadow-[0_8px_20px_rgba(47,75,219,0.45)]',
    style: { top: '16px', left: '-14px' },
  },
  {
    label: 'Python',
    className: 'bg-royal-blue text-white shadow-[0_8px_20px_rgba(47,75,219,0.45)]',
    style: { top: '58px', right: '-18px' },
  },
  {
    label: 'SQL',
    className: 'bg-royal-blue text-white shadow-[0_8px_20px_rgba(47,75,219,0.45)]',
    style: { bottom: '86px', left: '-18px' },
  },
  {
    label: '5+ yrs',
    className: 'bg-gold text-navy shadow-[0_8px_20px_rgba(201,162,75,0.4)]',
    style: { top: '132px', right: '-14px' },
  },
] as const;

export interface IntroSplashProps {
  onFinish: () => void;
  durationMs?: number;
  forceShow?: boolean;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function ResumeCardSkeleton({
  accentBar = false,
  lines = [0.9, 0.72, 0.84, 0.58, 0.76],
}: {
  accentBar?: boolean;
  lines?: number[];
}) {
  return (
    <div className="flex h-full w-full flex-col justify-between p-4">
      <div>
        <div className="flex items-center gap-2.5">
          <div
            className="h-9 w-9 shrink-0 rounded-full"
            style={{
              background: accentBar
                ? 'linear-gradient(135deg, #0B1630 0%, #2F4BDB 100%)'
                : '#D4D9E6',
            }}
          />
          <div className="flex-1 space-y-1.5">
            <div className="h-2.5 w-3/4 rounded-full bg-navy/85" />
            <div className="h-2 w-1/2 rounded-full bg-navy/25" />
          </div>
        </div>
        <div className="mt-5 space-y-2.5">
          {lines.map((ratio, idx) => (
            <div
              key={idx}
              className="h-2 rounded-full bg-slate-300/90"
              style={{ width: `${Math.round(ratio * 100)}%` }}
            />
          ))}
        </div>
      </div>

      <div className="flex items-center gap-1.5 pt-2">
        <div className="h-3.5 w-10 rounded-full bg-royal-blue/15" />
        <div className="h-3.5 w-12 rounded-full bg-navy/10" />
        <div className="h-3.5 w-8 rounded-full bg-gold/25" />
      </div>
    </div>
  );
}

export function IntroSplash({
  onFinish,
  durationMs = TIMELINE.autoExitMs,
  forceShow = false,
}: IntroSplashProps) {
  const reducedMotion = useMemo(() => prefersReducedMotion(), []);
  const alreadySeen = useMemo(() => !forceShow && readIntroSeen(), [forceShow]);
  const shouldSkip = reducedMotion || alreadySeen;
  const [fontsReady, setFontsReady] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [displayScore, setDisplayScore] = useState(0);
  const [stageDimmed, setStageDimmed] = useState(false);

  const onFinishRef = useRef(onFinish);
  onFinishRef.current = onFinish;

  const exitingRef = useRef(false);
  const finishedRef = useRef(false);
  const exitTimerRef = useRef<number | null>(null);
  const autoExitTimerRef = useRef<number | null>(null);
  const winnerTimerRef = useRef<number | null>(null);
  const scoreStartTimerRef = useRef<number | null>(null);
  const scoreRafRef = useRef<number | null>(null);

  const clearAllTimers = useCallback(() => {
    if (exitTimerRef.current !== null) {
      window.clearTimeout(exitTimerRef.current);
      exitTimerRef.current = null;
    }
    if (autoExitTimerRef.current !== null) {
      window.clearTimeout(autoExitTimerRef.current);
      autoExitTimerRef.current = null;
    }
    if (winnerTimerRef.current !== null) {
      window.clearTimeout(winnerTimerRef.current);
      winnerTimerRef.current = null;
    }
    if (scoreStartTimerRef.current !== null) {
      window.clearTimeout(scoreStartTimerRef.current);
      scoreStartTimerRef.current = null;
    }
    if (scoreRafRef.current !== null) {
      window.cancelAnimationFrame(scoreRafRef.current);
      scoreRafRef.current = null;
    }
  }, []);

  const triggerExit = useCallback(() => {
    if (exitingRef.current || finishedRef.current) return;
    exitingRef.current = true;
    setExiting(true);
    if (autoExitTimerRef.current !== null) {
      window.clearTimeout(autoExitTimerRef.current);
      autoExitTimerRef.current = null;
    }
    exitTimerRef.current = window.setTimeout(() => {
      if (finishedRef.current) return;
      finishedRef.current = true;
      writeIntroSeen(true);
      onFinishRef.current();
    }, TIMELINE.exitFadeMs);
  }, []);

  // Skip immediately when prefers-reduced-motion: reduce is active or already seen in session
  useEffect(() => {
    if (shouldSkip) {
      if (!finishedRef.current) {
        finishedRef.current = true;
        writeIntroSeen(true);
        onFinishRef.current();
      }
    }
  }, [shouldSkip]);

  // Lock body scroll while overlay is mounted
  useEffect(() => {
    if (shouldSkip) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, [shouldSkip]);

  // Wait for document.fonts.ready with a 1.5s fallback timeout before starting
  useEffect(() => {
    if (shouldSkip) return;
    if (typeof document === 'undefined' || !document.fonts?.ready) {
      setFontsReady(true);
      return;
    }

    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      setFontsReady(true);
    };

    const timeoutId = window.setTimeout(done, TIMELINE.fontTimeoutMs);
    document.fonts.ready.then(done).catch(done);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [shouldSkip]);

  // Keyboard navigation: Escape or Enter skips/exits
  useEffect(() => {
    if (shouldSkip) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' || event.key === 'Enter') {
        event.preventDefault();
        triggerExit();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [shouldSkip, triggerExit]);

  // Sequence timers: winner state, score count-up RAF, and auto-exit
  useEffect(() => {
    if (shouldSkip || !fontsReady) return;

    winnerTimerRef.current = window.setTimeout(() => {
      setStageDimmed(true);
    }, TIMELINE.winnerStart * 1000);

    scoreStartTimerRef.current = window.setTimeout(() => {
      const startTime = performance.now();
      const durationMsCount = TIMELINE.scoreDuration * 1000;

      const tick = (now: number) => {
        const elapsed = now - startTime;
        const progress = Math.min(1, Math.max(0, elapsed / durationMsCount));
        // Ease-out cubic
        const eased = 1 - Math.pow(1 - progress, 3);
        setDisplayScore(Math.round(eased * TIMELINE.targetScore));
        if (progress < 1) {
          scoreRafRef.current = window.requestAnimationFrame(tick);
        } else {
          scoreRafRef.current = null;
        }
      };

      scoreRafRef.current = window.requestAnimationFrame(tick);
    }, TIMELINE.scoreStart * 1000);

    autoExitTimerRef.current = window.setTimeout(() => {
      triggerExit();
    }, durationMs);

    return () => {
      clearAllTimers();
    };
  }, [shouldSkip, fontsReady, durationMs, triggerExit, clearAllTimers, forceShow]);

  // Cleanup any exit timeout on unmount
  useEffect(() => {
    return () => {
      clearAllTimers();
    };
  }, [clearAllTimers]);

  if (shouldSkip) {
    return null;
  }

  return (
    <motion.div
      role="dialog"
      aria-modal="true"
      aria-label="HireWise AI introduction"
      data-force-show={forceShow ? 'true' : 'false'}
      initial={{ opacity: 1 }}
      animate={{ opacity: exiting ? 0 : 1 }}
      transition={{ duration: TIMELINE.exitFadeMs / 1000, ease: EASE_ROYAL }}
      className="fixed inset-0 z-50 flex flex-col items-center justify-center overflow-hidden font-inter text-ivory select-none"
      style={{
        background: 'radial-gradient(circle at 50% 40%, #13234D 0%, #0B1630 65%)',
        paddingTop: 'max(1rem, env(safe-area-inset-top))',
        paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(1rem, env(safe-area-inset-left))',
        paddingRight: 'max(1rem, env(safe-area-inset-right))',
      }}
    >
      {/* Top-right Skip pill available from frame 0 */}
      <button
        type="button"
        onClick={triggerExit}
        style={{ top: 'max(1rem, env(safe-area-inset-top))', right: 'max(1rem, env(safe-area-inset-right))' }}
        className="fixed z-20 rounded-full border border-muted/40 bg-navy/60 px-4 py-1.5 text-xs font-medium tracking-wide text-ivory backdrop-blur-sm transition-colors hover:border-gold hover:text-gold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
      >
        Skip
      </button>

      {/* Main animated stage wrapper (responsive scale down on 320px–375px phones) */}
      {fontsReady && (
        <div className="relative flex w-full max-w-xl flex-col items-center justify-center">
          {/* Resume Stack Stage (280x340px baseline) */}
          <motion.div
            initial={{ opacity: 1, scale: 1 }}
            animate={{ opacity: 0, scale: 0.9 }}
            transition={{
              delay: TIMELINE.stageExitStart,
              duration: TIMELINE.stageExitDuration,
              ease: EASE_ROYAL,
            }}
            className="pointer-events-none relative flex items-center justify-center"
            style={{ width: 280, height: 340 }}
          >
            <div className="relative h-full w-full origin-center scale-[0.78] min-[360px]:scale-[0.88] sm:scale-100">
              {/* Card 1 (left) */}
              <motion.div
                initial={{ x: -210, y: 12, rotate: -26, opacity: 0 }}
                animate={{
                  x: -46,
                  y: 12,
                  rotate: -9,
                  opacity: stageDimmed ? 0.2 : 1,
                }}
                transition={{
                  x: { delay: TIMELINE.card1Start, duration: TIMELINE.card1Duration, ease: EASE_ROYAL },
                  rotate: { delay: TIMELINE.card1Start, duration: TIMELINE.card1Duration, ease: EASE_ROYAL },
                  opacity: stageDimmed
                    ? { duration: TIMELINE.winnerDuration * 0.7, ease: EASE_ROYAL }
                    : { delay: TIMELINE.card1Start, duration: TIMELINE.card1Duration * 0.85, ease: EASE_ROYAL },
                }}
                className="absolute left-1/2 top-1/2 -ml-[95px] -mt-[125px] h-[250px] w-[190px] overflow-hidden rounded-[14px] bg-ivory shadow-[0_20px_45px_rgba(0,0,0,0.42)]"
              >
                <ResumeCardSkeleton lines={[0.85, 0.65, 0.78, 0.52, 0.7]} />
              </motion.div>

              {/* Card 2 (right) */}
              <motion.div
                initial={{ x: 210, y: 12, rotate: 26, opacity: 0 }}
                animate={{
                  x: 46,
                  y: 12,
                  rotate: 9,
                  opacity: stageDimmed ? 0.2 : 1,
                }}
                transition={{
                  x: { delay: TIMELINE.card2Start, duration: TIMELINE.card2Duration, ease: EASE_ROYAL },
                  rotate: { delay: TIMELINE.card2Start, duration: TIMELINE.card2Duration, ease: EASE_ROYAL },
                  opacity: stageDimmed
                    ? { duration: TIMELINE.winnerDuration * 0.7, ease: EASE_ROYAL }
                    : { delay: TIMELINE.card2Start, duration: TIMELINE.card2Duration * 0.85, ease: EASE_ROYAL },
                }}
                className="absolute left-1/2 top-1/2 -ml-[95px] -mt-[125px] h-[250px] w-[190px] overflow-hidden rounded-[14px] bg-ivory shadow-[0_20px_45px_rgba(0,0,0,0.42)]"
              >
                <ResumeCardSkeleton lines={[0.76, 0.88, 0.64, 0.72, 0.55]} />
              </motion.div>

              {/* Card 3 (center top / winner) */}
              <motion.div
                initial={{ y: 160, scale: 0.8, opacity: 0 }}
                animate={{
                  y: stageDimmed ? -8 : 0,
                  scale: stageDimmed ? 1.08 : 1,
                  opacity: 1,
                  boxShadow: stageDimmed
                    ? '0 0 0 2px #C9A24B, 0 22px 55px rgba(201, 162, 75, 0.36)'
                    : '0 24px 55px rgba(0, 0, 0, 0.5)',
                }}
                transition={{
                  y: stageDimmed
                    ? { duration: TIMELINE.winnerDuration, ease: EASE_ROYAL }
                    : { delay: TIMELINE.card3Start, duration: TIMELINE.card3Duration, ease: EASE_ROYAL },
                  scale: stageDimmed
                    ? { duration: TIMELINE.winnerDuration, ease: EASE_ROYAL }
                    : { delay: TIMELINE.card3Start, duration: TIMELINE.card3Duration, ease: EASE_ROYAL },
                  opacity: { delay: TIMELINE.card3Start, duration: TIMELINE.card3Duration * 0.85, ease: EASE_ROYAL },
                  boxShadow: { duration: TIMELINE.winnerDuration, ease: EASE_ROYAL },
                }}
                className="absolute left-1/2 top-1/2 z-10 -ml-[95px] -mt-[125px] h-[250px] w-[190px] overflow-hidden rounded-[14px] bg-ivory"
              >
                <ResumeCardSkeleton accentBar lines={[0.92, 0.74, 0.88, 0.66, 0.8]} />
              </motion.div>

              {/* Gold #1 MATCH badge above Card 3 */}
              <motion.div
                initial={{ opacity: 0, scale: 0.6, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                transition={{
                  delay: TIMELINE.badgeStart,
                  type: 'spring',
                  stiffness: 380,
                  damping: 22,
                }}
                className="absolute left-1/2 top-1 z-20 -translate-x-1/2 whitespace-nowrap rounded-full bg-gold px-3.5 py-1 text-[11px] font-bold tracking-[0.14em] text-navy shadow-[0_8px_24px_rgba(201,162,75,0.45)]"
              >
                #1 MATCH
              </motion.div>

              {/* Gold scan beam sweeping top to bottom across the card stack */}
              <motion.div
                initial={{ y: 36, opacity: 0 }}
                animate={{
                  y: [36, 298],
                  opacity: [0, 1, 1, 0],
                }}
                transition={{
                  delay: TIMELINE.scanStart,
                  duration: TIMELINE.scanDuration,
                  ease: 'easeInOut',
                  opacity: {
                    delay: TIMELINE.scanStart,
                    duration: TIMELINE.scanDuration,
                    times: [0, 0.12, 0.88, 1],
                  },
                }}
                className="absolute inset-x-0 top-0 z-20 h-[3px]"
                style={{
                  background:
                    'linear-gradient(90deg, transparent 0%, rgba(201,162,75,0.95) 50%, transparent 100%)',
                  boxShadow: '0 0 18px 4px rgba(201,162,75,0.55)',
                }}
              />

              {/* Skill chips */}
              {SKILL_CHIPS.map((chip, index) => (
                <motion.div
                  key={chip.label}
                  initial={{ scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{
                    delay: TIMELINE.chipDelays[index],
                    type: 'spring',
                    stiffness: 420,
                    damping: 20,
                  }}
                  style={chip.style}
                  className={`absolute z-20 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold tracking-wide ${chip.className}`}
                >
                  {chip.label}
                </motion.div>
              ))}

              {/* Circular score ring (bottom-right of stack) */}
              <motion.div
                initial={{ scale: 0.75, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{
                  delay: TIMELINE.scoreStart,
                  duration: 0.35,
                  ease: EASE_ROYAL,
                }}
                className="absolute bottom-2 right-0 z-20 flex h-[96px] w-[96px] items-center justify-center rounded-full bg-navy/85 shadow-[0_14px_34px_rgba(0,0,0,0.45)] backdrop-blur-sm"
              >
                <svg
                  width={RING_SIZE}
                  height={RING_SIZE}
                  viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
                  className="-rotate-90"
                  aria-hidden="true"
                >
                  <circle
                    cx={RING_SIZE / 2}
                    cy={RING_SIZE / 2}
                    r={RING_RADIUS}
                    fill="none"
                    stroke="rgba(154,166,199,0.2)"
                    strokeWidth={RING_STROKE}
                  />
                  <motion.circle
                    cx={RING_SIZE / 2}
                    cy={RING_SIZE / 2}
                    r={RING_RADIUS}
                    fill="none"
                    stroke="#C9A24B"
                    strokeWidth={RING_STROKE}
                    strokeLinecap="round"
                    strokeDasharray={RING_CIRCUMFERENCE}
                    initial={{ strokeDashoffset: RING_CIRCUMFERENCE }}
                    animate={{
                      strokeDashoffset:
                        RING_CIRCUMFERENCE * (1 - TIMELINE.targetScore / 100),
                    }}
                    transition={{
                      delay: TIMELINE.scoreStart,
                      duration: TIMELINE.scoreDuration,
                      ease: [0.33, 1, 0.68, 1],
                    }}
                  />
                </svg>
                <span className="absolute font-playfair text-3xl font-bold leading-none text-gold tabular-nums">
                  {displayScore}
                </span>
              </motion.div>
            </div>
          </motion.div>

          {/* Brand Reveal Overlay centered inside stage */}
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-4 text-center">
            <motion.h1
              initial={{ opacity: 0, letterSpacing: '0.3em', filter: 'blur(8px)' }}
              animate={{ opacity: 1, letterSpacing: '0.04em', filter: 'blur(0px)' }}
              transition={{
                delay: TIMELINE.logoStart,
                duration: TIMELINE.logoDuration,
                ease: EASE_ROYAL,
              }}
              className="font-playfair font-bold leading-tight text-ivory whitespace-nowrap"
              style={{ fontSize: 'clamp(38px, 11vw, 64px)' }}
            >
              HireWise <span className="text-gold">AI</span>
            </motion.h1>

            <motion.div
              initial={{ scaleX: 0, opacity: 0 }}
              animate={{ scaleX: 1, opacity: 1 }}
              transition={{
                delay: TIMELINE.ruleStart,
                duration: TIMELINE.ruleDuration,
                ease: EASE_ROYAL,
              }}
              className="mt-4 h-[2px] w-[120px] origin-center bg-gold"
              aria-hidden="true"
            />

            <motion.p
              aria-live="polite"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                delay: TIMELINE.taglineStart,
                duration: TIMELINE.taglineDuration,
                ease: EASE_ROYAL,
              }}
              className="mt-4 text-[12px] font-medium uppercase tracking-[0.22em] text-muted"
            >
              Hire smarter. Decide human.
            </motion.p>

            <motion.div
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                delay: TIMELINE.enterButtonStart,
                duration: TIMELINE.enterButtonDuration,
                ease: EASE_ROYAL,
              }}
              className="pointer-events-auto mt-8"
            >
              <button
                type="button"
                onClick={triggerExit}
                className="rounded-full bg-gold px-8 py-2.5 text-sm font-semibold tracking-wide text-navy shadow-[0_12px_28px_rgba(201,162,75,0.32)] transition-transform hover:scale-[1.03] hover:bg-gold-400 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
              >
                Enter
              </button>
            </motion.div>
          </div>
        </div>
      )}
    </motion.div>
  );
}
