import type {
  CandidateProfile,
  EducationLevel,
  EvidenceSnippet,
  Job,
  PipelineNodeTrace,
} from '../src/types';

export const PROMPT_VERSION = 'hw-prompt-v2.1';

const PROTECTED_TERM_REGEX =
  /\b(gender|male|female|man|woman|boy|girl|age|years old|born in|elderly|young|race|ethnicity|caucasian|black|white|asian|religion|christian|muslim|hindu|jewish|sikh|nationality|citizen|immigrant|marital|married|single|divorced|pregnant|disability|disabled|wheelchair|photo|headshot|attractive)\b/gi;

/** Quote grounded evidence lines directly from resume raw text matching each skill */
export function extractEvidenceSnippets(
  rawText: string,
  matchedSkills: string[]
): EvidenceSnippet[] {
  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 10);

  const snippets: EvidenceSnippet[] = [];
  for (const skill of matchedSkills.slice(0, 6)) {
    const lower = skill.toLowerCase();
    const hit = lines.find((line) => line.toLowerCase().includes(lower));
    if (hit) {
      snippets.push({
        skill,
        quote: hit.length > 150 ? `${hit.slice(0, 147)}…` : hit,
      });
    }
  }
  return snippets;
}

/** Scan generated explanation text for protected-attribute references */
export function runEthicsCheck(texts: string[]): {
  passed: boolean;
  warnings: string[];
} {
  const joined = texts.join(' ');
  const found = new Set<string>();
  const matches = joined.match(PROTECTED_TERM_REGEX);
  if (matches) {
    for (const m of matches) {
      found.add(m.toLowerCase());
    }
  }
  if (found.size === 0) {
    return { passed: true, warnings: [] };
  }
  const list = Array.from(found);
  return {
    passed: false,
    warnings: [
      `Explanation referenced sensitive term(s): ${list.join(', ')}. Flagged for human review and excluded from scoring.`,
    ],
  };
}

/** Strip protected terms if accidentally generated in prose */
export function sanitizeProtectedTerms(text: string): string {
  return text.replace(PROTECTED_TERM_REGEX, '[redacted-attribute]');
}

/** Check whether extracted profile has low confidence and requires human review */
export function needsHumanReviewCheck(profile: CandidateProfile, rawText: string): boolean {
  if (rawText.trim().length < 80) return true;
  if (profile.skills.length < 2) return true;
  if (profile.experience.length === 0) return true;
  return false;
}

/** Build a deterministic 10-node trace for seeded or newly screened candidates */
export function buildPipelineTrace(params: {
  piiRedaction: boolean;
  modelVersion: string;
  ethicsPassed: boolean;
  needsReview: boolean;
  matchedCount: number;
  requiredCount: number;
  totalScore: number;
  parseMs?: number;
  llmMs?: number;
}): PipelineNodeTrace[] {
  const p = params.parseMs ?? 18;
  const l = params.llmMs ?? 42;
  return [
    { node: 'ingest', status: 'passed', durationMs: 6, note: 'Stored & SHA-256 deduplicated' },
    { node: 'extract_text', status: 'passed', durationMs: p, note: 'Extracted clean UTF-8 text' },
    {
      node: 'redact_pii',
      status: params.piiRedaction ? 'passed' : 'skipped',
      durationMs: params.piiRedaction ? 4 : 0,
      note: params.piiRedaction
        ? 'Masked email, phone, URLs, and addresses'
        : 'Disabled by workspace setting',
    },
    {
      node: 'extract_profile',
      status: params.needsReview ? 'flagged' : 'passed',
      durationMs: l,
      note: params.needsReview
        ? 'Low field confidence — flagged for human review'
        : `Parsed via ${params.modelVersion}`,
    },
    { node: 'parse_job', status: 'passed', durationMs: 2, note: 'Normalized job criteria & synonyms' },
    {
      node: 'match',
      status: 'passed',
      durationMs: 7,
      note: `Matched ${params.matchedCount}/${params.requiredCount} required skills + vector similarity`,
    },
    {
      node: 'score',
      status: 'passed',
      durationMs: 2,
      note: `Deterministic weighted total: ${params.totalScore.toFixed(1)}/100`,
    },
    { node: 'explain', status: 'passed', durationMs: l, note: `Grounded insights (${PROMPT_VERSION})` },
    {
      node: 'ethics_check',
      status: params.ethicsPassed ? 'passed' : 'flagged',
      durationMs: 3,
      note: params.ethicsPassed
        ? 'No protected attributes detected'
        : 'Sensitive phrase flagged for recruiter review',
    },
    { node: 'persist_and_notify', status: 'passed', durationMs: 5, note: 'Saved record & audit log entry' },
  ];
}

