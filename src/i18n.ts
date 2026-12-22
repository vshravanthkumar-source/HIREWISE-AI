import type { LanguageCode } from './types';

export interface Translations {
  appName: string;
  fairnessBanner: string;
  nav: {
    dashboard: string;
    jobs: string;
    upload: string;
    candidates: string;
    compare: string;
    interviews: string;
    analytics: string;
    assistant: string;
    biasCheck: string;
    settings: string;
  };
  actions: {
    signOut: string;
    newJob: string;
    uploadResumes: string;
    askAssistant: string;
    exportCsv: string;
    save: string;
    cancel: string;
    shortlist: string;
    reject: string;
    confirm: string;
  };
  kpi: {
    openJobs: string;
    screened: string;
    shortlisted: string;
    avgScore: string;
  };
  headings: {
    dashboardTitle: string;
    jobsTitle: string;
    uploadTitle: string;
    rankingsTitle: string;
    compareTitle: string;
    interviewsTitle: string;
    analyticsTitle: string;
    assistantTitle: string;
    settingsTitle: string;
    biasTitle: string;
  };
}

const en: Translations = {
  appName: 'HireWise AI',
  fairnessBanner:
    'AI rankings are decision support. A human must review every decision.',
  nav: {
    dashboard: 'Dashboard',
    jobs: 'Jobs',
    upload: 'Upload',
    candidates: 'Candidates',
    compare: 'Compare',
    interviews: 'Interviews',
    analytics: 'Analytics & Reports',
    assistant: 'Assistant',
    biasCheck: 'Ethics & Eval',
    settings: 'Settings',
  },
  actions: {
    signOut: 'Sign Out',
    newJob: 'New Role',
    uploadResumes: 'Upload Resumes',
    askAssistant: 'Ask Assistant',
    exportCsv: 'Export CSV',
    save: 'Save Changes',
    cancel: 'Cancel',
    shortlist: 'Shortlist',
    reject: 'Reject',
    confirm: 'Confirm',
  },
  kpi: {
    openJobs: 'Open Roles',
    screened: 'Candidates Screened',
    shortlisted: 'Shortlisted / Interview',
    avgScore: 'Average Match Score',
  },
  headings: {
    dashboardTitle: 'Executive Hiring Overview',
    jobsTitle: 'Open Roles & Scoring Criteria',
    uploadTitle: 'Resume Intake Pipeline',
    rankingsTitle: 'Ranked Candidate Slate',
    compareTitle: 'Side-by-Side Comparison',
    interviewsTitle: 'Interview Schedule & Notifications',
    analyticsTitle: 'Analytics, Matching & Reports',
    assistantTitle: 'HireWise Assistant',
    settingsTitle: 'Workspace Settings',
    biasTitle: 'Ethics, Governance & Evaluation',
  },
};

