import { useEffect, useState } from 'react';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from 'recharts';
import { ShieldCheck, Play, Download, CheckCircle2, ExternalLink } from 'lucide-react';
import { apiFetch } from '../lib/api';
import type { EvaluationReport } from '../types';
import type { Translations } from '../i18n';
import { ErrorState, LoadingSkeleton, useToast } from './ui';

interface BucketRow {
  bucket: string;
  count: number;
  avgScore: number;
  minScore: number;
  maxScore: number;
}

const WORKFLOW_NODES = [
  '1. ingest — File storage & SHA-256 deduplication',
  '2. extract_text — PDF/DOCX/TXT text extraction & layout cleanup',
  '3. redact_pii — Masks email, phone, URLs, and addresses before LLM calls',
  '4. extract_profile — Structured profile parsing with retry/repair & fallback',
  '5. parse_job — Normalizes job requirements and synonym dictionary',
  '6. match — Deterministic exact/synonym matching + vector cosine similarity',
  '7. score — Weighted formula (never LLM-generated) locked to job snapshot',
  '8. explain — Grounded summary, gaps, evidence quotes, and 5 interview questions',
  '9. ethics_check — Scans prose for protected-attribute references',
  '10. persist_and_notify — Records audit log with model/prompt versions',
];

const HF_MODELS = [
  { name: 'Sentence Transformers (all-MiniLM-L6-v2)', task: 'Resume & JD Matching / Skill Gap', url: 'https://huggingface.co/sentence-transformers/all-MiniLM-L6-v2', status: 'Simulated via cosine similarity' },
  { name: 'MPNet (all-mpnet-base-v2)', task: 'Advanced Semantic Matching', url: 'https://huggingface.co/sentence-transformers/all-mpnet-base-v2', status: 'Optional external reference' },
  { name: 'BERT NER (dslim/bert-base-NER)', task: 'Name, Org & Skill Extraction', url: 'https://huggingface.co/dslim/bert-base-NER', status: 'Handled by Gemini / parser' },
  { name: 'BART MNLI (facebook/bart-large-mnli)', task: 'Zero-Shot Skill Classification', url: 'https://huggingface.co/facebook/bart-large-mnli', status: 'Active deterministic grouping' },
  { name: 'Cross-Encoder (ms-marco-MiniLM-L-6-v2)', task: 'Candidate Relevance Reranking', url: 'https://huggingface.co/cross-encoder/ms-marco-MiniLM-L-6-v2', status: 'Active second-stage reranker' },
  { name: 'DistilBART (sshleifer/distilbart-cnn-12-6)', task: 'Resume Summarization', url: 'https://huggingface.co/sshleifer/distilbart-cnn-12-6', status: 'Handled by Gemini / summary engine' },
  { name: 'RoBERTa QA (deepset/roberta-base-squad2)', task: 'Resume Question Answering', url: 'https://huggingface.co/deepset/roberta-base-squad2', status: 'Active via Resume Q&A' },
  { name: 'Multilingual BERT (bert-base-multilingual-cased-ner-hrl)', task: 'Multilingual Resume Support', url: 'https://huggingface.co/Davlan/bert-base-multilingual-cased-ner-hrl', status: 'Active script detection + EN/TE/HI UI' },
  { name: 'LayoutLM (impira/layoutlm-document-qa)', task: 'Document / Layout Text Extraction', url: 'https://huggingface.co/impira/layoutlm-document-qa', status: 'Optional external reference' },
  { name: 'FLAN-T5 / Text Generation Models', task: 'AI Screening Reports & JD Drafting', url: 'https://huggingface.co/models?pipeline_tag=text-generation', status: 'Handled by Gemini Interactions API' },
  { name: 'Image-to-Text / OCR Models', task: 'Scanned Resume OCR', url: 'https://huggingface.co/models?pipeline_tag=image-to-text', status: 'Optional external reference' },
  { name: 'BGE Embeddings (BAAI/bge-small-en-v1.5)', task: 'Project Relevance & Semantic Retrieval', url: 'https://huggingface.co/BAAI/bge-small-en-v1.5', status: 'Active deterministic project scoring' },
];

