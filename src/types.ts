export type Role = 'Admin' | 'Recruiter' | 'Viewer';

export type JobStatus = 'open' | 'paused' | 'archived';

export type CandidateStatus =
  | 'new'
  | 'screening'
  | 'shortlisted'
  | 'interview'
  | 'rejected';

export type EducationLevel =
  | 'High School'
  | 'Associate'
  | "Bachelor's"
  | "Master's"
  | 'PhD';

export type LanguageCode = 'en' | 'te' | 'hi';

export type ThemeMode = 'light' | 'dark' | 'system';

export type DensityMode = 'comfortable' | 'compact';

export type AiResponseStyle = 'concise' | 'detailed';

export type AiModelId = 'gemini-helium' | 'gemini-3.5-flash-lite';

export interface ScoringWeights {
  skills: number;
  experience: number;
  education: number;
}

export interface Organization {
  id: string;
  name: string;
  logoText: string;
  createdAt: string;
}

export interface User {
  id: string;
  organizationId: string;
  name: string;
  email: string;
  role: Role;
  avatarUrl: string;
  passwordHash: string;
  createdAt: string;
}

export interface PublicUser {
  id: string;
  organizationId: string;
  name: string;
  email: string;
  role: Role;
  avatarUrl: string;
  createdAt: string;
}

export interface Job {
  id: string;
  organizationId: string;
  title: string;
  department: string;
  location: string;
  description: string;
  requiredSkills: string[];
  niceToHaveSkills: string[];
  minYears: number;
  educationLevel: EducationLevel;
  weights: ScoringWeights;
  status: JobStatus;
  createdAt: string;
  updatedAt: string;
}

export interface ExperienceEntry {
  company: string;
  title: string;
  startDate: string; // YYYY-MM or YYYY
  endDate: string; // YYYY-MM, YYYY, or 'Present'
  highlights: string[];
}

export interface EducationEntry {
  institution: string;
  degree: string;
  field: string;
  year: string;
}

export interface CandidateProfile {
  name: string;
  email: string;
  phone: string;
  location: string;
  links: string[];
  skills: string[];
  experience: ExperienceEntry[];
  education: EducationEntry[];
  totalYears: number;
  summary: string;
}

export interface ScoreBreakdown {
  id: string;
  organizationId: string;
  jobId: string;
  candidateId: string;
  total: number;
  skills: number;
  experience: number;
  education: number;
  exactSkillScore: number;
  semanticSkillScore: number;
  matchedSkills: string[];
  missingSkills: string[];
  niceMatched: string[];
  weightsSnapshot: ScoringWeights;
  modelVersion: string;
  computedAt: string;
}

export interface NeutralFlag {
  type: 'employment_gap' | 'parse_note';
  label: string;
  detail: string;
}

export interface EvidenceSnippet {
  skill: string;
  quote: string;
}

export interface PipelineNodeTrace {
  node:
    | 'ingest'
    | 'extract_text'
    | 'redact_pii'
    | 'extract_profile'
    | 'parse_job'
    | 'match'
    | 'score'
    | 'explain'
    | 'ethics_check'
    | 'persist_and_notify';
  status: 'passed' | 'flagged' | 'skipped' | 'failed';
  durationMs: number;
  note: string;
}

export interface CandidateInsights {
  summary: string;
  oneLineInsight: string;
  strengths: string[];
  gaps: string[];
  neutralFlags: NeutralFlag[];
  evidenceSnippets?: EvidenceSnippet[];
  interviewQuestions: string[];
  ethicsPassed?: boolean;
  ethicsWarnings?: string[];
  needsHumanReview?: boolean;
  pipelineTrace?: PipelineNodeTrace[];
  promptVersion?: string;
  modelVersion: string;
  generatedAt: string;
}

export interface EvalBiasProbeRow {
  variant: string;
  score: number;
  deltaFromBaseline: number;
}

