# VoiceHelp – AI-Powered Multilingual Civic Complaint Assistant

> **Tagline:** *"Your Voice, Your Complaint, Your Solution."*

VoiceHelp is a responsive full-stack web application built for the **India Runs on Voice** hackathon using **Next.js (App Router + TypeScript)**, **Tailwind CSS**, **Supabase (Auth + PostgreSQL + RLS)**, and **Google Gemini** (`@google/genai`). It enables citizens to register civic complaints using voice or manual text in **Tamil (`ta-IN`)**, **English (`en-IN`)**, **Hindi (`hi-IN`)**, and **Telugu (`te-IN`)**, structures them via AI, stores them in VoiceHelp's database, and provides end-to-end complaint tracking and an administrator dashboard.

> **Demonstration Notice:** VoiceHelp is a civic-tech demonstration prototype. Complaints are stored in VoiceHelp's own Supabase PostgreSQL database with simulated administrative status updates. VoiceHelp does **not** submit complaints to official municipal or government portals.

---

## Technologies Used

- **Frontend & SSR**: Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS v4, Lucide Icons
- **Backend & Database**: Next.js Route Handlers, Supabase Auth, PostgreSQL with Row Level Security (RLS)
- **AI & Voice**: Google Gemini (`@google/genai`), Web Speech API (`SpeechRecognition` & `speechSynthesis`), optional neural TTS fallback
- **Validation & Testing**: Zod, Vitest, ESLint, Docker & Docker Compose

---

## Features

1. **Landing Page (`/`)**: Brand overview, supported languages, 8 civic categories, and navigation to Get Started, Login, Register, and Complaint Tracking.
2. **Supabase Authentication (`/register`, `/login`, `/profile`)**:
   - Password complexity validation (min 8 chars, uppercase, lowercase, number).
   - Automatic `profiles` creation via PostgreSQL trigger (`handle_new_user`).
   - Protected routes enforced by `src/proxy.ts` and Server Components.
3. **Multilingual Voice Complaint Registration (`/register-complaint`)**:
   - Two-way conversational assistant and classic manual mode in Tamil, English, Hindi, and Telugu.
   - Browser Speech Recognition (`ta-IN`, `en-IN`, `hi-IN`, `te-IN`) with editable text fallback (never auto-submits without confirmation).
   - Browser Web Speech TTS fallback when Gemini neural TTS is unconfigured or rate-limited.
4. **Secure Gemini AI Structuring (`POST /api/ai/assistant`, `POST /api/ai/generate-complaint`)**:
   - Server-only `GEMINI_API_KEY`, PII redaction, per-user rate limiting, strict Zod schema validation.
   - Friendly missing-key notices when `GEMINI_API_KEY` is absent.
5. **Manual Location Entry & Review/Submission**:
   - Captures State, District, City/Town, Area/Locality, Street, and Optional Landmark without fabricating locations.
   - Idempotency-key duplicate-submission protection and unique `VH-YYYY-XXXXXX` Complaint IDs.
6. **Citizen Dashboard (`/dashboard`, `/complaints/[id]`) & Tracking (`/track`)**:
   - Live database counts, interactive Sample Demo mode when unauthenticated/unconfigured, visual 4-stage progress stepper, and chronological status history.
7. **Protected Admin Dashboard (`/admin`)**:
   - Server-side and RLS-enforced admin verification (`public.is_admin()`), filtering, search, and atomic status updates via `admin_update_complaint_status` RPC.

---

## Requirements

- **Docker path**: Docker Desktop / Docker Engine + Docker Compose v2
- **Local Node.js path**: Node.js 24+ and npm

---

## Quick Start with Docker (Recommended for Evaluators)

### Option A: Run Without Environment Variables / Secret Keys

Evaluators can clone the repository and start VoiceHelp immediately with **one command** and **no `.env` file**:

```bash
docker compose up --build
```

Open **http://localhost:3000** (mapped via `3000:3000`).

- The main VoiceHelp home screen loads normally.
- Public pages (`/`, `/login`, `/register`, `/track`, `/register-complaint`) remain accessible without crashing.
- Sample complaint tracking preview works on `/track`.
- Features requiring Supabase or Gemini display clear configuration notices when accessed without keys, and never fake authentication or database writes.

### Option B: Run With Supabase & Gemini Configured

1. Copy `.env.example` to `.env` (for Docker Compose) or `.env.local` (for local Node.js):

```bash
cp .env.example .env
```

2. Fill in your real credentials (never commit `.env` or `.env.local`):

```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_SUPABASE_SERVICE_ROLE_KEY
GEMINI_API_KEY=YOUR_GOOGLE_GEMINI_API_KEY
GEMINI_MODEL=gemini-3.5-flash-lite
```

> **Note on `NEXT_PUBLIC_*` in Docker:** `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` are passed as Docker build arguments in `docker-compose.yml` so Next.js embeds them into browser bundles when present. Server-only secrets (`GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) are supplied strictly at runtime via `environment` and are never passed as build arguments.

3. Apply `supabase/migrations/001_initial_schema.sql` (and `002_fix_tracking_code_search_path.sql` if needed) in the **Supabase SQL Editor**.
4. Rebuild and start:

```bash
docker compose up --build
```

---

## Local Development Setup (Without Docker)

1. Install dependencies:

```bash
npm ci
```

2. (Optional) Copy `.env.example` to `.env.local` and configure Supabase + Gemini keys.
3. Start the development server:

```bash
npm run dev
```

Open **http://localhost:3000**.

### Granting Administrator Access

Public admin signup is disabled. Register a normal user via `/register`, then run in the **Supabase SQL Editor**:

```sql
update public.profiles
set role = 'admin'
where email = 'your-admin-email@example.com';
```

---

## Automated Tests & Build Checks

```bash
npm test
npm run lint
npx tsc --noEmit
npm run build
```

Health check endpoint: `GET http://localhost:3000/api/health` (reports configuration booleans and missing variable names without exposing any secret values).

---

## Known Limitations

- **Demonstration prototype**: Complaints are stored in VoiceHelp's Supabase database and are not transmitted to official government portals.
- **Browser speech APIs**: Browser `SpeechRecognition` and `speechSynthesis` depend on browser/OS support (works best in Chrome/Edge; manual text entry is always available).
- **Build-time public env**: Because Next.js inlines `NEXT_PUBLIC_*` variables during `next build`, changing `NEXT_PUBLIC_SUPABASE_URL` or `NEXT_PUBLIC_SUPABASE_ANON_KEY` for Docker requires rebuilding (`docker compose up --build`).
