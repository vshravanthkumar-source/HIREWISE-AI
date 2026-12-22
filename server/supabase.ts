import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { DatabaseSchema } from './seed';

let cachedClient: SupabaseClient | null = null;
let syncTimer: NodeJS.Timeout | null = null;
let syncInFlight = false;
let pendingSyncDb: DatabaseSchema | null = null;
let warnedPublishableKey = false;
let warnedSchemaMissing = false;
let schemaUnavailableUntil = 0;
const SCHEMA_RETRY_COOLDOWN_MS = 5 * 60 * 1000;

function isSchemaMissingError(err: unknown): boolean {
  if (!err) return false;
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code || '') : '';
  const msg =
    typeof err === 'string'
      ? err
      : err instanceof Error
        ? err.message
        : typeof err === 'object' && err !== null && 'message' in err
          ? String((err as { message?: unknown }).message || '')
          : '';
  return (
    code === 'PGRST205' ||
    msg.includes('Could not find the table') ||
    msg.includes('schema cache') ||
    msg.includes('does not exist')
  );
}

function handleSchemaMissing(): void {
  schemaUnavailableUntil = Date.now() + SCHEMA_RETRY_COOLDOWN_MS;
  if (!warnedSchemaMissing) {
    warnedSchemaMissing = true;
    console.warn(
      '[supabase] Tables not found in schema cache. Run supabase/schema.sql in Supabase Dashboard -> SQL Editor ' +
        'to enable cloud sync. Continuing safely with local storage.'
    );
  }
}

export function isSupabaseSyncPaused(): boolean {
  return Date.now() < schemaUnavailableUntil;
}

export function getSupabaseConfig(): { url: string; serviceKey: string } | null {
  const url = process.env.SUPABASE_URL?.trim() || '';
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
  if (!url || !serviceKey) return null;
  if (serviceKey.startsWith('sb_publishable_')) {
    if (!warnedPublishableKey) {
      warnedPublishableKey = true;
      console.warn(
        '[supabase] SUPABASE_SERVICE_ROLE_KEY appears to be a publishable key (sb_publishable_...). ' +
          'Use the server-side Secret key (sb_secret_... or legacy service_role) in AI Studio Secrets.'
      );
    }
    return null;
  }
  return { url, serviceKey };
}

export function isSupabaseConfigured(): boolean {
  return Boolean(getSupabaseConfig());
}

function getClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg) return null;
  if (!cachedClient) {
    cachedClient = createClient(cfg.url, cfg.serviceKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
      },
    });
  }
  return cachedClient;
}

async function deleteRemovedRows(
  client: SupabaseClient,
  table: string,
  pkColumn: string,
  keepIds: string[]
): Promise<void> {
  const { data, error } = await client.from(table).select(pkColumn);
  if (error || !data) return;
  const keepSet = new Set(keepIds);
  const toDelete = (data as unknown as Array<Record<string, string>>)
    .map((row) => row[pkColumn])
    .filter((id) => typeof id === 'string' && !keepSet.has(id));
  if (toDelete.length === 0) return;
  await client.from(table).delete().in(pkColumn, toDelete);
}

/**
 * Loads the full HireWise workspace state from Supabase.
 * Returns:
 *   - DatabaseSchema if organizations already exist in Supabase
 *   - null if Supabase is not configured, tables are empty, or a read fails
 */