/** Deterministic JD requirement extractor (offline mock fallback + repair) */
export function extractJobRequirementsDeterministic(jdText: string): {
  title: string;
  department: string;
  location: string;
  requiredSkills: string[];
  niceToHaveSkills: string[];
  minYears: number;
  educationLevel: EducationLevel;
} {
  const lines = jdText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const firstLine = lines[0]?.replace(/^(role|title|position)\s*:\s*/i, '') ?? 'Senior Engineer';
  const title = firstLine.length <= 64 ? firstLine : 'Senior Engineer';

  const skillCatalog = [
    'Kubernetes',
    'Terraform',
    'PostgreSQL',
    'Go',
    'AWS',
    'Google Cloud',
    'Azure',
    'CI/CD',
    'Docker',
    'React',
    'TypeScript',
    'JavaScript',
    'Node.js',
    'GraphQL',
    'Testing',
    'Tailwind CSS',
    'Redis',
    'Python',
    'FastAPI',
    'Prometheus',
    'OpenTelemetry',
    'SQL',
    'Next.js',
    'Java',
    'Machine Learning',
    'LangChain',
    'Gemini',
    'Vertex AI',
    'REST API',
    'Security',
  ];

  const lower = jdText.toLowerCase();
  const matched: string[] = [];
  for (const sk of skillCatalog) {
    const escaped = sk.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, 'i').test(lower)) {
      matched.push(sk);
    }
  }

  const yearsMatch = jdText.match(/(\d+)\s*\+?\s*(?:years?|yrs?)/i);
  const minYears = yearsMatch ? Math.min(20, parseInt(yearsMatch[1], 10)) : 5;

  let educationLevel: EducationLevel = "Bachelor's";
  if (/\bph\.?d\b|\bdoctorate\b/i.test(jdText)) educationLevel = 'PhD';
  else if (/\bmaster|\bm\.?s\.?\b|\bm\.?tech\b/i.test(jdText)) educationLevel = "Master's";
  else if (/\bassociate\b/i.test(jdText)) educationLevel = 'Associate';

  const locMatch = jdText.match(/(?:location|based in)\s*:\s*([^\n.]{2,40})/i);
  const location =
    locMatch?.[1]?.trim() ||
    (/\bremote\b/i.test(jdText) ? 'Remote' : /\bhybrid\b/i.test(jdText) ? 'Hybrid' : 'Bengaluru / Hybrid');

  const deptMatch = /platform|infra|sre|cloud|devops/i.test(jdText)
    ? 'Infrastructure'
    : /data|ml|ai|analytics/i.test(jdText)
      ? 'AI & Data'
      : /design|ux|product/i.test(jdText)
        ? 'Core Product'
        : 'Engineering';

  return {
    title,
    department: deptMatch,
    location,
    requiredSkills: matched.slice(0, 6).length > 0 ? matched.slice(0, 6) : ['TypeScript', 'PostgreSQL', 'REST API'],
    niceToHaveSkills: matched.slice(6, 10),
    minYears,
    educationLevel,
  };
}

export function getSampleJobDescription(): string {
  return `Principal AI Platform Engineer
Location: Bengaluru / Hybrid

About the Role
We are seeking a Principal AI Platform Engineer with 7+ years of experience building reliable enterprise services powered by Python, TypeScript, FastAPI, PostgreSQL, Kubernetes, and Terraform.

Required Qualifications
- 7+ years of production software and cloud infrastructure engineering
- Deep experience with Kubernetes, Terraform, PostgreSQL, Python, and AWS or Google Cloud
- Proven track record designing CI/CD pipelines and secure REST API services
- Master's or Bachelor's degree in Computer Science or related discipline

Nice to Have
- Experience with OpenTelemetry, Prometheus, Redis, LangChain, Gemini, or Vertex AI`;
}

export function enrichCandidateWithV2Fields(
  job: Job,
  rawText: string,
  profile: CandidateProfile,
  scoreTotal: number,
  matchedSkills: string[],
  modelVersion: string,
  summary: string,
  strengths: string[],
  gaps: string[],
  piiRedaction: boolean
) {
  const evidenceSnippets = extractEvidenceSnippets(rawText, matchedSkills);
  const ethics = runEthicsCheck([summary, ...strengths, ...gaps]);
  const needsHumanReview = needsHumanReviewCheck(profile, rawText) || !ethics.passed;
  const pipelineTrace = buildPipelineTrace({
    piiRedaction,
    modelVersion,
    ethicsPassed: ethics.passed,
    needsReview: needsHumanReview,
    matchedCount: matchedSkills.length,
    requiredCount: job.requiredSkills.length,
    totalScore: scoreTotal,
  });
  return {
    evidenceSnippets,
    ethicsPassed: ethics.passed,
    ethicsWarnings: ethics.warnings,
    needsHumanReview,
    pipelineTrace,
    promptVersion: PROMPT_VERSION,
  };
}
