import 'dotenv/config';
import crypto from 'crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import multer from 'multer';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { z } from 'zod';
import {
  answerResumeQuestion,
  extractJobRequirements,
  extractResumeProfile,
  generateCandidateInsights,
  generateComparisonSummary,
  generateInterviewAgenda,
  generateJobDescription,
  generateMonthlyReport,
  isGeminiConfigured,
  runLiveAssistant,
  runMockAssistant,
  summarizeInterviewFeedback,
} from './server/ai';
import { runEvaluationSuite } from './server/eval';
import {
  analyzeProjectRelevance,
  buildSkillRoadmap,
  checkResumeConsistency,
  computeBulkJobMatrix,
  computeFollowUpReminders,
  computeRerankScore,
  computeSkillDemand,
  enrichCandidateWithV3Fields,
  extractCertifications,
  extractResumeTimeline,
  predictCareerPaths,
  recommendCareerRoles,
} from './server/intelligence';
import { getSampleJobDescription } from './server/workflow';
import {
  appendAuditLog,
  getDb,
  getOrgSettings,
  initDb,
  saveDb,
  toPublicUser,
} from './server/db';
import {
  redactPII,
  scoreCandidateAgainstJob,
} from './server/scoring';
import { hashPassword, verifyPassword } from './server/seed';
import type {
  Candidate,
  CandidateStatus,
  ChatMessage,
  DashboardStats,
  InterviewSchedule,
  Job,
  PublicUser,
  Role,
} from './src/types';

const TOKEN_SECRET =
  process.env.HIREWISE_JWT_SECRET ||
  crypto.createHash('sha256').update(process.cwd() + '_hirewise_secret').digest('hex');

interface AuthedRequest extends Request {
  user?: PublicUser;
}

function signToken(payload: { sub: string; org: string; role: Role; exp: number }): string {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(data)
    .digest('base64url');
  return `${data}.${sig}`;
}

function verifyToken(token: string): { sub: string; org: string; role: Role; exp: number } | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [data, sig] = parts;
  const expected = crypto
    .createHmac('sha256', TOKEN_SECRET)
    .update(data)
    .digest('base64url');
  if (sig.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return null;
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf-8')) as {
      sub: string;
      org: string;
      role: Role;
      exp: number;
    };
    if (Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function issueAuthPair(userId: string, orgId: string, role: Role) {
  const accessToken = signToken({
    sub: userId,
    org: orgId,
    role,
    exp: Date.now() + 1000 * 60 * 60 * 8, // 8h
  });
  const refreshToken = crypto.randomBytes(32).toString('hex');
  const db = getDb();
  db.refreshTokens.push({
    token: refreshToken,
    userId,
    expiresAt: new Date(Date.now() + 1000 * 60 * 60 * 24 * 14).toISOString(),
  });
  if (db.refreshTokens.length > 200) {
    db.refreshTokens = db.refreshTokens.slice(-200);
  }
  saveDb();
  return { accessToken, refreshToken };
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  const token = header?.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) {
    res.status(401).json({ error: 'Authentication required' });
    return;
  }
  const decoded = verifyToken(token);
  if (!decoded) {
    res.status(401).json({ error: 'Invalid or expired session token' });
    return;
  }
  const db = getDb();
  const user = db.users.find(
    (u) => u.id === decoded.sub && u.organizationId === decoded.org
  );
  if (!user) {
    res.status(401).json({ error: 'User account not found' });
    return;
  }
  req.user = toPublicUser(user);
  next();
}

function requireRoles(...roles: Role[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.user || !roles.includes(req.user.role)) {
      res.status(403).json({
        error: `Permission denied. Requires role: ${roles.join(' or ')}.`,
      });
      return;
    }
    next();
  };
}

function escapeCsvCell(value: unknown): string {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Extract plain text from uploaded PDF/DOCX/TXT buffer */
async function extractFileText(file: Express.Multer.File): Promise<{ text: string; fileType: 'pdf' | 'docx' | 'txt' }> {
  const ext = path.extname(file.originalname).toLowerCase();
  if (ext === '.txt' || file.mimetype === 'text/plain') {
    return { text: file.buffer.toString('utf-8'), fileType: 'txt' };
  }
  if (ext === '.docx' || file.mimetype.includes('wordprocessingml')) {
    const mammothMod = await import('mammoth');
    const mammoth = mammothMod.default ?? mammothMod;
    const out = await mammoth.extractRawText({ buffer: file.buffer });
    return { text: out.value || '', fileType: 'docx' };
  }
  if (ext === '.pdf' || file.mimetype === 'application/pdf') {
    const pdfParseMod = await import('pdf-parse');
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const parseFn = (pdfParseMod as any).default ?? pdfParseMod;
    if (typeof parseFn === 'function') {
      const out = await parseFn(file.buffer);
      return { text: out.text || '', fileType: 'pdf' };
    }
    return { text: file.buffer.toString('utf-8'), fileType: 'pdf' };
  }
  throw new Error('Unsupported file format. Please upload PDF, DOCX, or TXT files.');
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10 MB per file
});

// Simple per-user rate limit map for chat endpoint
const chatRateLimit = new Map<string, { count: number; resetAt: number }>();

function recomputeScoresForOrg(orgId: string, jobId?: string) {
  const db = getDb();
  const settings = getOrgSettings(orgId);
  const candidates = db.candidates.filter(
    (c) => c.organizationId === orgId && (!jobId || c.jobId === jobId)
  );
  for (const cand of candidates) {
    const job = db.jobs.find((j) => j.id === cand.jobId && j.organizationId === orgId);
    if (!job) continue;
    cand.score = scoreCandidateAgainstJob({
      organizationId: orgId,
      job,
      candidateId: cand.id,
      profile: cand.profile,
      synonyms: settings.scoring.synonyms,
      modelVersion: cand.score.modelVersion,
    });
    cand.rerankScore = computeRerankScore(cand, job);
    cand.updatedAt = new Date().toISOString();
  }
  saveDb();
}

