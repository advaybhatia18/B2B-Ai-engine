# B2B AI Engine — Prospecting & Automation

A full-stack Progressive Web App (PWA) for multi-platform B2B outbound prospecting, anti-spam AI personalization, live Reply Co-Pilot suggestions (including 15-second voice-note scripts), and cross-device Web Push notifications.

## Architecture

- **`frontend/`**: React (Vite) + Tailwind CSS + Supabase JS + Lucide Icons, built as an installable PWA for **GitHub Pages** (`base: '/b2b-ai-engine/'`).
- **`backend/`**: Node.js + Express + `@google/genai` + `web-push` + `@supabase/supabase-js`, designed for **Render**.
- **`supabase/schema.sql`**: PostgreSQL schema (`campaigns`, `prospects`, `messages`, `push_subscriptions`) with Supabase Realtime enabled on `prospects` and `messages`.
- **`.github/workflows/deploy.yml`**: GitHub Actions pipeline building `frontend/` and deploying `frontend/dist` to GitHub Pages.

---

## Quick Setup

### 1. Supabase Setup
1. Create a Supabase project.
2. Run [`supabase/schema.sql`](supabase/schema.sql) in the Supabase SQL Editor.

### 2. Generate VAPID Keys (for Web Push)
```bash
npx web-push generate-vapid-keys
```

### 3. Backend (`backend/`)
```bash
cd backend
cp .env.example .env
# Fill in SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_EMAIL, LLM_API_KEY
npm install
npm start
```

### 4. Frontend PWA (`frontend/`)
```bash
cd frontend
cp .env.example .env
# Fill in VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY, VITE_BACKEND_URL, VITE_VAPID_PUBLIC_KEY
npm install
npm run dev
```

### 5. GitHub Pages & Render Deployment
- **Render**: Create a Web Service rooted at `backend/` (`npm install` / `npm start`), add backend env vars, and verify `/health`.
- **GitHub Pages**: Enable GitHub Pages from **GitHub Actions** in repository settings, add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_BACKEND_URL`, and `VITE_VAPID_PUBLIC_KEY` to **Repository Secrets**, and push to `main`.
