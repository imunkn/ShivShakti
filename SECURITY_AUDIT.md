# SHIVSHAKTI ENTERPRISE — SECURITY AUDIT (`SECURITY_AUDIT.md`)

Audit Date: 2026-12-26  
Scope: Full-stack MERN + Vercel Serverless codebase (`api/`, `server/`, `client/`, `scripts/`, `vercel.json`, `package.json`)

---

## Findings Summary

| ID | Severity | Area | Affected File(s) | Status |
|---|---|---|---|---|
| SEC-01 | Critical | First-Time Admin Setup Race Condition | `server/controllers/authController.js` | Pending Fix |
| SEC-02 | High | No JWT Revocation on Password Change / Logout | `server/models/User.js`, `server/middleware/auth.js`, `server/controllers/authController.js` | Pending Fix |
| SEC-03 | High | Missing CSRF Protection for Cookie Auth | `server/app.js`, `client/src/services/api.js` | Pending Fix |
| SEC-04 | High | Missing Account Lockout & Password Complexity | `server/models/User.js`, `server/controllers/authController.js` | Pending Fix |
| SEC-05 | High | Unvalidated `PUT` & Restore Routes / Mass Assignment | `server/routes/index.js`, `server/controllers/salesController.js`, `purchaseController.js`, `settingsController.js` | Pending Fix |
| SEC-06 | High | Permissive Default Helmet Headers (No CSP/HSTS/Frameguard) | `server/app.js` | Pending Fix |
| SEC-07 | Medium | `/api/health` & 503 Exposing Internal Diagnostics in Prod | `server/routes/index.js`, `server/app.js` | Pending Fix |
| SEC-08 | Medium | Timing-Based Account Enumeration in Login | `server/controllers/authController.js` | Pending Fix |
| SEC-09 | Medium | Dependency Advisories (`mongoose`, `zod`, `react-router-dom`) | `package.json`, `client/package.json` | Mitigated / Documented |
| SEC-10 | Low | Missing Compound Indexes & Export Bounds | `server/models/*.js`, `server/controllers/*.js` | Pending Fix |

---

## Detailed Findings

### SEC-01 — First-Time Admin Setup Race Condition (Critical)
- **Affected file:** `server/controllers/authController.js` (`setupAdmin`)
- **Explanation:** `setupAdmin` checks `User.countDocuments() > 0` before calling `User.create()`. Two concurrent requests arriving when `userCount === 0` can both pass the check and create multiple admin accounts. Additionally, if `SETUP_SECRET` is configured in production, it is not checked.
- **Proposed fix:** Use an atomic `Counter.findOneAndUpdate({ key: 'admin_setup_lock' }, { $inc: { seq: 1 } }, { upsert: true, new: true })` lock so only `seq === 1` can initialize the admin account (and roll back the lock if validation fails), plus enforce `SETUP_SECRET` verification when `process.env.SETUP_SECRET` is set.
- **Verification method:** Automated concurrency test sending two simultaneous `POST /api/auth/setup` requests and asserting one succeeds (`201`) and one is rejected (`403`).

### SEC-02 — No JWT Revocation on Logout / Password Change / Reset (High)
- **Affected files:** `server/models/User.js`, `server/middleware/auth.js`, `server/controllers/authController.js`
- **Explanation:** JWTs remain valid until natural expiration (`1d` / `7d`) even after the user logs out, changes their password, or resets their password.
- **Proposed fix:** Add `tokenVersion` and `passwordChangedAt` to `User`. Include `tv: user.tokenVersion` in JWT claims, verify `decoded.tv === user.tokenVersion` in `requireAuth`, and increment `tokenVersion` on `logout`, `changePassword`, and `resetPassword`.
- **Verification method:** Unit/API test verifying a previously issued JWT is rejected with `401` after `logout` or `changePassword`.

### SEC-03 — Missing CSRF Protection on Cookie-Authenticated Mutations (High)
- **Affected files:** `server/app.js`, `client/src/services/api.js`
- **Explanation:** Browser sessions authenticate via the `sse_token` HTTP-only cookie. State-changing requests (`POST`, `PUT`, `PATCH`, `DELETE`) do not currently validate a CSRF token or anti-CSRF custom header.
- **Proposed fix:** Issue a readable `sse_csrf` cookie (SameSite=Lax, Secure in prod) and require `X-CSRF-Token` header matching `sse_csrf` (or `Authorization: Bearer` token for non-cookie API clients) on all state-changing `/api/*` requests except `/api/auth/login`, `/api/auth/setup`, `/api/auth/forgot-password`, `/api/auth/reset-password`, and `/api/auth/logout`.
- **Verification method:** Automated test asserting `POST /api/companies` with cookie auth and no `X-CSRF-Token` fails with `403`, and succeeds with matching header.

