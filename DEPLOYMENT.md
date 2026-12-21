# Production Deployment Guide — IEEE NMAMIT Website

Target topology:
- **Frontend**: Vercel (`React + Vite`)
- **Backend API**: Render (`Node.js >= 20 + Express`)
- **Primary Database**: Supabase or Neon PostgreSQL (managed TLS + connection pooling)
- **Authentication & Storage**: Firebase Authentication + Firestore + Firebase Storage + Firebase Admin SDK

---

## 1. Environment Variables (`.env.example`)

Never commit `.env` files, service account JSON files, or private keys to GitHub. See [`.env.example`](./.env.example) for the complete template split between:
- **Frontend (`VITE_*`)**: Set ONLY in **Vercel** (`VITE_API_BASE_URL`, `VITE_FIREBASE_*`). These are bundled into client JavaScript.
- **Backend**: Set ONLY in **Render** (`DATABASE_URL`, `CORS_ORIGIN`, `FIREBASE_PROJECT_ID`, Firebase Admin credentials, `ADMIN_EMAILS`/`ADMIN_UIDS`, `COORDINATOR_EMAILS`/`COORDINATOR_UIDS`, `NODE_ENV=production`, `REQUIRE_POSTGRES=true`, `FORCE_HTTPS=true`).

---

## 2. Database Setup Instructions (Neon or Supabase PostgreSQL)

1. Provision a managed PostgreSQL database on **Neon** or **Supabase** (enable daily backups / PITR).
2. Obtain the TLS connection string:
   - Neon: `postgresql://<user>:<password>@<endpoint>.neon.tech/<dbname>?sslmode=require`
   - Supabase (Transaction/Session Pooler or Direct SSL): `postgresql://<user>:<password>@<host>:5432/postgres?sslmode=require`
3. Verify SSL settings:
   - Keep `PGSSL_REJECT_UNAUTHORIZED=true`.
   - If your provider supplies a custom CA certificate, paste it (single-line with `\n` escapes) into `PGSSL_CA`.
4. Run non-destructive database migrations from a shell with `DATABASE_URL` set (also automated during Render startup):
   ```bash
   npm run migrate:status
   npm run migrate
   ```
   This applies migrations `001` through `003`, creates `schema_migrations`, creates `event_ticket_seq`, and establishes required unique constraints and B-Tree indexes without dropping existing data.
5. **Backups**: Schedule automated off-site logical backups (`pg_dump --format=custom`) before deployments and verify restoration periodically on staging.

---

## 3. Firebase Configuration Instructions

1. **Authentication Providers**:
   - In **Firebase Console → Authentication → Sign-in method**, enable **Email/Password** and **Google**.
   - Require email verification (enforced by both client UI and backend `requireVerifiedEmail` middleware).
2. **Authorized Domains**:
   - In **Firebase Console → Authentication → Settings → Authorized domains**, add your production Vercel domain (e.g. `<your-app>.vercel.app`) and any custom domain so Google Popup login (`signInWithPopup`) is permitted.
3. **Deploy Firestore & Storage Security Rules**:
   ```bash
   npm install -g firebase-tools
   firebase login
   firebase use <your-firebase-project-id>
   firebase deploy --only firestore:rules,storage
   ```
   This deploys [`firestore.rules`](./firestore.rules) and [`storage.rules`](./storage.rules) using [`firebase.json`](./firebase.json).
4. **Firebase Admin SDK Server Credentials**:
   - In **Firebase Console → Project Settings → Service Accounts**, click **Generate new private key**.
   - **DO NOT** save this JSON inside the repository.
   - Set either `FIREBASE_SERVICE_ACCOUNT_JSON` (full JSON or base64 JSON) OR `FIREBASE_CLIENT_EMAIL` + `FIREBASE_PRIVATE_KEY` (with `\n` escaped newlines) in Render's secret Environment Variables.

---

## 4. Backend Deployment Instructions (Render)

You can deploy directly using [`render.yaml`](./render.yaml) (Blueprint) or manually create a **Web Service**:

1. **Runtime**: Node (`>= 20.0.0`, defined in `package.json` `engines.node`).
2. **Build Command**:
   ```bash
   npm ci --omit=dev
   ```