async function startServer() {
  // Ensure DB is initialized (hydrates from Supabase when configured)
  await initDb();

  const app = express();
  app.use(express.json({ limit: '5mb' }));

  // Health check
  app.get('/api/v1/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'hirewise-ai',
      geminiConfigured: isGeminiConfigured(),
      timestamp: new Date().toISOString(),
    });
  });

  // ---------------- AUTH ----------------
  app.post('/api/v1/auth/register', (req, res) => {
    const schema = z.object({
      name: z.string().min(2),
      email: z.string().email(),
      password: z.string().min(6),
      organizationName: z.string().min(2),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration data' });
      return;
    }
    const db = getDb();
    if (db.users.some((u) => u.email.toLowerCase() === parsed.data.email.toLowerCase())) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    const orgId = `org_${Date.now()}`;
    const org = {
      id: orgId,
      name: parsed.data.organizationName,
      logoText: parsed.data.organizationName
        .split(/\s+/)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() ?? '')
        .join(''),
      createdAt: new Date().toISOString(),
    };
    const user = {
      id: `usr_${Date.now()}`,
      organizationId: orgId,
      name: parsed.data.name,
      email: parsed.data.email.toLowerCase(),
      role: 'Admin' as Role,
      avatarUrl: '',
      passwordHash: hashPassword(parsed.data.password),
      createdAt: new Date().toISOString(),
    };
    db.organizations.push(org);
    db.users.push(user);
    getOrgSettings(orgId);
    saveDb();
    appendAuditLog({
      organizationId: orgId,
      actorId: user.id,
      actorName: user.name,
      action: 'auth.register',
      resourceType: 'organization',
      resourceId: orgId,
      details: `Registered organization "${org.name}"`,
    });
    const tokens = issueAuthPair(user.id, orgId, user.role);
    res.status(201).json({
      user: toPublicUser(user),
      organization: org,
      ...tokens,
    });
  });

  app.post('/api/v1/auth/login', (req, res) => {
    const schema = z.object({
      email: z.string().email(),
      password: z.string().min(1),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid email and password.' });
      return;
    }
    const db = getDb();
    const user = db.users.find(
      (u) => u.email.toLowerCase() === parsed.data.email.toLowerCase()
    );
    if (!user || !verifyPassword(parsed.data.password, user.passwordHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const org = db.organizations.find((o) => o.id === user.organizationId);
    const tokens = issueAuthPair(user.id, user.organizationId, user.role);
    res.json({
      user: toPublicUser(user),
      organization: org,
      ...tokens,
    });
  });

  app.post('/api/v1/auth/refresh', (req, res) => {
    const { refreshToken } = req.body as { refreshToken?: string };
    if (!refreshToken) {
      res.status(400).json({ error: 'Refresh token required' });
      return;
    }
    const db = getDb();
    const recordIndex = db.refreshTokens.findIndex((r) => r.token === refreshToken);
    if (recordIndex === -1) {
      res.status(401).json({ error: 'Invalid refresh token' });
      return;
    }
    const record = db.refreshTokens[recordIndex];
    db.refreshTokens.splice(recordIndex, 1);
    if (new Date(record.expiresAt).getTime() < Date.now()) {
      saveDb();
      res.status(401).json({ error: 'Refresh token expired' });
      return;
    }
    const user = db.users.find((u) => u.id === record.userId);
    if (!user) {
      res.status(401).json({ error: 'User not found' });
      return;
    }
    const pair = issueAuthPair(user.id, user.organizationId, user.role);
    res.json(pair);
  });

  app.post('/api/v1/auth/forgot-password', (req, res) => {
    const email = String(req.body?.email || '');
    console.log(`[HireWise Email Stub] Password reset link dispatched to: ${email}`);
    res.json({
      ok: true,
      message: 'If an account exists for that email, a password reset link has been logged in the server console.',
    });
  });

  app.get('/api/v1/auth/me', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const org = db.organizations.find((o) => o.id === req.user!.organizationId);
    const settings = getOrgSettings(req.user!.organizationId);
    res.json({
      user: req.user,
      organization: org,
      settings,
      geminiConfigured: isGeminiConfigured(),
    });
  });

  app.patch('/api/v1/auth/profile', requireAuth, (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().min(2).optional(),
      email: z.string().email().optional(),
      avatarUrl: z.string().optional(),
      currentPassword: z.string().optional(),
      newPassword: z.string().min(6).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile update' });
      return;
    }
    const db = getDb();
    const user = db.users.find((u) => u.id === req.user!.id);
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    if (parsed.data.name) user.name = parsed.data.name;
    if (parsed.data.email) user.email = parsed.data.email.toLowerCase();
    if (typeof parsed.data.avatarUrl === 'string') user.avatarUrl = parsed.data.avatarUrl;
    if (parsed.data.newPassword) {
      if (!parsed.data.currentPassword || !verifyPassword(parsed.data.currentPassword, user.passwordHash)) {
        res.status(400).json({ error: 'Current password is incorrect.' });
        return;
      }
      user.passwordHash = hashPassword(parsed.data.newPassword);
    }
    saveDb();
    appendAuditLog({
      organizationId: req.user!.organizationId,
      actorId: user.id,
      actorName: user.name,
      action: 'profile.updated',
      resourceType: 'user',
      resourceId: user.id,
      details: 'Updated personal profile settings',
    });
    res.json({ user: toPublicUser(user) });
  });

  app.patch('/api/v1/organization', requireAuth, requireRoles('Admin'), (req: AuthedRequest, res) => {
    const schema = z.object({
      name: z.string().min(2),
      logoText: z.string().min(1).max(3),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid organization details' });
      return;
    }
    const db = getDb();
    const org = db.organizations.find((o) => o.id === req.user!.organizationId);
    if (!org) {
      res.status(404).json({ error: 'Organization not found' });
      return;
    }
    org.name = parsed.data.name;
    org.logoText = parsed.data.logoText.toUpperCase();
    saveDb();
    appendAuditLog({
      organizationId: org.id,
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'organization.updated',
      resourceType: 'organization',
      resourceId: org.id,
      details: `Updated organization name to "${org.name}"`,
    });
    res.json({ organization: org });
  });

  // ---------------- DASHBOARD ----------------
  app.get('/api/v1/dashboard', requireAuth, (req: AuthedRequest, res) => {
    const orgId = req.user!.organizationId;
    const db = getDb();
    const settings = getOrgSettings(orgId);
    const jobs = db.jobs.filter((j) => j.organizationId === orgId);
    const candidates = db.candidates.filter((c) => c.organizationId === orgId);

    const scores = candidates.map((c) => c.score.total);
    const avgScore =
      scores.length > 0
        ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 10) / 10
        : 0;

    const buckets = [
      { range: '0–49', min: 0, max: 49.99, count: 0 },
      { range: '50–64', min: 50, max: 64.99, count: 0 },
      { range: '65–79', min: 65, max: 79.99, count: 0 },
      { range: '80–89', min: 80, max: 89.99, count: 0 },
      { range: '90–100', min: 90, max: 100, count: 0 },
    ];
    for (const s of scores) {
      const b = buckets.find((x) => s >= x.min && s <= x.max);
      if (b) b.count += 1;
    }

    const statuses: CandidateStatus[] = ['new', 'screening', 'shortlisted', 'interview', 'rejected'];
    const statusBreakdown = statuses.map((st) => ({
      status: st,
      count: candidates.filter((c) => c.status === st).length,
    }));

    const stats: DashboardStats = {
      openJobs: jobs.filter((j) => j.status === 'open').length,
      totalJobs: jobs.length,
      candidatesScreened: candidates.length,
      shortlisted: candidates.filter((c) => c.status === 'shortlisted' || c.status === 'interview').length,
      avgScore,
      highScoreCount: candidates.filter(
        (c) => c.score.total >= settings.scoring.autoShortlistThreshold
      ).length,
      scoreDistribution: buckets.map(({ range, count }) => ({ range, count })),
      statusBreakdown,
      recentActivity: db.auditLogs
        .filter((a) => a.organizationId === orgId)
        .slice(0, 8),
    };
    res.json(stats);
  });

  // ---------------- JOBS ----------------
  app.get('/api/v1/jobs', requireAuth, (req: AuthedRequest, res) => {
    const orgId = req.user!.organizationId;
    const db = getDb();
    const jobs = db.jobs
      .filter((j) => j.organizationId === orgId)
      .map((j) => {
        const list = db.candidates.filter((c) => c.organizationId === orgId && c.jobId === j.id);
        return {
          ...j,
          candidateCount: list.length,
          shortlistedCount: list.filter((c) => c.status === 'shortlisted' || c.status === 'interview').length,
          avgScore:
            list.length > 0
              ? Math.round((list.reduce((s, c) => s + c.score.total, 0) / list.length) * 10) / 10
              : 0,
        };
      });
    res.json({ jobs });
  });

  app.get('/api/v1/jobs/sample-jd', requireAuth, (_req, res) => {
    res.json({ description: getSampleJobDescription() });
  });

  app.post('/api/v1/jobs/extract-requirements', requireAuth, requireRoles('Admin', 'Recruiter'), async (req: AuthedRequest, res) => {
    const description = String(req.body?.description || '').trim();
    if (description.length < 20) {
      res.status(400).json({ error: 'Paste at least 20 characters of job description text.' });
      return;
    }
    try {
      const settings = getOrgSettings(req.user!.organizationId);
      const out = await extractJobRequirements({ description, settings });
      appendAuditLog({
        organizationId: req.user!.organizationId,
        actorId: req.user!.id,
        actorName: req.user!.name,
        action: 'job.jd_extracted',
        resourceType: 'job_draft',
        resourceId: 'jd_parse',
        details: `Auto-extracted ${out.extracted.requiredSkills.length} required skills from JD`,
        modelVersion: out.modelVersion,
      });
      res.json(out);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to extract requirements from JD',
      });
    }
  });

  app.post('/api/v1/jobs/generate-jd', requireAuth, requireRoles('Admin', 'Recruiter'), async (req: AuthedRequest, res) => {
    const schema = z.object({
      title: z.string().min(2),
      department: z.string().default('Engineering'),
      location: z.string().default('Hybrid'),
      skills: z.array(z.string()).default([]),
      minYears: z.number().min(0).max(30).default(4),
      educationLevel: z.string().default("Bachelor's"),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Provide at least a job title (2+ characters) to generate a description.' });
      return;
    }
    try {
      const settings = getOrgSettings(req.user!.organizationId);
      const out = await generateJobDescription({ ...parsed.data, settings });
      appendAuditLog({
        organizationId: req.user!.organizationId,
        actorId: req.user!.id,
        actorName: req.user!.name,
        action: 'job.jd_generated',
        resourceType: 'job_draft',
        resourceId: 'jd_gen',
        details: `Generated JD draft for "${parsed.data.title}"`,
        modelVersion: out.modelVersion,
      });
      res.json(out);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to generate job description',
      });
    }
  });

  const jobPayloadSchema = z.object({
    title: z.string().min(2),
    department: z.string().min(1).default('Engineering'),
    location: z.string().min(1).default('Hybrid'),
    description: z.string().min(10),
    requiredSkills: z.array(z.string().min(1)).min(1),
    niceToHaveSkills: z.array(z.string()).default([]),
    minYears: z.number().min(0).max(30),
    educationLevel: z.enum(['High School', 'Associate', "Bachelor's", "Master's", 'PhD']),
    weights: z.object({
      skills: z.number().min(0).max(100),
      experience: z.number().min(0).max(100),
      education: z.number().min(0).max(100),
    }),
    status: z.enum(['open', 'paused', 'archived']).default('open'),
  });

  app.post('/api/v1/jobs', requireAuth, requireRoles('Admin', 'Recruiter'), (req: AuthedRequest, res) => {
    const parsed = jobPayloadSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid job fields' });
      return;
    }
    const { weights } = parsed.data;
    if (Math.round(weights.skills + weights.experience + weights.education) !== 100) {
      res.status(400).json({ error: 'Scoring weights must sum to exactly 100%.' });
      return;
    }
    const now = new Date().toISOString();
    const job: Job = {
      id: `job_${Date.now()}`,
      organizationId: req.user!.organizationId,
      ...parsed.data,
      createdAt: now,
      updatedAt: now,
    };
    const db = getDb();
    db.jobs.unshift(job);
    saveDb();
    appendAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'job.created',
      resourceType: 'job',
      resourceId: job.id,
      details: `Created "${job.title}" (${weights.skills}/${weights.experience}/${weights.education})`,
    });
    res.status(201).json({ job });
  });

  app.patch('/api/v1/jobs/:id', requireAuth, requireRoles('Admin', 'Recruiter'), (req: AuthedRequest, res) => {
    const db = getDb();
    const job = db.jobs.find(
      (j) => j.id === req.params.id && j.organizationId === req.user!.organizationId
    );
    if (!job) {
      res.status(404).json({ error: 'Job not found' });
      return;
    }
    const parsed = jobPayloadSchema.partial().safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid job update' });
      return;
    }
    if (parsed.data.weights) {
      const sum = parsed.data.weights.skills + parsed.data.weights.experience + parsed.data.weights.education;
      if (Math.round(sum) !== 100) {
        res.status(400).json({ error: 'Scoring weights must sum to exactly 100%.' });
        return;
      }
    }
    Object.assign(job, parsed.data, { updatedAt: new Date().toISOString() });
    saveDb();
    recomputeScoresForOrg(req.user!.organizationId, job.id);
    appendAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'job.updated',
      resourceType: 'job',
      resourceId: job.id,
      details: `Updated "${job.title}" and rescored pipeline`,
    });
    res.json({ job });
  });

  app.delete('/api/v1/jobs/:id', requireAuth, requireRoles('Admin', 'Recruiter'), (req: AuthedRequest, res) => {
    const db = getDb();
    const idx = db.jobs.findIndex(
      (j) => j.id === req.params.id && j.organizationId === req.user!.organizationId
    );
    if (idx === -1) {
      res.status(404).json({ error: 'Job not found' });
      return;
    }
    const [removed] = db.jobs.splice(idx, 1);
    db.candidates = db.candidates.filter(
      (c) => !(c.organizationId === req.user!.organizationId && c.jobId === removed.id)
    );
    saveDb();
    appendAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'job.deleted',
      resourceType: 'job',
      resourceId: removed.id,
      details: `Deleted "${removed.title}" and associated candidates`,
    });
    res.json({ ok: true });
  });

  // ---------------- CANDIDATES & RANKINGS ----------------
  app.get('/api/v1/candidates', requireAuth, (req: AuthedRequest, res) => {
    const orgId = req.user!.organizationId;
    const { jobId, status, search, minScore, maxScore, skill, minYears, cluster } = req.query as Record<string, string | undefined>;
    const db = getDb();
    let list = db.candidates
      .filter((c) => c.organizationId === orgId)
      .map((c) => {
        const job = db.jobs.find((j) => j.id === c.jobId);
        return { ...c, rerankScore: computeRerankScore(c, job) };
      });
    if (jobId && jobId !== 'all') list = list.filter((c) => c.jobId === jobId);
    if (status && status !== 'all') list = list.filter((c) => c.status === status);
    if (cluster && cluster !== 'all') list = list.filter((c) => c.clusterLabel === cluster);
    if (minScore) list = list.filter((c) => c.score.total >= Number(minScore));
    if (maxScore) list = list.filter((c) => c.score.total <= Number(maxScore));
    if (minYears) list = list.filter((c) => c.profile.totalYears >= Number(minYears));
    if (skill) {
      const sk = skill.toLowerCase();
      list = list.filter(
        (c) =>
          c.profile.skills.some((s) => s.toLowerCase().includes(sk)) ||
          c.score.matchedSkills.some((s) => s.toLowerCase().includes(sk))
      );
    }
    if (search) {
      const q = search.toLowerCase();
      list = list.filter(
        (c) =>
          c.profile.name.toLowerCase().includes(q) ||
          c.profile.email.toLowerCase().includes(q) ||
          c.profile.skills.some((s) => s.toLowerCase().includes(q)) ||
          (c.clusterLabel || '').toLowerCase().includes(q) ||
          c.insights.oneLineInsight.toLowerCase().includes(q)
      );
    }
    list.sort((a, b) => b.score.total - a.score.total);
    res.json({ candidates: list });
  });

  app.get('/api/v1/jobs/:id/rankings', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const job = db.jobs.find(
      (j) => j.id === req.params.id && j.organizationId === req.user!.organizationId
    );
    if (!job) {
      res.status(404).json({ error: 'Job not found' });
      return;
    }
    const candidates = db.candidates
      .filter((c) => c.organizationId === req.user!.organizationId && c.jobId === job.id)
      .map((c) => ({ ...c, rerankScore: computeRerankScore(c, job) }))
      .sort((a, b) => b.score.total - a.score.total);
    res.json({ job, rankings: candidates });
  });

  app.get('/api/v1/candidates/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const cand = db.candidates.find(
      (c) => c.id === req.params.id && c.organizationId === req.user!.organizationId
    );
    if (!cand) {
      res.status(404).json({ error: 'Candidate not found' });
      return;
    }
    const orgJobs = db.jobs.filter((j) => j.organizationId === req.user!.organizationId);
    const job = orgJobs.find((j) => j.id === cand.jobId);
    const settings = getOrgSettings(req.user!.organizationId);
    const enriched = enrichCandidateWithV3Fields(cand, job);
    const careerRecommendations = recommendCareerRoles(enriched, orgJobs, settings.scoring.synonyms);
    const timeline = extractResumeTimeline(enriched);
    const projectRelevance = analyzeProjectRelevance(enriched, job);
    const consistencyIssues = checkResumeConsistency(enriched);
    const careerPaths = predictCareerPaths(enriched);
    const skillRoadmap = buildSkillRoadmap(enriched.score.missingSkills, job?.niceToHaveSkills ?? []);
    const certifications = extractCertifications(enriched);
    res.json({
      candidate: enriched,
      job,
      careerRecommendations,
      timeline,
      projectRelevance,
      consistencyIssues,
      careerPaths,
      skillRoadmap,
      certifications,
    });
  });

  app.post('/api/v1/candidates/:id/qa', requireAuth, async (req: AuthedRequest, res) => {
    const question = String(req.body?.question || '').trim();
    if (question.length < 3) {
      res.status(400).json({ error: 'Enter a question about this resume (3+ characters).' });
      return;
    }
    const db = getDb();
    const cand = db.candidates.find(
      (c) => c.id === req.params.id && c.organizationId === req.user!.organizationId
    );
    if (!cand) {
      res.status(404).json({ error: 'Candidate not found' });
      return;
    }
    try {
      const settings = getOrgSettings(req.user!.organizationId);
      const out = await answerResumeQuestion({ candidate: cand, question, settings });
      res.json(out);
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Unable to answer resume question',
      });
    }
  });

  app.patch('/api/v1/candidates/:id/verification/:itemId', requireAuth, requireRoles('Admin', 'Recruiter'), (req: AuthedRequest, res) => {
    const schema = z.object({
      status: z.enum(['pending', 'verified', 'follow_up']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid verification status' });
      return;
    }
    const db = getDb();
    const idx = db.candidates.findIndex(
      (c) => c.id === req.params.id && c.organizationId === req.user!.organizationId
    );
    if (idx === -1) {
      res.status(404).json({ error: 'Candidate not found' });
      return;
    }
    const cand = enrichCandidateWithV3Fields(
      db.candidates[idx],
      db.jobs.find((j) => j.id === db.candidates[idx].jobId)
    );
    const list = cand.verificationChecklist ?? [];
    const target = list.find((v) => v.id === req.params.itemId);
    if (!target) {
      res.status(404).json({ error: 'Verification item not found' });
      return;
    }
    target.status = parsed.data.status;
    cand.updatedAt = new Date().toISOString();
    db.candidates[idx] = cand;
    saveDb();
    appendAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'candidate.verification_updated',
      resourceType: 'candidate',
      resourceId: cand.id,
      details: `Marked "${target.claim.slice(0, 60)}" as ${parsed.data.status}`,
    });
    res.json({ candidate: cand });
  });

  app.post(
    '/api/v1/candidates/:id/versions',
    requireAuth,
    requireRoles('Admin', 'Recruiter'),
    upload.single('file'),
    async (req: AuthedRequest, res) => {
      const db = getDb();
      const orgId = req.user!.organizationId;
      const idx = db.candidates.findIndex(
        (c) => c.id === req.params.id && c.organizationId === orgId
      );
      if (idx === -1) {
        res.status(404).json({ error: 'Candidate not found' });
        return;
      }
      const file = req.file;
      if (!file) {
        res.status(400).json({ error: 'Attach a PDF, DOCX, or TXT file.' });
        return;
      }
      const existing = db.candidates[idx];
      const job = db.jobs.find((j) => j.id === existing.jobId);
      if (!job) {
        res.status(404).json({ error: 'Associated job not found' });
        return;
      }
      try {
        const settings = getOrgSettings(orgId);
        const { text: rawText, fileType } = await extractFileText(file);
        if (!rawText || rawText.trim().length < 20) {
          res.status(400).json({ error: 'Could not extract readable text from file.' });
          return;
        }
        const fileHash = crypto.createHash('sha256').update(rawText).digest('hex');
        const redactedText = redactPII(rawText, existing.profile.name);
        const { profile, modelVersion } = await extractResumeProfile({
          textForLlm: settings.ai.piiRedaction ? redactedText : rawText,
          rawText,
          fileName: file.originalname,
          settings,
        });
        // Keep candidate identity email if parsed fallback differed
        if (!profile.email || profile.email.endsWith('@candidate.local')) {
          profile.email = existing.profile.email;
        }
        const prevSkills = new Set(existing.profile.skills.map((s) => s.toLowerCase()));
        const addedSkills = profile.skills.filter((s) => !prevSkills.has(s.toLowerCase()));
        const newScore = scoreCandidateAgainstJob({
          organizationId: orgId,
          job,
          candidateId: existing.id,
          profile,
          synonyms: settings.scoring.synonyms,
          modelVersion,
        });
        const newInsights = await generateCandidateInsights({
          job,
          profile,
          score: newScore,
          settings,
          rawText,
        });
        const now = new Date().toISOString();
        const prevVersions = existing.resumeVersions ?? [
          {
            version: 1,
            fileName: existing.resume.fileName,
            fileHash: existing.resume.fileHash,
            rawText: existing.resume.rawText,
            scoreTotal: existing.score.total,
            addedSkills: existing.profile.skills,
            uploadedAt: existing.resume.uploadedAt,
            note: 'Initial screening upload',
          },
        ];
        const nextVersionNum = prevVersions.length + 1;
        const nextVersion = {
          version: nextVersionNum,
          fileName: file.originalname,
          fileHash,
          rawText,
          scoreTotal: newScore.total,
          addedSkills,
          uploadedAt: now,
          note: String(req.body?.note || `Updated resume v${nextVersionNum}`),
        };
        const updatedBase: Candidate = {
          ...existing,
          profile,
          resume: {
            id: `res_${existing.id}_v${nextVersionNum}`,
            fileName: file.originalname,
            fileType,
            fileSize: file.size,
            fileHash,
            rawText,
            redactedText: redactPII(rawText, profile.name),
            parseStatus: 'scored',
            uploadedAt: now,
          },
          score: newScore,
          insights: newInsights,
          resumeVersions: [...prevVersions, nextVersion],
          detectedLanguage: undefined,
          skillCategories: undefined,
          clusterLabel: undefined,
          improvementSuggestions: undefined,
          updatedAt: now,
        };
        const enriched = enrichCandidateWithV3Fields(updatedBase, job);
        db.candidates[idx] = enriched;
        saveDb();
        appendAuditLog({
          organizationId: orgId,
          actorId: req.user!.id,
          actorName: req.user!.name,
          action: 'candidate.resume_version_uploaded',
          resourceType: 'candidate',
          resourceId: existing.id,
          details: `Uploaded resume v${nextVersionNum} (${file.originalname}); score ${existing.score.total.toFixed(1)} → ${newScore.total.toFixed(1)}`,
          modelVersion,
        });
        const orgJobs = db.jobs.filter((j) => j.organizationId === orgId);
        res.status(201).json({
          candidate: enriched,
          careerRecommendations: recommendCareerRoles(enriched, orgJobs, settings.scoring.synonyms),
        });
      } catch (err) {
        res.status(500).json({
          error: err instanceof Error ? err.message : 'Failed to process updated resume version',
        });
      }
    }
  );

  app.patch('/api/v1/candidates/:id/status', requireAuth, requireRoles('Admin', 'Recruiter'), (req: AuthedRequest, res) => {
    const schema = z.object({
      status: z.enum(['new', 'screening', 'shortlisted', 'interview', 'rejected']),
      reason: z.string().optional(),
      viaAi: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid status' });
      return;
    }
    const db = getDb();
    const cand = db.candidates.find(
      (c) => c.id === req.params.id && c.organizationId === req.user!.organizationId
    );
    if (!cand) {
      res.status(404).json({ error: 'Candidate not found' });
      return;
    }
    const prev = cand.status;
    cand.status = parsed.data.status;
    cand.updatedAt = new Date().toISOString();
    cand.statusEvents.unshift({
      id: `evt_${Date.now()}`,
      fromStatus: prev,
      toStatus: parsed.data.status,
      actorId: req.user!.id,
      actorName: req.user!.name,
      reason: parsed.data.reason,
      viaAi: parsed.data.viaAi,
      createdAt: cand.updatedAt,
    });
    saveDb();
    appendAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'candidate.status_changed',
      resourceType: 'candidate',
      resourceId: cand.id,
      details: `Changed ${cand.profile.name} from ${prev} → ${parsed.data.status}${parsed.data.viaAi ? ' (confirmed AI suggestion)' : ''}`,
    });
    res.json({ candidate: cand });
  });

  app.post('/api/v1/candidates/bulk-status', requireAuth, requireRoles('Admin', 'Recruiter'), (req: AuthedRequest, res) => {
    const schema = z.object({
      ids: z.array(z.string()).min(1),
      status: z.enum(['new', 'screening', 'shortlisted', 'interview', 'rejected']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid bulk status request' });
      return;
    }
    const db = getDb();
    let updated = 0;
    const now = new Date().toISOString();
    for (const id of parsed.data.ids) {
      const cand = db.candidates.find(
        (c) => c.id === id && c.organizationId === req.user!.organizationId
      );
      if (!cand) continue;
      const prev = cand.status;
      cand.status = parsed.data.status;
      cand.updatedAt = now;
      cand.statusEvents.unshift({
        id: `evt_${Date.now()}_${updated}`,
        fromStatus: prev,
        toStatus: parsed.data.status,
        actorId: req.user!.id,
        actorName: req.user!.name,
        reason: 'Bulk recruiter action',
        createdAt: now,
      });
      updated += 1;
    }
    saveDb();
    appendAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'candidates.bulk_status',
      resourceType: 'candidate_batch',
      resourceId: `${updated}_items`,
      details: `Bulk updated ${updated} candidates to ${parsed.data.status}`,
    });
    res.json({ updated });
  });

  app.post('/api/v1/candidates/:id/notes', requireAuth, requireRoles('Admin', 'Recruiter'), (req: AuthedRequest, res) => {
    const content = String(req.body?.content || '').trim();
    if (!content) {
      res.status(400).json({ error: 'Note text cannot be empty.' });
      return;
    }
    const db = getDb();
    const cand = db.candidates.find(
      (c) => c.id === req.params.id && c.organizationId === req.user!.organizationId
    );
    if (!cand) {
      res.status(404).json({ error: 'Candidate not found' });
      return;
    }
    const note = {
      id: `note_${Date.now()}`,
      authorId: req.user!.id,
      authorName: req.user!.name,
      content,
      createdAt: new Date().toISOString(),
    };
    cand.notes.unshift(note);
    cand.updatedAt = note.createdAt;
    saveDb();
    res.status(201).json({ note });
  });

  app.delete('/api/v1/candidates/:id', requireAuth, requireRoles('Admin', 'Recruiter'), (req: AuthedRequest, res) => {
    const db = getDb();
    const idx = db.candidates.findIndex(
      (c) => c.id === req.params.id && c.organizationId === req.user!.organizationId
    );
    if (idx === -1) {
      res.status(404).json({ error: 'Candidate not found' });
      return;
    }
    const [removed] = db.candidates.splice(idx, 1);
    saveDb();
    appendAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'candidate.deleted',
      resourceType: 'candidate',
      resourceId: removed.id,
      details: `Deleted candidate record for ${removed.profile.name} (GDPR request)`,
    });
    res.json({ ok: true });
  });

  // ---------------- RESUME UPLOAD PIPELINE ----------------
  app.post(
    '/api/v1/jobs/:id/upload',
    requireAuth,
    requireRoles('Admin', 'Recruiter'),
    upload.array('files', 10),
    async (req: AuthedRequest, res) => {
      const db = getDb();
      const orgId = req.user!.organizationId;
      const job = db.jobs.find((j) => j.id === req.params.id && j.organizationId === orgId);
      if (!job) {
        res.status(404).json({ error: 'Target job not found' });
        return;
      }
      const settings = getOrgSettings(orgId);
      const files = (req.files as Express.Multer.File[]) ?? [];
      if (files.length === 0) {
        res.status(400).json({ error: 'No resume files received.' });
        return;
      }

      const results: Array<{
        fileName: string;
        status: 'scored' | 'duplicate' | 'failed';
        candidate?: Candidate;
        error?: string;
      }> = [];

      for (const file of files) {
        try {
          const { text: rawText, fileType } = await extractFileText(file);
          if (!rawText || rawText.trim().length < 20) {
            throw new Error('Could not extract readable text from file (check if scanned image PDF).');
          }
          const fileHash = crypto.createHash('sha256').update(rawText).digest('hex');
          const dupByHash = db.candidates.find(
            (c) =>
              c.organizationId === orgId &&
              c.jobId === job.id &&
              c.resume.fileHash === fileHash
          );
          if (dupByHash) {
            results.push({
              fileName: file.originalname,
              status: 'duplicate',
              error: `Duplicate resume matches ${dupByHash.profile.name} (same file hash).`,
            });
            continue;
          }

          const redactedText = redactPII(rawText);
          const textForLlm = settings.ai.piiRedaction ? redactedText : rawText;

          const { profile, modelVersion } = await extractResumeProfile({
            textForLlm,
            rawText,
            fileName: file.originalname,
            settings,
          });

          const dupByEmail = db.candidates.find(
            (c) =>
              c.organizationId === orgId &&
              c.jobId === job.id &&
              c.profile.email.toLowerCase() === profile.email.toLowerCase()
          );
          if (dupByEmail) {
            results.push({
              fileName: file.originalname,
              status: 'duplicate',
              error: `Duplicate candidate email (${profile.email}) already in pipeline.`,
            });
            continue;
          }

          const candidateId = `cand_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
          const score = scoreCandidateAgainstJob({
            organizationId: orgId,
            job,
            candidateId,
            profile,
            synonyms: settings.scoring.synonyms,
            modelVersion,
          });
          const insights = await generateCandidateInsights({
            job,
            profile,
            score,
            settings,
            rawText,
          });

          const now = new Date().toISOString();
          const candidate = enrichCandidateWithV3Fields(
            {
              id: candidateId,
              organizationId: orgId,
              jobId: job.id,
              status: 'new',
              profile,
              anonymizedBucket: ['Cohort A', 'Cohort B', 'Cohort C'][db.candidates.length % 3],
              resume: {
                id: `res_${candidateId}`,
                fileName: file.originalname,
                fileType,
                fileSize: file.size,
                fileHash,
                rawText,
                redactedText: redactPII(rawText, profile.name),
                parseStatus: 'scored',
                uploadedAt: now,
              },
              score,
              insights,
              notes: [],
              statusEvents: [
                {
                  id: `evt_${candidateId}`,
                  fromStatus: null,
                  toStatus: 'new',
                  actorId: req.user!.id,
                  actorName: req.user!.name,
                  reason: `Parsed via ${modelVersion}${settings.ai.piiRedaction ? ' with PII redaction' : ''}`,
                  createdAt: now,
                },
              ],
              createdAt: now,
              updatedAt: now,
            },
            job
          );

          db.candidates.unshift(candidate);
          saveDb();
          appendAuditLog({
            organizationId: orgId,
            actorId: req.user!.id,
            actorName: req.user!.name,
            action: 'resume.scored',
            resourceType: 'candidate',
            resourceId: candidate.id,
            details: `Scored ${profile.name} (${score.total.toFixed(1)}/100) for ${job.title}`,
            modelVersion,
          });
          results.push({ fileName: file.originalname, status: 'scored', candidate });
        } catch (err) {
          results.push({
            fileName: file.originalname,
            status: 'failed',
            error: err instanceof Error ? err.message : 'Parsing failed',
          });
        }
      }

      res.json({ results });
    }
  );

  // ---------------- INTERVIEWS & NOTIFICATIONS ----------------
  app.get('/api/v1/interviews', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const orgId = req.user!.organizationId;
    const statusFilter = req.query.status as string | undefined;
    let list = (db.interviews ?? []).filter((i) => i.organizationId === orgId);
    if (statusFilter && statusFilter !== 'all') {
      list = list.filter((i) => i.status === statusFilter);
    }
    list.sort((a, b) => new Date(a.scheduledAt).getTime() - new Date(b.scheduledAt).getTime());
    res.json({ interviews: list });
  });

  app.post('/api/v1/interviews', requireAuth, requireRoles('Admin', 'Recruiter'), (req: AuthedRequest, res) => {
    const schema = z.object({
      candidateId: z.string().min(1),
      stage: z.enum(['Phone Screen', 'Technical', 'System Design', 'Hiring Manager', 'Final Panel']),
      scheduledAt: z.string().min(8),
      durationMins: z.number().min(15).max(240).default(45),
      interviewer: z.string().min(1),
      meetingLink: z.string().optional().default(''),
      notes: z.string().optional().default(''),
      sendNotification: z.boolean().optional().default(false),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid interview fields' });
      return;
    }
    const db = getDb();
    const orgId = req.user!.organizationId;
    const cand = db.candidates.find((c) => c.id === parsed.data.candidateId && c.organizationId === orgId);
    if (!cand) {
      res.status(404).json({ error: 'Candidate not found' });
      return;
    }
    const job = db.jobs.find((j) => j.id === cand.jobId);
    const now = new Date().toISOString();
    const interview: InterviewSchedule = {
      id: `int_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      organizationId: orgId,
      candidateId: cand.id,
      candidateName: cand.profile.name,
      candidateEmail: cand.profile.email,
      jobId: cand.jobId,
      jobTitle: job?.title ?? 'Open Role',
      stage: parsed.data.stage,
      scheduledAt: parsed.data.scheduledAt,
      durationMins: parsed.data.durationMins,
      interviewer: parsed.data.interviewer,
      meetingLink:
        parsed.data.meetingLink.trim() ||
        `https://meet.meridiansystems.io/${cand.id.slice(-4)}-${Date.now().toString(36).slice(-4)}`,
      notes: parsed.data.notes.trim(),
      status: 'scheduled',
      notificationSentAt: parsed.data.sendNotification ? now : undefined,
      createdAt: now,
    };
    if (!Array.isArray(db.interviews)) db.interviews = [];
    db.interviews.push(interview);

    if (cand.status !== 'interview' && cand.status !== 'rejected') {
      const prev = cand.status;
      cand.status = 'interview';
      cand.updatedAt = now;
      cand.statusEvents.unshift({
        id: `evt_int_${Date.now()}`,
        fromStatus: prev,
        toStatus: 'interview',
        actorId: req.user!.id,
        actorName: req.user!.name,
        reason: `Scheduled ${interview.stage} interview with ${interview.interviewer}`,
        createdAt: now,
      });
    }
    saveDb();
    appendAuditLog({
      organizationId: orgId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: parsed.data.sendNotification ? 'interview.scheduled_and_notified' : 'interview.scheduled',
      resourceType: 'interview',
      resourceId: interview.id,
      details: `Scheduled ${interview.stage} for ${cand.profile.name}${parsed.data.sendNotification ? ' (email notification queued)' : ''}`,
    });
    res.status(201).json({ interview });
  });

  app.patch('/api/v1/interviews/:id', requireAuth, requireRoles('Admin', 'Recruiter'), (req: AuthedRequest, res) => {
    const schema = z.object({
      status: z.enum(['scheduled', 'completed', 'cancelled']).optional(),
      scheduledAt: z.string().optional(),
      notes: z.string().optional(),
      interviewer: z.string().optional(),
      meetingLink: z.string().optional(),
      sendNotification: z.boolean().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid interview update' });
      return;
    }
    const db = getDb();
    const orgId = req.user!.organizationId;
    const item = (db.interviews ?? []).find((i) => i.id === req.params.id && i.organizationId === orgId);
    if (!item) {
      res.status(404).json({ error: 'Interview not found' });
      return;
    }
    const { sendNotification, ...rest } = parsed.data;
    Object.assign(item, rest);
    if (sendNotification) {
      item.notificationSentAt = new Date().toISOString();
    }
    saveDb();
    appendAuditLog({
      organizationId: orgId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: sendNotification ? 'interview.notification_sent' : 'interview.updated',
      resourceType: 'interview',
      resourceId: item.id,
      details: sendNotification
        ? `Sent email invite notification to ${item.candidateEmail} (SMTP stub)`
        : `Updated ${item.stage} interview for ${item.candidateName} (${item.status})`,
    });
    res.json({ interview: item });
  });

  app.delete('/api/v1/interviews/:id', requireAuth, requireRoles('Admin', 'Recruiter'), (req: AuthedRequest, res) => {
    const db = getDb();
    const orgId = req.user!.organizationId;
    const idx = (db.interviews ?? []).findIndex((i) => i.id === req.params.id && i.organizationId === orgId);
    if (idx === -1) {
      res.status(404).json({ error: 'Interview not found' });
      return;
    }
    const [removed] = db.interviews.splice(idx, 1);
    saveDb();
    appendAuditLog({
      organizationId: orgId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'interview.deleted',
      resourceType: 'interview',
      resourceId: removed.id,
      details: `Removed ${removed.stage} interview for ${removed.candidateName}`,
    });
    res.json({ ok: true });
  });

  app.post('/api/v1/interviews/:id/agenda', requireAuth, requireRoles('Admin', 'Recruiter'), async (req: AuthedRequest, res) => {
    const db = getDb();
    const orgId = req.user!.organizationId;
    const item = (db.interviews ?? []).find((i) => i.id === req.params.id && i.organizationId === orgId);
    if (!item) {
      res.status(404).json({ error: 'Interview not found' });
      return;
    }
    const cand = db.candidates.find((c) => c.id === item.candidateId && c.organizationId === orgId);
    if (!cand) {
      res.status(404).json({ error: 'Candidate not found' });
      return;
    }
    try {
      const settings = getOrgSettings(orgId);
      const out = await generateInterviewAgenda({
        candidate: cand,
        stage: item.stage,
        durationMins: item.durationMins,
        settings,
      });
      item.agenda = out.agenda;
      saveDb();
      res.json({ interview: item, modelVersion: out.modelVersion });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to generate agenda' });
    }
  });

  app.post('/api/v1/interviews/:id/summarize-feedback', requireAuth, requireRoles('Admin', 'Recruiter'), async (req: AuthedRequest, res) => {
    const rawNotes = String(req.body?.rawNotes || '').trim();
    if (rawNotes.length < 10) {
      res.status(400).json({ error: 'Paste at least 10 characters of raw interviewer notes.' });
      return;
    }
    const db = getDb();
    const orgId = req.user!.organizationId;
    const item = (db.interviews ?? []).find((i) => i.id === req.params.id && i.organizationId === orgId);
    if (!item) {
      res.status(404).json({ error: 'Interview not found' });
      return;
    }
    try {
      const settings = getOrgSettings(orgId);
      const out = await summarizeInterviewFeedback({
        candidateName: item.candidateName,
        stage: item.stage,
        rawNotes,
        settings,
      });
      item.feedbackSummary = {
        summary: out.summary,
        strengths: out.strengths,
        concerns: out.concerns,
        recommendation: out.recommendation,
        rawNotes,
        generatedAt: new Date().toISOString(),
        modelVersion: out.modelVersion,
      };
      saveDb();
      res.json({ interview: item });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to summarize feedback' });
    }
  });

  // ---------------- ANALYTICS, BULK MATCHING & REPORTS ----------------
  app.get('/api/v1/analytics/overview', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const orgId = req.user!.organizationId;
    const settings = getOrgSettings(orgId);
    const jobs = db.jobs.filter((j) => j.organizationId === orgId);
    const openJobs = jobs.filter((j) => j.status === 'open');
    const candidates = db.candidates.filter((c) => c.organizationId === orgId);
    const interviews = (db.interviews ?? []).filter((i) => i.organizationId === orgId);

    const skillDemand = computeSkillDemand(jobs, candidates);
    const bulkMatrix = computeBulkJobMatrix(candidates, jobs, settings.scoring.synonyms);
    const reminders = computeFollowUpReminders(candidates, interviews);

    res.json({
      skillDemand,
      bulkMatrix,
      openJobs: openJobs.map((j) => ({ id: j.id, title: j.title, department: j.department })),
      reminders,
    });
  });

  app.post('/api/v1/reports/generate', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    const orgId = req.user!.organizationId;
    const settings = getOrgSettings(orgId);
    const jobs = db.jobs.filter((j) => j.organizationId === orgId);
    const candidates = db.candidates.filter((c) => c.organizationId === orgId);
    const interviews = (db.interviews ?? []).filter((i) => i.organizationId === orgId);

    const skillDemand = computeSkillDemand(jobs, candidates);
    const reminders = computeFollowUpReminders(candidates, interviews);
    const avgScore =
      candidates.length > 0
        ? Math.round((candidates.reduce((s, c) => s + c.score.total, 0) / candidates.length) * 10) / 10
        : 0;
    const periodLabel = new Date().toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
    const metrics = {
      openJobs: jobs.filter((j) => j.status === 'open').length,
      candidatesScreened: candidates.length,
      shortlistedOrInterview: candidates.filter(
        (c) => c.status === 'shortlisted' || c.status === 'interview'
      ).length,
      avgScore,
      interviewsScheduled: interviews.filter((i) => i.status === 'scheduled').length,
      followUpsPending: reminders.length,
      topInDemandSkill: skillDemand[0]?.skill ?? 'N/A',
    };

    try {
      const out = await generateMonthlyReport({
        periodLabel,
        metrics,
        topSkills: skillDemand,
        settings,
      });
      appendAuditLog({
        organizationId: orgId,
        actorId: req.user!.id,
        actorName: req.user!.name,
        action: 'report.monthly_generated',
        resourceType: 'report',
        resourceId: `rep_${Date.now()}`,
        details: `Generated monthly recruitment report for ${periodLabel}`,
        modelVersion: out.modelVersion,
      });
      res.json({
        report: {
          id: `rep_${Date.now()}`,
          generatedAt: new Date().toISOString(),
          periodLabel,
          metrics,
          markdown: out.markdown,
          modelVersion: out.modelVersion,
        },
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Unable to generate report' });
    }
  });

  // ---------------- COMPARE ----------------
  app.post('/api/v1/compare', requireAuth, async (req: AuthedRequest, res) => {
    const schema = z.object({
      ids: z.array(z.string()).min(2).max(4),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Select between 2 and 4 candidates to compare.' });
      return;
    }
    const db = getDb();
    const candidates = db.candidates.filter(
      (c) =>
        c.organizationId === req.user!.organizationId &&
        parsed.data.ids.includes(c.id)
    );
    if (candidates.length < 2) {
      res.status(404).json({ error: 'At least 2 matching candidates are required.' });
      return;
    }
    const job = db.jobs.find((j) => j.id === candidates[0].jobId);
    if (!job) {
      res.status(404).json({ error: 'Job not found.' });
      return;
    }
    try {
      const settings = getOrgSettings(req.user!.organizationId);
      const summary = await generateComparisonSummary({ job, candidates, settings });
      res.json({ job, candidates, summary });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'Failed to generate comparison summary',
      });
    }
  });

  // ---------------- CHATBOT (SSE + THREADS + ACTIONS) ----------------
  app.get('/api/v1/chat/threads', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const threads = db.chatThreads
      .filter((t) => t.organizationId === req.user!.organizationId)
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    res.json({ threads });
  });

  app.post('/api/v1/chat/threads', requireAuth, (req: AuthedRequest, res) => {
    const now = new Date().toISOString();
    const thread = {
      id: `thr_${Date.now()}`,
      organizationId: req.user!.organizationId,
      userId: req.user!.id,
      title: String(req.body?.title || 'New screening conversation').slice(0, 80),
      scopeType: (req.body?.scopeType as 'job' | 'candidate' | 'all') || 'all',
      scopeJobId: req.body?.scopeJobId as string | undefined,
      scopeCandidateId: req.body?.scopeCandidateId as string | undefined,
      createdAt: now,
      updatedAt: now,
    };
    const db = getDb();
    db.chatThreads.unshift(thread);
    saveDb();
    res.status(201).json({ thread });
  });

  app.get('/api/v1/chat/threads/:id/messages', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const thread = db.chatThreads.find(
      (t) => t.id === req.params.id && t.organizationId === req.user!.organizationId
    );
    if (!thread) {
      res.status(404).json({ error: 'Thread not found' });
      return;
    }
    const messages = db.chatMessages.filter((m) => m.threadId === thread.id);
    res.json({ thread, messages });
  });

  app.delete('/api/v1/chat/threads/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const idx = db.chatThreads.findIndex(
      (t) => t.id === req.params.id && t.organizationId === req.user!.organizationId
    );
    if (idx === -1) {
      res.status(404).json({ error: 'Thread not found' });
      return;
    }
    const [removed] = db.chatThreads.splice(idx, 1);
    db.chatMessages = db.chatMessages.filter((m) => m.threadId !== removed.id);
    saveDb();
    res.json({ ok: true });
  });

  app.post('/api/v1/chat/stream', requireAuth, async (req: AuthedRequest, res) => {
    const userId = req.user!.id;
    const nowMs = Date.now();
    const rl = chatRateLimit.get(userId);
    if (rl && nowMs < rl.resetAt && rl.count >= 40) {
      res.status(429).json({ error: 'Rate limit exceeded. Please wait a moment.' });
      return;
    }
    if (!rl || nowMs >= rl.resetAt) {
      chatRateLimit.set(userId, { count: 1, resetAt: nowMs + 60_000 });
    } else {
      rl.count += 1;
    }

    const schema = z.object({
      threadId: z.string().optional(),
      prompt: z.string().min(1).max(2000),
      scopeType: z.enum(['job', 'candidate', 'all']).default('all'),
      scopeJobId: z.string().optional(),
      scopeCandidateId: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Please enter a valid message.' });
      return;
    }

    const db = getDb();
    const orgId = req.user!.organizationId;
    const settings = getOrgSettings(orgId);
    const nowIso = new Date().toISOString();

    let thread = parsed.data.threadId
      ? db.chatThreads.find((t) => t.id === parsed.data.threadId && t.organizationId === orgId)
      : undefined;
    if (!thread) {
      thread = {
        id: `thr_${Date.now()}`,
        organizationId: orgId,
        userId: req.user!.id,
        title: parsed.data.prompt.slice(0, 48),
        scopeType: parsed.data.scopeType,
        scopeJobId: parsed.data.scopeJobId,
        scopeCandidateId: parsed.data.scopeCandidateId,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.chatThreads.unshift(thread);
    } else {
      thread.updatedAt = nowIso;
      thread.scopeType = parsed.data.scopeType;
      thread.scopeJobId = parsed.data.scopeJobId;
      thread.scopeCandidateId = parsed.data.scopeCandidateId;
    }

    const userMsg: ChatMessage = {
      id: `msg_${Date.now()}_u`,
      threadId: thread.id,
      role: 'user',
      content: parsed.data.prompt,
      createdAt: nowIso,
    };
    const priorMessages = db.chatMessages.filter((m) => m.threadId === thread!.id);
    db.chatMessages.push(userMsg);
    saveDb();

    // Begin SSE stream
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const sendEvent = (event: string, data: unknown) => {
      res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };

    sendEvent('thread', { thread });

    try {
      const response = settings.ai.mockMode
        ? runMockAssistant({
            prompt: parsed.data.prompt,
            user: req.user!,
            orgId,
            scopeType: parsed.data.scopeType,
            scopeJobId: parsed.data.scopeJobId,
            scopeCandidateId: parsed.data.scopeCandidateId,
          })
        : await runLiveAssistant({
            prompt: parsed.data.prompt,
            history: priorMessages,
            user: req.user!,
            orgId,
            settings,
            scopeType: parsed.data.scopeType,
            scopeJobId: parsed.data.scopeJobId,
            scopeCandidateId: parsed.data.scopeCandidateId,
          });

      if (response.toolCalls.length > 0) {
        sendEvent('tool_calls', { toolCalls: response.toolCalls });
      }
      if (response.pendingAction) {
        sendEvent('pending_action', { pendingAction: response.pendingAction });
      }

      // Stream response in smooth chunks
      const words = response.content.split(/(\s+)/);
      const chunkSize = 6;
      for (let i = 0; i < words.length; i += chunkSize) {
        const piece = words.slice(i, i + chunkSize).join('');
        sendEvent('delta', { text: piece });
        await new Promise((r) => setTimeout(r, 14));
      }

      const assistantMsg: ChatMessage = {
        id: `msg_${Date.now()}_a`,
        threadId: thread.id,
        role: 'assistant',
        content: response.content,
        toolCalls: response.toolCalls,
        pendingAction: response.pendingAction,
        tokensUsed: response.tokensUsed,
        createdAt: new Date().toISOString(),
      };
      db.chatMessages.push(assistantMsg);
      if (settings.ai.mockMode) {
        settings.ai.tokensUsed += response.tokensUsed;
        settings.ai.requestsCount += 1;
      }
      saveDb();

      sendEvent('done', { message: assistantMsg });
      res.end();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Assistant request failed';
      sendEvent('error', { error: msg });
      res.end();
    }
  });

  app.post('/api/v1/chat/actions/:messageId/resolve', requireAuth, requireRoles('Admin', 'Recruiter'), (req: AuthedRequest, res) => {
    const decision = req.body?.decision === 'confirm' ? 'confirmed' : 'cancelled';
    const db = getDb();
    const message = db.chatMessages.find((m) => m.id === req.params.messageId);
    if (!message || !message.pendingAction) {
      res.status(404).json({ error: 'Pending action not found.' });
      return;
    }
    const thread = db.chatThreads.find(
      (t) => t.id === message.threadId && t.organizationId === req.user!.organizationId
    );
    if (!thread) {
      res.status(403).json({ error: 'Forbidden' });
      return;
    }
    message.pendingAction.status = decision;
    if (decision === 'confirmed') {
      const cand = db.candidates.find(
        (c) =>
          c.id === message.pendingAction!.candidateId &&
          c.organizationId === req.user!.organizationId
      );
      if (cand) {
        const nextStatus: CandidateStatus =
          message.pendingAction.action === 'reject' ? 'rejected' : 'shortlisted';
        const prev = cand.status;
        cand.status = nextStatus;
        cand.updatedAt = new Date().toISOString();
        cand.statusEvents.unshift({
          id: `evt_${Date.now()}`,
          fromStatus: prev,
          toStatus: nextStatus,
          actorId: req.user!.id,
          actorName: req.user!.name,
          reason: message.pendingAction.reason,
          viaAi: true,
          createdAt: cand.updatedAt,
        });
        appendAuditLog({
          organizationId: req.user!.organizationId,
          actorId: req.user!.id,
          actorName: req.user!.name,
          action: 'assistant.action_confirmed',
          resourceType: 'candidate',
          resourceId: cand.id,
          details: `Confirmed AI proposal: ${prev} → ${nextStatus} for ${cand.profile.name}`,
        });
      }
    }
    saveDb();
    res.json({ message });
  });

  // ---------------- SETTINGS ----------------
  app.get('/api/v1/settings', requireAuth, (req: AuthedRequest, res) => {
    const settings = getOrgSettings(req.user!.organizationId);
    res.json({ settings, geminiConfigured: isGeminiConfigured() });
  });

  app.put('/api/v1/settings', requireAuth, (req: AuthedRequest, res) => {
    const orgId = req.user!.organizationId;
    const settings = getOrgSettings(orgId);
    const body = req.body as Partial<typeof settings>;
    const prevSynonyms = JSON.stringify(settings.scoring.synonyms);

    if (body.appearance) {
      settings.appearance = { ...settings.appearance, ...body.appearance };
    }
    if (body.scoring && req.user!.role !== 'Viewer') {
      settings.scoring = { ...settings.scoring, ...body.scoring };
    }
    if (body.ai && req.user!.role !== 'Viewer') {
      settings.ai = {
        ...settings.ai,
        ...body.ai,
        tokensUsed: settings.ai.tokensUsed,
        requestsCount: settings.ai.requestsCount,
      };
    }
    if (body.notifications) {
      settings.notifications = { ...settings.notifications, ...body.notifications };
    }
    if (body.privacy && req.user!.role === 'Admin') {
      settings.privacy = { ...settings.privacy, ...body.privacy };
    }
    saveDb();

    if (JSON.stringify(settings.scoring.synonyms) !== prevSynonyms) {
      recomputeScoresForOrg(orgId);
    }

    appendAuditLog({
      organizationId: orgId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'settings.updated',
      resourceType: 'settings',
      resourceId: orgId,
      details: 'Updated workspace preferences',
    });
    res.json({ settings, geminiConfigured: isGeminiConfigured() });
  });

  // ---------------- TEAM & INVITES ----------------
  app.get('/api/v1/team', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const orgId = req.user!.organizationId;
    const members = db.users.filter((u) => u.organizationId === orgId).map(toPublicUser);
    const invites = db.invites.filter((i) => i.organizationId === orgId);
    res.json({ members, invites });
  });

  app.post('/api/v1/team/invite', requireAuth, requireRoles('Admin'), (req: AuthedRequest, res) => {
    const schema = z.object({
      email: z.string().email(),
      role: z.enum(['Admin', 'Recruiter', 'Viewer']),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Valid email and role required.' });
      return;
    }
    const db = getDb();
    const invite = {
      id: `inv_${Date.now()}`,
      organizationId: req.user!.organizationId,
      email: parsed.data.email.toLowerCase(),
      role: parsed.data.role,
      invitedBy: req.user!.name,
      createdAt: new Date().toISOString(),
      status: 'pending' as const,
    };
    db.invites.unshift(invite);
    saveDb();
    appendAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'team.invited',
      resourceType: 'invite',
      resourceId: invite.id,
      details: `Invited ${invite.email} as ${invite.role}`,
    });
    res.status(201).json({ invite });
  });

  app.patch('/api/v1/team/:userId/role', requireAuth, requireRoles('Admin'), (req: AuthedRequest, res) => {
    const role = req.body?.role as Role;
    if (!['Admin', 'Recruiter', 'Viewer'].includes(role)) {
      res.status(400).json({ error: 'Invalid role' });
      return;
    }
    const db = getDb();
    const member = db.users.find(
      (u) => u.id === req.params.userId && u.organizationId === req.user!.organizationId
    );
    if (!member) {
      res.status(404).json({ error: 'Member not found' });
      return;
    }
    member.role = role;
    saveDb();
    appendAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'team.role_changed',
      resourceType: 'user',
      resourceId: member.id,
      details: `Changed ${member.email} role to ${role}`,
    });
    res.json({ member: toPublicUser(member) });
  });

  // ---------------- PERSONAL API TOKENS ----------------
  app.get('/api/v1/tokens', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const tokens = db.apiTokens
      .filter((t) => t.organizationId === req.user!.organizationId)
      .map(({ tokenHash: _h, ...safe }) => safe);
    res.json({ tokens });
  });

  app.post('/api/v1/tokens', requireAuth, (req: AuthedRequest, res) => {
    const name = String(req.body?.name || 'Integration Token').trim().slice(0, 60);
    const raw = `hw_live_${crypto.randomBytes(20).toString('hex')}`;
    const record = {
      id: `tok_${Date.now()}`,
      organizationId: req.user!.organizationId,
      userId: req.user!.id,
      name,
      tokenPrefix: `${raw.slice(0, 14)}…`,
      tokenHash: crypto.createHash('sha256').update(raw).digest('hex'),
      createdAt: new Date().toISOString(),
    };
    const db = getDb();
    db.apiTokens.unshift(record);
    saveDb();
    appendAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'api_token.created',
      resourceType: 'api_token',
      resourceId: record.id,
      details: `Created personal API token "${name}"`,
    });
    res.status(201).json({
      token: { ...record, tokenHash: undefined },
      plainTextToken: raw,
    });
  });

  app.delete('/api/v1/tokens/:id', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const token = db.apiTokens.find(
      (t) => t.id === req.params.id && t.organizationId === req.user!.organizationId
    );
    if (!token) {
      res.status(404).json({ error: 'Token not found' });
      return;
    }
    token.revokedAt = new Date().toISOString();
    saveDb();
    res.json({ ok: true });
  });

  // ---------------- AUDIT, EXPORT, BIAS CHECK ----------------
  app.get('/api/v1/audit-logs', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const logs = db.auditLogs.filter((l) => l.organizationId === req.user!.organizationId);
    res.json({ logs });
  });

  app.get('/api/v1/bias-check', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const orgCandidates = db.candidates.filter((c) => c.organizationId === req.user!.organizationId);
    const groups = new Map<string, number[]>();
    for (const c of orgCandidates) {
      const bucket = c.anonymizedBucket || 'Unassigned';
      const arr = groups.get(bucket) ?? [];
      arr.push(c.score.total);
      groups.set(bucket, arr);
    }
    const buckets = Array.from(groups.entries()).map(([bucket, vals]) => ({
      bucket,
      count: vals.length,
      avgScore: Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10,
      minScore: Math.min(...vals),
      maxScore: Math.max(...vals),
    }));
    res.json({ buckets });
  });

  // ---------------- EVALUATION SUITE ----------------
  let latestEvalReport = runEvaluationSuite();

  app.get('/api/v1/eval/latest', requireAuth, (_req, res) => {
    res.json({ report: latestEvalReport });
  });

  app.post('/api/v1/eval/run', requireAuth, (req: AuthedRequest, res) => {
    latestEvalReport = runEvaluationSuite();
    appendAuditLog({
      organizationId: req.user!.organizationId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'eval.suite_executed',
      resourceType: 'evaluation',
      resourceId: latestEvalReport.id,
      details: `Ran evaluation suite: F1 ${latestEvalReport.extractionF1}%, Spearman ${latestEvalReport.spearmanCorrelation}, Bias max Δ ${latestEvalReport.biasProbeMaxDelta}`,
      modelVersion: 'deterministic-v1.0',
    });
    res.json({ report: latestEvalReport });
  });

  app.get('/api/v1/export', requireAuth, (req: AuthedRequest, res) => {
    const format = req.query.format === 'csv' ? 'csv' : 'json';
    const jobId = req.query.jobId as string | undefined;
    const db = getDb();
    const orgId = req.user!.organizationId;
    const candidates = db.candidates.filter(
      (c) => c.organizationId === orgId && (!jobId || jobId === 'all' || c.jobId === jobId)
    );
    const jobs = db.jobs.filter((j) => j.organizationId === orgId);

    appendAuditLog({
      organizationId: orgId,
      actorId: req.user!.id,
      actorName: req.user!.name,
      action: 'data.exported',
      resourceType: 'export',
      resourceId: format,
      details: `Exported ${candidates.length} candidates as ${format.toUpperCase()}`,
    });

    if (format === 'csv') {
      const header = [
        'Name',
        'Email',
        'Job',
        'Status',
        'Total Score',
        'Skills Score',
        'Experience Score',
        'Education Score',
        'Years',
        'Matched Skills',
        'Missing Skills',
        'One-Line Insight',
      ];
      const rows = candidates.map((c) => {
        const jobTitle = jobs.find((j) => j.id === c.jobId)?.title ?? c.jobId;
        return [
          c.profile.name,
          c.profile.email,
          jobTitle,
          c.status,
          c.score.total.toFixed(1),
          c.score.skills,
          c.score.experience,
          c.score.education,
          c.profile.totalYears,
          c.score.matchedSkills.join('; '),
          c.score.missingSkills.join('; '),
          c.insights.oneLineInsight,
        ]
          .map(escapeCsvCell)
          .join(',');
      });
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="hirewise-candidates.csv"');
      res.send([header.join(','), ...rows].join('\n'));
      return;
    }

    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="hirewise-export.json"');
    res.send(JSON.stringify({ exportedAt: new Date().toISOString(), jobs, candidates }, null, 2));
  });

  // Vite middleware in dev / static dist in prod
  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`HireWise AI running on http://localhost:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start HireWise AI server:', err);
  process.exit(1);
});
