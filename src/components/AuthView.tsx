import React, { useState } from 'react';
import {
  Eye,
  EyeOff,
  ArrowLeft,
  ArrowRight,
  RotateCcw,
  Loader2,
  FileText,
  Sparkles,
  Code2,
} from 'lucide-react';
import { apiFetch, setStoredTokens } from '../lib/api';
import type { OrgSettings, Organization, PublicUser } from '../types';
import { QuantumOrbitCanvas } from './QuantumOrbitCanvas';
import { TiltCard } from './TiltCard';

const FLOATING_CHIPS = [
  { label: 'Sample resume', icon: FileText, cls: 'float-chip-1', accent: 'text-[#f5cf7a]' },
  { label: '92% sample match', icon: Sparkles, cls: 'float-chip-2', accent: 'text-[#7ff3e1]' },
  { label: 'Python skill', icon: Code2, cls: 'float-chip-3', accent: 'text-[#b25cff]' },
] as const;

export function AuthView({
  onAuthenticated,
  onBack,
  onReplayIntro,
}: {
  onAuthenticated: (payload: {
    user: PublicUser;
    organization: Organization;
    settings?: OrgSettings;
  }) => void;
  onBack?: () => void;
  onReplayIntro?: () => void;
}) {
  const [mode, setMode] = useState<'login' | 'register' | 'forgot'>('login');
  const [name, setName] = useState('');
  const [orgName, setOrgName] = useState('');
  const [email, setEmail] = useState('eleanor@meridiansystems.io');
  const [password, setPassword] = useState('HireWise2026!');
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [infoMsg, setInfoMsg] = useState('');

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setInfoMsg('');
    setLoading(true);
    try {
      if (mode === 'forgot') {
        const res = await apiFetch<{ message: string }>('/api/v1/auth/forgot-password', {
          method: 'POST',
          body: JSON.stringify({ email }),
        });
        setInfoMsg(res.message);
        return;
      }
      if (mode === 'register') {
        const res = await apiFetch<{
          user: PublicUser;
          organization: Organization;
          accessToken: string;
          refreshToken: string;
        }>('/api/v1/auth/register', {
          method: 'POST',
          body: JSON.stringify({ name, email, password, organizationName: orgName }),
        });
        setStoredTokens(res.accessToken, res.refreshToken);
        onAuthenticated({ user: res.user, organization: res.organization });
        return;
      }
      const res = await apiFetch<{
        user: PublicUser;
        organization: Organization;
        accessToken: string;
        refreshToken: string;
      }>('/api/v1/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setStoredTokens(res.accessToken, res.refreshToken);
      onAuthenticated({ user: res.user, organization: res.organization });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="ambient-bg relative min-h-screen overflow-hidden text-[#fff8ea]">
      {/* Full-screen 3D rotating dotted globe + 3 tilted gold orbit rings */}
      <QuantumOrbitCanvas />

      {/* Top Navigation */}
      <header className="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between px-6 py-6 sm:px-10">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <span className="font-display text-2xl font-bold tracking-tight text-[#fff8ea]">
            Quantum <span className="text-[#f5cf7a]">Hire</span>
          </span>
        </div>

        {onReplayIntro ? (
          <button
            type="button"
            onClick={onReplayIntro}
            className="btn-ghost-glass inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-[#cdbfe0] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Replay Intro
          </button>
        ) : (
          <a
            href="./"
            className="btn-ghost-glass inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-medium text-[#cdbfe0] whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Replay Intro
          </a>
        )}
      </header>

      {/* Main Responsive Split / Stack Layout */}
      <main className="relative z-10 mx-auto grid min-h-[calc(100vh-92px)] w-full max-w-7xl grid-cols-1 items-center gap-10 px-6 pb-12 pt-2 sm:px-10 lg:grid-cols-12 lg:gap-12">
        {/* Left Editorial Brand & Floating Sample Chips */}
        <section className="flex flex-col items-center text-center lg:col-span-6 lg:items-start lg:text-left">
          <div className="hw-divider mb-6 w-28" aria-hidden="true" />

          <h1
            className="gold-shimmer-text font-display font-bold leading-[1.08] tracking-tight"
            style={{ fontSize: 'clamp(2.35rem, 4.8vw, 4.15rem)', textWrap: 'balance' }}
          >
            Royal precision for modern hiring.
          </h1>

          <p className="mt-5 max-w-lg text-base leading-relaxed text-[#cdbfe0]">
            Parse resumes into verified evidence, inspect transparent match breakdowns, and guide hiring decisions with calm clarity.
          </p>

          {/* Three Floating Glass Chips under the headline */}
          <div className="mt-7 flex flex-wrap items-center justify-center gap-3 lg:justify-start">
            {FLOATING_CHIPS.map((chip) => {
              const Icon = chip.icon;
              return (
                <div
                  key={chip.label}
                  className={`${chip.cls} inline-flex items-center gap-2 rounded-full border border-[#f5cf7a]/28 bg-[#1a0b30]/72 px-4 py-2 text-xs font-medium text-[#fff8ea] shadow-[0_10px_28px_rgba(4,0,12,0.48),inset_0_1px_0_rgba(255,248,234,0.14)] backdrop-blur-md`}
                >
                  <Icon className={`h-3.5 w-3.5 ${chip.accent}`} aria-hidden="true" />
                  <span className="whitespace-nowrap">{chip.label}</span>
                </div>
              );
            })}
          </div>

          <p className="mt-9 hidden text-xs tracking-wide text-[#cdbfe0]/80 lg:block">
            Decision support for human recruiters · Protected attributes excluded by design
          </p>
        </section>

        {/* Right 3D Tilting Sign-In Card with Rotating Gold-and-Aqua Border */}
        <section className="flex w-full justify-center lg:col-span-6 lg:justify-end">
          <TiltCard
            maxTilt={7}
            className="quantum-border-card w-full max-w-md"
          >
            <div className="quantum-border-inner p-7 sm:p-9">
              {onBack && (
                <button
                  type="button"
                  onClick={onBack}
                  className="mb-5 inline-flex items-center gap-1.5 text-xs font-medium text-[#cdbfe0] transition-colors hover:text-[#7ff3e1]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Back to overview</span>
                </button>
              )}

              <h2 className="font-display text-3xl font-bold tracking-tight text-[#f5cf7a]">
                {mode === 'login'
                  ? 'Sign in to workspace'
                  : mode === 'register'
                    ? 'Create organization'
                    : 'Reset password'}
              </h2>
              <p className="mt-2 text-sm text-[#cdbfe0]">
                {mode === 'login'
                  ? 'Access your recruiting pipelines, rankings, and Quanta assistant.'
                  : mode === 'register'
                    ? 'Set up a multi-tenant workspace with your team and custom scoring weights.'
                    : 'We will log a reset confirmation link for your account.'}
              </p>

              <form onSubmit={handleSubmit} className="mt-6 space-y-4">
                {mode === 'register' && (
                  <>
                    <div>
                      <label
                        htmlFor="auth-name"
                        className="mb-1.5 block text-xs font-medium text-[#cdbfe0]"
                      >
                        Full name
                      </label>
                      <input
                        id="auth-name"
                        required
                        autoComplete="name"
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        placeholder="Alex Morgan"
                        className="hw-input w-full rounded-xl px-4 py-2.5 text-sm"
                      />
                    </div>
                    <div>
                      <label
                        htmlFor="auth-org"
                        className="mb-1.5 block text-xs font-medium text-[#cdbfe0]"
                      >
                        Organization name
                      </label>
                      <input
                        id="auth-org"
                        required
                        autoComplete="organization"
                        value={orgName}
                        onChange={(e) => setOrgName(e.target.value)}
                        placeholder="Acme Talent Group"
                        className="hw-input w-full rounded-xl px-4 py-2.5 text-sm"
                      />
                    </div>
                  </>
                )}

                <div>
                  <label
                    htmlFor="auth-email"
                    className="mb-1.5 block text-xs font-medium text-[#cdbfe0]"
                  >
                    Work email
                  </label>
                  <input
                    id="auth-email"
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="hw-input w-full rounded-xl px-4 py-2.5 text-sm"
                  />
                </div>

                {mode !== 'forgot' && (
                  <div>
                    <div className="mb-1.5 flex items-center justify-between">
                      <label
                        htmlFor="auth-password"
                        className="text-xs font-medium text-[#cdbfe0]"
                      >
                        Password
                      </label>
                      {mode === 'login' && (
                        <button
                          type="button"
                          onClick={() => setMode('forgot')}
                          className="text-xs font-medium text-[#7ff3e1] transition-colors hover:text-[#f5cf7a]"
                        >
                          Forgot password?
                        </button>
                      )}
                    </div>
                    <div className="relative">
                      <input
                        id="auth-password"
                        type={showPass ? 'text' : 'password'}
                        required
                        autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="hw-input w-full rounded-xl px-4 py-2.5 pr-11 text-sm"
                      />
                      <button
                        type="button"
                        onClick={() => setShowPass((v) => !v)}
                        aria-label={showPass ? 'Hide password' : 'Show password'}
                        className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#cdbfe0] transition-colors hover:text-[#7ff3e1]"
                      >
                        {showPass ? (
                          <EyeOff className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <Eye className="h-4 w-4" aria-hidden="true" />
                        )}
                      </button>
                    </div>
                  </div>
                )}

                {error && (
                  <p
                    role="alert"
                    className="rounded-xl border border-[#ff5b73]/45 bg-[#ff5b73]/12 px-3.5 py-2.5 text-xs text-[#ffb4bf]"
                  >
                    {error}
                  </p>
                )}
                {infoMsg && (
                  <p
                    role="status"
                    className="rounded-xl border border-[#7ff3e1]/45 bg-[#7ff3e1]/10 px-3.5 py-2.5 text-xs text-[#7ff3e1]"
                  >
                    {infoMsg}
                  </p>
                )}

                <button
                  type="submit"
                  disabled={loading}
                  className="btn-gold-shimmer mt-2 flex w-full items-center justify-center gap-2 rounded-xl px-5 py-3 text-sm"
                >
                  {loading ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                      <span>Signing in…</span>
                    </>
                  ) : (
                    <>
                      <span>
                        {mode === 'login'
                          ? 'Sign In'
                          : mode === 'register'
                            ? 'Create workspace'
                            : 'Send reset link'}
                      </span>
                      <ArrowRight className="h-4 w-4" aria-hidden="true" />
                    </>
                  )}
                </button>
              </form>

              {mode === 'login' && (
                <div className="glass-subcard mt-6 rounded-xl p-4">
                  <p className="text-xs font-medium text-[#fff8ea]">
                    Demo workspace accounts
                  </p>
                  <div className="mt-2.5 grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEmail('eleanor@meridiansystems.io');
                        setPassword('HireWise2026!');
                      }}
                      className="btn-ghost-glass rounded-lg px-2.5 py-2 text-xs font-medium"
                    >
                      Admin
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEmail('rohan@meridiansystems.io');
                        setPassword('Recruiter2026!');
                      }}
                      className="btn-ghost-glass rounded-lg px-2.5 py-2 text-xs font-medium"
                    >
                      Recruiter
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEmail('claire@meridiansystems.io');
                        setPassword('Viewer2026!');
                      }}
                      className="btn-ghost-glass rounded-lg px-2.5 py-2 text-xs font-medium"
                    >
                      Viewer
                    </button>
                  </div>
                </div>
              )}

              <div className="mt-6 text-center text-sm text-[#cdbfe0]">
                {mode === 'login' ? (
                  <>
                    New to Quantum Hire?{' '}
                    <button
                      type="button"
                      onClick={() => setMode('register')}
                      className="font-semibold text-[#f5cf7a] transition-colors hover:text-[#7ff3e1]"
                    >
                      Create an account
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className="font-semibold text-[#f5cf7a] transition-colors hover:text-[#7ff3e1]"
                  >
                    Back to sign in
                  </button>
                )}
              </div>
            </div>
          </TiltCard>
        </section>
      </main>
    </div>
  );
}
