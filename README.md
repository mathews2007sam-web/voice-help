# VoiceHelp – AI-Powered Multilingual Civic Complaint Assistant

> **Tagline:** *"Your Voice, Your Complaint, Your Solution."*

VoiceHelp is a responsive full-stack web application built with **Next.js (App Router + TypeScript)**, **Tailwind CSS**, **Supabase (Auth + PostgreSQL + RLS)**, and **Google Gemini** (`@google/genai`). It enables citizens to register civic complaints using voice or manual text in **Tamil (`ta-IN`)**, **English (`en-IN`)**, **Hindi (`hi-IN`)**, and **Telugu (`te-IN`)**, structures them via AI, stores them securely, and provides end-to-end complaint tracking and an administrator dashboard.

> **Demonstration Notice:** VoiceHelp is a demonstration prototype. Complaints are stored in your Supabase PostgreSQL database with simulated administrative status updates. Direct integration with official municipal or government APIs is reserved for future authorized deployment.

---

## Features Implemented

1. **Landing Page (`/`)**: Brand logo, tagline, feature highlights, supported languages & 8 civic categories, and quick links to Get Started, Login, Register, and Complaint Tracking.
2. **Supabase Authentication (`/register`, `/login`, `/profile`)**:
   - Password complexity validation (min 8 chars, uppercase, lowercase, number).
   - Automatic `profiles` creation via PostgreSQL trigger (`handle_new_user`).
   - Protected routes enforced by `src/proxy.ts` and Server Components.
3. **Multilingual Voice Complaint Registration (`/register-complaint`)**:
   - Speech Recognition (`ta-IN`, `en-IN`, `hi-IN`, `te-IN`) with large microphone button, Start/Stop controls, live interim preview, and detailed permission/unsupported-browser error handling.
   - Editable recognized text and manual text entry fallback (never auto-submits after recording).
4. **Secure Gemini AI Structuring (`POST /api/ai/generate-complaint`)**:
   - Server-only `GEMINI_API_KEY`, PII redaction, per-user rate limiting, strict Zod JSON schema validation (`title`, `description`, `category`, `language`, `missing_information`).
   - Editable AI output + manual entry fallback.
5. **Manual Location Entry & Review/Submission**:
   - Captures State, District, City/Town, Area/Locality, Street, and Optional Landmark without fabricating locations.
   - Review screen with `Edit Complaint` and `Confirm and Submit`.
   - Idempotency-key duplicate-submission protection and unique `VH-YYYY-XXXXXX` Complaint IDs.
6. **Citizen Dashboard (`/dashboard`, `/complaints/[id]`) & Tracking (`/track`)**:
   - Live database counts (Total, Submitted, Under Review, In Progress, Resolved).
   - Search by Complaint ID with visual 4-stage progress stepper, Rejected state handling, and chronological status history with admin comments.
7. **Protected Admin Dashboard (`/admin`)**:
   - No public admin registration. Verified server-side and at the database RLS layer via `public.is_admin()`.
   - Search by Complaint ID, filter by Category and Status, view full details/history, and atomically update status + add administrative comments via `admin_update_complaint_status` RPC.

---

## Setup Instructions

### 1. Configure Environment Variables

Copy `.env.example` to `.env.local` in the project root:

```bash
cp .env.example .env.local
```

Fill in your credentials:

```env
NEXT_PUBLIC_SUPABASE_URL=https://YOUR_PROJECT_REF.supabase.co
NEXT_PUBLIC_SUPABASE_ANON_KEY=YOUR_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY=YOUR_SUPABASE_SERVICE_ROLE_KEY
GEMINI_API_KEY=YOUR_GOOGLE_GEMINI_API_KEY
GEMINI_MODEL=gemini-2.5-flash
```

### 2. Apply the Supabase Database Schema & RLS Policies

1. Open your **Supabase Dashboard** -> **SQL Editor**.
2. Paste and execute the contents of `supabase/migrations/001_initial_schema.sql`.
3. This creates `profiles`, `complaints`, `complaint_history`, security triggers, `admin_update_complaint_status` RPC, and strict Row Level Security (RLS) policies.

### 3. Grant Administrator Access (No Public Admin Signup)

1. Register a normal user account through `/register`.
2. In the **Supabase SQL Editor**, promote that user to administrator:

```sql
update public.profiles
set role = 'admin'
where email = 'your-admin-email@example.com';
```

### 4. Run with Docker (No `.env` Required for Main Screen)

```bash
docker compose up --build
```

Open `http://localhost:3000`. The main VoiceHelp application loads even without `.env` or secret API keys; database- and AI-dependent features display clear configuration notices until optional keys are provided.

### 5. Run Locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000`.

### 6. Run Automated Tests, Lint & Production Build

```bash
npm test
npm run lint
npm run build
```
