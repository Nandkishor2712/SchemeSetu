# SchemeSetu — Plain-Language Scheme Discovery & Application Readiness Assistant

> **From "What do I qualify for?" to "Ready to submit"**  
> Built for **GDG DIT × INCURSION 2027** — Track: **Glass Wall (GovTech) | GW-2**

SchemeSetu helps citizens (students, farmers, daily-wage workers, entrepreneurs, senior citizens, widows, and persons with disabilities) discover relevant government schemes in plain language, understand **why** a scheme may fit, see the **exact prerequisite order** to collect documents, and catch **rejection risks** before queuing up.

> **Guidance Only:** SchemeSetu never guarantees eligibility or approval. Every scheme shows its official source, last checked date, and directs users to the official portal for confirmation.

---

## Key Features

- **Guest-First Discovery & Search:** Browse, search, and filter central & state schemes by state, category, audience, and benefit type without signing in.
- **Guided One-at-a-Time Eligibility Check:** Plain-language questionnaire with progress bar, Back, and Skip options. Never asks for Aadhaar or identity documents just to browse or get initial matches.
- **Deterministic Rules Engine ("Unknown is not No"):** Evaluates rules as `You may be eligible`, `Needs more info`, or `May not fit` with rule-by-rule plain-language explanations (`✓`, `✗`, `?`).
- **Document Order Map (NetworkX DAG):** Topologically sorts prerequisite certificates (e.g., *Aadhaar → Domicile → Income Certificate → Bank Passbook*) so citizens know what to get first.
- **Pre-Submission Rejection-Risk Check:** Flags name spelling mismatches, DOB mismatches, expired income certificates, and unseeded DBT bank accounts before submission.
- **My Schemes & Printable Offline Checklist:** Save schemes, track status (`Interested`, `Preparing documents`, `Applied`), tick off documents, and print a clean offline checklist.
- **Multilingual & Accessible:** English, हिन्दी (Hindi), and मराठी (Marathi), plus High Contrast and Larger Text toggles, mobile bottom navigation, and keyboard accessibility.
- **CSC / Helper Assisted Mode:** Allows operators/helpers to manage multiple applicants and track document readiness in SQLite.
- **Role-Based Admin & Content Manager:** Separate `/admin` area with Dashboard, Scheme Manager, Eligibility Editor, Sources & Verification, Language Management (with machine-translation review flags), Review Queue, User Feedback triage, and Audit Log.

---

## Tech Stack

- **Backend:** Python, FastAPI, SQLAlchemy, SQLite, PyYAML, NetworkX, PyJWT
- **Frontend:** React 18, Vite, React Router, Lucide Icons
- **Rules & Verification:** Dated, versioned YAML rule files (`backend/rules/`) + Synthetic Persona Evaluation (`backend/evaluate_personas.py`)

---

## Local Setup Instructions

### 1. Backend (FastAPI + SQLite)

Copy `backend/.env.example` to `backend/.env` (or set environment variables in PowerShell) to configure **SMTP email OTPs** (required for live registration/OTP sign-in) and optional **Gemini AI** / **Twilio SMS**:

```powershell
cd backend
py -m pip install -r requirements.txt
# Optional: set GEMINI_API_KEY to enable live Gemini responses (falls back safely to grounded responses if unset)
# $env:GEMINI_API_KEY="your-gemini-api-key"
# Configure SMTP for live email OTPs (e.g., Gmail App Password, Brevo, Resend, or local Mailpit):
# $env:SMTP_HOST="smtp.gmail.com"; $env:SMTP_PORT="587"; $env:SMTP_USERNAME="you@gmail.com"; $env:SMTP_PASSWORD="app-password"; $env:SMTP_FROM="you@gmail.com"
py -m uvicorn app.main:app --reload --port 8000
```

The API will be available at `http://127.0.0.1:8000` (Swagger docs at `http://127.0.0.1:8000/docs`).  
On first startup, SQLite (`backend/schemesetu.db`) is automatically created and seeded from `backend/rules/schemes.yaml`.

### 2. Frontend (React + Vite)

Open a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser. Vite proxies `/api/*` requests to `http://127.0.0.1:8000`.

---

## Running Tests & Persona Evaluation

```powershell
cd backend
py -m unittest discover -s tests -v
py evaluate_personas.py
```

---

## Demo Accounts (for Evaluation)

| Role | Email / Identifier | Password | Capabilities |
| :--- | :--- | :--- | :--- |
| **Citizen** | `citizen@schemesetu.in` | `citizen123` | Save schemes, track checklist, CSC Assisted Mode, delete data |
| **Reviewer** | `reviewer@schemesetu.in` | `reviewer123` | Access `/admin`, edit schemes, submit to review queue |
| **Admin** | `admin@schemesetu.in` | `admin123` | Full `/admin` access including Publish, Archive, and Audit Log |

---

## 3–5 Minute Demo Video Walkthrough Script

1. **0:00 – 0:45 (Problem & Home):** Show Home page, explain the "Perils of the Paperwork" problem (wasted trips, rejected files), and switch languages (EN → HI → MR).
2. **0:45 – 1:45 (Guest Eligibility Check & Matches):** Click *"Find schemes for me"*, answer a few plain-language questions (skip one to show *"Unknown is not No"*), and show *"You may be eligible"* vs *"Needs more info"* with rule-by-rule explanations.
3. **1:45 – 2:45 (Document Order Map & Rejection-Risk Check):** Open a matched scheme, show the NetworkX **Document Order Map**, run the **Rejection-Risk Check** (trigger a name mismatch + DBT warning), and preview **Print Offline Checklist**.
4. **2:45 – 3:30 (My Schemes & CSC Assisted Mode):** Sign in as `citizen@schemesetu.in`, update status in **My Schemes**, and open **CSC Assisted Mode** in Profile.
5. **3:30 – 4:15 (Role-Based Admin & Persona Accuracy):** Sign in as `admin@schemesetu.in`, show the Admin Dashboard, Review Queue, User Feedback, Audit Log, and run `py evaluate_personas.py` in terminal.
