import { useCallback, useEffect, useRef, useState } from 'react';
import {
  LayoutDashboard,
  Briefcase,
  Upload,
  Users,
  GitCompare,
  Calendar,
  BarChart3,
  MessageSquare,
  Scale,
  Settings,
  LogOut,
  RotateCcw,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react';
import { apiFetch, clearStoredTokens, getStoredToken } from './lib/api';
import { useTranslations } from './i18n';
import type {
  Candidate,
  Job,
  OrgSettings,
  Organization,
  PublicUser,
} from './types';
import { AuthView } from './components/AuthView';
import { LandingHero } from './components/LandingHero';
import {
  QuantumEntryIntro,
  QuantumTransitionLoader,
  readQuantumIntroSeen,
  writeQuantumIntroSeen,
} from './components/QuantumEntryIntro';
import { DashboardView } from './components/DashboardView';
import { JobsView } from './components/JobsView';
import { UploadView } from './components/UploadView';
import { RankingsView } from './components/RankingsView';
import { CandidateDetailView } from './components/CandidateDetailView';
import { CompareView } from './components/CompareView';
import { InterviewsView } from './components/InterviewsView';
import { AnalyticsView } from './components/AnalyticsView';
import { AssistantPanel } from './components/AssistantPanel';
import { BiasCheckView } from './components/BiasCheckView';
import { SettingsView } from './components/SettingsView';
import { LoadingSkeleton, ToastProvider } from './components/ui';

type ViewId =
  | 'dashboard'
  | 'jobs'
  | 'upload'
  | 'candidates'
  | 'candidate-detail'
  | 'compare'
  | 'interviews'
  | 'analytics'
  | 'assistant'
  | 'bias'
  | 'settings';

function WorkspaceApp() {
  const [booting, setBooting] = useState(true);
  const [postLoginTransition, setPostLoginTransition] = useState(false);
  const [user, setUser] = useState<PublicUser | null>(null);
  const [organization, setOrganization] = useState<Organization | null>(null);
  const [settings, setSettings] = useState<OrgSettings | null>(null);
  const [geminiConfigured, setGeminiConfigured] = useState(false);

  const [view, setView] = useState<ViewId>('dashboard');
  const [jobs, setJobs] = useState<Job[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string>('all');
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(null);
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  // Assistant drawer (opened by pulsing 3D Quanta orb)
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerCandidate, setDrawerCandidate] = useState<Candidate | null>(null);
  const [refreshTick, setRefreshTick] = useState(0);

  // Session-scoped entry intro (plays once per browser session, never blocks login)
  const [introDone, setIntroDone] = useState(() => readQuantumIntroSeen());
  const [replayNonce, setReplayNonce] = useState(0);
  const [isReplaying, setIsReplaying] = useState(false);

  const [showAuth, setShowAuth] = useState(() => {
    if (typeof window === 'undefined') return true;
    const param = new URLSearchParams(window.location.search).get('start');
    if (param === 'landing') return false;
    return true;
  });
  const getStartedRef = useRef<HTMLButtonElement | null>(null);

  const handleIntroFinish = useCallback(() => {
    writeQuantumIntroSeen(true);
    setIntroDone(true);
    setIsReplaying(false);
    window.setTimeout(() => {
      getStartedRef.current?.focus();
    }, 0);
  }, []);

  const handleReplayIntro = useCallback(() => {
    writeQuantumIntroSeen(false);
    setIntroDone(false);
    setReplayNonce((n) => n + 1);
    setIsReplaying(true);
  }, []);

  async function hydrateSession() {
    if (!getStoredToken()) {
      setBooting(false);
      return;
    }
    try {
      const me = await apiFetch<{
        user: PublicUser;
        organization: Organization;
        settings: OrgSettings;
        geminiConfigured: boolean;
      }>('/api/v1/auth/me');
      setUser(me.user);
      setOrganization(me.organization);
      setSettings(me.settings);
      setGeminiConfigured(me.geminiConfigured);
      const jobsRes = await apiFetch<{ jobs: Job[] }>('/api/v1/jobs');
      setJobs(jobsRes.jobs);
      if (jobsRes.jobs[0]) {
        setSelectedJobId(jobsRes.jobs[0].id);
      }
    } catch {
      clearStoredTokens();
    } finally {
      setBooting(false);
    }
  }

  useEffect(() => {
    void hydrateSession();
  }, []);

  // Keep the cohesive Royal Quantum Orbit dark theme active
  useEffect(() => {
    document.documentElement.classList.add('dark');
  }, [settings?.appearance.theme]);

  async function refreshJobs() {
    try {
      const res = await apiFetch<{ jobs: Job[] }>('/api/v1/jobs');
      setJobs(res.jobs);
      if (selectedJobId !== 'all' && !res.jobs.some((j) => j.id === selectedJobId)) {
        setSelectedJobId(res.jobs[0]?.id ?? 'all');
      }
    } catch {
      // ignore
    }
  }

  function handleLogout() {
    clearStoredTokens();
    setUser(null);
    setOrganization(null);
    setSettings(null);
    setDrawerOpen(false);
    setPostLoginTransition(false);
    setView('dashboard');
  }

  const t = useTranslations(settings?.appearance.language ?? 'en');

  if (booting) {
    return (
      <div className="ambient-bg flex min-h-screen items-center justify-center p-8">
        <div className="w-full max-w-4xl space-y-5">
          <div className="font-display text-2xl font-bold tracking-tight text-[#fff8ea]">
            Quantum <span className="text-[#f5cf7a]">Hire</span>
          </div>
          <LoadingSkeleton rows={5} />
        </div>
      </div>
    );
  }

  // 1-second post-sign-in orbit transition into the dashboard
  if (postLoginTransition) {
    return (
      <QuantumTransitionLoader
        onComplete={() => {
          setPostLoginTransition(false);
          setView('dashboard');
        }}
      />
    );
  }

  if (!user || !organization || !settings) {
    const shouldShowIntro = !introDone || isReplaying;

    return (
      <>
        {showAuth ? (
          <AuthView
            onBack={() => setShowAuth(false)}
            onReplayIntro={handleReplayIntro}
            onAuthenticated={() => {
              setPostLoginTransition(true);
              void hydrateSession();
            }}
          />
        ) : (
          <LandingHero
            getStartedRef={getStartedRef}
            onGetStarted={() => setShowAuth(true)}
            onReplayIntro={handleReplayIntro}
          />
        )}
        {shouldShowIntro && (
          <QuantumEntryIntro
            key={`q_intro_${replayNonce}`}
            forceShow={isReplaying}
            onFinish={handleIntroFinish}
          />
        )}
      </>
    );
  }

  const canEdit = user.role !== 'Viewer';

  const navItems: Array<{
    id: ViewId;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'dashboard', label: t.nav.dashboard, icon: LayoutDashboard },
    { id: 'jobs', label: t.nav.jobs, icon: Briefcase },
    { id: 'upload', label: t.nav.upload, icon: Upload },
    { id: 'candidates', label: t.nav.candidates, icon: Users },
    { id: 'compare', label: t.nav.compare, icon: GitCompare },
    { id: 'interviews', label: t.nav.interviews, icon: Calendar },
    { id: 'analytics', label: t.nav.analytics, icon: BarChart3 },
    { id: 'assistant', label: t.nav.assistant, icon: MessageSquare },
    { id: 'bias', label: t.nav.biasCheck, icon: Scale },
    { id: 'settings', label: t.nav.settings, icon: Settings },
  ];

  return (
    <div className="ambient-bg flex min-h-screen text-[#fff8ea]">
      {/* Desktop Collapsible Royal Quantum Glass Sidebar */}
      <aside
        className={`hidden shrink-0 flex-col border-r border-[#f5cf7a]/15 bg-[#120724]/78 backdrop-blur-2xl transition-[width] duration-200 md:sticky md:top-0 md:flex md:h-screen ${
          sidebarCollapsed ? 'w-[76px]' : 'w-64'
        }`}
      >
        <div className="flex h-16 items-center justify-between border-b border-[#f5cf7a]/12 px-4">
          {!sidebarCollapsed ? (
            <button
              type="button"
              onClick={() => setView('dashboard')}
              className="flex items-center gap-2 whitespace-nowrap shrink-0"
            >
              <span className="font-display text-xl font-bold tracking-tight text-[#fff8ea]">
                Quantum <span className="text-[#f5cf7a]">Hire</span>
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setView('dashboard')}
              className="mx-auto rounded-lg border border-[#f5cf7a]/40 bg-[#f5cf7a]/12 px-2 py-1 font-display text-xs font-bold text-[#f5cf7a]"
              aria-label="Quantum Hire Dashboard"
            >
              QH
            </button>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((c) => !c)}
            aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="hidden rounded-lg p-1.5 text-[#cdbfe0] transition-colors hover:bg-[#fff8ea]/[0.06] hover:text-[#f5cf7a] md:block"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto p-3" aria-label="Primary navigation">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active =
              view === item.id || (view === 'candidate-detail' && item.id === 'candidates');
            return (
              <button
                key={item.id}
                type="button"
                title={sidebarCollapsed ? item.label : undefined}
                onClick={() => {
                  if (item.id !== 'candidate-detail') setSelectedCandidateId(null);
                  setView(item.id);
                }}
                className={`group relative flex w-full items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-all duration-150 whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-gradient-to-r from-[#f5cf7a]/18 via-[#b25cff]/10 to-transparent text-[#fff8ea] shadow-[0_0_20px_rgba(245,207,122,0.10)]'
                    : 'text-[#cdbfe0] hover:translate-x-1 hover:bg-[#fff8ea]/[0.05] hover:text-[#fff8ea]'
                } ${sidebarCollapsed ? 'justify-center px-0 hover:translate-x-0' : ''}`}
              >
                {active && (
                  <span
                    className="absolute left-0 top-1/2 h-6 w-[3px] -translate-y-1/2 rounded-r-full bg-[#f5cf7a] shadow-[0_0_12px_rgba(245,207,122,0.75)]"
                    aria-hidden="true"
                  />
                )}
                <Icon
                  className={`h-4 w-4 shrink-0 transition-colors ${
                    active ? 'text-[#f5cf7a]' : 'text-[#cdbfe0] group-hover:text-[#7ff3e1]'
                  }`}
                />
                {!sidebarCollapsed && <span>{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="border-t border-[#f5cf7a]/12 p-3.5">
          <div className={`flex items-center gap-3 ${sidebarCollapsed ? 'justify-center' : ''}`}>
            {user.avatarUrl ? (
              <img
                src={user.avatarUrl}
                alt={user.name}
                referrerPolicy="no-referrer"
                className="h-9 w-9 shrink-0 rounded-full border border-[#f5cf7a]/45 object-cover shadow-[0_0_14px_rgba(245,207,122,0.22)]"
              />
            ) : (
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#f5cf7a]/40 bg-[#1e0f38] text-xs font-bold text-[#f5cf7a]">
                {user.name
                  .split(' ')
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2)}
              </div>
            )}
            {!sidebarCollapsed && (
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold text-[#fff8ea]">
                  {user.name}
                </div>
                <div className="truncate text-[11px] text-[#cdbfe0]">
                  {organization.name} · {user.role}
                </div>
              </div>
            )}
          </div>
          {!sidebarCollapsed && (
            <div className="mt-3 flex flex-col gap-1.5">
              <button
                type="button"
                onClick={handleReplayIntro}
                className="btn-ghost-glass flex w-full items-center justify-center gap-2 rounded-lg py-1.5 text-xs font-medium text-[#cdbfe0]"
              >
                <RotateCcw className="h-3 w-3" />
                Replay Intro
              </button>
              <button
                type="button"
                onClick={handleLogout}
                className="btn-ghost-glass flex w-full items-center justify-center gap-2 rounded-lg py-1.5 text-xs font-medium"
              >
                <LogOut className="h-3.5 w-3.5" />
                {t.actions.signOut}
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col pb-20 md:pb-0">
        {/* Top Bar (Clean 3-Zone Contract) */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-[#f5cf7a]/12 bg-[#10061f]/78 px-4 backdrop-blur-2xl sm:px-8">
          <div className="flex items-center gap-2 truncate text-sm font-medium whitespace-nowrap shrink-0">
            <span className="font-display text-lg font-bold tracking-tight text-[#fff8ea] md:hidden">
              Quantum <span className="text-[#f5cf7a]">Hire</span>
            </span>
            <span className="hidden text-[#cdbfe0] md:inline">
              {organization.name}
            </span>
          </div>

          <p className="hidden truncate text-xs text-[#cdbfe0] lg:block">
            {t.fairnessBanner}
          </p>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleReplayIntro}
              aria-label="Replay intro"
              title="Replay intro"
              className="btn-ghost-glass rounded-lg p-2 text-[#cdbfe0] md:hidden"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={handleLogout}
              aria-label={t.actions.signOut}
              title={t.actions.signOut}
              className="btn-ghost-glass rounded-lg p-2 text-[#cdbfe0] md:hidden"
            >
              <LogOut className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        {/* Mobile Fairness Line */}
        <div className="border-b border-[#f5cf7a]/10 bg-[#180b2d]/72 px-4 py-1.5 text-[11px] text-[#cdbfe0] lg:hidden">
          {t.fairnessBanner}
        </div>

        {/* Dynamic Page Body */}
        <main className="mx-auto w-full max-w-[1340px] flex-1 px-4 py-6 sm:px-8 sm:py-8">
          <div key={view} className="page-enter">
            {view === 'dashboard' && (
              <DashboardView
                key={`dash_${refreshTick}`}
                t={t}
                canEdit={canEdit}
                onNavigate={(target) => setView(target)}
              />
            )}

            {view === 'jobs' && (
              <JobsView
                t={t}
                settings={settings}
                canEdit={canEdit}
                onSelectJobRankings={(jobId) => {
                  setSelectedJobId(jobId);
                  setView('candidates');
                }}
                onJobsChanged={() => void refreshJobs()}
              />
            )}

            {view === 'upload' && (
              <UploadView
                t={t}
                jobs={jobs}
                selectedJobId={selectedJobId}
                settings={settings}
                canEdit={canEdit}
                onSelectJob={setSelectedJobId}
                onViewCandidate={(id) => {
                  setSelectedCandidateId(id);
                  setView('candidate-detail');
                }}
                onViewRankings={(jobId) => {
                  setSelectedJobId(jobId);
                  setView('candidates');
                }}
              />
            )}

            {view === 'candidates' && (
              <RankingsView
                key={`rank_${refreshTick}`}
                t={t}
                jobs={jobs}
                selectedJobId={selectedJobId}
                density={settings.appearance.density}
                canEdit={canEdit}
                onSelectJob={setSelectedJobId}
                onOpenCandidate={(id) => {
                  setSelectedCandidateId(id);
                  setView('candidate-detail');
                }}
                onCompareSelected={(ids) => {
                  setCompareIds(ids);
                  setView('compare');
                }}
                onGoUpload={() => setView('upload')}
              />
            )}

            {view === 'candidate-detail' && selectedCandidateId && (
              <CandidateDetailView
                key={`cand_${selectedCandidateId}_${refreshTick}`}
                candidateId={selectedCandidateId}
                canEdit={canEdit}
                onBack={() => setView('candidates')}
                onAskAi={(cand) => {
                  setDrawerCandidate(cand);
                  setDrawerOpen(true);
                }}
                onDeleted={() => {
                  setSelectedCandidateId(null);
                  setView('candidates');
                }}
              />
            )}

            {view === 'compare' && (
              <CompareView
                t={t}
                jobs={jobs}
                selectedJobId={selectedJobId === 'all' ? jobs[0]?.id ?? 'all' : selectedJobId}
                initialIds={compareIds}
                onSelectJob={setSelectedJobId}
                onOpenCandidate={(id) => {
                  setSelectedCandidateId(id);
                  setView('candidate-detail');
                }}
              />
            )}

            {view === 'interviews' && (
              <InterviewsView
                t={t}
                canEdit={canEdit}
                onOpenCandidate={(id) => {
                  setSelectedCandidateId(id);
                  setView('candidate-detail');
                }}
                onChanged={() => setRefreshTick((n) => n + 1)}
              />
            )}

            {view === 'analytics' && (
              <AnalyticsView
                t={t}
                onOpenCandidate={(id) => {
                  setSelectedCandidateId(id);
                  setView('candidate-detail');
                }}
                onNavigate={(target) => setView(target)}
              />
            )}

            {view === 'assistant' && (
              <div className="space-y-4">
                <div>
                  <h1 className="font-display text-3xl font-bold tracking-tight text-[#f5cf7a]">
                    {t.headings.assistantTitle}
                  </h1>
                  <p className="mt-1 text-sm text-[#cdbfe0]">
                    Compare candidates, inspect scoring math, draft outreach emails, and confirm shortlist proposals.
                  </p>
                </div>
                <AssistantPanel
                  mode="full"
                  jobs={jobs}
                  activeJobId={selectedJobId}
                  activeCandidate={null}
                  canEdit={canEdit}
                  onCandidateMutated={() => setRefreshTick((n) => n + 1)}
                />
              </div>
            )}

            {view === 'bias' && <BiasCheckView t={t} />}

            {view === 'settings' && (
              <SettingsView
                t={t}
                user={user}
                organization={organization}
                settings={settings}
                geminiConfigured={geminiConfigured}
                onUserUpdated={setUser}
                onOrgUpdated={setOrganization}
                onSettingsUpdated={setSettings}
              />
            )}
          </div>
        </main>
      </div>

      {/* Quanta Chat Button: Pulsing 3D aqua-violet orb, bottom right, opening the real chatbot */}
      {view !== 'assistant' && !drawerOpen && (
        <button
          type="button"
          onClick={() => {
            setDrawerCandidate(null);
            setDrawerOpen(true);
          }}
          aria-label="Open Quanta assistant"
          title="Open Quanta assistant"
          className="quanta-orb fixed bottom-20 right-5 z-30 flex h-14 w-14 items-center justify-center rounded-full border border-[#fff8ea]/35 text-[#10061f] md:bottom-6 md:right-6"
        >
          <span className="relative flex flex-col items-center justify-center">
            <MessageSquare className="h-5 w-5 text-[#10061f]" aria-hidden="true" />
            <span className="sr-only">Quanta</span>
          </span>
        </button>
      )}

      {/* Slide-Over Context-Aware Assistant Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 flex justify-end bg-[#10061f]/68 backdrop-blur-[4px]">
          <div className="h-full w-full max-w-md border-l border-[#f5cf7a]/22 bg-[#140826]/95 shadow-[0_0_64px_rgba(3,0,12,0.75)] backdrop-blur-2xl">
            <AssistantPanel
              mode="drawer"
              jobs={jobs}
              activeJobId={selectedJobId}
              activeCandidate={drawerCandidate}
              canEdit={canEdit}
              onClose={() => setDrawerOpen(false)}
              onCandidateMutated={() => setRefreshTick((n) => n + 1)}
            />
          </div>
        </div>
      )}

      {/* Mobile Bottom Tab Bar (<=15% viewport height) */}
      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-30 flex h-16 items-center justify-around border-t border-[#f5cf7a]/15 bg-[#10061f]/92 backdrop-blur-2xl md:hidden"
      >
        {[
          { id: 'dashboard' as ViewId, label: t.nav.dashboard, icon: LayoutDashboard },
          { id: 'jobs' as ViewId, label: t.nav.jobs, icon: Briefcase },
          { id: 'candidates' as ViewId, label: t.nav.candidates, icon: Users },
          { id: 'assistant' as ViewId, label: t.nav.assistant, icon: MessageSquare },
          { id: 'settings' as ViewId, label: t.nav.settings, icon: Settings },
        ].map((item) => {
          const Icon = item.icon;
          const active =
            view === item.id || (view === 'candidate-detail' && item.id === 'candidates');
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setView(item.id)}
              className={`flex flex-col items-center gap-0.5 px-2 py-1 text-[10px] font-medium transition-colors ${
                active ? 'text-[#f5cf7a]' : 'text-[#cdbfe0]'
              }`}
            >
              <Icon className={`h-4 w-4 ${active ? 'text-[#7ff3e1]' : ''}`} />
              <span className="truncate">{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <WorkspaceApp />
    </ToastProvider>
  );
}
