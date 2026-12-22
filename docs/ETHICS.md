# HireWise AI — Ethics & Governance

## Excluded Attributes
The scoring engine never reads or weights:
- Candidate name, email, phone, or street address
- Gender, age, race, ethnicity, religion, nationality, marital status, disability, or photo
- Career gaps (flagged neutrally as informational interview context with zero score penalty)

## Guardrails
- **PII Redaction:** Enabled by default before sending resume content to Gemini.
- **Ethics Gate (`ethics_check`):** Scans generated summaries, strengths, and gaps for protected-attribute phrasing and flags records for extra human review if detected.
- **Auditability:** Every job edit, resume score, status transition, export, evaluation run, and AI proposal is appended to the organization audit log with model and prompt versions (`hw-prompt-v2.1`).
