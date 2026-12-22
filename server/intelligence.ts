import type {
  Candidate,
  CandidateProfile,
  CareerRecommendation,
  Job,
  SkillCategoryGroup,
  SkillSynonym,
  VerificationItem,
} from '../src/types';
import { scoreCandidateAgainstJob } from './scoring';

/** Lightweight script-based language detection (English, Telugu, Hindi, Spanish/European) */
export function detectResumeLanguage(text: string): string {
  if (/[\u0C00-\u0C7F]/.test(text)) return 'Telugu (te)';
  if (/[\u0900-\u097F]/.test(text)) return 'Hindi (hi)';
  if (/[\u3040-\u30FF\u4E00-\u9FAF]/.test(text)) return 'Japanese / CJK';
  if (/\b(esperienza|experiencia|ingeniero|développeur|entwickler)\b/i.test(text))
    return 'European (Multi)';
  return 'English (en)';
}

const CATEGORY_MAP: Array<{ category: string; keywords: string[] }> = [
  {
    category: 'Cloud & Infrastructure',
    keywords: ['kubernetes', 'k8s', 'terraform', 'aws', 'gcp', 'google cloud', 'azure', 'docker', 'linux', 'ci/cd'],
  },
  {
    category: 'Observability & Reliability',
    keywords: ['prometheus', 'opentelemetry', 'grafana', 'slo', 'sre', 'datadog'],
  },
  {
    category: 'Backend & Data',
    keywords: ['go', 'golang', 'node.js', 'python', 'fastapi', 'postgresql', 'postgres', 'mysql', 'sql', 'redis', 'graphql', 'java', 'c++'],
  },
  {
    category: 'Frontend & Product UI',
    keywords: ['react', 'typescript', 'javascript', 'next.js', 'tailwind css', 'html', 'css', 'wordpress'],
  },
  {
    category: 'Testing & Quality',
    keywords: ['testing', 'jest', 'vitest', 'playwright', 'cypress', 'qa'],
  },
  {
    category: 'AI & Analytics',
    keywords: ['machine learning', 'nlp', 'langchain', 'gemini', 'vertex ai', 'llm', 'bert'],
  },
];

/** Zero-shot-style skill category classification */
export function classifySkillCategories(skills: string[]): SkillCategoryGroup[] {
  const buckets = new Map<string, string[]>();
  const other: string[] = [];

  for (const raw of skills) {
    const lower = raw.toLowerCase();
    let placed = false;
    for (const def of CATEGORY_MAP) {
      if (def.keywords.some((k) => lower.includes(k))) {
        const list = buckets.get(def.category) ?? [];
        if (!list.includes(raw)) list.push(raw);
        buckets.set(def.category, list);
        placed = true;
        break;
      }
    }
    if (!placed) other.push(raw);
  }

  const out: SkillCategoryGroup[] = Array.from(buckets.entries()).map(([category, list]) => ({
    category,
    skills: list,
  }));
  if (other.length > 0) {
    out.push({ category: 'General & Leadership', skills: other });
  }
  return out;
}

/** Deterministic semantic clustering label for grouping candidates */
export function assignCandidateCluster(profile: CandidateProfile): string {
  const skillStr = `${profile.skills.join(' ')} ${profile.experience.map((e) => e.title).join(' ')}`.toLowerCase();
  const hasInfra = /kubernetes|terraform|sre|devops|platform|aws|google cloud/.test(skillStr);
  const hasProduct = /react|frontend|tailwind|graphql|ui|product engineer/.test(skillStr);
  const hasAi = /machine learning|nlp|langchain|vertex ai|gemini|data scientist/.test(skillStr);

  if (hasAi) return 'AI & Applied Data';
  if (hasInfra && !hasProduct) return 'Cloud & Platform Systems';
  if (hasProduct) return 'Full-Stack & Product UI';
  if (profile.totalYears < 3.5) return 'Emerging Talent';
  return 'Core Engineering';
}