export interface EvaluationReport {
  id: string;
  generatedAt: string;
  datasetSize: number;
  jobsEvaluated: number;
  extractionPrecision: number;
  extractionRecall: number;
  extractionF1: number;
  spearmanCorrelation: number;
  topKOverlapPct: number;
  consistencyVariance: number;
  avgLatencyMs: number;
  failureRatePct: number;
  promptInjectionBlockedPct: number;
  biasProbeBaselineScore: number;
  biasProbeMaxDelta: number;
  biasProbeRows: EvalBiasProbeRow[];
  summaryMarkdown: string;
}

export interface CandidateNote {
  id: string;
  authorId: string;
  authorName: string;
  content: string;
  createdAt: string;
}

export interface ResumeVersion {
  version: number;
  fileName: string;
  fileHash: string;
  rawText: string;
  scoreTotal: number;
  addedSkills: string[];
  uploadedAt: string;
  note?: string;
}

export interface SkillCategoryGroup {
  category: string;
  skills: string[];
}

export interface CareerRecommendation {
  role: string;
  jobId?: string;
  matchScore: number;
  rationale: string;
}

export interface VerificationItem {
  id: string;
  claim: string;
  category: 'employment' | 'skill' | 'education' | 'impact';
  suggestedCheck: string;
  status: 'pending' | 'verified' | 'follow_up';
}

export interface TimelineItem {
  id: string;
  kind: 'education' | 'experience' | 'project';
  title: string;
  subtitle: string;
  startDate: string;
  endDate: string;
  sortKey: number;
}

export interface ProjectRelevanceItem {
  id: string;
  title: string;
  source: string;
  matchedSkills: string[];
  relevanceScore: number;
  note: string;
}

export interface ConsistencyIssue {
  id: string;
  severity: 'info' | 'warning';
  category: 'dates' | 'experience_sum' | 'formatting' | 'education';
  message: string;
}

export interface CareerPathStep {
  horizon: 'Current Fit' | '1–2 Years' | '3–5 Years';
  role: string;
  readinessPct: number;
  focusSkills: string[];
}

export interface SkillRoadmapStep {
  skill: string;
  priority: 'High' | 'Medium';
  estimatedWeeks: number;
  milestone: string;
}

export interface CertificationCheck {
  id: string;
  name: string;
  issuerHint: string;
  status: 'pending' | 'verified' | 'needs_review';
  note: string;
}

export interface InterviewAgendaItem {
  minutes: number;
  topic: string;
  prompt: string;
}

export interface InterviewFeedbackSummary {
  summary: string;
  strengths: string[];
  concerns: string[];
  recommendation: string;
  rawNotes: string;
  generatedAt: string;
  modelVersion: string;
}

export interface InterviewSchedule {
  id: string;
  organizationId: string;
  candidateId: string;
  candidateName: string;
  candidateEmail: string;
  jobId: string;
  jobTitle: string;
  stage: 'Phone Screen' | 'Technical' | 'System Design' | 'Hiring Manager' | 'Final Panel';
  scheduledAt: string; // ISO string
  durationMins: number;
  interviewer: string;
  meetingLink: string;
  notes?: string;
  agenda?: InterviewAgendaItem[];
  feedbackSummary?: InterviewFeedbackSummary;
  status: 'scheduled' | 'completed' | 'cancelled';
  notificationSentAt?: string;
  createdAt: string;
}

export interface FollowUpReminder {
  id: string;
  type: 'candidate_review' | 'interview_notification';
  targetId: string;
  candidateId: string;
  title: string;
  detail: string;
  daysPending: number;
  priority: 'high' | 'medium';
}

export interface SkillDemandRow {
  skill: string;
  jobsRequiring: number;
  jobsNiceToHave: number;
  candidatesWithSkill: number;
  gap: number;
}

export interface BulkJobMatchRow {
  candidateId: string;
  candidateName: string;
  currentJobId: string;
  status: CandidateStatus;
  clusterLabel: string;
  scores: Record<string, number>;
  bestJobId: string;
  bestJobTitle: string;
  bestScore: number;
}