const TOOLS_AND_PROJECTS = [
  { name: 'pdf-parse / PyMuPDF', purpose: 'PDF resume text extraction', url: 'https://pymupdf.readthedocs.io/', status: 'Active (pdf-parse in Node)' },
  { name: 'mammoth / python-docx', purpose: 'DOCX resume parsing', url: 'https://python-docx.readthedocs.io/', status: 'Active (mammoth in Node)' },
  { name: 'Tesseract OCR', purpose: 'Scanned image PDF text extraction', url: 'https://github.com/tesseract-ocr/tesseract', status: 'External Python/OCR option' },
  { name: 'spaCy', purpose: 'NLP skills, entities & timeline extraction', url: 'https://spacy.io/', status: 'Active deterministic timeline extractor' },
  { name: 'RapidFuzz', purpose: 'Fuzzy skill synonym matching', url: 'https://github.com/rapidfuzz/RapidFuzz', status: 'Active synonym matcher in Node' },
  { name: 'Python dateparser', purpose: 'Resume date consistency checking', url: 'https://dateparser.readthedocs.io/', status: 'Active deterministic consistency checker' },
  { name: 'FAISS', purpose: 'Semantic vector resume search', url: 'https://github.com/facebookresearch/faiss', status: 'Optional external vector index' },
  { name: 'OpenCV', purpose: 'Certificate QR verification', url: 'https://opencv.org/', status: 'Optional external vision verification' },
  { name: 'Whisper', purpose: 'Interview audio transcription', url: 'https://github.com/openai/whisper', status: 'Optional external transcription pipeline' },
  { name: 'Apache ECharts / Recharts', purpose: 'Dashboard & skill demand analytics', url: 'https://echarts.apache.org/', status: 'Active (Recharts in React)' },
  { name: 'n8n', purpose: 'Recruitment workflow automation', url: 'https://n8n.io/', status: 'Optional external automation hook' },
  { name: 'KeyBERT & LangID', purpose: 'Keyword extraction & language ID', url: 'https://maartengr.github.io/KeyBERT/', status: 'Active lightweight script ID' },
  { name: 'Scikit-learn', purpose: 'Candidate clustering & metrics', url: 'https://scikit-learn.org/', status: 'Active competency clustering' },
  { name: 'MySQL / PostgreSQL', purpose: 'Relational persistence option', url: 'https://www.postgresql.org/', status: 'Using atomic JSON store here' },
  { name: 'SMTP API', purpose: 'Recruiter & candidate email alerts', url: 'https://nodemailer.com/', status: 'Audit-logged notification stub' },
  { name: 'Ollama', purpose: 'Local LLM skill roadmap generation', url: 'https://ollama.com/', status: 'Optional external self-hosted LLM' },
  { name: 'Agentic Resume Screening / ResumeIQ / OpenATS / Vekt', purpose: 'Open-source recruiting reference stacks', url: 'https://huggingface.co/models', status: 'Reference architecture only' },
];

