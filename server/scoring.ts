import type {
  CandidateInsights,
  CandidateProfile,
  EducationLevel,
  Job,
  NeutralFlag,
  ScoreBreakdown,
  SkillSynonym,
} from '../src/types';

export const DEFAULT_SYNONYMS: SkillSynonym[] = [
  { alias: 'js', canonical: 'JavaScript' },
  { alias: 'ts', canonical: 'TypeScript' },
  { alias: 'k8s', canonical: 'Kubernetes' },
  { alias: 'py', canonical: 'Python' },
  { alias: 'postgres', canonical: 'PostgreSQL' },
  { alias: 'psql', canonical: 'PostgreSQL' },
  { alias: 'node', canonical: 'Node.js' },
  { alias: 'nodejs', canonical: 'Node.js' },
  { alias: 'reactjs', canonical: 'React' },
  { alias: 'react.js', canonical: 'React' },
  { alias: 'nextjs', canonical: 'Next.js' },
  { alias: 'gcp', canonical: 'Google Cloud' },
  { alias: 'tf', canonical: 'Terraform' },
  { alias: 'ml', canonical: 'Machine Learning' },
  { alias: 'nlp', canonical: 'NLP' },
];

const EDUCATION_RANK: Record<string, number> = {
  none: 0,
  'high school': 1,
  associate: 2,
  bachelor: 3,
  "bachelor's": 3,
  bs: 3,
  ba: 3,
  'b.tech': 3,
  btech: 3,
  'b.e': 3,
  master: 4,
  "master's": 4,
  ms: 4,
  ma: 4,
  'm.tech': 4,
  mtech: 4,
  mba: 4,
  phd: 5,
  doctorate: 5,
};

export function normalizeSkill(
  raw: string,
  synonyms: SkillSynonym[] = DEFAULT_SYNONYMS
): string {
  const trimmed = raw.trim();
  const lower = trimmed.toLowerCase();
  const match = synonyms.find(
    (s) =>
      s.alias.toLowerCase() === lower || s.canonical.toLowerCase() === lower
  );
  return match ? match.canonical : trimmed;
}