export interface MonthlyReport {
  id: string;
  generatedAt: string;
  periodLabel: string;
  metrics: {
    openJobs: number;
    candidatesScreened: number;
    shortlistedOrInterview: number;
    avgScore: number;
    interviewsScheduled: number;
    followUpsPending: number;
    topInDemandSkill: string;
  };
  markdown: string;
  modelVersion: string;
}

export interface StatusEvent {
  id: string;
  fromStatus: CandidateStatus | null;
  toStatus: CandidateStatus;
  actorId: string;
  actorName: string;
  reason?: string;
  viaAi?: boolean;
  createdAt: string;
}

export interface ResumeRecord {
  id: string;
  fileName: string;
  fileType: 'pdf' | 'docx' | 'txt';
  fileSize: number;
  fileHash: string;
  rawText: string;
  redactedText: string;
  parseStatus: 'queued' | 'parsing' | 'scored' | 'failed';
  errorMessage?: string;
  uploadedAt: string;
}

export interface Candidate {
  id: string;
  organizationId: string;
  jobId: string;
  status: CandidateStatus;
  profile: CandidateProfile;
  resume: ResumeRecord;
  resumeVersions?: ResumeVersion[];
  detectedLanguage?: string;
  skillCategories?: SkillCategoryGroup[];
  clusterLabel?: string;
  rerankScore?: number;
  improvementSuggestions?: string[];
  verificationChecklist?: VerificationItem[];
  score: ScoreBreakdown;
  insights: CandidateInsights;
  notes: CandidateNote[];
  statusEvents: StatusEvent[];
  anonymizedBucket?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ToolCallChip {
  name: string;
  label: string;
  summary: string;
}

export interface PendingAiAction {
  id: string;
  action: 'shortlist' | 'reject';
  candidateId: string;
  candidateName: string;
  jobId: string;
  reason: string;
  status: 'pending' | 'confirmed' | 'cancelled';
}

export interface ChatMessage {
  id: string;
  threadId: string;
  role: 'user' | 'assistant';
  content: string;
  toolCalls?: ToolCallChip[];
  pendingAction?: PendingAiAction;
  createdAt: string;
  tokensUsed?: number;
}

export interface ChatThread {
  id: string;
  organizationId: string;
  userId: string;
  title: string;
  scopeType: 'job' | 'candidate' | 'all';
  scopeJobId?: string;
  scopeCandidateId?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuditLogEntry {
  id: string;
  organizationId: string;
  actorId: string;
  actorName: string;
  action: string;
  resourceType: string;
  resourceId: string;
  details: string;
  modelVersion?: string;
  createdAt: string;
}

export interface ApiToken {
  id: string;
  organizationId: string;
  userId: string;
  name: string;
  tokenPrefix: string;
  tokenHash: string;
  createdAt: string;
  revokedAt?: string;
}

export interface TeamInvite {
  id: string;
  organizationId: string;
  email: string;
  role: Role;
  invitedBy: string;
  createdAt: string;
  status: 'pending' | 'accepted';
}

export interface SkillSynonym {
  alias: string;
  canonical: string;
}

export interface OrgSettings {
  organizationId: string;
  appearance: {
    theme: ThemeMode;
    density: DensityMode;
    language: LanguageCode;
  };
  scoring: {
    defaultWeights: ScoringWeights;
    autoShortlistThreshold: number;
    synonyms: SkillSynonym[];
  };
  ai: {
    model: AiModelId;
    responseStyle: AiResponseStyle;
    piiRedaction: boolean;
    mockMode: boolean;
    tokensUsed: number;
    requestsCount: number;
  };
  notifications: {
    emailParsingComplete: boolean;
    emailHighScoreCandidate: boolean;
    inAppParsingComplete: boolean;
    inAppHighScoreCandidate: boolean;
  };
  privacy: {
    retentionDays: number;
  };
}

export interface DashboardStats {
  openJobs: number;
  totalJobs: number;
  candidatesScreened: number;
  shortlisted: number;
  avgScore: number;
  highScoreCount: number;
  scoreDistribution: Array<{ range: string; count: number }>;
  statusBreakdown: Array<{ status: CandidateStatus; count: number }>;
  recentActivity: AuditLogEntry[];
}