3. **Start Command**:
   ```bash
   npm run migrate && npm start
   ```
4. **Health & Readiness Checks**:
   - **Health / Readiness Check Path**: `/api/ready` (verifies database readiness; returns `200 { status: "ready" }` or `503`).
   - Liveness probe is also available at `/api/health`.
5. **Required Render Environment Variables**:
   - `NODE_ENV=production`
   - `REQUIRE_POSTGRES=true`
   - `FORCE_HTTPS=true`
   - `TRUST_PROXY=1`
   - `PGSSL_REJECT_UNAUTHORIZED=true`
   - `CHECK_FIREBASE_REVOKED=true`
   - `DATABASE_URL=<your Neon/Supabase TLS URL>`
   - `CORS_ORIGIN=https://<your-vercel-domain>,https://<your-custom-domain>` (comma-separated, never `*`)
   - `ALLOWED_HOSTS=<your-render-service>.onrender.com`
   - `FIREBASE_PROJECT_ID=<your-firebase-project-id>`
   - `FIREBASE_SERVICE_ACCOUNT_JSON=<your service account JSON or base64>`
   - `ADMIN_EMAILS` / `ADMIN_UIDS` / `COORDINATOR_EMAILS` / `COORDINATOR_UIDS`
6. **Zero-Downtime Restarts**:
   - Render sends `SIGTERM` before replacing an instance. Express runs [`server/index.js`](./server/index.js) graceful shutdown (`server.close()`, `closeIdleConnections()`, drains PostgreSQL & Redis connections), and `startServer()` validates PostgreSQL connectivity before binding HTTP.

---

## 5. Frontend Deployment Instructions (Vercel)

1. Import the GitHub repository in **Vercel** (`Framework Preset: Vite`, configured in [`vercel.json`](./vercel.json)).
2. **Build Settings**:
   - Build Command: `npm run build`
   - Output Directory: `dist`
3. **Vercel Environment Variables**:
   - `VITE_API_BASE_URL=https://<your-render-backend>.onrender.com` (exact HTTPS origin, no trailing slash)
   - `VITE_FIREBASE_API_KEY=...`
   - `VITE_FIREBASE_AUTH_DOMAIN=...`
   - `VITE_FIREBASE_PROJECT_ID=...`
   - `VITE_FIREBASE_STORAGE_BUCKET=...`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID=...`
   - `VITE_FIREBASE_APP_ID=...`
   - `VITE_FIREBASE_MEASUREMENT_ID=...`
4. **Routing & Security Headers**:
   - [`vercel.json`](./vercel.json) routes SPA history paths (`/profile`, `/events/:id/register`, etc.) to `/index.html` while keeping `/api/*` excluded, enables HSTS, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, and immutable 1-year caching for hashed `/assets/*`.
5. After Vercel assigns your production URL, **immediately update `CORS_ORIGIN` on Render** and **Authorized Domains in Firebase Console** to match the exact production origin.

---

## 6. GitHub Deployment & Pre-Launch Checklist

- [ ] Run `npm run verify:prod` locally (`node --check server/index.js`, `npm test`, and `npm run build` all pass).
- [ ] Verify `.gitignore` blocks `.env`, `.env.*`, `data/`, `.vercel`, `*firebase-adminsdk*.json`, `serviceAccountKey*.json`, `*.pem`, `*.key`.
- [ ] Run `git status` and confirm zero secrets, credentials, or local runtime files are staged.
- [ ] Confirm `REQUIRE_POSTGRES=true` and `USE_MEMORY_DB` is unset in production.
- [ ] Confirm `CORS_ORIGIN` matches exact Vercel production domain(s) with `https://` and no trailing slash or wildcard `*`.
- [ ] Verify Render `/api/ready` returns `200 {"status":"ready"}` and `/api/health` returns `200 {"status":"healthy"}`.
- [ ] Run an end-to-end smoke check on deployed Vercel URL: Sign up / Google Sign-In → Email verification → Profile edit & refresh → Event registration → Digital ticket `Validate` → Logout.
