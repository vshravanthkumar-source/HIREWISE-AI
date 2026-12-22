import React from 'react';
import { ArrowRight, RotateCcw } from 'lucide-react';
import { QuantumOrbitCanvas } from './QuantumOrbitCanvas';

export interface LandingHeroProps {
  getStartedRef: React.RefObject<HTMLButtonElement | null>;
  onGetStarted: () => void;
  onReplayIntro: () => void;
}

export function LandingHero({
  getStartedRef,
  onGetStarted,
  onReplayIntro,
}: LandingHeroProps) {
  return (
    <div
      className="ambient-bg relative flex min-h-screen flex-col justify-between overflow-hidden px-6 py-8 text-[#fff8ea] sm:px-12"
      style={{
        paddingTop: 'max(2rem, env(safe-area-inset-top))',
        paddingBottom: 'max(2rem, env(safe-area-inset-bottom))',
      }}
    >
      <QuantumOrbitCanvas className="opacity-70" />

      {/* Minimal Single-Zone Brand Wordmark */}
      <header className="relative z-10 mx-auto flex w-full max-w-6xl items-center justify-between gap-8">
        <div className="flex items-center gap-2 whitespace-nowrap shrink-0">
          <span className="font-display text-2xl font-bold tracking-tight text-[#fff8ea]">
            Quantum <span className="text-[#f5cf7a]">Hire</span>
          </span>
        </div>
      </header>

      {/* Main Focal Hero */}
      <main className="relative z-10 mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center py-16 text-center">
        <div className="hw-divider mb-7 w-24" aria-hidden="true" />
        <h1
          className="gold-shimmer-text font-display font-bold leading-[1.06] tracking-tight"
          style={{ fontSize: 'clamp(2.5rem, 6vw, 4.5rem)', textWrap: 'balance' }}
        >
          Evidence-based hiring, elevated.
        </h1>
        <p className="mt-6 max-w-xl text-base leading-relaxed text-[#cdbfe0] sm:text-lg">
          AI-assisted resume screening with explainable rankings. You always make the final call.
        </p>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
          <button
            ref={getStartedRef}
            type="button"
            onClick={onGetStarted}
            className="btn-gold-shimmer inline-flex items-center gap-2 rounded-full px-7 py-3 text-sm whitespace-nowrap shrink-0"
          >
            <span>Get started</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={onReplayIntro}
            className="btn-ghost-glass inline-flex items-center gap-2 rounded-full px-6 py-3 text-sm font-medium whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-4 w-4" aria-hidden="true" />
            <span>Replay intro</span>
          </button>
        </div>
      </main>

      {/* Quiet Footer */}
      <footer className="relative z-10 mx-auto w-full max-w-6xl text-center text-xs tracking-wide text-[#cdbfe0]/80">
        Decision support for human recruiters · Protected attributes excluded by design
      </footer>
    </div>
  );
}