### SEC-04 — Missing Per-Account Brute-Force Lockout & Password Complexity (High)
- **Affected files:** `server/models/User.js`, `server/controllers/authController.js`
- **Explanation:** Rate limiting is IP-based (`25` requests / 15 min) without per-account lockout, and password validation only checks `min(8)` without `max(128)` or complexity rules.
- **Proposed fix:** Track `failedLoginAttempts` and `lockUntil` on `User` (lock for 15 minutes after 8 failed attempts, reset on successful login). Enforce `min(8).max(128)` and require uppercase, lowercase, and numeric/symbol characters for new/reset passwords.
- **Verification method:** Automated test verifying account locks after repeated invalid logins and rejects weak passwords.

### SEC-05 — Unvalidated `PUT` & Restore Routes / Mass Assignment (High)
- **Affected files:** `server/routes/index.js`, `server/controllers/salesController.js`, `server/controllers/purchaseController.js`, `server/controllers/settingsController.js`, `server/controllers/authController.js`
- **Explanation:** `PUT /api/sales/:id`, `PUT /api/purchases/:id`, `PUT /api/settings`, `POST /api/auth/change-password`, and `POST /api/settings/restore` do not use `validateBody(...)` Zod schemas.
- **Proposed fix:** Add explicit Zod schemas with strict whitelisted fields on all routes, disallow arbitrary keys, and sanitize all restored backup documents while restricting destructive `replace` mode unless explicitly confirmed.
- **Verification method:** Automated test sending unexpected/admin-escalation fields and invalid types, verifying `400` rejection or stripping.

### SEC-06 — Helmet CSP, HSTS, Referrer-Policy & Frameguard (High)
- **Affected file:** `server/app.js`
- **Explanation:** Helmet is initialized with only `crossOriginResourcePolicy`, leaving default CSP/HSTS/frameguard uncustomized for the Vite + Recharts + Vercel architecture.
- **Proposed fix:** Configure explicit `contentSecurityPolicy`, `frameguard: { action: 'deny' }`, `referrerPolicy: { policy: 'strict-origin-when-cross-origin' }`, `noSniff: true`, and `hsts` in production.
- **Verification method:** Inspect response headers on `/api/health` in automated test.

### SEC-07 — Public `/api/health` & 503 Exposing Internal Diagnostics in Production (Medium)
- **Affected files:** `server/routes/index.js`, `server/app.js`
- **Explanation:** `/api/health` exposes `envWarnings` and `db.error` publicly; `503` exposes `reason` in production.
- **Proposed fix:** In `NODE_ENV=production`, omit `envWarnings`, detailed `db.error`, and `503` `reason` from unauthenticated responses (log internally instead).
- **Verification method:** Automated test verifying `/api/health` in production mode does not leak `envWarnings` or internal error messages.

### SEC-08 — Timing-Based Account Enumeration in Login (Medium)
- **Affected file:** `server/controllers/authController.js`
- **Explanation:** When a user is not found, `login` returns immediately without running `bcrypt.compare`, creating a measurable timing difference vs existing accounts.
- **Proposed fix:** Run `bcrypt.compare(password, DUMMY_HASH)` when user is not found so response timing is uniform.
- **Verification method:** Code inspection and login failure test confirming uniform `401` response.

### SEC-09 — Dependency Audit Findings (Medium — Mitigated, Major Upgrades Deferred)
- **Affected files:** `package.json`, `client/package.json`
- **Explanation:** `npm audit` reports `zod <4.6.6` (high), `mongoose` (`mongodb` driver advisories, critical), and `react-router-dom <7.17` (high). All fixes require breaking major version upgrades (`zod@4.x`, `mongoose@9.x`, `react-router-dom@7.x`).
- **Mitigation:** Do not blindly force breaking major upgrades. Mitigate `zod` memory exhaustion via strict `.max()` bounds on all strings and arrays; mitigate `react-router` SSR advisories by running client-only SPA (`vite build`) without SSR hydration or untrusted redirect paths; keep `MONGODB_URI` strictly server-side from env vars.

### SEC-10 — Secret Scan of Git Repository
- **Result:** `git grep` across tracked files found **zero** real credentials (only placeholders in `.env.example`). `.env` is excluded by `.gitignore`.
- **Recommendation:** Rotate the MongoDB Atlas password previously shared during development before production go-live.