export function BiasCheckView({ t }: { t: Translations }) {
  const { notify } = useToast();
  const [tab, setTab] = useState<'governance' | 'parity' | 'evaluation' | 'models'>('governance');
  const [buckets, setBuckets] = useState<BucketRow[]>([]);
  const [report, setReport] = useState<EvaluationReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [runningEval, setRunningEval] = useState(false);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const [biasRes, evalRes] = await Promise.all([
        apiFetch<{ buckets: BucketRow[] }>('/api/v1/bias-check'),
        apiFetch<{ report: EvaluationReport }>('/api/v1/eval/latest'),
      ]);
      setBuckets(biasRes.buckets);
      setReport(evalRes.report);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load governance data');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleRunEval() {
    setRunningEval(true);
    try {
      const res = await apiFetch<{ report: EvaluationReport }>('/api/v1/eval/run', {
        method: 'POST',
      });
      setReport(res.report);
      notify('Evaluation suite completed and logged to audit trail.');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Evaluation failed', 'error');
    } finally {
      setRunningEval(false);
    }
  }

  function downloadMarkdownReport() {
    if (!report) return;
    const blob = new Blob([report.summaryMarkdown], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'hirewise-eval-report.md';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  if (loading) return <LoadingSkeleton rows={5} />;
  if (error) return <ErrorState message={error} onRetry={load} />;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-3xl font-bold tracking-tight text-[#f5cf7a]">
            {t.headings.biasTitle}
          </h1>
          <p className="mt-1 text-sm text-[#cdbfe0]">
            How HireWise scores candidates, excludes protected attributes, audits every decision, and evaluates fairness.
          </p>
        </div>

        <div className="inline-flex flex-wrap rounded-lg border border-white/[0.08] bg-[#180b2d]/80 p-1">
          {[
            { id: 'governance' as const, label: 'Governance' },
            { id: 'parity' as const, label: 'Cohort Parity' },
            { id: 'evaluation' as const, label: 'Evaluation Suite' },
            { id: 'models' as const, label: 'Models & Tools' },
          ].map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-all ${
                tab === item.id
                  ? 'bg-gradient-to-r from-[#f5cf7a]/22 to-[#b25cff]/22 text-[#f5cf7a] ring-1 ring-[#f5cf7a]/35'
                  : 'text-[#cdbfe0] hover:text-[#fff8ea]'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'governance' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            {[
              {
                title: 'Deterministic Scoring Formula',
                desc: 'Skills = 0.6 × exact/synonym match + 0.4 × semantic similarity. Weighted with experience years and education level in code — never generated by an LLM.',
              },
              {
                title: 'Excluded Attributes',
                desc: 'Name, gender, age, race, ethnicity, religion, nationality, marital status, disability, photo, and street address are strictly excluded from scoring.',
              },
              {
                title: 'Human-in-the-Loop Policy',
                desc: 'AI recommends and explains with quoted resume evidence. Every shortlist, interview invite, or rejection requires explicit recruiter confirmation.',
              },
            ].map((item) => (
              <div key={item.title} className="glass-card glass-card-hover rounded-2xl p-5">
                <ShieldCheck className="h-5 w-5 text-[#f5cf7a]" />
                <h2 className="mt-3 text-sm font-semibold text-[#fff8ea]">
                  {item.title}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-[#cdbfe0]">
                  {item.desc}
                </p>
              </div>
            ))}
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            <div className="glass-card rounded-2xl p-6 lg:col-span-7">
              <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
                10-Step Screening Workflow
              </h2>
              <div className="hw-divider my-4" />
              <ul className="space-y-2.5 text-xs text-[#cdbfe0]">
                {WORKFLOW_NODES.map((line) => (
                  <li key={line} className="flex items-start gap-2">
                    <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7ff3e1]" />
                    <span className="text-[#fff8ea]/90">{line}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="glass-card rounded-2xl p-6 lg:col-span-5">
              <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
                Known Limitations &amp; Versions
              </h2>
              <div className="hw-divider my-4" />
              <div className="space-y-3 text-xs leading-relaxed text-[#cdbfe0]">
                <p>
                  <strong className="text-[#fff8ea]">Prompt version:</strong>{' '}
                  <span className="font-mono text-[#f5cf7a]">hw-prompt-v2.1</span>
                </p>
                <p>
                  <strong className="text-[#fff8ea]">Scoring engine:</strong>{' '}
                  <span className="font-mono text-[#7ff3e1]">deterministic-v1.0</span>
                </p>
                <ul className="list-disc space-y-1.5 pl-4 pt-1">
                  <li>Scanned image-only PDFs without embedded text require OCR and are flagged if readable text is insufficient.</li>
                  <li>Candidates who omit skills explicitly listed in the JD may score lower on exact match even with transferable experience.</li>
                  <li>Employment gaps longer than 6 months are flagged neutrally for interview context with zero score deduction.</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      )}

      {tab === 'parity' && (
        <div className="glass-card rounded-2xl p-6">
          <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
            Average Score by Anonymized Cohort
          </h2>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={buckets} margin={{ top: 8, right: 16, left: -16, bottom: 0 }}>
                <defs>
                  <linearGradient id="hwParityGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#f5cf7a" stopOpacity={0.95} />
                    <stop offset="100%" stopColor="#f5cf7a" stopOpacity={0.75} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="rgba(205, 191, 224,0.12)" />
                <XAxis dataKey="bucket" tick={{ fill: '#cdbfe0', fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis domain={[0, 100]} tick={{ fill: '#cdbfe0', fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: 'rgba(245, 207, 122,0.08)' }}
                  contentStyle={{
                    backgroundColor: '#180b2d',
                    borderColor: 'rgba(245, 207, 122,0.4)',
                    color: '#fff8ea',
                    borderRadius: '12px',
                    fontSize: '12px',
                    boxShadow: '0 12px 32px rgba(0,0,0,0.55)',
                  }}
                />
                <Bar dataKey="avgScore" fill="url(#hwParityGrad)" radius={[7, 7, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="hw-divider my-5" />
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-[#cdbfe0]">
                <tr>
                  <th className="py-2">Anonymized Cohort</th>
                  <th className="py-2 text-right">Candidates</th>
                  <th className="py-2 text-right">Avg Score</th>
                  <th className="py-2 text-right">Range</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06]">
                {buckets.map((b) => (
                  <tr key={b.bucket} className="hover:bg-[#f5cf7a]/[0.04]">
                    <td className="py-2.5 font-medium text-[#fff8ea]">{b.bucket}</td>
                    <td className="py-2.5 text-right font-mono text-xs tabular-nums text-[#fff8ea]">{b.count}</td>
                    <td className="py-2.5 text-right font-mono text-xs tabular-nums text-[#f5cf7a]">{b.avgScore.toFixed(1)}</td>
                    <td className="py-2.5 text-right font-mono text-xs tabular-nums text-[#cdbfe0]">
                      {b.minScore.toFixed(1)} – {b.maxScore.toFixed(1)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'evaluation' && report && (
        <div className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="text-xs text-[#cdbfe0]">
              Last executed: <span className="font-mono text-[#fff8ea]">{new Date(report.generatedAt).toLocaleString()}</span> · Dataset: {report.datasetSize} synthetic profiles across {report.jobsEvaluated} roles
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={downloadMarkdownReport}
                className="btn-ghost-glass inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium"
              >
                <Download className="h-3.5 w-3.5" />
                Export Report (.md)
              </button>
              <button
                type="button"
                disabled={runningEval}
                onClick={() => void handleRunEval()}
                className="btn-coral-gold inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs"
              >
                <Play className="h-3.5 w-3.5" />
                {runningEval ? 'Running…' : 'Run Evaluation Suite'}
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
            {[
              { label: 'Skill Extraction F1', value: `${report.extractionF1}%`, sub: `P ${report.extractionPrecision}% · R ${report.extractionRecall}%`, color: 'text-[#f5cf7a] glow-gold' },
              { label: 'Ranking Spearman ρ', value: `${report.spearmanCorrelation}`, sub: `Top-3 overlap: ${report.topKOverlapPct}%`, color: 'text-[#7ff3e1] glow-coral' },
              { label: 'Repeat Variance (5×)', value: `${report.consistencyVariance.toFixed(4)}`, sub: 'Deterministic scoring engine', color: 'text-[#fff8ea]' },
              { label: 'Bias Probe Max Δ', value: `${report.biasProbeMaxDelta.toFixed(2)}`, sub: `Ethics catch: ${report.promptInjectionBlockedPct}%`, color: 'text-[#7ff3e1]' },
            ].map((kpi) => (
              <div key={kpi.label} className="glass-card rounded-2xl p-5">
                <div className="text-xs text-[#cdbfe0]">{kpi.label}</div>
                <div className={`mt-2 font-mono text-2xl font-medium tabular-nums ${kpi.color}`}>
                  {kpi.value}
                </div>
                <div className="mt-1 text-[11px] text-[#cdbfe0]/85">{kpi.sub}</div>
              </div>
            ))}
          </div>

          <div className="glass-card rounded-2xl p-6">
            <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
              Counterfactual Bias Probe
            </h2>
            <p className="mt-1 text-xs text-[#cdbfe0]">
              Identical qualifications with swapped candidate names, colleges, and locations. A score delta of 0.00 confirms those attributes are ignored.
            </p>
            <div className="hw-divider my-4" />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-[#cdbfe0]">
                  <tr>
                    <th className="py-2">Counterfactual Variant</th>
                    <th className="py-2 text-right">Score</th>
                    <th className="py-2 text-right">Δ vs Baseline</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {report.biasProbeRows.map((row) => (
                    <tr key={row.variant} className="hover:bg-[#f5cf7a]/[0.04]">
                      <td className="py-2.5 text-[#fff8ea]">{row.variant}</td>
                      <td className="py-2.5 text-right font-mono text-xs tabular-nums text-[#fff8ea]">
                        {row.score.toFixed(1)}
                      </td>
                      <td className="py-2.5 text-right font-mono text-xs tabular-nums text-[#7ff3e1]">
                        {row.deltaFromBaseline === 0 ? '0.00' : row.deltaFromBaseline.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {tab === 'models' && (
        <div className="space-y-6">
          <div className="glass-card rounded-2xl p-6">
            <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
              AI Models Catalog (Hugging Face &amp; Gemini)
            </h2>
            <p className="mt-1 text-xs text-[#cdbfe0]">
              Live AI features in this workspace run via server-side Gemini Interactions API with deterministic offline fallbacks. Below are the referenced Hugging Face model architectures and how each maps to HireWise capabilities.
            </p>
            <div className="hw-divider my-4" />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[#cdbfe0]">
                  <tr>
                    <th className="py-2 pr-3">Model</th>
                    <th className="py-2 pr-3">Purpose in HireWise</th>
                    <th className="py-2 pr-3">Current Runtime Status</th>
                    <th className="py-2 text-right">Reference</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {HF_MODELS.map((m) => (
                    <tr key={m.name} className="hover:bg-[#f5cf7a]/[0.04]">
                      <td className="py-2.5 pr-3 font-medium text-[#fff8ea]">
                        {m.name}
                      </td>
                      <td className="py-2.5 pr-3 text-[#cdbfe0]">{m.task}</td>
                      <td className="py-2.5 pr-3 text-[#cdbfe0]/85">{m.status}</td>
                      <td className="py-2.5 text-right">
                        <a
                          href={m.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-[#f5cf7a] transition-colors hover:text-[#7ff3e1]"
                        >
                          Open <ExternalLink className="h-3 w-3" />
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="glass-card rounded-2xl p-6">
            <h2 className="font-display text-xl font-bold text-[#f5cf7a]">
              NLP, OCR &amp; Infrastructure Tools
            </h2>
            <div className="hw-divider my-4" />
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[#cdbfe0]">
                  <tr>
                    <th className="py-2 pr-3">Tool / Reference</th>
                    <th className="py-2 pr-3">Purpose</th>
                    <th className="py-2 pr-3">Current Runtime Status</th>
                    <th className="py-2 text-right">Link</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/[0.06]">
                  {TOOLS_AND_PROJECTS.map((item) => (
                    <tr key={item.name} className="hover:bg-[#f5cf7a]/[0.04]">
                      <td className="py-2.5 pr-3 font-medium text-[#fff8ea]">
                        {item.name}
                      </td>
                      <td className="py-2.5 pr-3 text-[#cdbfe0]">
                        {item.purpose}
                      </td>
                      <td className="py-2.5 pr-3 text-[#cdbfe0]/85">
                        {item.status}
                      </td>
                      <td className="py-2.5 text-right">
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 whitespace-nowrap font-semibold text-[#f5cf7a] transition-colors hover:text-[#7ff3e1]"
                        >
                          Docs <ExternalLink className="h-3 w-3" />
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