/** Cross-Encoder-style second-stage relevance rerank score */
export function computeRerankScore(candidate: Candidate, job?: Job): number {
  const base = candidate.score.total;
  const highlights = candidate.profile.experience
    .flatMap((e) => e.highlights)
    .join(' ');
  const quantifiedHits = (highlights.match(/\b\d+%|\b\d+x|\b\d+\s*(?:ms|k|m|engineers|services|clusters)\b/gi) ?? []).length;
  const impactBonus = Math.min(4, quantifiedHits * 1.1);
  const fullCoverageBonus =
    job && candidate.score.missingSkills.length === 0 && job.requiredSkills.length > 0
      ? 2.5
      : 0;
  const niceBonus = Math.min(2, candidate.score.niceMatched.length * 0.7);
  return Math.min(100, Math.round((base + impactBonus + fullCoverageBonus + niceBonus) * 10) / 10);
}

/** Concrete resume improvement suggestions grounded in parsed gaps */
export function buildImprovementSuggestions(
  profile: CandidateProfile,
  missingSkills: string[],
  rawText: string
): string[] {
  const suggestions: string[] = [];
  if (missingSkills.length > 0) {
    suggestions.push(
      `Explicitly highlight hands-on work or adjacent projects touching ${missingSkills.slice(0, 3).join(', ')}.`
    );
  }
  const hasNumbers = /\d+%|\$\d+|\b\d+\s*(?:ms|qps|users|services|engineers)/i.test(rawText);
  if (!hasNumbers) {
    suggestions.push(
      'Add quantified impact metrics (latency reduction %, scale served, uptime, or cost savings) to recent roles.'
    );
  }
  if (!profile.links || profile.links.length === 0) {
    suggestions.push(
      'Include links to a GitHub profile, engineering portfolio, or LinkedIn profile for faster technical validation.'
    );
  }
  if (profile.summary.length < 70) {
    suggestions.push(
      'Expand the opening summary to 2–3 concise sentences covering domain scope, core stack, and target level.'
    );
  }
  if (profile.experience.every((e) => e.highlights.length <= 1)) {
    suggestions.push(
      'Add 2–4 outcome-oriented bullet points per role describing personal ownership and technical trade-offs.'
    );
  }
  if (suggestions.length === 0) {
    suggestions.push(
      'Strong, well-evidenced resume. Consider tailoring the top summary line with specific architecture outcomes for the target team.'
    );
  }
  return suggestions;
}

/** Experience verification checklist for recruiter follow-through */
export function buildVerificationChecklist(profile: CandidateProfile): VerificationItem[] {
  const items: VerificationItem[] = [];
  profile.experience.slice(0, 2).forEach((exp, i) => {
    items.push({
      id: `ver_exp_${i}`,
      claim: `${exp.title} at ${exp.company} (${exp.startDate} – ${exp.endDate})`,
      category: 'employment',
      suggestedCheck: `Confirm dates, title scope, and reporting structure via reference or background check.`,
      status: 'pending',
    });
    if (exp.highlights[0]) {
      items.push({
        id: `ver_imp_${i}`,
        claim: exp.highlights[0].slice(0, 120),
        category: 'impact',
        suggestedCheck: `Ask candidate to walk through metrics, architecture constraints, and individual contribution.`,
        status: 'pending',
      });
    }
  });
  if (profile.skills.length > 0) {
    items.push({
      id: 'ver_skill_0',
      claim: `Core competencies: ${profile.skills.slice(0, 4).join(', ')}`,
      category: 'skill',
      suggestedCheck: `Validate hands-on depth during technical screen with a real debugging or design prompt.`,
      status: 'pending',
    });
  }
  if (profile.education[0]) {
    items.push({
      id: 'ver_edu_0',
      claim: `${profile.education[0].degree} in ${profile.education[0].field}, ${profile.education[0].institution} (${profile.education[0].year})`,
      category: 'education',
      suggestedCheck: `Verify credential only if required by compliance policy.`,
      status: 'pending',
    });
  }
  return items;
}

