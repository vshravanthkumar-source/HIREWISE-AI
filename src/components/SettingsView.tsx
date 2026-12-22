import React, { useEffect, useState } from 'react';
import {
  User,
  Building2,
  Palette,
  SlidersHorizontal,
  Cpu,
  Bell,
  Shield,
  Users,
  KeyRound,
  Plus,
  Trash2,
  Download,
  Copy,
} from 'lucide-react';
import { apiFetch, downloadWithAuth } from '../lib/api';
import type {
  AiModelId,
  AiResponseStyle,
  ApiToken,
  AuditLogEntry,
  DensityMode,
  LanguageCode,
  OrgSettings,
  Organization,
  PublicUser,
  Role,
  TeamInvite,
  ThemeMode,
} from '../types';
import type { Translations } from '../i18n';
import { useToast } from './ui';

type TabKey =
  | 'profile'
  | 'organization'
  | 'appearance'
  | 'scoring'
  | 'ai'
  | 'notifications'
  | 'privacy'
  | 'team'
  | 'tokens';

export function SettingsView({
  t,
  user,
  organization,
  settings,
  geminiConfigured,
  onUserUpdated,
  onOrgUpdated,
  onSettingsUpdated,
}: {
  t: Translations;
  user: PublicUser;
  organization: Organization;
  settings: OrgSettings;
  geminiConfigured: boolean;
  onUserUpdated: (u: PublicUser) => void;
  onOrgUpdated: (o: Organization) => void;
  onSettingsUpdated: (s: OrgSettings) => void;
}) {
  const { notify } = useToast();
  const [tab, setTab] = useState<TabKey>('appearance');
  const [draft, setDraft] = useState<OrgSettings>(settings);

  // Profile
  const [pName, setPName] = useState(user.name);
  const [pEmail, setPEmail] = useState(user.email);
  const [pAvatar, setPAvatar] = useState(user.avatarUrl);
  const [curPass, setCurPass] = useState('');
  const [newPass, setNewPass] = useState('');

  // Org
  const [orgName, setOrgName] = useState(organization.name);
  const [orgLogo, setOrgLogo] = useState(organization.logoText);

  // Synonym editor
  const [synAlias, setSynAlias] = useState('');
  const [synCanon, setSynCanon] = useState('');

  // Team
  const [members, setMembers] = useState<PublicUser[]>([]);
  const [invites, setInvites] = useState<TeamInvite[]>([]);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<Role>('Recruiter');

  // Tokens
  const [tokens, setTokens] = useState<Array<Omit<ApiToken, 'tokenHash'>>>([]);
  const [newTokenName, setNewTokenName] = useState('');
  const [revealedToken, setRevealedToken] = useState('');

  // Audit logs
  const [auditLogs, setAuditLogs] = useState<AuditLogEntry[]>([]);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  useEffect(() => {
    if (tab === 'team') {
      void apiFetch<{ members: PublicUser[]; invites: TeamInvite[] }>('/api/v1/team')
        .then((r) => {
          setMembers(r.members);
          setInvites(r.invites);
        })
        .catch(() => {});
    } else if (tab === 'tokens') {
      void apiFetch<{ tokens: Array<Omit<ApiToken, 'tokenHash'>> }>('/api/v1/tokens')
        .then((r) => setTokens(r.tokens))
        .catch(() => {});
    } else if (tab === 'privacy') {
      void apiFetch<{ logs: AuditLogEntry[] }>('/api/v1/audit-logs')
        .then((r) => setAuditLogs(r.logs))
        .catch(() => {});
    }
  }, [tab]);

  async function saveSettingsPatch(next: OrgSettings) {
    try {
      const res = await apiFetch<{ settings: OrgSettings }>('/api/v1/settings', {
        method: 'PUT',
        body: JSON.stringify(next),
      });
      setDraft(res.settings);
      onSettingsUpdated(res.settings);
      notify('Settings saved.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Save failed', 'error');
    }
  }

  async function saveProfile(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ user: PublicUser }>('/api/v1/auth/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          name: pName,
          email: pEmail,
          avatarUrl: pAvatar,
          ...(newPass ? { currentPassword: curPass, newPassword: newPass } : {}),
        }),
      });
      onUserUpdated(res.user);
      setCurPass('');
      setNewPass('');
      notify('Profile updated.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Profile update failed', 'error');
    }
  }

  async function saveOrg(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await apiFetch<{ organization: Organization }>('/api/v1/organization', {
        method: 'PATCH',
        body: JSON.stringify({ name: orgName, logoText: orgLogo }),
      });
      onOrgUpdated(res.organization);
      notify('Organization details saved.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  }

  const tabs: Array<{ id: TabKey; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'profile', label: 'Profile', icon: User },
    { id: 'organization', label: 'Organization', icon: Building2 },
    { id: 'appearance', label: 'Appearance', icon: Palette },
    { id: 'scoring', label: 'Scoring', icon: SlidersHorizontal },
    { id: 'ai', label: 'AI Engine', icon: Cpu },
    { id: 'notifications', label: 'Notifications', icon: Bell },
    { id: 'privacy', label: 'Data & Privacy', icon: Shield },
    { id: 'team', label: 'Team & Roles', icon: Users },
    { id: 'tokens', label: 'API Tokens', icon: KeyRound },
  ];

  const isAdmin = user.role === 'Admin';
  const canEdit = user.role !== 'Viewer';
  const defaultWeightSum =
    draft.scoring.defaultWeights.skills +
    draft.scoring.defaultWeights.experience +
    draft.scoring.defaultWeights.education;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold tracking-tight text-[#f5cf7a]">
          {t.headings.settingsTitle}
        </h1>
        <p className="mt-1 text-sm text-[#cdbfe0]">
          Every preference persists to your organization workspace and takes effect immediately.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Tabs Rail */}
        <nav className="glass-card flex gap-1 overflow-x-auto rounded-2xl p-2 lg:col-span-3 lg:flex-col">
          {tabs.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition-all ${
                  active
                    ? 'bg-gradient-to-r from-[#f5cf7a]/22 to-[#f5cf7a]/12 text-[#f5cf7a] ring-1 ring-inset ring-[#f5cf7a]/35'
                    : 'text-[#cdbfe0] hover:bg-white/[0.045] hover:text-[#fff8ea]'
                }`}
              >
                <Icon className={`h-4 w-4 shrink-0 ${active ? 'text-[#7ff3e1]' : ''}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Active Panel */}
        <div className="glass-card rounded-2xl p-6 lg:col-span-9">
          {tab === 'profile' && (
            <form onSubmit={saveProfile} className="max-w-lg space-y-4">
              <h2 className="font-display text-2xl font-bold text-[#f5cf7a]">
                Personal Profile
              </h2>
              <div className="hw-divider" />
              <div>
                <label className="mb-1 block text-xs font-medium text-[#cdbfe0]">
                  Full Name
                </label>
                <input
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  className="hw-input w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#cdbfe0]">
                  Email Address
                </label>
                <input
                  type="email"
                  value={pEmail}
                  onChange={(e) => setPEmail(e.target.value)}
                  className="hw-input w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#cdbfe0]">
                  Avatar URL
                </label>
                <input
                  value={pAvatar}
                  onChange={(e) => setPAvatar(e.target.value)}
                  placeholder="/src/assets/images/..."
                  className="hw-input w-full rounded-lg px-3 py-2 text-sm"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#cdbfe0]">
                    Current Password
                  </label>
                  <input
                    type="password"
                    value={curPass}
                    onChange={(e) => setCurPass(e.target.value)}
                    placeholder="Optional"
                    className="hw-input w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-[#cdbfe0]">
                    New Password
                  </label>
                  <input
                    type="password"
                    value={newPass}
                    onChange={(e) => setNewPass(e.target.value)}
                    placeholder="Min 6 chars"
                    className="hw-input w-full rounded-lg px-3 py-2 text-sm"
                  />
                </div>
              </div>
              <button type="submit" className="btn-coral-gold rounded-lg px-5 py-2 text-sm">
                {t.actions.save}
              </button>
            </form>
          )}

          {tab === 'organization' && (
            <form onSubmit={saveOrg} className="max-w-lg space-y-4">
              <h2 className="font-display text-2xl font-bold text-[#f5cf7a]">
                Organization Identity
              </h2>
              <div className="hw-divider" />
              <div>
                <label className="mb-1 block text-xs font-medium text-[#cdbfe0]">
                  Company Name
                </label>
                <input
                  disabled={!isAdmin}
                  value={orgName}
                  onChange={(e) => setOrgName(e.target.value)}
                  className="hw-input w-full rounded-lg px-3 py-2 text-sm disabled:opacity-50"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-[#cdbfe0]">
                  Monogram Logo (1–3 letters)
                </label>
                <input
                  disabled={!isAdmin}
                  maxLength={3}
                  value={orgLogo}
                  onChange={(e) => setOrgLogo(e.target.value.toUpperCase())}
                  className="hw-input w-24 rounded-lg px-3 py-2 font-mono text-sm uppercase disabled:opacity-50"
                />
              </div>
              {isAdmin ? (
                <button type="submit" className="btn-coral-gold rounded-lg px-5 py-2 text-sm">
                  {t.actions.save}
                </button>
              ) : (
                <p className="text-xs text-[#cdbfe0]">Only Admins can modify organization identity.</p>
              )}
            </form>
          )}

          {tab === 'appearance' && (
            <div className="max-w-lg space-y-6">
              <h2 className="font-display text-2xl font-bold text-[#f5cf7a]">
                Appearance &amp; Language
              </h2>
              <div className="hw-divider" />

              <div>
                <label className="mb-2 block text-xs font-semibold text-[#fff8ea]">
                  Theme Preference
                </label>
                <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#10061f]/70 p-1">
                  {(['dark', 'system', 'light'] as ThemeMode[]).map((mode) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => {
                        const next = { ...draft, appearance: { ...draft.appearance, theme: mode } };
                        setDraft(next);
                        void saveSettingsPatch(next);
                      }}
                      className={`rounded-md px-4 py-1.5 text-xs font-medium capitalize transition-all ${
                        draft.appearance.theme === mode
                          ? 'bg-gradient-to-r from-[#f5cf7a]/22 to-[#b25cff]/22 text-[#f5cf7a] ring-1 ring-[#f5cf7a]/35'
                          : 'text-[#cdbfe0] hover:text-[#fff8ea]'
                      }`}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-[#cdbfe0]/80">
                  Workspace defaults to the cohesive obsidian, coral &amp; gold theme matching the 3D entry experience.
                </p>
              </div>

              <div>
                <label className="mb-2 block text-xs font-semibold text-[#fff8ea]">
                  Table Density
                </label>
                <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#10061f]/70 p-1">
                  {(['comfortable', 'compact'] as DensityMode[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => {
                        const next = { ...draft, appearance: { ...draft.appearance, density: d } };
                        setDraft(next);
                        void saveSettingsPatch(next);
                      }}
                      className={`rounded-md px-4 py-1.5 text-xs font-medium capitalize transition-all ${
                        draft.appearance.density === d
                          ? 'bg-gradient-to-r from-[#f5cf7a]/22 to-[#b25cff]/22 text-[#f5cf7a] ring-1 ring-[#f5cf7a]/35'
                          : 'text-[#cdbfe0] hover:text-[#fff8ea]'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="mb-2 block text-xs font-semibold text-[#fff8ea]">
                  Interface Language (i18n)
                </label>
                <select
                  value={draft.appearance.language}
                  onChange={(e) => {
                    const next = {
                      ...draft,
                      appearance: { ...draft.appearance, language: e.target.value as LanguageCode },
                    };
                    setDraft(next);
                    void saveSettingsPatch(next);
                  }}
                  className="hw-input w-60 rounded-lg px-3 py-2 text-sm"
                >
                  <option value="en">English</option>
                  <option value="te">తెలుగు (Telugu)</option>
                  <option value="hi">हिन्दी (Hindi)</option>
                </select>
              </div>
            </div>
          )}

          {tab === 'scoring' && (
            <div className="space-y-6">
              <h2 className="font-display text-2xl font-bold text-[#f5cf7a]">
                Scoring Defaults &amp; Synonyms
              </h2>
              <div className="hw-divider" />

              <div className="max-w-lg space-y-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-[#fff8ea]">
                    Default Role Weights
                  </span>
                  <span className={`font-mono tabular-nums ${defaultWeightSum === 100 ? 'text-[#7ff3e1]' : 'text-[#f5cf7a]'}`}>
                    Sum: {defaultWeightSum}%
                  </span>
                </div>
                {(['skills', 'experience', 'education'] as const).map((k) => (
                  <div key={k}>
                    <div className="mb-1 flex justify-between text-xs capitalize text-[#cdbfe0]">
                      <span>{k}</span>
                      <span className="font-mono tabular-nums text-[#fff8ea]">{draft.scoring.defaultWeights[k]}%</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      disabled={!canEdit}
                      value={draft.scoring.defaultWeights[k]}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          scoring: {
                            ...draft.scoring,
                            defaultWeights: {
                              ...draft.scoring.defaultWeights,
                              [k]: Number(e.target.value),
                            },
                          },
                        })
                      }
                      className="w-full accent-[#f5cf7a]"
                    />
                  </div>
                ))}

                <div>
                  <label className="mb-1 block text-xs font-medium text-[#cdbfe0]">
                    Auto-Shortlist Suggestion Threshold ({draft.scoring.autoShortlistThreshold}/100)
                  </label>
                  <input
                    type="range"
                    min={50}
                    max={95}
                    disabled={!canEdit}
                    value={draft.scoring.autoShortlistThreshold}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        scoring: {
                          ...draft.scoring,
                          autoShortlistThreshold: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full accent-[#f5cf7a]"
                  />
                </div>
              </div>

              <div className="border-t border-white/[0.07] pt-5">
                <h3 className="text-sm font-semibold text-[#fff8ea]">
                  Skill Synonym Dictionary
                </h3>
                <p className="mt-1 text-xs text-[#cdbfe0]">
                  Updating synonyms automatically rescores existing candidates across your workspace.
                </p>
                {canEdit && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    <input
                      value={synAlias}
                      onChange={(e) => setSynAlias(e.target.value)}
                      placeholder="Alias (e.g. k8s)"
                      className="hw-input rounded-lg px-3 py-1.5 text-sm"
                    />
                    <input
                      value={synCanon}
                      onChange={(e) => setSynCanon(e.target.value)}
                      placeholder="Canonical (e.g. Kubernetes)"
                      className="hw-input rounded-lg px-3 py-1.5 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!synAlias.trim() || !synCanon.trim()) return;
                        setDraft({
                          ...draft,
                          scoring: {
                            ...draft.scoring,
                            synonyms: [
                              ...draft.scoring.synonyms,
                              { alias: synAlias.trim(), canonical: synCanon.trim() },
                            ],
                          },
                        });
                        setSynAlias('');
                        setSynCanon('');
                      }}
                      className="btn-coral-gold inline-flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add
                    </button>
                  </div>
                )}

                <div className="mt-4 flex flex-wrap gap-2">
                  {draft.scoring.synonyms.map((s, idx) => (
                    <span
                      key={`${s.alias}_${idx}`}
                      className="inline-flex items-center gap-1.5 rounded-md border border-white/[0.1] bg-[#10061f]/60 px-2.5 py-1 text-xs text-[#fff8ea]"
                    >
                      <span className="font-mono text-[#7ff3e1]">{s.alias}</span>
                      <span className="text-[#cdbfe0]">→</span>
                      <span>{s.canonical}</span>
                      {canEdit && (
                        <button
                          type="button"
                          onClick={() =>
                            setDraft({
                              ...draft,
                              scoring: {
                                ...draft.scoring,
                                synonyms: draft.scoring.synonyms.filter((_, i) => i !== idx),
                              },
                            })
                          }
                          aria-label={`Delete synonym ${s.alias}`}
                          className="text-[#cdbfe0] transition-colors hover:text-[#f5cf7a]"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
              </div>

              {canEdit && (
                <button
                  type="button"
                  disabled={defaultWeightSum !== 100}
                  onClick={() => void saveSettingsPatch(draft)}
                  className="btn-coral-gold rounded-lg px-5 py-2 text-sm"
                >
                  {t.actions.save}
                </button>
              )}
            </div>
          )}

          {tab === 'ai' && (
            <div className="max-w-lg space-y-5">
              <h2 className="font-display text-2xl font-bold text-[#f5cf7a]">
                AI Engine &amp; Safety
              </h2>
              <div className="hw-divider" />

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#cdbfe0]">
                  Model Selection
                </label>
                <select
                  disabled={!canEdit}
                  value={draft.ai.model}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      ai: { ...draft.ai, model: e.target.value as AiModelId },
                    })
                  }
                  className="hw-input w-full rounded-lg px-3 py-2 text-sm"
                >
                  <option value="gemini-helium">Gemini Helium (Recommended)</option>
                  <option value="gemini-3.5-flash-lite">Gemini 3.5 Flash Lite (Fast)</option>
                </select>
              </div>

              <div>
                <label className="mb-1.5 block text-xs font-medium text-[#cdbfe0]">
                  Assistant Response Style
                </label>
                <div className="inline-flex rounded-lg border border-white/[0.08] bg-[#10061f]/70 p-1">
                  {(['concise', 'detailed'] as AiResponseStyle[]).map((style) => (
                    <button
                      key={style}
                      type="button"
                      disabled={!canEdit}
                      onClick={() =>
                        setDraft({ ...draft, ai: { ...draft.ai, responseStyle: style } })
                      }
                      className={`rounded-md px-4 py-1.5 text-xs font-medium capitalize transition-all ${
                        draft.ai.responseStyle === style
                          ? 'bg-gradient-to-r from-[#f5cf7a]/22 to-[#b25cff]/22 text-[#f5cf7a] ring-1 ring-[#f5cf7a]/35'
                          : 'text-[#cdbfe0] hover:text-[#fff8ea]'
                      }`}
                    >
                      {style}
                    </button>
                  ))}
                </div>
              </div>

              <label className="glass-subcard flex items-start justify-between gap-4 rounded-xl p-4">
                <div>
                  <div className="text-sm font-medium text-[#fff8ea]">
                    PII Redaction before LLM calls
                  </div>
                  <p className="text-xs text-[#cdbfe0]">
                    Strips emails, phone numbers, addresses, URLs, and names before extraction prompts.
                  </p>
                </div>
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={draft.ai.piiRedaction}
                  onChange={(e) =>
                    setDraft({ ...draft, ai: { ...draft.ai, piiRedaction: e.target.checked } })
                  }
                  className="mt-1 h-4 w-4 accent-[#f5cf7a]"
                />
              </label>

              <label className="glass-subcard flex items-start justify-between gap-4 rounded-xl p-4">
                <div>
                  <div className="text-sm font-medium text-[#fff8ea]">
                    Offline Mock Mode
                  </div>
                  <p className="text-xs text-[#cdbfe0]">
                    Uses deterministic extraction and assistant answers over real workspace data.
                    {!geminiConfigured ? ' (Server live model credentials not detected.)' : ''}
                  </p>
                </div>
                <input
                  type="checkbox"
                  disabled={!canEdit}
                  checked={draft.ai.mockMode}
                  onChange={(e) =>
                    setDraft({ ...draft, ai: { ...draft.ai, mockMode: e.target.checked } })
                  }
                  className="mt-1 h-4 w-4 accent-[#f5cf7a]"
                />
              </label>

              <div className="glass-subcard rounded-xl border-[#f5cf7a]/20 p-4">
                <div className="text-xs font-medium text-[#cdbfe0]">
                  Workspace Token Usage
                </div>
                <div className="mt-1 flex items-baseline justify-between font-mono tabular-nums">
                  <span className="text-xl font-semibold text-[#f5cf7a] glow-gold">
                    {draft.ai.tokensUsed.toLocaleString()} tokens
                  </span>
                  <span className="text-xs text-[#cdbfe0]">
                    {draft.ai.requestsCount} calls
                  </span>
                </div>
              </div>

              {canEdit && (
                <button
                  type="button"
                  onClick={() => void saveSettingsPatch(draft)}
                  className="btn-coral-gold rounded-lg px-5 py-2 text-sm"
                >
                  {t.actions.save}
                </button>
              )}
            </div>
          )}

          {tab === 'notifications' && (
            <div className="max-w-lg space-y-4">
              <h2 className="font-display text-2xl font-bold text-[#f5cf7a]">
                Notifications
              </h2>
              <div className="hw-divider" />
              {[
                { key: 'emailParsingComplete', label: 'Email when resume parsing completes' },
                { key: 'emailHighScoreCandidate', label: 'Email for new high-score candidate' },
                { key: 'inAppParsingComplete', label: 'In-app toast for parsing complete' },
                { key: 'inAppHighScoreCandidate', label: 'In-app alert for high-score candidate' },
              ].map((row) => (
                <label
                  key={row.key}
                  className="glass-subcard flex items-center justify-between rounded-xl px-4 py-3 text-sm"
                >
                  <span className="text-[#fff8ea]">{row.label}</span>
                  <input
                    type="checkbox"
                    checked={draft.notifications[row.key as keyof OrgSettings['notifications']]}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        notifications: {
                          ...draft.notifications,
                          [row.key]: e.target.checked,
                        },
                      })
                    }
                    className="h-4 w-4 accent-[#f5cf7a]"
                  />
                </label>
              ))}
              <button
                type="button"
                onClick={() => void saveSettingsPatch(draft)}
                className="btn-coral-gold rounded-lg px-5 py-2 text-sm"
              >
                {t.actions.save}
              </button>
            </div>
          )}

          {tab === 'privacy' && (
            <div className="space-y-6">
              <h2 className="font-display text-2xl font-bold text-[#f5cf7a]">
                Data Retention, Export &amp; Audit Log
              </h2>
              <div className="hw-divider" />

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    void downloadWithAuth('/api/v1/export?format=json', 'hirewise-export.json')
                  }
                  className="btn-coral-gold inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm"
                >
                  <Download className="h-4 w-4" />
                  Export Workspace JSON
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void downloadWithAuth('/api/v1/export?format=csv', 'hirewise-candidates.csv')
                  }
                  className="btn-ghost-glass inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm font-medium"
                >
                  <Download className="h-4 w-4 text-[#f5cf7a]" />
                  Export Candidates CSV
                </button>
              </div>

              <div className="max-w-xs">
                <label className="mb-1 block text-xs font-medium text-[#cdbfe0]">
                  Auto-delete Retention Period (days)
                </label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    min={30}
                    max={1095}
                    disabled={!isAdmin}
                    value={draft.privacy.retentionDays}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        privacy: { retentionDays: Number(e.target.value) },
                      })
                    }
                    className="hw-input w-full rounded-lg px-3 py-2 font-mono text-sm tabular-nums"
                  />
                  {isAdmin && (
                    <button
                      type="button"
                      onClick={() => void saveSettingsPatch(draft)}
                      className="btn-ghost-glass rounded-lg px-3 py-2 text-xs font-medium"
                    >
                      Save
                    </button>
                  )}
                </div>
              </div>

              <div>
                <h3 className="text-sm font-semibold text-[#fff8ea]">
                  Immutable Audit Log
                </h3>
                <div className="glass-subcard mt-3 max-h-72 divide-y divide-white/[0.06] overflow-y-auto rounded-xl px-4">
                  {auditLogs.map((log) => (
                    <div key={log.id} className="flex flex-col justify-between gap-1 py-2.5 text-xs sm:flex-row">
                      <div>
                        <span className="font-mono text-[#f5cf7a]">
                          {log.action}
                        </span>
                        <span className="mx-2 text-[#f5cf7a]">·</span>
                        <span className="text-[#fff8ea]/90">{log.details}</span>
                        <span className="ml-2 text-[#cdbfe0]/80">({log.actorName})</span>
                      </div>
                      <span className="whitespace-nowrap font-mono tabular-nums text-[#cdbfe0]/75">
                        {new Date(log.createdAt).toLocaleString()}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {tab === 'team' && (
            <div className="space-y-6">
              <h2 className="font-display text-2xl font-bold text-[#f5cf7a]">
                Team Members &amp; Role Access
              </h2>
              <div className="hw-divider" />

              {isAdmin && (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    try {
                      const res = await apiFetch<{ invite: TeamInvite }>('/api/v1/team/invite', {
                        method: 'POST',
                        body: JSON.stringify({ email: inviteEmail, role: inviteRole }),
                      });
                      setInvites((prev) => [res.invite, ...prev]);
                      setInviteEmail('');
                      notify('Invitation created.');
                    } catch (err) {
                      notify(err instanceof Error ? err.message : 'Invite failed', 'error');
                    }
                  }}
                  className="flex flex-wrap gap-2"
                >
                  <input
                    type="email"
                    required
                    value={inviteEmail}
                    onChange={(e) => setInviteEmail(e.target.value)}
                    placeholder="colleague@company.com"
                    className="hw-input min-w-[200px] flex-1 rounded-lg px-3 py-2 text-sm"
                  />
                  <select
                    value={inviteRole}
                    onChange={(e) => setInviteRole(e.target.value as Role)}
                    className="hw-input rounded-lg px-3 py-2 text-sm"
                  >
                    <option value="Admin">Admin</option>
                    <option value="Recruiter">Recruiter</option>
                    <option value="Viewer">Viewer</option>
                  </select>
                  <button type="submit" className="btn-coral-gold rounded-lg px-4 py-2 text-sm">
                    Invite
                  </button>
                </form>
              )}

              <div className="divide-y divide-white/[0.06]">
                {members.map((m) => (
                  <div key={m.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                    <div>
                      <div className="font-medium text-[#fff8ea]">{m.name}</div>
                      <div className="text-xs text-[#cdbfe0]">{m.email}</div>
                    </div>
                    {isAdmin ? (
                      <select
                        value={m.role}
                        onChange={async (e) => {
                          const role = e.target.value as Role;
                          await apiFetch(`/api/v1/team/${m.id}/role`, {
                            method: 'PATCH',
                            body: JSON.stringify({ role }),
                          });
                          setMembers((prev) =>
                            prev.map((x) => (x.id === m.id ? { ...x, role } : x))
                          );
                          notify(`Updated ${m.name} to ${role}.`);
                        }}
                        className="hw-input rounded-lg px-2.5 py-1 text-xs"
                      >
                        <option value="Admin">Admin</option>
                        <option value="Recruiter">Recruiter</option>
                        <option value="Viewer">Viewer</option>
                      </select>
                    ) : (
                      <span className="text-xs font-medium text-[#f5cf7a]">
                        {m.role}
                      </span>
                    )}
                  </div>
                ))}
              </div>

              {invites.length > 0 && (
                <div className="pt-2">
                  <h3 className="text-xs font-semibold text-[#cdbfe0]">Pending Invitations</h3>
                  <div className="mt-2 space-y-2 text-xs">
                    {invites.map((inv) => (
                      <div key={inv.id} className="flex justify-between text-[#cdbfe0]">
                        <span>{inv.email} · {inv.role}</span>
                        <span className="text-[#f5cf7a]">Pending</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'tokens' && (
            <div className="space-y-5">
              <h2 className="font-display text-2xl font-bold text-[#f5cf7a]">
                Personal Integration Tokens
              </h2>
              <p className="text-xs text-[#cdbfe0]">
                Generate scoped bearer tokens for calling the HireWise REST API from your ATS webhooks or CI pipelines.
              </p>
              <div className="hw-divider" />

              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  try {
                    const res = await apiFetch<{
                      token: Omit<ApiToken, 'tokenHash'>;
                      plainTextToken: string;
                    }>('/api/v1/tokens', {
                      method: 'POST',
                      body: JSON.stringify({ name: newTokenName || 'ATS Webhook' }),
                    });
                    setTokens((prev) => [res.token, ...prev]);
                    setRevealedToken(res.plainTextToken);
                    setNewTokenName('');
                    notify('Personal token generated.');
                  } catch (err) {
                    notify(err instanceof Error ? err.message : 'Failed', 'error');
                  }
                }}
                className="flex flex-wrap gap-2"
              >
                <input
                  value={newTokenName}
                  onChange={(e) => setNewTokenName(e.target.value)}
                  placeholder="Token label (e.g. Greenhouse Sync)"
                  className="hw-input min-w-[200px] flex-1 rounded-lg px-3 py-2 text-sm"
                />
                <button type="submit" className="btn-coral-gold rounded-lg px-4 py-2 text-sm">
                  Generate Token
                </button>
              </form>

              {revealedToken && (
                <div className="glass-subcard flex items-center justify-between gap-2 rounded-xl border-[#f5cf7a]/45 p-3">
                  <code className="break-all font-mono text-xs text-[#f5cf7a]">
                    {revealedToken}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(revealedToken);
                      notify('Copied token.');
                    }}
                    className="rounded-lg p-1.5 text-[#cdbfe0] transition-colors hover:text-[#fff8ea]"
                  >
                    <Copy className="h-4 w-4" />
                  </button>
                </div>
              )}

              <div className="divide-y divide-white/[0.06]">
                {tokens.map((tok) => (
                  <div key={tok.id} className="flex items-center justify-between py-3 text-sm">
                    <div>
                      <div className="font-medium text-[#fff8ea]">{tok.name}</div>
                      <div className="font-mono text-xs text-[#cdbfe0]">
                        {tok.tokenPrefix} · {tok.revokedAt ? 'Revoked' : 'Active'}
                      </div>
                    </div>
                    {!tok.revokedAt && (
                      <button
                        type="button"
                        onClick={async () => {
                          await apiFetch(`/api/v1/tokens/${tok.id}`, { method: 'DELETE' });
                          setTokens((prev) =>
                            prev.map((x) =>
                              x.id === tok.id ? { ...x, revokedAt: new Date().toISOString() } : x
                            )
                          );
                          notify('Token revoked.');
                        }}
                        className="text-xs font-semibold text-[#f5cf7a] hover:underline"
                      >
                        Revoke
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
