import fs from 'fs';
import path from 'path';
import type { AuditLogEntry, OrgSettings, PublicUser, User } from '../src/types';
import { createSeedDatabase, type DatabaseSchema } from './seed';
import { enrichCandidateWithV2Fields } from './workflow';
import { enrichCandidateWithV3Fields } from './intelligence';
import {
  isSupabaseConfigured,
  isSupabaseSyncPaused,
  loadDatabaseFromSupabase,
  scheduleSupabaseSync,
  syncDatabaseToSupabase,
} from './supabase';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.join(DATA_DIR, 'hirewise-store.json');

let memoryDb: DatabaseSchema | null = null;

function ensureDir() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

function migrateLegacyCandidates(db: DatabaseSchema) {
  let changed = false;
  if (!Array.isArray(db.interviews)) {
    db.interviews = [];
    changed = true;
  }
  for (let i = 0; i < db.candidates.length; i++) {
    const cand = db.candidates[i];
    const job = db.jobs.find((j) => j.id === cand.jobId);
    if (!cand.insights.pipelineTrace || !cand.insights.evidenceSnippets) {
      if (job) {
        const v2 = enrichCandidateWithV2Fields(
          job,
          cand.resume.rawText,
          cand.profile,
          cand.score.total,
          cand.score.matchedSkills,
          cand.insights.modelVersion,
          cand.insights.summary,
          cand.insights.strengths,
          cand.insights.gaps,
          true
        );
        cand.insights = { ...cand.insights, ...v2 };
        changed = true;
      }
    }
    if (
      !cand.clusterLabel ||
      !cand.verificationChecklist ||
      !cand.resumeVersions ||
      !cand.detectedLanguage ||
      !cand.skillCategories ||
      typeof cand.rerankScore !== 'number'
    ) {
      db.candidates[i] = enrichCandidateWithV3Fields(cand, job);
      changed = true;
    }
  }
  return changed;
}

function writeLocalSnapshot(db: DatabaseSchema): void {
  ensureDir();
  const tmpPath = `${DB_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(db, null, 2), 'utf-8');
  fs.renameSync(tmpPath, DB_PATH);
}

export function getDb(): DatabaseSchema {
  if (memoryDb) return memoryDb;
  ensureDir();
  if (fs.existsSync(DB_PATH)) {
    try {
      const raw = fs.readFileSync(DB_PATH, 'utf-8');
      memoryDb = JSON.parse(raw) as DatabaseSchema;
      if (migrateLegacyCandidates(memoryDb)) {
        saveDb();
      }
      return memoryDb;
    } catch {
      // Fall back to fresh seed if file is corrupted
    }
  }
  memoryDb = createSeedDatabase();
  saveDb();
  return memoryDb;
}

export async function initDb(): Promise<DatabaseSchema> {
  if (!isSupabaseConfigured()) {
    return getDb();
  }
  const remote = await loadDatabaseFromSupabase();
  if (remote) {
    memoryDb = remote;
    const migrated = migrateLegacyCandidates(memoryDb);
    writeLocalSnapshot(memoryDb);
    if (migrated) {
      scheduleSupabaseSync(memoryDb);
    }
    return memoryDb;
  }
  const local = getDb();
  if (isSupabaseSyncPaused()) {
    return local;
  }
  try {
    await syncDatabaseToSupabase(local);
  } catch (err) {
    console.error('[supabase] Initial seed push failed:', err instanceof Error ? err.message : err);
  }
  return local;
}

export function saveDb(): void {
  if (!memoryDb) return;
  writeLocalSnapshot(memoryDb);
  scheduleSupabaseSync(memoryDb);
}

export function resetDbToSeed(): DatabaseSchema {
  memoryDb = createSeedDatabase();
  saveDb();
  return memoryDb;
}

export function toPublicUser(user: User): PublicUser {
  const { passwordHash: _ignored, ...rest } = user;
  return rest;
}

export function getOrgSettings(orgId: string): OrgSettings {
  const db = getDb();
  let s = db.settings.find((item) => item.organizationId === orgId);
  if (!s) {
    s = {
      organizationId: orgId,
      appearance: { theme: 'light', density: 'comfortable', language: 'en' },
      scoring: {
        defaultWeights: { skills: 50, experience: 35, education: 15 },
        autoShortlistThreshold: 82,
        synonyms: [],
      },
      ai: {
        model: 'gemini-helium',
        responseStyle: 'concise',
        piiRedaction: true,
        mockMode: !process.env.GEMINI_API_KEY,
        tokensUsed: 0,
        requestsCount: 0,
      },
      notifications: {
        emailParsingComplete: true,
        emailHighScoreCandidate: true,
        inAppParsingComplete: true,
        inAppHighScoreCandidate: true,
      },
      privacy: {
        retentionDays: 180,
      },
    };
    db.settings.push(s);
    saveDb();
  }
  return s;
}

export function appendAuditLog(entry: Omit<AuditLogEntry, 'id' | 'createdAt'>): AuditLogEntry {
  const db = getDb();
  const full: AuditLogEntry = {
    ...entry,
    id: `aud_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
  };
  db.auditLogs.unshift(full);
  if (db.auditLogs.length > 500) {
    db.auditLogs = db.auditLogs.slice(0, 500);
  }
  saveDb();
  return full;
}
