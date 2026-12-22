# HireWise AI — Known Limitations

1. **Runtime stack:** This workspace runs inside a single Node.js + Express + Vite container using an atomic JSON database (`data/hirewise-store.json`) and server-side `@google/genai` rather than separate Docker/PostgreSQL/FastAPI/LangGraph Python containers.
2. **Scanned PDFs:** PDF text extraction relies on embedded text (`pdf-parse`); image-only scanned PDFs without embedded text require OCR and are flagged as failed or needing human review.
3. **Keyword vs transferable skills:** Exact/synonym skill matching can under-score candidates who demonstrate adjacent capabilities without naming a JD term explicitly. Always apply human judgment alongside score breakdowns.
4. **Evaluation benchmark:** The built-in Evaluation Suite measures deterministic precision/recall/F1, Spearman ranking agreement, repeat variance, and counterfactual bias swaps locally without invoking paid external APIs.