function buildTokenMap(text: string): Map<string, number> {
  const tokens = text
    .toLowerCase()
    .replace(/[^a-z0-9.+#/\s-]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2);
  const map = new Map<string, number>();
  for (const token of tokens) {
    map.set(token, (map.get(token) ?? 0) + 1);
  }
  return map;
}

function cosineSimilarity(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [k, v] of a.entries()) {
    normA += v * v;
    const bv = b.get(k);
    if (bv) dot += v * bv;
  }
  for (const v of b.values()) {
    normB += v * v;
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function detectHighestEducation(profile: CandidateProfile): number {
  let maxRank = 0;
  for (const ed of profile.education) {
    const deg = `${ed.degree} ${ed.field}`.toLowerCase();
    for (const [key, rank] of Object.entries(EDUCATION_RANK)) {
      if (deg.includes(key) && rank > maxRank) {
        maxRank = rank;
      }
    }
  }
  return maxRank;
}

function requiredEducationRank(level: EducationLevel): number {
  return EDUCATION_RANK[level.toLowerCase()] ?? 3;
}

function parseYearMonth(input: string): number | null {
  if (!input) return null;
  const lower = input.toLowerCase().trim();
  if (lower === 'present' || lower === 'current' || lower === 'now') {
    const now = new Date();
    return now.getFullYear() * 12 + now.getMonth();
  }
  const ym = input.match(/(\d{4})[-/](\d{1,2})/);
  if (ym) {
    return parseInt(ym[1], 10) * 12 + (parseInt(ym[2], 10) - 1);
  }
  const y = input.match(/(\d{4})/);
  if (y) {
    return parseInt(y[1], 10) * 12;
  }
  return null;
}

export function detectNeutralEmploymentGaps(
  profile: CandidateProfile
): NeutralFlag[] {
  const ranges = profile.experience
    .map((exp) => ({
      company: exp.company,
      start: parseYearMonth(exp.startDate),
      end: parseYearMonth(exp.endDate),
      startLabel: exp.startDate,
      endLabel: exp.endDate,
    }))
    .filter((r): r is { company: string; start: number; end: number; startLabel: string; endLabel: string } => r.start !== null && r.end !== null)
    .sort((a, b) => a.start - b.start);

  const flags: NeutralFlag[] = [];
  for (let i = 1; i < ranges.length; i++) {
    const prev = ranges[i - 1];
    const curr = ranges[i];
    const gapMonths = curr.start - prev.end;
    if (gapMonths >= 7) {
      flags.push({
        type: 'employment_gap',
        label: `${gapMonths}-month career break noted`,
        detail: `Between ${prev.endLabel} (${prev.company}) and ${curr.startLabel} (${curr.company}). Flagged neutrally with zero score penalty—ask only if relevant to role continuity.`,
      });
    }
  }
  return flags;
}

export function redactPII(rawText: string, knownName?: string): string {
  let text = rawText;
  // Emails
  text = text.replace(
    /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g,
    '[REDACTED_EMAIL]'
  );
  // Phone numbers
  text = text.replace(
    /(\+?\d{1,3}[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}/g,
    '[REDACTED_PHONE]'
  );
  // Street address lines
  text = text.replace(
    /\b\d{1,5}\s+[A-Za-z0-9.\s]{2,30}\s(?:Street|St|Avenue|Ave|Road|Rd|Boulevard|Blvd|Lane|Ln|Drive|Dr)\b\.?/gi,
    '[REDACTED_ADDRESS]'
  );
  // Links (keep domain type hint)
  text = text.replace(/https?:\/\/[^\s)]+/gi, '[REDACTED_URL]');
  if (knownName && knownName.trim().length > 2) {
    const escaped = knownName.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    text = text.replace(new RegExp(escaped, 'gi'), '[CANDIDATE_NAME]');
  }
  return text;
}

/**
 * Deterministic, explainable scoring engine.
 * Never uses name, gender, age, photo, race, nationality, or address.
 */
export function scoreCandidateAgainstJob(params: {
  organizationId: string;
  job: Job;
  candidateId: string;
  profile: CandidateProfile;
  synonyms: SkillSynonym[];
  modelVersion?: string;
}): ScoreBreakdown {
  const { organizationId, job, candidateId, profile, synonyms } = params;
  const candidateSkillsNorm = new Set(
    profile.skills.map((s) => normalizeSkill(s, synonyms).toLowerCase())
  );
  const experienceText = profile.experience
    .map((e) => `${e.title} ${e.highlights.join(' ')}`)
    .join(' ')
    .toLowerCase();

  const matchedSkills: string[] = [];
  const missingSkills: string[] = [];
  for (const req of job.requiredSkills) {
    const canon = normalizeSkill(req, synonyms).toLowerCase();
    const rawLower = req.toLowerCase();
    if (
      candidateSkillsNorm.has(canon) ||
      candidateSkillsNorm.has(rawLower) ||
      experienceText.includes(canon)
    ) {
      matchedSkills.push(req);
    } else {
      missingSkills.push(req);
    }
  }

  const niceMatched: string[] = [];
  for (const nice of job.niceToHaveSkills) {
    const canon = normalizeSkill(nice, synonyms).toLowerCase();
    if (
      candidateSkillsNorm.has(canon) ||
      experienceText.includes(canon)
    ) {
      niceMatched.push(nice);
    }
  }

  const reqRatio =
    job.requiredSkills.length > 0
      ? matchedSkills.length / job.requiredSkills.length
      : 1;
  const niceBonus =
    job.niceToHaveSkills.length > 0
      ? (niceMatched.length / job.niceToHaveSkills.length) * 15
      : 0;
  const exactSkillScore = Math.min(100, Math.round(reqRatio * 90 + niceBonus));

  // Semantic similarity (vector cosine over job description + skills vs candidate profile skills + experience)
  const jobVec = buildTokenMap(
    `${job.title} ${job.description} ${job.requiredSkills.join(' ')} ${job.niceToHaveSkills.join(' ')}`
  );
  const candVec = buildTokenMap(
    `${profile.summary} ${profile.skills.join(' ')} ${experienceText}`
  );
  const rawCosine = cosineSimilarity(jobVec, candVec);
  const semanticSkillScore = Math.min(
    100,
    Math.round(Math.min(1, rawCosine * 2.1) * 100)
  );

  // Formula: skills = 0.6 * exact/synonym match + 0.4 * semantic similarity
  const skills = Math.round(0.6 * exactSkillScore + 0.4 * semanticSkillScore);

  // Experience score: relevant years vs required (capped at 100)
  const targetYears = Math.max(1, job.minYears);
  const yearRatio = profile.totalYears / targetYears;
  const titleTokens = job.title
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 3);
  const hasRelevantTitle = profile.experience.some((e) =>
    titleTokens.some((tok) => e.title.toLowerCase().includes(tok))
  );
  const experience = Math.min(
    100,
    Math.round(
      Math.min(1, yearRatio) * 84 +
        (yearRatio > 1 ? Math.min(10, (yearRatio - 1) * 15) : 0) +
        (hasRelevantTitle ? 8 : 0)
    )
  );

  // Education score
  const candEduRank = detectHighestEducation(profile);
  const reqEduRank = requiredEducationRank(job.educationLevel);
  let education = 65;
  if (candEduRank >= reqEduRank) {
    education = candEduRank > reqEduRank ? 98 : 92;
  } else if (candEduRank === reqEduRank - 1) {
    education = 76;
  } else if (candEduRank === 0) {
    education = 62;
  } else {
    education = 60;
  }

  // Apply recruiter weights (normalized safeguard in case weights don't sum to 100)
  const wSum =
    job.weights.skills + job.weights.experience + job.weights.education || 100;
  const total =
    Math.round(
      ((skills * job.weights.skills +
        experience * job.weights.experience +
        education * job.weights.education) /
        wSum) *
        10
    ) / 10;

  return {
    id: `scr_${job.id}_${candidateId}`,
    organizationId,
    jobId: job.id,
    candidateId,
    total,
    skills,
    experience,
    education,
    exactSkillScore,
    semanticSkillScore,
    matchedSkills,
    missingSkills,
    niceMatched,
    weightsSnapshot: { ...job.weights },
    modelVersion: params.modelVersion ?? 'deterministic-v1.0',
    computedAt: new Date().toISOString(),
  };
}

export function buildDeterministicInsights(
  job: Job,
  profile: CandidateProfile,
  score: ScoreBreakdown,
  modelVersion = 'mock-deterministic-v1'
): CandidateInsights {
  const neutralFlags = detectNeutralEmploymentGaps(profile);
  const strengths: string[] = [];
  if (score.matchedSkills.length > 0) {
    strengths.push(
      `Matches ${score.matchedSkills.length} of ${job.requiredSkills.length} required skills including ${score.matchedSkills.slice(0, 3).join(', ')}.`
    );
  }
  if (profile.totalYears >= job.minYears) {
    strengths.push(
      `Brings ${profile.totalYears} years of experience, meeting the ${job.minYears}-year requirement for ${job.title}.`
    );
  }
  if (score.niceMatched.length > 0) {
    strengths.push(
      `Adds preferred capabilities in ${score.niceMatched.join(', ')}.`
    );
  }
  if (profile.experience.length > 0 && profile.experience[0].highlights[0]) {
    strengths.push(
      `Recent impact at ${profile.experience[0].company}: ${profile.experience[0].highlights[0]}`
    );
  }

  const gaps: string[] = [];
  if (score.missingSkills.length > 0) {
    gaps.push(
      `No explicit mention of ${score.missingSkills.join(', ')} in the parsed resume.`
    );
  }
  if (profile.totalYears < job.minYears) {
    gaps.push(
      `Shows ${profile.totalYears} years of experience vs. the ${job.minYears}-year target.`
    );
  }
  if (score.education < 85) {
    gaps.push(
      `Education level is listed below the preferred ${job.educationLevel} guideline; verify equivalent hands-on depth.`
    );
  }
  if (gaps.length === 0) {
    gaps.push(
      'No major requirement gaps detected; probe system design depth and team scope during interviews.'
    );
  }

  const oneLineInsight =
    score.missingSkills.length === 0
      ? `Strong ${score.total.toFixed(1)} match covering every required skill across ${profile.totalYears} yrs.`
      : `${score.total.toFixed(1)} match (${score.matchedSkills.length}/${job.requiredSkills.length} core skills); clarify ${score.missingSkills.slice(0, 2).join(' & ')} depth.`;

  const topMatched = score.matchedSkills[0] ?? 'core technical stack';
  const topMissing = score.missingSkills[0] ?? 'distributed scaling';
  const recentCompany = profile.experience[0]?.company ?? 'your recent role';

  const interviewQuestions = [
    `Walk us through a production challenge at ${recentCompany} where you relied heavily on ${topMatched}. What trade-offs did you make?`,
    `This role requires ${topMissing}. How would you approach ramping up or applying adjacent experience in your first 60 days?`,
    `Describe a measurable performance or reliability outcome you personally owned and how you validated it.`,
    `How do you collaborate with product and engineering stakeholders when requirements shift mid-delivery?`,
    `Looking ahead at ${job.title}, what architecture or workflow risk would you investigate first in our stack?`,
  ];

  const summary = `${profile.name} scores ${score.total.toFixed(1)}/100 for ${job.title} based on skills (${score.skills}), experience (${score.experience}), and education (${score.education}). ${oneLineInsight} All scores are computed solely from job-relevant qualifications and require human review before any hiring decision.`;

  return {
    summary,
    oneLineInsight,
    strengths: strengths.slice(0, 4),
    gaps: gaps.slice(0, 3),
    neutralFlags,
    interviewQuestions,
    modelVersion,
    generatedAt: new Date().toISOString(),
  };
}
