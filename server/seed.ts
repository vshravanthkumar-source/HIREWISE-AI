import crypto from 'crypto';
import type {
  AuditLogEntry,
  Candidate,
  CandidateProfile,
  CandidateStatus,
  ChatMessage,
  ChatThread,
  InterviewSchedule,
  Job,
  OrgSettings,
  Organization,
  StatusEvent,
  User,
} from '../src/types';
import {
  DEFAULT_SYNONYMS,
  buildDeterministicInsights,
  redactPII,
  scoreCandidateAgainstJob,
} from './scoring';
import { enrichCandidateWithV2Fields } from './workflow';
import { enrichCandidateWithV3Fields } from './intelligence';

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export interface DatabaseSchema {
  organizations: Organization[];
  users: User[];
  jobs: Job[];
  candidates: Candidate[];
  interviews: InterviewSchedule[];
  settings: OrgSettings[];
  chatThreads: ChatThread[];
  chatMessages: ChatMessage[];
  auditLogs: AuditLogEntry[];
  apiTokens: Array<{
    id: string;
    organizationId: string;
    userId: string;
    name: string;
    tokenPrefix: string;
    tokenHash: string;
    createdAt: string;
    revokedAt?: string;
  }>;
  invites: Array<{
    id: string;
    organizationId: string;
    email: string;
    role: 'Admin' | 'Recruiter' | 'Viewer';
    invitedBy: string;
    createdAt: string;
    status: 'pending' | 'accepted';
  }>;
  refreshTokens: Array<{
    token: string;
    userId: string;
    expiresAt: string;
  }>;
}

function buildResumeText(profile: CandidateProfile): string {
  const expText = profile.experience
    .map(
      (e) =>
        `${e.title} at ${e.company} (${e.startDate} – ${e.endDate})\n${e.highlights.map((h) => `- ${h}`).join('\n')}`
    )
    .join('\n\n');
  const eduText = profile.education
    .map((e) => `${e.degree} in ${e.field}, ${e.institution} (${e.year})`)
    .join('\n');
  return `${profile.name}\n${profile.email} | ${profile.phone} | ${profile.location}\n\nSUMMARY\n${profile.summary}\n\nSKILLS\n${profile.skills.join(', ')}\n\nEXPERIENCE (${profile.totalYears} years)\n${expText}\n\nEDUCATION\n${eduText}`;
}