export async function loadDatabaseFromSupabase(): Promise<DatabaseSchema | null> {
  const client = getClient();
  if (!client) return null;

  try {
    const { data: orgRows, error: orgErr } = await client.from('organizations').select('*');
    if (orgErr) {
      if (isSchemaMissingError(orgErr)) {
        handleSchemaMissing();
      } else {
        console.error('[supabase] Failed to read organizations:', orgErr.message);
      }
      return null;
    }
    schemaUnavailableUntil = 0;
    warnedSchemaMissing = false;
    if (!orgRows || orgRows.length === 0) {
      return null;
    }

    const [
      usersRes,
      jobsRes,
      candidatesRes,
      interviewsRes,
      settingsRes,
      threadsRes,
      messagesRes,
      auditRes,
      tokensRes,
      invitesRes,
      refreshRes,
    ] = await Promise.all([
      client.from('users').select('*'),
      client.from('jobs').select('data'),
      client.from('candidates').select('data'),
      client.from('interviews').select('data'),
      client.from('org_settings').select('data'),
      client.from('chat_threads').select('data'),
      client.from('chat_messages').select('data'),
      client.from('audit_logs').select('data').order('created_at', { ascending: false }).limit(500),
      client.from('api_tokens').select('*'),
      client.from('invites').select('*'),
      client.from('refresh_tokens').select('*'),
    ]);

    const firstError = [
      usersRes.error,
      jobsRes.error,
      candidatesRes.error,
      interviewsRes.error,
      settingsRes.error,
      threadsRes.error,
      messagesRes.error,
      auditRes.error,
      tokensRes.error,
      invitesRes.error,
      refreshRes.error,
    ].find(Boolean);

    if (firstError) {
      if (isSchemaMissingError(firstError)) {
        handleSchemaMissing();
      } else {
        console.error('[supabase] Partial load error:', firstError.message);
      }
      return null;
    }

    return {
      organizations: orgRows.map((o) => ({
        id: o.id,
        name: o.name,
        logoText: o.logo_text,
        createdAt: o.created_at,
      })),
      users: (usersRes.data || []).map((u) => ({
        id: u.id,
        organizationId: u.organization_id,
        name: u.name,
        email: u.email,
        role: u.role,
        avatarUrl: u.avatar_url || '',
        passwordHash: u.password_hash,
        createdAt: u.created_at,
      })),
      jobs: (jobsRes.data || []).map((r) => r.data),
      candidates: (candidatesRes.data || []).map((r) => r.data),
      interviews: (interviewsRes.data || []).map((r) => r.data),
      settings: (settingsRes.data || []).map((r) => r.data),
      chatThreads: (threadsRes.data || []).map((r) => r.data),
      chatMessages: (messagesRes.data || []).map((r) => r.data),
      auditLogs: (auditRes.data || []).map((r) => r.data),
      apiTokens: (tokensRes.data || []).map((t) => ({
        id: t.id,
        organizationId: t.organization_id,
        userId: t.user_id,
        name: t.name,
        tokenPrefix: t.token_prefix,
        tokenHash: t.token_hash,
        createdAt: t.created_at,
        ...(t.revoked_at ? { revokedAt: t.revoked_at } : {}),
      })),
      invites: (invitesRes.data || []).map((i) => ({
        id: i.id,
        organizationId: i.organization_id,
        email: i.email,
        role: i.role,
        invitedBy: i.invited_by,
        createdAt: i.created_at,
        status: i.status,
      })),
      refreshTokens: (refreshRes.data || []).map((rt) => ({
        token: rt.token,
        userId: rt.user_id,
        expiresAt: rt.expires_at,
      })),
    };
  } catch (err) {
    console.error('[supabase] Unexpected load error:', err instanceof Error ? err.message : err);
    return null;
  }
}

/**
 * Persists a snapshot of the full HireWise database to Supabase in FK-safe order.
 */