/** Career role recommendations scored against all open jobs + adjacent tracks */
export function recommendCareerRoles(
  candidate: Candidate,
  allJobs: Job[],
  synonyms: SkillSynonym[]
): CareerRecommendation[] {
  const recs: CareerRecommendation[] = allJobs
    .filter((j) => j.status === 'open')
    .map((job) => {
      const sc = scoreCandidateAgainstJob({
        organizationId: candidate.organizationId,
        job,
        candidateId: candidate.id,
        profile: candidate.profile,
        synonyms,
      });
      return {
        role: job.title,
        jobId: job.id,
        matchScore: sc.total,
        rationale:
          sc.matchedSkills.length > 0
            ? `Matches ${sc.matchedSkills.length}/${job.requiredSkills.length} required skills (${sc.matchedSkills.slice(0, 3).join(', ')}).`
            : 'Adjacent technical background; review transferable experience.',
      };
    })
    .sort((a, b) => b.matchScore - a.matchScore);

  const cluster = assignCandidateCluster(candidate.profile);
  const adjacentMap: Record<string, string> = {
    'Cloud & Platform Systems': 'Principal Site Reliability Engineer',
    'Full-Stack & Product UI': 'Staff Frontend Architect',
    'AI & Applied Data': 'Applied AI Solutions Engineer',
    'Emerging Talent': 'Associate Software Engineer',
    'Core Engineering': 'Senior Backend Systems Engineer',
  };
  recs.push({
    role: adjacentMap[cluster] ?? 'Senior Software Engineer',
    matchScore: Math.min(94, Math.round(candidate.score.total * 0.96 + 3)),
    rationale: `Suggested adjacent career track based on "${cluster}" competency cluster.`,
  });

  return recs;
}