export function createSeedDatabase(): DatabaseSchema {
  const now = new Date();
  const daysAgo = (d: number) =>
    new Date(now.getTime() - d * 24 * 60 * 60 * 1000).toISOString();

  const orgId = 'org_meridian';
  const org: Organization = {
    id: orgId,
    name: 'Meridian Systems',
    logoText: 'MS',
    createdAt: daysAgo(90),
  };

  const adminUser: User = {
    id: 'usr_admin',
    organizationId: orgId,
    name: 'Eleanor Vance',
    email: 'eleanor@meridiansystems.io',
    role: 'Admin',
    avatarUrl: '/src/assets/images/hirewise_recruiter_avatar_1797679045192.jpg',
    passwordHash: hashPassword('HireWise2026!'),
    createdAt: daysAgo(90),
  };

  const recruiterUser: User = {
    id: 'usr_recruiter',
    organizationId: orgId,
    name: 'Rohan Kulkarni',
    email: 'rohan@meridiansystems.io',
    role: 'Recruiter',
    avatarUrl: '',
    passwordHash: hashPassword('Recruiter2026!'),
    createdAt: daysAgo(45),
  };

  const viewerUser: User = {
    id: 'usr_viewer',
    organizationId: orgId,
    name: 'Claire Bennett',
    email: 'claire@meridiansystems.io',
    role: 'Viewer',
    avatarUrl: '',
    passwordHash: hashPassword('Viewer2026!'),
    createdAt: daysAgo(20),
  };

  const settings: OrgSettings = {
    organizationId: orgId,
    appearance: {
      theme: 'light',
      density: 'comfortable',
      language: 'en',
    },
    scoring: {
      defaultWeights: { skills: 50, experience: 35, education: 15 },
      autoShortlistThreshold: 82,
      synonyms: DEFAULT_SYNONYMS,
    },
    ai: {
      model: 'gemini-helium',
      responseStyle: 'concise',
      piiRedaction: true,
      mockMode: !process.env.GEMINI_API_KEY,
      tokensUsed: 14820,
      requestsCount: 19,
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

  const job1: Job = {
    id: 'job_staff_platform',
    organizationId: orgId,
    title: 'Staff Platform Engineer',
    department: 'Infrastructure',
    location: 'Bengaluru / Hybrid',
    description:
      'Lead our multi-region Kubernetes platform, observability stack, and CI/CD reliability engineering. Partner with product teams to improve deployment safety, PostgreSQL scaling, and cloud cost efficiency using Go, TypeScript, and Terraform.',
    requiredSkills: [
      'Kubernetes',
      'Terraform',
      'PostgreSQL',
      'Go',
      'AWS',
      'CI/CD',
    ],
    niceToHaveSkills: ['TypeScript', 'Prometheus', 'OpenTelemetry'],
    minYears: 7,
    educationLevel: "Bachelor's",
    weights: { skills: 50, experience: 35, education: 15 },
    status: 'open',
    createdAt: daysAgo(28),
    updatedAt: daysAgo(2),
  };

  const job2: Job = {
    id: 'job_senior_product_eng',
    organizationId: orgId,
    title: 'Senior Product Engineer',
    department: 'Core Product',
    location: 'London / Remote',
    description:
      'Build high-craft enterprise workflow interfaces and real-time APIs. Collaborate closely with design to deliver accessible React and TypeScript applications backed by Node.js, PostgreSQL, and GraphQL.',
    requiredSkills: [
      'React',
      'TypeScript',
      'Node.js',
      'PostgreSQL',
      'GraphQL',
      'Testing',
    ],
    niceToHaveSkills: ['Tailwind CSS', 'Redis', 'Docker'],
    minYears: 5,
    educationLevel: "Bachelor's",
    weights: { skills: 55, experience: 30, education: 15 },
    status: 'open',
    createdAt: daysAgo(18),
    updatedAt: daysAgo(1),
  };

  interface SeedCandidateSpec {
    id: string;
    job: Job;
    status: CandidateStatus;
    bucket: string;
    profile: CandidateProfile;
    daysBack: number;
    note?: string;
  }

  const specs: SeedCandidateSpec[] = [
    // Job 1: Staff Platform Engineer (8 candidates)
    {
      id: 'cand_01',
      job: job1,
      status: 'shortlisted',
      bucket: 'Cohort A',
      daysBack: 14,
      note: 'Strong multi-region EKS migration track record; schedule panel with VP Infra.',
      profile: {
        name: 'Ananya Deshmukh',
        email: 'ananya.deshmukh@example.org',
        phone: '+91 98450 22190',
        location: 'Bengaluru, India',
        links: ['github.com/ananyad-infra'],
        skills: [
          'Kubernetes',
          'Terraform',
          'PostgreSQL',
          'Go',
          'AWS',
          'CI/CD',
          'Prometheus',
          'OpenTelemetry',
          'Docker',
        ],
        totalYears: 9.5,
        summary:
          'Staff infrastructure engineer specializing in resilient multi-region Kubernetes fleets, Terraform automation, and PostgreSQL high availability.',
        experience: [
          {
            company: 'NovaPay Cloud',
            title: 'Staff Platform Engineer',
            startDate: '2022-03',
            endDate: 'Present',
            highlights: [
              'Led zero-downtime migration of 140 microservices to multi-region AWS EKS clusters.',
              'Reduced deployment rollback time by 68% with GitOps CI/CD and OpenTelemetry SLO gates.',
            ],
          },
          {
            company: 'Kaveri Data Systems',
            title: 'Senior Site Reliability Engineer',
            startDate: '2018-06',
            endDate: '2022-02',
            highlights: [
              'Scaled PostgreSQL read replicas serving 120k QPS with automated failover via Terraform.',
              'Authored Go operators automating tenant cluster provisioning and cost quotas.',
            ],
          },
          {
            company: 'Helios Retail Tech',
            title: 'Platform Engineer',
            startDate: '2016-07',
            endDate: '2018-05',
            highlights: [
              'Built centralized Prometheus monitoring and alerting playbooks across 3 AWS regions.',
            ],
          },
        ],
        education: [
          {
            institution: 'Indian Institute of Technology Madras',
            degree: "Master's",
            field: 'Computer Science',
            year: '2016',
          },
        ],
      },
    },
    {
      id: 'cand_02',
      job: job1,
      status: 'interview',
      bucket: 'Cohort A',
      daysBack: 12,
      profile: {
        name: 'Marcus Lindqvist',
        email: 'marcus.lindqvist@example.org',
        phone: '+46 70 412 8831',
        location: 'Stockholm, Sweden',
        links: ['linkedin.com/in/marcus-lindqvist-dev'],
        skills: [
          'Kubernetes',
          'Terraform',
          'AWS',
          'Go',
          'CI/CD',
          'PostgreSQL',
          'Prometheus',
          'Linux',
        ],
        totalYears: 8.2,
        summary:
          'Cloud infrastructure architect focused on developer platforms, immutable Terraform modules, and low-latency Go control planes.',
        experience: [
          {
            company: 'Nordic Ledger AB',
            title: 'Principal SRE',
            startDate: '2021-04',
            endDate: 'Present',
            highlights: [
              'Designed internal developer platform used by 220 engineers with built-in CI/CD compliance.',
              'Cut AWS compute spend by 31% through Karpenter autoscaling on Kubernetes.',
            ],
          },
          {
            company: 'Fjord Analytics',
            title: 'Senior DevOps Engineer',
            startDate: '2017-09',
            endDate: '2021-03',
            highlights: [
              'Automated PostgreSQL backups and disaster recovery drills across EU AWS regions.',
            ],
          },
        ],
        education: [
          {
            institution: 'KTH Royal Institute of Technology',
            degree: "Bachelor's",
            field: 'Software Engineering',
            year: '2017',
          },
        ],
      },
    },
    {
      id: 'cand_03',
      job: job1,
      status: 'screening',
      bucket: 'Cohort B',
      daysBack: 10,
      profile: {
        name: 'Priya Nair',
        email: 'priya.nair@example.org',
        phone: '+91 99001 44512',
        location: 'Hyderabad, India',
        links: ['github.com/priyanair-cloud'],
        skills: [
          'Terraform',
          'AWS',
          'PostgreSQL',
          'CI/CD',
          'Python',
          'TypeScript',
          'Docker',
        ],
        totalYears: 7.4,
        summary:
          'Senior cloud engineer with strong Terraform and PostgreSQL operations background; transitioning from ECS to full Kubernetes orchestration.',
        experience: [
          {
            company: 'Deccan Fintech',
            title: 'Senior Infrastructure Engineer',
            startDate: '2021-09',
            endDate: 'Present',
            highlights: [
              'Standardized Terraform modules across 18 AWS accounts with policy-as-code checks.',
              'Improved CI/CD pipeline throughput by 52% using ephemeral build runners.',
            ],
          },
          {
            company: 'Veridian Software',
            title: 'Backend & Infra Engineer',
            startDate: '2018-04',
            endDate: '2020-11',
            highlights: [
              'Maintained production PostgreSQL clusters and wrote TypeScript internal tooling.',
            ],
          },
        ],
        education: [
          {
            institution: 'NIT Warangal',
            degree: "Bachelor's",
            field: 'Computer Science & Engineering',
            year: '2018',
          },
        ],
      },
    },
    {
      id: 'cand_04',
      job: job1,
      status: 'shortlisted',
      bucket: 'Cohort A',
      daysBack: 9,
      profile: {
        name: 'David Okafor',
        email: 'david.okafor@example.org',
        phone: '+44 7700 900421',
        location: 'Manchester, UK',
        links: ['github.com/dokafor-sys'],
        skills: [
          'Kubernetes',
          'Go',
          'PostgreSQL',
          'AWS',
          'Terraform',
          'CI/CD',
          'OpenTelemetry',
          'TypeScript',
        ],
        totalYears: 10.1,
        summary:
          'Staff platform and reliability engineer passionate about telemetry standards, Go tooling, and pragmatic Kubernetes governance.',
        experience: [
          {
            company: 'Thames Clearing House',
            title: 'Staff Platform Engineer',
            startDate: '2020-02',
            endDate: 'Present',
            highlights: [
              'Rolled out OpenTelemetry distributed tracing across 95 Go and TypeScript services.',
              'Led incident response automation reducing MTTR from 48 to 14 minutes.',
            ],
          },
          {
            company: 'Clyde Cloud Labs',
            title: 'Senior Systems Engineer',
            startDate: '2016-01',
            endDate: '2020-01',
            highlights: [
              'Rebuilt multi-tenant PostgreSQL migration pipeline with Terraform and AWS RDS.',
            ],
          },
        ],
        education: [
          {
            institution: 'University of Manchester',
            degree: "Master's",
            field: 'Distributed Systems',
            year: '2015',
          },
        ],
      },
    },
    {
      id: 'cand_05',
      job: job1,
      status: 'new',
      bucket: 'Cohort B',
      daysBack: 7,
      profile: {
        name: 'Kenji Takahashi',
        email: 'kenji.t@example.org',
        phone: '+81 90 3112 7780',
        location: 'Tokyo, Japan',
        links: ['github.com/ktakahashi'],
        skills: ['Kubernetes', 'Go', 'Prometheus', 'Docker', 'AWS', 'CI/CD'],
        totalYears: 6.5,
        summary:
          'Site reliability engineer focused on container networking, Go microservices, and observability at scale.',
        experience: [
          {
            company: 'Harbor Commerce',
            title: 'Senior SRE',
            startDate: '2021-07',
            endDate: 'Present',
            highlights: [
              'Maintained 99.98% uptime across 6 Kubernetes clusters running payment workloads.',
            ],
          },
          {
            company: 'Kanto Cloud',
            title: 'Systems Engineer',
            startDate: '2019-04',
            endDate: '2021-06',
            highlights: [
              'Implemented CI/CD canary rollouts and Prometheus alert tuning.',
            ],
          },
        ],
        education: [
          {
            institution: 'Waseda University',
            degree: "Bachelor's",
            field: 'Computer Science',
            year: '2019',
          },
        ],
      },
    },
    {
      id: 'cand_06',
      job: job1,
      status: 'screening',
      bucket: 'Cohort C',
      daysBack: 6,
      profile: {
        name: 'Sofia Morales',
        email: 'sofia.morales@example.org',
        phone: '+34 612 889 341',
        location: 'Madrid, Spain',
        links: [],
        skills: [
          'AWS',
          'Terraform',
          'CI/CD',
          'Python',
          'Docker',
          'PostgreSQL',
        ],
        totalYears: 5.5,
        summary:
          'Cloud automation engineer experienced with AWS landing zones, Python tooling, and Terraform state management.',
        experience: [
          {
            company: 'Iberia Mobility',
            title: 'Cloud Platform Engineer',
            startDate: '2021-01',
            endDate: 'Present',
            highlights: [
              'Automated VPC peering and security baselines via Terraform pipelines.',
            ],
          },
          {
            company: 'Solstice Telecom',
            title: 'DevOps Engineer',
            startDate: '2019-06',
            endDate: '2020-12',
            highlights: [
              'Managed CI/CD pipelines and PostgreSQL staging environments.',
            ],
          },
        ],
        education: [
          {
            institution: 'Universidad Politecnica de Madrid',
            degree: "Bachelor's",
            field: 'Telecommunications',
            year: '2019',
          },
        ],
      },
    },
    {
      id: 'cand_07',
      job: job1,
      status: 'rejected',
      bucket: 'Cohort C',
      daysBack: 5,
      profile: {
        name: 'Arjun Mehta',
        email: 'arjun.mehta@example.org',
        phone: '+91 98201 77412',
        location: 'Pune, India',
        links: [],
        skills: ['Docker', 'Linux', 'Python', 'CI/CD', 'MySQL'],
        totalYears: 3.4,
        summary:
          'Junior DevOps engineer building foundational automation skills with Docker, Linux administration, and Jenkins pipelines.',
        experience: [
          {
            company: 'Sahyadri IT',
            title: 'DevOps Engineer',
            startDate: '2022-05',
            endDate: 'Present',
            highlights: [
              'Migrated legacy VMs to Docker Compose workflows for QA teams.',
            ],
          },
        ],
        education: [
          {
            institution: 'Savitribai Phule Pune University',
            degree: "Bachelor's",
            field: 'Information Technology',
            year: '2022',
          },
        ],
      },
    },
    {
      id: 'cand_08',
      job: job1,
      status: 'new',
      bucket: 'Cohort B',
      daysBack: 3,
      profile: {
        name: 'Vikramaditya Rao',
        email: 'vikram.rao@example.org',
        phone: '+91 97012 33981',
        location: 'Hyderabad, India',
        links: ['github.com/vikramrao-go'],
        skills: [
          'Kubernetes',
          'Go',
          'Terraform',
          'PostgreSQL',
          'Google Cloud',
          'Prometheus',
          'CI/CD',
        ],
        totalYears: 8.8,
        summary:
          'Staff backend/infra engineer with deep GKE Kubernetes, Go, and PostgreSQL experience seeking multi-cloud AWS leadership scope.',
        experience: [
          {
            company: 'Charminar Cloud',
            title: 'Lead Infrastructure Engineer',
            startDate: '2020-08',
            endDate: 'Present',
            highlights: [
              'Operated high-availability Kubernetes clusters on Google Cloud serving financial APIs.',
              'Built Go database migration controller for sharded PostgreSQL.',
            ],
          },
          {
            company: 'Orion Logistics',
            title: 'Senior Software Engineer',
            startDate: '2016-10',
            endDate: '2020-07',
            highlights: [
              'Owned Terraform infrastructure and CI/CD pipelines across 40 microservices.',
            ],
          },
        ],
        education: [
          {
            institution: 'IIIT Hyderabad',
            degree: "Master's",
            field: 'Computer Science',
            year: '2016',
          },
        ],
      },
    },

    // Job 2: Senior Product Engineer (7 candidates)
    {
      id: 'cand_09',
      job: job2,
      status: 'shortlisted',
      bucket: 'Cohort A',
      daysBack: 11,
      note: 'Exemplary accessible UI architecture and GraphQL schema leadership.',
      profile: {
        name: 'Hannah Al-Mansoor',
        email: 'hannah.almansoor@example.org',
        phone: '+44 7911 220841',
        location: 'London, UK',
        links: ['github.com/hannah-ui'],
        skills: [
          'React',
          'TypeScript',
          'Node.js',
          'PostgreSQL',
          'GraphQL',
          'Testing',
          'Tailwind CSS',
          'Redis',
        ],
        totalYears: 7.2,
        summary:
          'Senior product engineer bridging refined design systems in React/TypeScript with resilient Node.js and GraphQL APIs.',
        experience: [
          {
            company: 'Caledonia Ledger',
            title: 'Senior Product Engineer',
            startDate: '2021-05',
            endDate: 'Present',
            highlights: [
              'Architected accessible React + TypeScript workflow studio scoring 98 on Lighthouse.',
              'Led GraphQL federation rollout backed by Node.js, Redis caching, and PostgreSQL.',
            ],
          },
          {
            company: 'Brighton Digital',
            title: 'Full-Stack Engineer',
            startDate: '2018-08',
            endDate: '2021-04',
            highlights: [
              'Built automated Playwright and Vitest testing suites cutting regressions by 60%.',
            ],
          },
        ],
        education: [
          {
            institution: 'Imperial College London',
            degree: "Master's",
            field: 'Computing',
            year: '2018',
          },
        ],
      },
    },
    {
      id: 'cand_10',
      job: job2,
      status: 'interview',
      bucket: 'Cohort A',
      daysBack: 10,
      profile: {
        name: 'Lucas Ferreira',
        email: 'lucas.ferreira@example.org',
        phone: '+351 912 440 112',
        location: 'Lisbon, Portugal',
        links: ['github.com/lferreira-ts'],
        skills: [
          'React',
          'TypeScript',
          'Node.js',
          'PostgreSQL',
          'Testing',
          'Tailwind CSS',
          'Docker',
        ],
        totalYears: 6.1,
        summary:
          'Full-stack product engineer passionate about fast React interfaces, strict TypeScript ergonomics, and collaborative product iteration.',
        experience: [
          {
            company: 'Tagus Pay',
            title: 'Senior Frontend & API Engineer',
            startDate: '2021-02',
            endDate: 'Present',
            highlights: [
              'Delivered real-time settlement dashboards with React, Tailwind CSS, and Node.js SSE.',
              'Maintained PostgreSQL query optimizations lowering p95 latency from 420ms to 110ms.',
            ],
          },
          {
            company: 'Atlantic Labs',
            title: 'Software Engineer',
            startDate: '2019-03',
            endDate: '2021-01',
            highlights: [
              'Shipped design-system component library with 92% unit testing coverage.',
            ],
          },
        ],
        education: [
          {
            institution: 'University of Lisbon',
            degree: "Bachelor's",
            field: 'Computer Engineering',
            year: '2019',
          },
        ],
      },
    },
    {
      id: 'cand_11',
      job: job2,
      status: 'shortlisted',
      bucket: 'Cohort B',
      daysBack: 8,
      profile: {
        name: 'Meera Krishnan',
        email: 'meera.krishnan@example.org',
        phone: '+44 7450 882109',
        location: 'Bristol, UK',
        links: ['linkedin.com/in/meerakrishnan-eng'],
        skills: [
          'React',
          'TypeScript',
          'Node.js',
          'GraphQL',
          'PostgreSQL',
          'Redis',
          'Testing',
        ],
        totalYears: 5.8,
        summary:
          'Product-minded full-stack engineer focused on data-dense SaaS applications, GraphQL schemas, and reliable automated tests.',
        experience: [
          {
            company: 'Severn Analytics',
            title: 'Senior Product Engineer',
            startDate: '2022-01',
            endDate: 'Present',
            highlights: [
              'Owned collaborative analytics workspace in React, TypeScript, and GraphQL.',
            ],
          },
          {
            company: 'Avon HealthTech',
            title: 'Full-Stack Developer',
            startDate: '2019-09',
            endDate: '2021-03',
            highlights: [
              'Built Node.js scheduling APIs backed by PostgreSQL and Redis.',
            ],
          },
        ],
        education: [
          {
            institution: 'University of Bristol',
            degree: "Bachelor's",
            field: 'Computer Science',
            year: '2019',
          },
        ],
      },
    },
    {
      id: 'cand_12',
      job: job2,
      status: 'screening',
      bucket: 'Cohort B',
      daysBack: 6,
      profile: {
        name: 'Ethan Brooks',
        email: 'ethan.brooks@example.org',
        phone: '+44 7781 390211',
        location: 'Edinburgh, UK',
        links: [],
        skills: ['React', 'JavaScript', 'Node.js', 'Tailwind CSS', 'Docker'],
        totalYears: 4.5,
        summary:
          'Frontend-leaning engineer building responsive React experiences with Node.js backends and expanding TypeScript adoption.',
        experience: [
          {
            company: 'Forth Commerce',
            title: 'Product Engineer',
            startDate: '2021-06',
            endDate: 'Present',
            highlights: [
              'Rebuilt checkout flow in React and Tailwind CSS lifting conversion by 11%.',
            ],
          },
        ],
        education: [
          {
            institution: 'University of Edinburgh',
            degree: "Bachelor's",
            field: 'Informatics',
            year: '2021',
          },
        ],
      },
    },
    {
      id: 'cand_13',
      job: job2,
      status: 'new',
      bucket: 'Cohort A',
      daysBack: 4,
      profile: {
        name: 'Nadia Kowalski',
        email: 'nadia.kowalski@example.org',
        phone: '+48 501 992 410',
        location: 'Warsaw, Poland',
        links: ['github.com/nadiakowalski'],
        skills: [
          'TypeScript',
          'React',
          'Node.js',
          'PostgreSQL',
          'GraphQL',
          'Testing',
          'Docker',
        ],
        totalYears: 6.9,
        summary:
          'Senior TypeScript engineer delivering high-reliability fintech consoles with end-to-end GraphQL type safety.',
        experience: [
          {
            company: 'Vistula Treasury',
            title: 'Senior Full-Stack Engineer',
            startDate: '2020-04',
            endDate: 'Present',
            highlights: [
              'Eliminated runtime API mismatches using strict GraphQL codegen across React and Node.js.',
            ],
          },
        ],
        education: [
          {
            institution: 'Warsaw University of Technology',
            degree: "Master's",
            field: 'Software Engineering',
            year: '2018',
          },
        ],
      },
    },
    {
      id: 'cand_14',
      job: job2,
      status: 'screening',
      bucket: 'Cohort C',
      daysBack: 3,
      profile: {
        name: 'Samuel Boateng',
        email: 'samuel.boateng@example.org',
        phone: '+44 7922 541008',
        location: 'Leeds, UK',
        links: [],
        skills: ['React', 'TypeScript', 'PostgreSQL', 'Node.js'],
        totalYears: 4.1,
        summary:
          'Full-stack developer building internal operations dashboards and REST APIs using React, TypeScript, and PostgreSQL.',
        experience: [
          {
            company: 'Pennine Logistics',
            title: 'Software Engineer',
            startDate: '2022-01',
            endDate: 'Present',
            highlights: [
              'Shipped shipment tracking UI in React/TypeScript integrated with Node.js APIs.',
            ],
          },
        ],
        education: [
          {
            institution: 'University of Leeds',
            degree: "Bachelor's",
            field: 'Computer Science',
            year: '2021',
          },
        ],
      },
    },
    {
      id: 'cand_15',
      job: job2,
      status: 'rejected',
      bucket: 'Cohort C',
      daysBack: 2,
      profile: {
        name: 'Olivia Grant',
        email: 'olivia.grant@example.org',
        phone: '+44 7711 664920',
        location: 'Glasgow, UK',
        links: [],
        skills: ['HTML', 'CSS', 'JavaScript', 'WordPress'],
        totalYears: 2.8,
        summary:
          'Web designer and front-end developer specializing in marketing sites and CMS themes.',
        experience: [
          {
            company: 'Clyde Creative Studio',
            title: 'Front-End Developer',
            startDate: '2023-03',
            endDate: 'Present',
            highlights: [
              'Delivered responsive marketing websites for regional hospitality clients.',
            ],
          },
        ],
        education: [
          {
            institution: 'Glasgow Caledonian University',
            degree: 'Associate',
            field: 'Web Development',
            year: '2023',
          },
        ],
      },
    },
  ];

  const candidates: Candidate[] = specs.map((spec) => {
    const rawText = buildResumeText(spec.profile);
    const redactedText = redactPII(rawText, spec.profile.name);
    const fileHash = crypto.createHash('sha256').update(rawText).digest('hex');
    const score = scoreCandidateAgainstJob({
      organizationId: orgId,
      job: spec.job,
      candidateId: spec.id,
      profile: spec.profile,
      synonyms: DEFAULT_SYNONYMS,
    });
    const baseInsights = buildDeterministicInsights(
      spec.job,
      spec.profile,
      score,
      'mock-deterministic-v1'
    );
    const v2Fields = enrichCandidateWithV2Fields(
      spec.job,
      rawText,
      spec.profile,
      score.total,
      score.matchedSkills,
      'mock-deterministic-v1',
      baseInsights.summary,
      baseInsights.strengths,
      baseInsights.gaps,
      true
    );
    const insights = { ...baseInsights, ...v2Fields };
    const createdAt = daysAgo(spec.daysBack);
    const statusEvents: StatusEvent[] = [
      {
        id: `evt_${spec.id}_1`,
        fromStatus: null,
        toStatus: 'new' as CandidateStatus,
        actorId: adminUser.id,
        actorName: adminUser.name,
        reason: 'Resume parsed and scored automatically',
        createdAt,
      },
    ];
    if (spec.status !== 'new') {
      statusEvents.push({
        id: `evt_${spec.id}_2`,
        fromStatus: 'new' as CandidateStatus,
        toStatus: spec.status,
        actorId: adminUser.id,
        actorName: adminUser.name,
        reason:
          spec.status === 'shortlisted'
            ? 'Strong alignment with required competencies'
            : spec.status === 'interview'
              ? 'Advanced to technical panel interview'
              : spec.status === 'rejected'
                ? 'Outside current seniority/stack requirements'
                : 'Moved to recruiter review queue',
        createdAt: daysAgo(Math.max(1, spec.daysBack - 2)),
      });
    }

    const baseCand: Candidate = {
      id: spec.id,
      organizationId: orgId,
      jobId: spec.job.id,
      status: spec.status,
      profile: spec.profile,
      anonymizedBucket: spec.bucket,
      resume: {
        id: `res_${spec.id}`,
        fileName: `${spec.profile.name.toLowerCase().replace(/\s+/g, '_')}_resume.pdf`,
        fileType: 'pdf',
        fileSize: 182400 + spec.profile.summary.length * 140,
        fileHash,
        rawText,
        redactedText,
        parseStatus: 'scored',
        uploadedAt: createdAt,
      },
      score,
      insights,
      notes: spec.note
        ? [
            {
              id: `note_${spec.id}_1`,
              authorId: adminUser.id,
              authorName: adminUser.name,
              content: spec.note,
              createdAt: daysAgo(Math.max(1, spec.daysBack - 3)),
            },
          ]
        : [],
      statusEvents,
      createdAt,
      updatedAt: daysAgo(Math.max(1, spec.daysBack - 2)),
    };
    return enrichCandidateWithV3Fields(baseCand, spec.job);
  });

  const hoursFromNow = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();
  const findCand = (id: string) => candidates.find((c) => c.id === id);
  const interviews: InterviewSchedule[] = [
    findCand('cand_01')
      ? {
          id: 'int_demo_1',
          organizationId: orgId,
          candidateId: 'cand_01',
          candidateName: findCand('cand_01')!.profile.name,
          candidateEmail: findCand('cand_01')!.profile.email,
          jobId: job1.id,
          jobTitle: job1.title,
          stage: 'System Design',
          scheduledAt: hoursFromNow(28),
          durationMins: 60,
          interviewer: adminUser.name,
          meetingLink: 'https://meet.meridiansystems.io/platform-sys-01',
          notes: 'Focus on multi-region Kubernetes failover and Terraform drift remediation.',
          status: 'scheduled',
          notificationSentAt: daysAgo(1),
          createdAt: daysAgo(2),
        }
      : null,
    findCand('cand_02')
      ? {
          id: 'int_demo_2',
          organizationId: orgId,
          candidateId: 'cand_02',
          candidateName: findCand('cand_02')!.profile.name,
          candidateEmail: findCand('cand_02')!.profile.email,
          jobId: job1.id,
          jobTitle: job1.title,
          stage: 'Technical',
          scheduledAt: hoursFromNow(52),
          durationMins: 45,
          interviewer: recruiterUser.name,
          meetingLink: 'https://meet.meridiansystems.io/platform-tech-02',
          notes: 'Walk through OpenTelemetry tracing pipeline and PostgreSQL tuning.',
          status: 'scheduled',
          createdAt: daysAgo(1),
        }
      : null,
    findCand('cand_09')
      ? {
          id: 'int_demo_3',
          organizationId: orgId,
          candidateId: 'cand_09',
          candidateName: findCand('cand_09')!.profile.name,
          candidateEmail: findCand('cand_09')!.profile.email,
          jobId: job2.id,
          jobTitle: job2.title,
          stage: 'Hiring Manager',
          scheduledAt: hoursFromNow(76),
          durationMins: 45,
          interviewer: adminUser.name,
          meetingLink: 'https://meet.meridiansystems.io/product-hm-09',
          notes: 'Explore GraphQL schema design and frontend performance ownership.',
          status: 'scheduled',
          notificationSentAt: daysAgo(1),
          createdAt: daysAgo(2),
        }
      : null,
  ].filter(Boolean) as InterviewSchedule[];

  const initialThread: ChatThread = {
    id: 'thr_demo_1',
    organizationId: orgId,
    userId: adminUser.id,
    title: 'Staff Platform shortlist review',
    scopeType: 'job',
    scopeJobId: job1.id,
    createdAt: daysAgo(2),
    updatedAt: daysAgo(2),
  };

  const initialMessages: ChatMessage[] = [
    {
      id: 'msg_demo_1',
      threadId: initialThread.id,
      role: 'user',
      content: 'Who are the top 3 candidates for Staff Platform Engineer?',
      createdAt: daysAgo(2),
    },
    {
      id: 'msg_demo_2',
      threadId: initialThread.id,
      role: 'assistant',
      toolCalls: [
        {
          name: 'search_candidates',
          label: 'Searched 8 candidates',
          summary: 'Sorted Staff Platform Engineer pipeline by total score',
        },
      ],
      content:
        'Based strictly on the scored resumes for **Staff Platform Engineer**:\n\n1. **Ananya Deshmukh** — **93+ range** (Skills, 9.5 yrs, Master\'s). Covers all 6 required skills (`Kubernetes`, `Terraform`, `PostgreSQL`, `Go`, `AWS`, `CI/CD`) plus `Prometheus` and `OpenTelemetry`.\n2. **David Okafor** — **90+ range** (10.1 yrs, Master\'s). Full required skill coverage with strong OpenTelemetry and incident automation outcomes.\n3. **Marcus Lindqvist** — **85+ range** (8.2 yrs, Bachelor\'s). Strong EKS/Karpenter and Terraform governance; probe OpenTelemetry depth in interview.\n\n*Reminder: AI rankings are decision support. A human must review every hiring decision.*',
      createdAt: daysAgo(2),
    },
  ];

  const auditLogs: AuditLogEntry[] = [
    {
      id: 'aud_1',
      organizationId: orgId,
      actorId: adminUser.id,
      actorName: adminUser.name,
      action: 'job.created',
      resourceType: 'job',
      resourceId: job1.id,
      details: 'Created role "Staff Platform Engineer" with weights 50/35/15',
      createdAt: daysAgo(28),
    },
    {
      id: 'aud_2',
      organizationId: orgId,
      actorId: adminUser.id,
      actorName: adminUser.name,
      action: 'candidates.seeded',
      resourceType: 'batch',
      resourceId: 'seed_init',
      details: 'Parsed and scored 15 candidate profiles with PII redaction enabled',
      modelVersion: 'deterministic-v1.0',
      createdAt: daysAgo(14),
    },
    {
      id: 'aud_3',
      organizationId: orgId,
      actorId: adminUser.id,
      actorName: adminUser.name,
      action: 'candidate.status_changed',
      resourceType: 'candidate',
      resourceId: 'cand_01',
      details: 'Changed Ananya Deshmukh from new → shortlisted',
      createdAt: daysAgo(12),
    },
    {
      id: 'aud_4',
      organizationId: orgId,
      actorId: adminUser.id,
      actorName: adminUser.name,
      action: 'assistant.query',
      resourceType: 'chat_thread',
      resourceId: initialThread.id,
      details: 'Invoked search_candidates on Staff Platform Engineer',
      modelVersion: 'mock-deterministic-v1',
      createdAt: daysAgo(2),
    },
  ];

  return {
    organizations: [org],
    users: [adminUser, recruiterUser, viewerUser],
    jobs: [job1, job2],
    candidates,
    interviews,
    settings: [settings],
    chatThreads: [initialThread],
    chatMessages: initialMessages,
    auditLogs,
    apiTokens: [],
    invites: [
      {
        id: 'inv_1',
        organizationId: orgId,
        email: 'talent-partner@meridiansystems.io',
        role: 'Recruiter',
        invitedBy: adminUser.name,
        createdAt: daysAgo(5),
        status: 'pending',
      },
    ],
    refreshTokens: [],
  };
}