export async function syncDatabaseToSupabase(db: DatabaseSchema): Promise<void> {
  const client = getClient();
  if (!client) return;

  const now = new Date().toISOString();

  // 1. Organizations
  if (db.organizations.length > 0) {
    const { error } = await client.from('organizations').upsert(
      db.organizations.map((o) => ({
        id: o.id,
        name: o.name,
        logo_text: o.logoText,
        created_at: o.createdAt,
        updated_at: now,
      })),
      { onConflict: 'id' }
    );
    if (error) {
      if (isSchemaMissingError(error)) {
        handleSchemaMissing();
        return;
      }
      throw new Error(`organizations: ${error.message}`);
    }
  }

  // 2. Users
  if (db.users.length > 0) {
    const { error } = await client.from('users').upsert(
      db.users.map((u) => ({
        id: u.id,
        organization_id: u.organizationId,
        name: u.name,
        email: u.email,
        role: u.role,
        avatar_url: u.avatarUrl || '',
        password_hash: u.passwordHash,
        created_at: u.createdAt,
        updated_at: now,
      })),
      { onConflict: 'id' }
    );
    if (error) throw new Error(`users: ${error.message}`);
  }

  // 3. Jobs
  if (db.jobs.length > 0) {
    const { error } = await client.from('jobs').upsert(
      db.jobs.map((j) => ({
        id: j.id,
        organization_id: j.organizationId,
        title: j.title,
        status: j.status,
        data: j,
        created_at: j.createdAt,
        updated_at: j.updatedAt || now,
      })),
      { onConflict: 'id' }
    );
    if (error) throw new Error(`jobs: ${error.message}`);
  }

  // 4. Candidates
  if (db.candidates.length > 0) {
    const { error } = await client.from('candidates').upsert(
      db.candidates.map((c) => ({
        id: c.id,
        organization_id: c.organizationId,
        job_id: c.jobId,
        status: c.status,
        name: c.profile?.name || '',
        email: c.profile?.email || '',
        total_score: c.score?.total ?? null,
        data: c,
        updated_at: c.updatedAt || now,
      })),
      { onConflict: 'id' }
    );
    if (error) throw new Error(`candidates: ${error.message}`);
  }

  // 5. Interviews
  if (db.interviews.length > 0) {
    const { error } = await client.from('interviews').upsert(
      db.interviews.map((iv) => ({
        id: iv.id,
        organization_id: iv.organizationId,
        candidate_id: iv.candidateId || null,
        job_id: iv.jobId || null,
        status: iv.status || '',
        data: iv,
        updated_at: now,
      })),
      { onConflict: 'id' }
    );
    if (error) throw new Error(`interviews: ${error.message}`);
  }

  // 6. Org settings
  if (db.settings.length > 0) {
    const { error } = await client.from('org_settings').upsert(
      db.settings.map((s) => ({
        organization_id: s.organizationId,
        data: s,
        updated_at: now,
      })),
      { onConflict: 'organization_id' }
    );
    if (error) throw new Error(`org_settings: ${error.message}`);
  }

  // 7. Chat threads & messages
  if (db.chatThreads.length > 0) {
    const { error } = await client.from('chat_threads').upsert(
      db.chatThreads.map((t) => ({
        id: t.id,
        organization_id: t.organizationId,
        user_id: t.userId || null,
        data: t,
        updated_at: t.updatedAt || now,
      })),
      { onConflict: 'id' }
    );
    if (error) throw new Error(`chat_threads: ${error.message}`);
  }

  if (db.chatMessages.length > 0) {
    const { error } = await client.from('chat_messages').upsert(
      db.chatMessages.map((m) => ({
        id: m.id,
        thread_id: m.threadId,
        data: m,
        created_at: m.createdAt || now,
      })),
      { onConflict: 'id' }
    );
    if (error) throw new Error(`chat_messages: ${error.message}`);
  }

  // 8. Audit logs
  if (db.auditLogs.length > 0) {
    const { error } = await client.from('audit_logs').upsert(
      db.auditLogs.slice(0, 500).map((a) => ({
        id: a.id,
        organization_id: a.organizationId,
        data: a,
        created_at: a.createdAt || now,
      })),
      { onConflict: 'id' }
    );
    if (error) throw new Error(`audit_logs: ${error.message}`);
  }

  // 9. API tokens, invites, refresh tokens
  if (db.apiTokens.length > 0) {
    const { error } = await client.from('api_tokens').upsert(
      db.apiTokens.map((t) => ({
        id: t.id,
        organization_id: t.organizationId,
        user_id: t.userId,
        name: t.name,
        token_prefix: t.tokenPrefix,
        token_hash: t.tokenHash,
        created_at: t.createdAt,
        revoked_at: t.revokedAt || null,
      })),
      { onConflict: 'id' }
    );
    if (error) throw new Error(`api_tokens: ${error.message}`);
  }

  if (db.invites.length > 0) {
    const { error } = await client.from('invites').upsert(
      db.invites.map((i) => ({
        id: i.id,
        organization_id: i.organizationId,
        email: i.email,
        role: i.role,
        invited_by: i.invitedBy,
        status: i.status,
        created_at: i.createdAt,
      })),
      { onConflict: 'id' }
    );
    if (error) throw new Error(`invites: ${error.message}`);
  }

  if (db.refreshTokens.length > 0) {
    const { error } = await client.from('refresh_tokens').upsert(
      db.refreshTokens.map((rt) => ({
        token: rt.token,
        user_id: rt.userId,
        expires_at: rt.expiresAt,
      })),
      { onConflict: 'token' }
    );
    if (error) throw new Error(`refresh_tokens: ${error.message}`);
  }

  // Prune deleted records in child-first order
  await deleteRemovedRows(client, 'refresh_tokens', 'token', db.refreshTokens.map((r) => r.token));
  await deleteRemovedRows(client, 'invites', 'id', db.invites.map((i) => i.id));
  await deleteRemovedRows(client, 'api_tokens', 'id', db.apiTokens.map((t) => t.id));
  await deleteRemovedRows(client, 'chat_messages', 'id', db.chatMessages.map((m) => m.id));
  await deleteRemovedRows(client, 'chat_threads', 'id', db.chatThreads.map((t) => t.id));
  await deleteRemovedRows(client, 'interviews', 'id', db.interviews.map((iv) => iv.id));
  await deleteRemovedRows(client, 'candidates', 'id', db.candidates.map((c) => c.id));
  await deleteRemovedRows(client, 'jobs', 'id', db.jobs.map((j) => j.id));
  await deleteRemovedRows(client, 'users', 'id', db.users.map((u) => u.id));
  await deleteRemovedRows(client, 'audit_logs', 'id', db.auditLogs.slice(0, 500).map((a) => a.id));
  schemaUnavailableUntil = 0;
  warnedSchemaMissing = false;
}

/**
 * Debounced background sync to Supabase so synchronous route handlers stay fast.
 */
export function scheduleSupabaseSync(db: DatabaseSchema): void {
  if (!isSupabaseConfigured() || isSupabaseSyncPaused()) return;
  pendingSyncDb = structuredClone(db);
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    void flushSupabaseSync();
  }, 300);
}

async function flushSupabaseSync(): Promise<void> {
  if (syncInFlight || !pendingSyncDb || isSupabaseSyncPaused()) return;
  const snapshot = pendingSyncDb;
  pendingSyncDb = null;
  syncInFlight = true;
  try {
    await syncDatabaseToSupabase(snapshot);
  } catch (err) {
    if (isSchemaMissingError(err)) {
      handleSchemaMissing();
    } else {
      console.error('[supabase] Sync failed:', err instanceof Error ? err.message : err);
    }
  } finally {
    syncInFlight = false;
    if (pendingSyncDb && !isSupabaseSyncPaused()) {
      void flushSupabaseSync();
    }
  }
}
