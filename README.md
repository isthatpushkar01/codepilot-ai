# CodePilot AI — Multi-Agent Codebase Refactoring & AST Analysis Pipeline

CodePilot AI is organized into two independent deployment-ready services:

- **`frontend/`**: React 19 + Vite 8 + TypeScript + Tailwind CSS v4 + Monaco Editor + React Flow SPA (deployable as a **Render Static Site**).
- **`backend/`**: Node.js + Express + Better Auth + `@google/genai` + Prisma `7.10.1` + Neon PostgreSQL API server with built-in `python3 -I` AST/unittest execution (deployable as a **Render Web Service**).

> **Python AST Note**: There is no separate Python/Flask microservice in this repository. Python AST analysis and isolated `unittest` execution run inside `backend/server/analyzers/pythonAnalyzer.ts` via `python3 -I` subprocesses.

---

## Repository Structure

```text
CodePilot-AI/
├── frontend/
│   ├── public/
│   │   └── _redirects
│   ├── src/
│   ├── index.html
│   ├── package.json
│   ├── vite.config.ts
│   ├── tsconfig.json
│   ├── eslint.config.mjs
│   └── .env.example
├── backend/
│   ├── server.ts
│   ├── server/
│   ├── prisma/
│   │   ├── schema.prisma
│   │   └── migrations/
│   ├── prisma.config.ts
│   ├── package.json
│   ├── tsconfig.json
│   ├── .env.example
│   └── .gitignore
├── render.yaml
├── .gitignore
└── README.md
```

---

## Local Development (Independent Services)

### 1. Start the Backend (`backend/`)
```bash
cd backend
npm install
cp .env.example .env   # populate DATABASE_URL, BETTER_AUTH_SECRET, GEMINI_API_KEY
npm run db:migrate
npm run dev            # listens on http://localhost:3001 (or PORT from .env)
```

### 2. Start the Frontend (`frontend/`)
```bash
cd frontend
npm install
cp .env.example .env   # optional: leave VITE_API_BASE_URL empty to use Vite /api proxy -> localhost:3001
npm run dev            # listens on http://localhost:3000
```

---

## Render Production Deployment

### Phase 1 — Deploy Frontend (Render Static Site)
- **Root Directory**: `frontend`
- **Build Command**: `npm install && npm run build`
- **Publish Directory**: `dist`
- **SPA Routing Fallback**: Handled automatically by `frontend/public/_redirects` (copied to `dist/_redirects`), or add Rewrite Rule `/*` → `/index.html` in Render Dashboard.
- **Environment Variable**:
  - `VITE_API_BASE_URL`: Leave empty for initial Phase 1 smoke test, then set to `https://<your-backend-service>.onrender.com` after Phase 2 deploys and trigger a Static Site rebuild (`VITE_*` variables are embedded at build time).

> **Security**: Never add `DATABASE_URL`, `GEMINI_API_KEY`, `BETTER_AUTH_SECRET`, or SMTP passwords to the `frontend` Static Site.

### Phase 2 — Deploy Backend (Render Web Service)
- **Runtime**: `Node`
- **Root Directory**: `backend`
- **Build Command**: `npm install && npm run build`
- **Start Command**: `npm run db:migrate && npm start`
- **Health Check Path**: `/api/health`
- **Environment Variables**:
  - `NODE_ENV=production`
  - `DATABASE_URL=<neon-postgresql-connection-string-with-sslmode=require>`
  - `BETTER_AUTH_SECRET=<32+-byte-random-hex-secret>`
  - `BETTER_AUTH_URL=https://<your-backend-service>.onrender.com`
  - `FRONTEND_URL=https://<your-frontend-site>.onrender.com`
  - `CORS_ORIGIN=https://<your-frontend-site>.onrender.com`
  - `GEMINI_API_KEY=<server-side-gemini-api-key>`
  - `GEMINI_MODEL=gemini-4-hydrogen`
  - `RESEND_API_KEY` or `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `EMAIL_FROM` (for email verification and password reset)
  - Optional `OBJECT_STORAGE_*` variables for S3/R2 persistent repository blob storage

### Phase 3 — Verify End-to-End Connection
1. Confirm `GET https://<your-backend-service>.onrender.com/api/health` returns `200 OK` with `ok: true` and `database.connected: true`.
2. Confirm `GET https://<your-backend-service>.onrender.com/api/health/db` returns `200 OK` with `select1Ok: true`.
3. Set `VITE_API_BASE_URL=https://<your-backend-service>.onrender.com` in the Render Static Site and trigger **Manual Deploy -> Clear build cache & deploy**.
4. Open `https://<your-frontend-site>.onrender.com`, test SPA route refresh (`/dashboard`, `/auth/login`), signup/verification/login, repository upload, AST exploration, and Refactoring Studio.