/** Grounded Resume QA (deterministic offline fallback citing exact lines) */
export function answerResumeQuestionDeterministic(
  candidate: Candidate,
  question: string
): { answer: string; citations: string[] } {
  const q = question.toLowerCase();
  const lines = candidate.resume.rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 6);

  const terms = q
    .replace(/[^a-z0-9.+#\s-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !['what', 'does', 'have', 'this', 'with', 'about', 'where', 'when', 'how', 'the', 'and', 'for', 'did', 'their', 'candidate', 'resume'].includes(w));

  const scoredLines = lines
    .map((line) => {
      const lower = line.toLowerCase();
      let hits = 0;
      for (const t of terms) {
        if (lower.includes(t)) hits += 1;
      }
      return { line, hits };
    })
    .filter((x) => x.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 3);

  if (/\b(email|contact|phone)\b/.test(q)) {
    return {
      answer: `${candidate.profile.name} lists email **${candidate.profile.email}** and phone **${candidate.profile.phone}** (${candidate.profile.location}).`,
      citations: [`${candidate.profile.email} | ${candidate.profile.phone}`],
    };
  }
  if (/\b(education|degree|university|college|study)\b/.test(q)) {
    const ed = candidate.profile.education
      .map((e) => `${e.degree} in ${e.field} from ${e.institution} (${e.year})`)
      .join('; ');
    return {
      answer: ed
        ? `Education recorded for **${candidate.profile.name}**: ${ed}.`
        : `I don't have education details on file for ${candidate.profile.name}.`,
      citations: ed ? [ed] : [],
    };
  }
  if (/\b(years?|experience|long)\b/.test(q) && terms.length <= 2) {
    return {
      answer: `**${candidate.profile.name}** lists **${candidate.profile.totalYears} years** of experience, most recently as **${candidate.profile.experience[0]?.title ?? 'listed role'}** at **${candidate.profile.experience[0]?.company ?? 'previous employer'}**.`,
      citations: scoredLines.map((s) => s.line),
    };
  }

  if (scoredLines.length === 0) {
    return {
      answer: `I don't have explicit mention of that detail in **${candidate.profile.name}**'s parsed resume. Try asking about specific skills, roles, education, or impact metrics.`,
      citations: [],
    };
  }

  return {
    answer: `From **${candidate.profile.name}**'s resume, the closest matching details are:\n\n${scoredLines.map((s) => `- “${s.line}”`).join('\n')}`,
    citations: scoredLines.map((s) => s.line),
  };
}

/** Deterministic Job Description Generator */
export function generateJobDescriptionDeterministic(params: {
  title: string;
  department: string;
  location: string;
  skills: string[];
  minYears: number;
  educationLevel: string;
}): string {
  const { title, department, location, skills, minYears, educationLevel } = params;
  const skillList = skills.length > 0 ? skills : ['TypeScript', 'PostgreSQL', 'Cloud Infrastructure'];
  return `${title}
Department: ${department}
Location: ${location}

About the Role
We are looking for a thoughtful, results-driven ${title} to join our ${department} team. You will design, build, and evolve reliable systems that power customer-critical workflows while mentoring peers and partnering closely with product stakeholders.

Key Responsibilities
- Architect and deliver maintainable production solutions using ${skillList.slice(0, 4).join(', ')}.
- Drive operational reliability, automated testing, and measurable performance improvements.
- Collaborate across engineering, design, and security teams on clear technical roadmaps.

Required Qualifications
- ${minYears}+ years of hands-on experience in relevant engineering roles.
- Strong proficiency with ${skillList.join(', ')}.
- ${educationLevel} degree in Computer Science, Engineering, or equivalent practical experience.

What We Value
We evaluate candidates solely on job-relevant skills, demonstrated impact, and collaboration. All hiring decisions are reviewed by our hiring team.`;
}

/** Enrich any candidate object with v3 intelligence fields */
export function enrichCandidateWithV3Fields(candidate: Candidate, job?: Job): Candidate {
  return {
    ...candidate,
    detectedLanguage: candidate.detectedLanguage ?? detectResumeLanguage(candidate.resume.rawText),
    skillCategories: candidate.skillCategories ?? classifySkillCategories(candidate.profile.skills),
    clusterLabel: candidate.clusterLabel ?? assignCandidateCluster(candidate.profile),
    rerankScore: computeRerankScore(candidate, job),
    improvementSuggestions:
      candidate.improvementSuggestions ??
      buildImprovementSuggestions(
        candidate.profile,
        candidate.score.missingSkills,
        candidate.resume.rawText
      ),
    verificationChecklist:
      candidate.verificationChecklist ?? buildVerificationChecklist(candidate.profile),
    resumeVersions: candidate.resumeVersions ?? [
      {
        version: 1,
        fileName: candidate.resume.fileName,
        fileHash: candidate.resume.fileHash,
        rawText: candidate.resume.rawText,
        scoreTotal: candidate.score.total,
        addedSkills: candidate.profile.skills,
        uploadedAt: candidate.resume.uploadedAt,
        note: 'Initial screening upload',
      },
    ],
  };
}

function parseYearMonth(value: string): number | null {
  const v = value.trim().toLowerCase();
  if (v === 'present' || v === 'current' || v === 'now') {
    const now = new Date();
    return now.getFullYear() * 12 + now.getMonth();
  }
  const m = v.match(/(\d{4})(?:[-/](\d{1,2}))?/);
  if (!m) return null;
  const year = parseInt(m[1], 10);
  const month = m[2] ? Math.max(0, Math.min(11, parseInt(m[2], 10) - 1)) : 0;
  return year * 12 + month;
}

/** Resume Timeline Extractor (experience, education, and detected project milestones) */
export function extractResumeTimeline(candidate: Candidate) {
  const items: Array<{
    id: string;
    kind: 'education' | 'experience' | 'project';
    title: string;
    subtitle: string;
    startDate: string;
    endDate: string;
    sortKey: number;
  }> = [];

  candidate.profile.experience.forEach((exp, idx) => {
    const sk = parseYearMonth(exp.startDate) ?? 0;
    items.push({
      id: `tl_exp_${idx}`,
      kind: 'experience',
      title: exp.title,
      subtitle: exp.company,
      startDate: exp.startDate,
      endDate: exp.endDate,
      sortKey: sk,
    });
    const highlightProj = exp.highlights.find((h) =>
      /\b(built|architected|launched|migrated|designed|led|shipped|reduced)\b/i.test(h)
    );
    if (highlightProj) {
      items.push({
        id: `tl_proj_${idx}`,
        kind: 'project',
        title: highlightProj.slice(0, 92) + (highlightProj.length > 92 ? '…' : ''),
        subtitle: `Milestone at ${exp.company}`,
        startDate: exp.startDate,
        endDate: exp.endDate,
        sortKey: sk - 0.1,
      });
    }
  });

  candidate.profile.education.forEach((ed, idx) => {
    items.push({
      id: `tl_edu_${idx}`,
      kind: 'education',
      title: `${ed.degree} in ${ed.field}`,
      subtitle: ed.institution,
      startDate: ed.year,
      endDate: ed.year,
      sortKey: (parseInt(ed.year, 10) || 2015) * 12,
    });
  });

  return items.sort((a, b) => b.sortKey - a.sortKey);
}

/** Project Relevance Analyzer scoring highlights against target job requirements */
export function analyzeProjectRelevance(candidate: Candidate, job?: Job) {
  const reqSkills = job?.requiredSkills ?? [];
  const niceSkills = job?.niceToHaveSkills ?? [];
  const targetPool = [...reqSkills, ...niceSkills];

  const items: Array<{
    id: string;
    title: string;
    source: string;
    matchedSkills: string[];
    relevanceScore: number;
    note: string;
  }> = [];

  candidate.profile.experience.forEach((exp, ei) => {
    exp.highlights.forEach((hl, hi) => {
      const lower = hl.toLowerCase();
      const matched = targetPool.filter((sk) => lower.includes(sk.toLowerCase()));
      const hasImpact = /\d+%|\d+x|\b\d+\s*(?:ms|s|engineers|users|services|clusters|rps|qps)\b/i.test(hl);
      const base = targetPool.length > 0 ? (matched.length / Math.min(3, targetPool.length)) * 75 : 55;
      const score = Math.min(99, Math.round(base + (hasImpact ? 22 : 8)));
      items.push({
        id: `pr_${ei}_${hi}`,
        title: hl,
        source: `${exp.title} · ${exp.company}`,
        matchedSkills: matched,
        relevanceScore: score,
        note:
          matched.length > 0
            ? `Directly demonstrates ${matched.join(', ')}${hasImpact ? ' with quantified outcome' : ''}.`
            : hasImpact
              ? 'Shows measurable delivery impact; transferable engineering scope.'
              : 'General role responsibility; probe technical depth in interview.',
      });
    });
  });

  return items.sort((a, b) => b.relevanceScore - a.relevanceScore).slice(0, 6);
}

/** Resume Consistency Checker (dateparse-style deterministic checks) */
export function checkResumeConsistency(candidate: Candidate) {
  const issues: Array<{
    id: string;
    severity: 'info' | 'warning';
    category: 'dates' | 'experience_sum' | 'formatting' | 'education';
    message: string;
  }> = [];

  const nowMonths = new Date().getFullYear() * 12 + new Date().getMonth();
  const spans: Array<{ start: number; end: number; label: string }> = [];

  candidate.profile.experience.forEach((exp, i) => {
    const s = parseYearMonth(exp.startDate);
    const e = parseYearMonth(exp.endDate);
    const label = `${exp.title} at ${exp.company}`;
    if (s === null || e === null) {
      issues.push({
        id: `cons_fmt_${i}`,
        severity: 'warning',
        category: 'dates',
        message: `Unrecognized date range on "${label}" (${exp.startDate} – ${exp.endDate}).`,
      });
      return;
    }
    if (e < s) {
      issues.push({
        id: `cons_rev_${i}`,
        severity: 'warning',
        category: 'dates',
        message: `End date precedes start date on "${label}" (${exp.startDate} – ${exp.endDate}).`,
      });
    }
    if (s > nowMonths + 2) {
      issues.push({
        id: `cons_fut_${i}`,
        severity: 'warning',
        category: 'dates',
        message: `Future start date listed for "${label}" (${exp.startDate}).`,
      });
    }
    spans.push({ start: s, end: Math.max(s, e), label });
  });

  // Check significant overlaps (> 3 months)
  spans.sort((a, b) => a.start - b.start);
  for (let i = 0; i < spans.length - 1; i++) {
    const overlapMonths = spans[i].end - spans[i + 1].start;
    if (overlapMonths > 3) {
      issues.push({
        id: `cons_ovl_${i}`,
        severity: 'info',
        category: 'dates',
        message: `Overlapping timelines (~${overlapMonths} months) between "${spans[i].label}" and "${spans[i + 1].label}" — clarify concurrent/contract work neutrally.`,
      });
    }
  }

  // Compare summed duration vs stated totalYears
  if (spans.length > 0) {
    const totalSpanMonths = spans.reduce((acc, sp) => acc + Math.max(0, sp.end - sp.start), 0);
    const spanYears = totalSpanMonths / 12;
    const diff = Math.abs(spanYears - candidate.profile.totalYears);
    if (diff > 2.2) {
      issues.push({
        id: 'cons_sum',
        severity: 'info',
        category: 'experience_sum',
        message: `Listed total (${candidate.profile.totalYears} yrs) differs from summed timeline (${spanYears.toFixed(1)} yrs). Verify earlier unlisted roles.`,
      });
    }
  }

  // Education year vs earliest job
  const eduYear = parseInt(candidate.profile.education[0]?.year || '', 10);
  if (eduYear && eduYear > new Date().getFullYear() + 1) {
    issues.push({
      id: 'cons_edu',
      severity: 'info',
      category: 'education',
      message: `Education lists a future graduation year (${eduYear}).`,
    });
  }

  if (issues.length === 0) {
    issues.push({
      id: 'cons_ok',
      severity: 'info',
      category: 'formatting',
      message: 'All parsed employment dates, graduation years, and experience totals are internally consistent.',
    });
  }

  return issues;
}

/** AI Career Path Predictor (short / mid / long-term progression) */
export function predictCareerPaths(candidate: Candidate) {
  const cluster = candidate.clusterLabel || assignCandidateCluster(candidate.profile);
  const yrs = candidate.profile.totalYears;
  const missing = candidate.score.missingSkills.slice(0, 2);

  const trackMap: Record<string, [string, string, string]> = {
    'Cloud & Platform Systems': [
      'Senior Platform / SRE Engineer',
      'Staff Infrastructure Architect',
      'Principal Reliability Engineer / VP Infra',
    ],
    'Full-Stack & Product UI': [
      'Senior Product Engineer',
      'Staff Full-Stack Architect',
      'Engineering Manager / Head of Product Eng',
    ],
    'AI & Applied Data': [
      'Applied ML / NLP Engineer',
      'Staff AI Systems Architect',
      'Principal Scientist / Director of AI',
    ],
    'Emerging Talent': [
      'Software Engineer I / II',
      'Senior Software Engineer',
      'Tech Lead / Engineering Specialist',
    ],
    'Core Engineering': [
      'Senior Backend Engineer',
      'Staff Systems Engineer',
      'Principal Architect',
    ],
  };

  const roles = trackMap[cluster] ?? trackMap['Core Engineering'];
  return [
    {
      horizon: 'Current Fit' as const,
      role: roles[0],
      readinessPct: Math.min(97, Math.max(58, Math.round(candidate.score.total))),
      focusSkills: candidate.score.matchedSkills.slice(0, 3),
    },
    {
      horizon: '1–2 Years' as const,
      role: roles[1],
      readinessPct: Math.min(92, Math.max(45, Math.round(candidate.score.total * 0.85 + Math.min(10, yrs)))),
      focusSkills: missing.length > 0 ? missing : ['System Design', 'Technical Leadership'],
    },
    {
      horizon: '3–5 Years' as const,
      role: roles[2],
      readinessPct: Math.min(86, Math.max(35, Math.round(candidate.score.total * 0.72 + Math.min(14, yrs * 1.2)))),
      focusSkills: ['Org Architecture', 'Cross-team Strategy', 'Reliability Governance'],
    },
  ];
}

/** Personalized Skill Roadmap for missing skills */
export function buildSkillRoadmap(missingSkills: string[], niceSkills: string[] = []) {
  const targets =
    missingSkills.length > 0
      ? missingSkills.map((sk) => ({ skill: sk, priority: 'High' as const }))
      : niceSkills.slice(0, 3).map((sk) => ({ skill: sk, priority: 'Medium' as const }));

  if (targets.length === 0) {
    return [
      {
        skill: 'Architecture & Mentoring',
        priority: 'Medium' as const,
        estimatedWeeks: 3,
        milestone: 'Lead a cross-team RFC and mentor an engineer through a production design review.',
      },
    ];
  }

  return targets.map((t, i) => ({
    skill: t.skill,
    priority: t.priority,
    estimatedWeeks: t.priority === 'High' ? 2 + (i % 2) : 2,
    milestone: `Build a small production-style prototype using ${t.skill} with automated tests and observability metrics.`,
  }));
}

/** Extract mentioned certifications for verification support (QR/OpenCV manual reference) */
export function extractCertifications(candidate: Candidate) {
  const text = candidate.resume.rawText;
  const patterns: Array<{ re: RegExp; name: string; issuer: string }> = [
    { re: /\bCKA\b|Certified Kubernetes Administrator/i, name: 'Certified Kubernetes Administrator (CKA)', issuer: 'CNCF' },
    { re: /\bCKAD\b/i, name: 'Certified Kubernetes Application Developer (CKAD)', issuer: 'CNCF' },
    { re: /\bAWS Certified|Solutions Architect\b/i, name: 'AWS Certified Solutions Architect', issuer: 'AWS' },
    { re: /\bGoogle Cloud Professional|GCP Certified\b/i, name: 'Google Cloud Professional Certification', issuer: 'Google Cloud' },
    { re: /\bTerraform Associate\b/i, name: 'HashiCorp Certified: Terraform Associate', issuer: 'HashiCorp' },
    { re: /\bAzure Solutions Architect|AZ-305|AZ-104\b/i, name: 'Microsoft Azure Certification', issuer: 'Microsoft' },
    { re: /\bPMP\b/i, name: 'Project Management Professional (PMP)', issuer: 'PMI' },
  ];

  const found = patterns
    .filter((p) => p.re.test(text))
    .map((p, idx) => ({
      id: `cert_${idx}`,
      name: p.name,
      issuerHint: p.issuer,
      status: 'pending' as const,
      note: 'Confirm credential ID via issuer portal (optional QR/OpenCV verification in external pipeline).',
    }));

  if (found.length === 0) {
    return [
      {
        id: 'cert_none',
        name: 'No formal certifications detected in resume text',
        issuerHint: 'N/A',
        status: 'pending' as const,
        note: 'Ask candidate only if role compliance requires active licensing or cloud certification.',
      },
    ];
  }
  return found;
}

/** Automatic Interview Agenda generator */
export function buildInterviewAgendaDeterministic(candidate: Candidate, stage: string, durationMins: number) {
  const m1 = Math.max(5, Math.round(durationMins * 0.12));
  const m2 = Math.max(10, Math.round(durationMins * 0.35));
  const m3 = Math.max(10, Math.round(durationMins * 0.33));
  const m4 = Math.max(5, durationMins - m1 - m2 - m3);
  const topStrength = candidate.score.matchedSkills.slice(0, 2).join(' & ') || 'core stack';
  const topGap = candidate.score.missingSkills[0] || 'system trade-offs';

  return [
    {
      minutes: m1,
      topic: 'Welcome & Role Context',
      prompt: `Outline team mission, ${stage} goals, and confirm candidate's recent scope.`,
    },
    {
      minutes: m2,
      topic: `Deep Dive: ${topStrength}`,
      prompt: candidate.insights.interviewQuestions[0] || `Walk through a challenging production project using ${topStrength}.`,
    },
    {
      minutes: m3,
      topic: `Probe Area: ${topGap}`,
      prompt: candidate.insights.interviewQuestions[1] || `Explore adjacent experience and learning approach for ${topGap}.`,
    },
    {
      minutes: m4,
      topic: 'Candidate Questions & Next Steps',
      prompt: 'Answer questions on engineering culture, roadmap, and timeline for human committee review.',
    },
  ];
}

/** Deterministic Interview Feedback Summarizer */
export function summarizeFeedbackDeterministic(rawNotes: string, candidateName: string) {
  const sentences = rawNotes
    .split(/[\n.!?]+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 6);
  const strengths = sentences.filter((s) =>
    /\b(strong|clear|great|solid|deep|excellent|good|impressive|fluent|thorough|well)\b/i.test(s)
  );
  const concerns = sentences.filter((s) =>
    /\b(weak|concern|gap|missing|limited|struggled|unclear|risk|needs|shallow|lack)\b/i.test(s)
  );
  const recommendation =
    concerns.length > strengths.length
      ? 'Hold / Clarify concerns with panel before advancing'
      : strengths.length > 0
        ? 'Recommend advancing to next human review stage'
        : 'Neutral — gather one more structured signal';

  return {
    summary: `Consolidated panel notes for ${candidateName}: ${strengths.length} positive signal(s) and ${concerns.length} area(s) to clarify. Final hiring decisions require human committee review.`,
    strengths: strengths.length > 0 ? strengths.slice(0, 3) : ['Completed structured interview discussion'],
    concerns: concerns.length > 0 ? concerns.slice(0, 3) : ['No explicit concerns recorded in raw notes'],
    recommendation,
  };
}

/** Skill Demand Analyzer across open jobs vs candidate supply */
export function computeSkillDemand(jobs: Job[], candidates: Candidate[]) {
  const map = new Map<string, { skill: string; req: number; nice: number; supply: number }>();
  const ensure = (raw: string) => {
    const key = raw.toLowerCase().trim();
    let entry = map.get(key);
    if (!entry) {
      entry = { skill: raw.trim(), req: 0, nice: 0, supply: 0 };
      map.set(key, entry);
    }
    return entry;
  };

  for (const job of jobs.filter((j) => j.status === 'open')) {
    job.requiredSkills.forEach((sk) => {
      ensure(sk).req += 1;
    });
    job.niceToHaveSkills.forEach((sk) => {
      ensure(sk).nice += 1;
    });
  }

  for (const cand of candidates) {
    const seen = new Set<string>();
    cand.profile.skills.forEach((sk) => {
      const k = sk.toLowerCase().trim();
      if (seen.has(k)) return;
      seen.add(k);
      const entry = map.get(k);
      if (entry) entry.supply += 1;
    });
  }

  return Array.from(map.values())
    .map((e) => ({
      skill: e.skill,
      jobsRequiring: e.req,
      jobsNiceToHave: e.nice,
      candidatesWithSkill: e.supply,
      gap: Math.max(0, e.req * 3 - e.supply),
    }))
    .sort((a, b) => b.jobsRequiring - a.jobsRequiring || b.gap - a.gap);
}

/** Bulk Job Matching Matrix (candidates × all open jobs) */
export function computeBulkJobMatrix(candidates: Candidate[], jobs: Job[], synonyms: SkillSynonym[]) {
  const openJobs = jobs.filter((j) => j.status === 'open');
  return candidates.map((cand) => {
    const scores: Record<string, number> = {};
    let bestJobId = cand.jobId;
    let bestJobTitle = openJobs.find((j) => j.id === cand.jobId)?.title ?? 'Current Role';
    let bestScore = -1;
    for (const job of openJobs) {
      const sc = scoreCandidateAgainstJob({
        organizationId: cand.organizationId,
        job,
        candidateId: cand.id,
        profile: cand.profile,
        synonyms,
      });
      scores[job.id] = sc.total;
      if (sc.total > bestScore) {
        bestScore = sc.total;
        bestJobId = job.id;
        bestJobTitle = job.title;
      }
    }
    return {
      candidateId: cand.id,
      candidateName: cand.profile.name,
      currentJobId: cand.jobId,
      status: cand.status,
      clusterLabel: cand.clusterLabel || assignCandidateCluster(cand.profile),
      scores,
      bestJobId,
      bestJobTitle,
      bestScore: Math.max(0, bestScore),
    };
  });
}

/** Pending Follow-Up Reminders (stale applications & un-notified interviews) */
export function computeFollowUpReminders(
  candidates: Candidate[],
  interviews: Array<{
    id: string;
    candidateId: string;
    candidateName: string;
    stage: string;
    status: string;
    scheduledAt: string;
    notificationSentAt?: string;
  }>
) {
  const now = Date.now();
  const reminders: Array<{
    id: string;
    type: 'candidate_review' | 'interview_notification';
    targetId: string;
    candidateId: string;
    title: string;
    detail: string;
    daysPending: number;
    priority: 'high' | 'medium';
  }> = [];

  for (const iv of interviews) {
    if (iv.status === 'scheduled' && !iv.notificationSentAt) {
      reminders.push({
        id: `rem_iv_${iv.id}`,
        type: 'interview_notification',
        targetId: iv.id,
        candidateId: iv.candidateId,
        title: `Send invite to ${iv.candidateName}`,
        detail: `${iv.stage} scheduled for ${new Date(iv.scheduledAt).toLocaleDateString()} has not been notified yet.`,
        daysPending: 0,
        priority: 'high',
      });
    }
  }

  for (const c of candidates) {
    if (c.status === 'new' || c.status === 'screening') {
      const days = Math.floor((now - new Date(c.updatedAt).getTime()) / 86_400_000);
      if (days >= 3) {
        reminders.push({
          id: `rem_cand_${c.id}`,
          type: 'candidate_review',
          targetId: c.id,
          candidateId: c.id,
          title: `Follow up with ${c.profile.name}`,
          detail: `In "${c.status}" stage for ${days} days (Match score: ${c.score.total.toFixed(1)}).`,
          daysPending: days,
          priority: c.score.total >= 80 ? 'high' : 'medium',
        });
      }
    }
  }

  return reminders.sort((a, b) => (a.priority === 'high' ? -1 : 1) - (b.priority === 'high' ? -1 : 1) || b.daysPending - a.daysPending);
}
