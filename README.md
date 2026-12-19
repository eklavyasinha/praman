# Praman

> **Independent concept prototype created as a portfolio project. Demo data only — not affiliated with any bank, payment app, NPCI, or government authority.**

**Every payment deserves a clear record.**

Praman helps small merchants maintain organised transaction records and prepare structured documentation packs when a UPI payment is questioned or placed on hold.

---

## Screenshots

| Landing Hero & 3D Composition | Atmospheric Evidence Pack Band |
| --- | --- |
| ![Praman Landing Hero](docs/screenshots/landing-hero.png) | ![Praman Dark Evidence Band](docs/screenshots/landing-dark-band.png) |

| Workspace Overview | Payments Ledger |
| --- | --- |
| ![Praman Overview Dashboard](docs/screenshots/overview-dashboard.png) | ![Praman Payments Ledger](docs/screenshots/payments-ledger.png) |

| Source-Backed Case Timeline |
| --- |
| ![Praman Case Timeline](docs/screenshots/case-timeline.png) |

---

## Features

- **Payments Ledger & Flagging:** 60 seeded fictional transactions for **Sample Mobile Store**, integer-paise storage, debounced search, date/flag filters, pagination, simulated incoming payments, and deterministic **"Worth a quick note"** suggestions (rolling 60-day 95th percentile once 30 prior payments exist, IST store hours, repeated masked payers, repeated identical amounts, and manual flags).
- **Quick Notes & Late Tags:** One-tap category chips (`Phone`, `Accessory`, `Repair`, `Recharge`, `Other`), 140-character notes, optional bill uploads, server-side timestamps, and automatic **"Added later"** marking (> 24 hours).
- **Hold Notice Intake & Extraction:** Bundled sample police-linked (Route A) and bank debit-hold (Route B) PDFs plus custom PDF/PNG/JPEG upload (5 MB max, magic-byte validation, UUID storage outside public static directories). Includes honest SHA-256 pre-recorded sample analysis (`"Pre-recorded sample analysis — not processed by an AI model."`) and an optional consent-gated AI extraction pipeline with prompt-injection safeguards.
- **Deterministic Matching & Evidence Checklist:** Strict matching order (exact UPI ref → transaction ref → same amount within 24 h as unconfirmed possible matches), explicit merchant confirm/reject controls, mismatch diffs, and `X of 6 items present` checklist completeness tracking.
- **Source-Backed Timelines:** Route A (MHA/I4C NCRP-CFCFRMS SOP) and Route B (RBI KYC Second Amendment Directions, 2026) kept strictly separate, with explicit cautions and no automatic-unfreeze countdowns.
- **Server-Side ReportLab Evidence Pack PDF:** Cover sheet, masked payment details, merchant notes, full SHA-256 document hashes, origin-labelled extracted fields, mismatches, checklist, timeline sources, and legal disclaimers.
- **Privacy & Data Controls:** Explicit external-AI consent toggle, local storage summary, audit log viewer, and one-click demo reset.

### What Praman Does Not Do

- Does not unfreeze bank accounts, release held money, or reverse transactions.
- Does not determine fraud, guilt, or innocence.
- Does not replace a bank, police authority, court, lawyer, NPCI, or official grievance channel.
- Does not file grievances or submit personal documents anywhere automatically.
- Does not guarantee acceptance of an evidence pack by any bank or investigating authority.

---

## Architecture & Tech Stack

```
praman/
├── backend/              # FastAPI + SQLite (WAL, FKs) + ReportLab PDF
│   ├── app/
│   │   ├── config.py     # Environment settings (PRAMAN_*)
│   │   ├── db.py         # Schema, indexes, WAL connection manager
│   │   ├── routers/      # overview, payments, documents, cases
│   │   ├── services/     # seed, flagging, classifier, matching, timeline, pdf_generator
│   │   └── config_data/  # Regulatory procedures & flagging rules
│   ├── sample_docs/      # Bundled fictional sample PDFs + SHA-256 manifest.json
│   └── tests/            # pytest suite (15 tests)
├── frontend/             # React 18 + TypeScript + Vite + Tailwind CSS
│   ├── src/
│   │   ├── components/   # MotionPrimitives, HeroComposition, AppShell, modals
│   │   ├── pages/        # Landing, Overview, Payments, PaymentDetail, Cases, CaseDetail, Attention, Privacy
│   │   └── lib/api.ts    # Typed API client with VITE_API_BASE_URL support
│   ├── e2e/              # Playwright smoke tests (desktop + mobile Chromium)
│   └── vercel.json       # SPA route rewrite rules
└── render.yaml           # Render Blueprint (FastAPI + persistent disk)
```