const te: Translations = {
  appName: 'HireWise AI',
  fairnessBanner:
    'AI ర్యాంకింగ్‌లు నిర్ణయ మద్దతు మాత్రమే. ప్రతి నిర్ణయాన్ని మానవ సమీక్ష ద్వారా తీసుకోవాలి.',
  nav: {
    dashboard: 'డ్యాష్‌బోర్డ్',
    jobs: 'ఉద్యోగాలు',
    upload: 'అప్‌లోడ్',
    candidates: 'అభ్యర్థులు',
    compare: 'పోల్చండి',
    interviews: 'ఇంటర్వ్యూలు',
    analytics: 'విశ్లేషణ & నివేదికలు',
    assistant: 'సహాయకుడు',
    biasCheck: 'న్యాయబద్ధత',
    settings: 'సెట్టింగ్స్',
  },
  actions: {
    signOut: 'సైన్ అవుట్',
    newJob: 'కొత్త ఉద్యోగం',
    uploadResumes: 'రెజ్యూమ్‌లు అప్‌లోడ్',
    askAssistant: 'సహాయకుడిని అడగండి',
    exportCsv: 'CSV ఎగుమతి',
    save: 'మార్పులు సేవ్ చేయండి',
    cancel: 'రద్దు చేయండి',
    shortlist: 'షార్ట్‌లిస్ట్',
    reject: 'తిరస్కరించండి',
    confirm: 'నిర్ధారించండి',
  },
  kpi: {
    openJobs: 'ఓపెన్ ఉద్యోగాలు',
    screened: 'స్క్రీన్ చేసిన అభ్యర్థులు',
    shortlisted: 'షార్ట్‌లిస్ట్ / ఇంటర్వ్యూ',
    avgScore: 'సగటు మ్యాచ్ స్కోర్',
  },
  headings: {
    dashboardTitle: 'హైరింగ్ సమగ్ర అవలోకనం',
    jobsTitle: 'ఉద్యోగ పాత్రలు & స్కోరింగ్ నియమాలు',
    uploadTitle: 'రెజ్యూమ్ అప్‌లోడ్ పైప్‌లైన్',
    rankingsTitle: 'ర్యాంక్ చేయబడిన అభ్యర్థులు',
    compareTitle: 'పక్కపక్కనే పోలిక',
    interviewsTitle: 'ఇంటర్వ్యూ షెడ్యూల్ & నోటిఫికేషన్లు',
    analyticsTitle: 'విశ్లేషణ, మ్యాచింగ్ & నివేదికలు',
    assistantTitle: 'HireWise సహాయకుడు',
    settingsTitle: 'వర్క్‌స్పేస్ సెట్టింగ్స్',
    biasTitle: 'న్యాయబద్ధత & అనామక పంపిణీ',
  },
};

const hi: Translations = {
  appName: 'HireWise AI',
  fairnessBanner:
    'AI रैंकिंग केवल निर्णय सहायता है। प्रत्येक निर्णय की समीक्षा किसी व्यक्ति द्वारा आवश्यक है।',
  nav: {
    dashboard: 'डैशबोर्ड',
    jobs: 'पद',
    upload: 'अपलोड',
    candidates: 'उम्मीदवार',
    compare: 'तुलना',
    interviews: 'साक्षात्कार',
    analytics: 'विश्लेषण और रिपोर्ट',
    assistant: 'सहायक',
    biasCheck: 'निष्पक्षता',
    settings: 'सेटिंग्स',
  },
  actions: {
    signOut: 'साइन आउट',
    newJob: 'नया पद',
    uploadResumes: 'रिज्यूमे अपलोड करें',
    askAssistant: 'सहायक से पूछें',
    exportCsv: 'CSV निर्यात',
    save: 'परिवर्तन सहेजें',
    cancel: 'रद्द करें',
    shortlist: 'शॉर्टलिस्ट',
    reject: 'अस्वीकार',
    confirm: 'पुष्टि करें',
  },
  kpi: {
    openJobs: 'खुले पद',
    screened: 'जाँचे गए उम्मीदवार',
    shortlisted: 'शॉर्टलिस्ट / साक्षात्कार',
    avgScore: 'औसत मैच स्कोर',
  },
  headings: {
    dashboardTitle: 'कार्यकारी भर्ती सारांश',
    jobsTitle: 'खुले पद और स्कोरिंग मानदंड',
    uploadTitle: 'रिज्यूमे अपलोड पाइपलाइन',
    rankingsTitle: 'रैंक किए गए उम्मीदवार',
    compareTitle: 'साथ-साथ तुलना',
    interviewsTitle: 'साक्षात्कार अनुसूची और सूचनाएं',
    analyticsTitle: 'विश्लेषण, मैचिंग और रिपोर्ट',
    assistantTitle: 'HireWise सहायक',
    settingsTitle: 'कार्यक्षेत्र सेटिंग्स',
    biasTitle: 'निष्पक्षता और अनाम वितरण',
  },
};

export const I18N_MAP: Record<LanguageCode, Translations> = { en, te, hi };

export function useTranslations(lang: LanguageCode = 'en'): Translations {
  return I18N_MAP[lang] ?? en;
}