- **Frontend:** React 18, TypeScript, Vite 6, Tailwind CSS 3, React Router 7, TanStack Query 5, GSAP 3 + ScrollTrigger, Motion 15, Lucide Icons, Vitest, Playwright.
- **Backend:** Python 3.9+ (3.11+ recommended in production), FastAPI, Pydantic 2, Uvicorn, SQLite (WAL mode, foreign keys enforced, integer paise), ReportLab, pypdf, httpx, pytest.

---

## Local Installation & Development

### Prerequisites
- Python 3.9+
- Node.js 18+ and npm

### 1. Install backend dependencies
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
cd ..
```

### 2. Install frontend dependencies
```bash
npm --prefix frontend install
```

### 3. Run backend and frontend together
```bash
npm run dev
```

- **Frontend UI:** `http://127.0.0.1:5173`
- **Backend API:** `http://127.0.0.1:8000` (OpenAPI docs at `/docs`, health check at `/api/health`)

To regenerate bundled sample PDFs:
```bash
backend/.venv/bin/python backend/scripts/generate_samples.py
```

---

## Environment Variables

Copy `.env.example` to `.env` (backend/root) and `frontend/.env.example` to `frontend/.env` as needed. Never commit populated `.env` files or place API keys in frontend code.

| Variable | Location | Description |
| --- | --- | --- |
| `PRAMAN_AI_PROVIDER` | Backend | `none` (default honest demo/manual mode), `gemini`, or `openai` |
| `PRAMAN_AI_API_KEY` | Backend | Optional provider API key (server-side only) |
| `PRAMAN_AI_MODEL` | Backend | Optional model identifier for the configured provider |
| `PRAMAN_CORS_ORIGINS` | Backend | Comma-separated allowed origins (set to your Vercel production URL) |
| `PRAMAN_DATA_DIR` | Backend | Directory for `praman.db`, `uploads/`, and `reports/` (use `/var/data` with a persistent disk) |
| `PRAMAN_HOST` | Backend | Local dev bind host (default `127.0.0.1`) |
| `PRAMAN_PORT` | Backend | Local dev bind port (default `8000`) |
| `VITE_API_BASE_URL` | Frontend | Deployed backend base URL without trailing slash (leave empty locally for Vite `/api` proxy) |

---

## Deployment

### Backend (Render — `render.yaml`)
- Root directory: `backend`
- Build command: `pip install -r requirements.txt`
- Start command: `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- Health check path: `/api/health`
- **SQLite Persistence Note:** Render Free web services use an **ephemeral filesystem** that wipes `praman.db`, uploads, and generated PDFs on every restart/redeploy. For persistent storage, use a paid Starter instance ($7/month) with a 1 GB persistent disk ($0.25/GB/month) mounted at `/var/data` and `PRAMAN_DATA_DIR=/var/data`.
- Set `PRAMAN_CORS_ORIGINS` to your deployed Vercel origin (e.g. `https://<your-app>.vercel.app`).

### Frontend (Vercel — `frontend/vercel.json`)
- Root directory: `frontend`
- Build command: `npm run build`
- Output directory: `dist`
- Set `VITE_API_BASE_URL` to your deployed FastAPI backend base URL (no trailing slash).
- `frontend/vercel.json` includes SPA fallback rewrites so direct refreshes on `/overview`, `/payments`, `/cases/case_demo_01`, `/attention`, and `/privacy` resolve cleanly.

---

## Running Tests

```bash
# Backend pytest suite
npm run test:backend

# Frontend Vitest suite
npm run test:frontend

# Frontend Playwright E2E suite
npm run test:e2e

# Production frontend build + TypeScript check
npm run build
```

---

## Regulatory Sources Referenced

- **Route A — Police / Investigating-Authority-Linked Holds:** MHA / I4C Standard Operating Procedure (SOP) for NCRP-CFCFRMS, Custody, Restoration of Money, and Grievance Redressal (02 January 2026, Section III, Paragraph 10). Public summaries vary slightly on the 90-day trigger date; Praman explicitly displays this caution and never presents an automatic unfreeze countdown.
- **Route B — Bank-Initiated Debit Holds:** Reserve Bank of India (Commercial Banks - Know Your Customer) Second Amendment Directions, 2026 (`RBI/2026-27/311`, `DoR.AML.REC.No.263/14-01-001/2026-27`, issued 27 November 2026, Press Release `PR-2026-2027/1584`). Mandatory effective date: **1 July 2027** (or earlier adoption by the bank). The 30-day police-reference continuation rule and the separate 30-day Nodal Officer grievance redressal SLA are kept strictly distinct.
- **Route C — Unknown / Insufficient Information:** No definitive deadline is calculated.
