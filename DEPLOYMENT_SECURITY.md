# Deployment Security Guide (`DEPLOYMENT_SECURITY.md`)

## 1. Required Vercel Environment Variables
Configure these in **Vercel → Project → Settings → Environment Variables** (Production & Preview) without surrounding quotes:

| Variable | Required | Description |
|---|---|---|
| `MONGODB_URI` | Yes | MongoDB Atlas connection string including `/shivshakti_enterprise?retryWrites=true&w=majority` |
| `JWT_SECRET` | Yes | Cryptographically random secret (>= 64 hex chars): `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `NODE_ENV` | Yes | `production` |
| `CLIENT_URL` | Recommended | Comma-separated trusted frontend URL(s), e.g. `https://shiv-shakti.vercel.app` |
| `COOKIE_SAMESITE` | Yes | `lax` (when frontend & `/api` share the same Vercel domain) or `none` (only if cross-domain) |
| `SETUP_SECRET` | Recommended | Optional secret required on `/api/auth/setup` if initializing a fresh database |

## 2. MongoDB Atlas Network & Database Access
- **Database User:** Create a dedicated Atlas user with `readWrite` permissions scoped only to the `shivshakti_enterprise` database (never reuse admin/root credentials).
- **Network Access:**
  - Prefer **Vercel Static IPs / Private Link** (available on Vercel Pro/Enterprise + Atlas M10+) rather than unrestricted `0.0.0.0/0` wherever your plan supports it.
  - On Vercel Hobby / Atlas M0 where dynamic IPs are used, restrict exposure via strong SCRAM-SHA-256 credentials and regular credential rotation.

## 3. Cookie & CSRF Configuration
- `sse_token` is `HttpOnly`, `Secure` (in production), `SameSite=lax`, `Path=/`.
- `sse_csrf` is paired with the `X-CSRF-Token` header on all state-changing cookie-authenticated requests.

## 4. Backup & Restore Security
- JSON backups (`/api/settings/backup`) contain full business financial records — store encrypted at rest and restrict access to `admin` role only.
- Restore (`/api/settings/restore`) is restricted to `admin` role, sanitized against NoSQL operators, and operates in non-destructive `merge` mode.

## 5. Secret Rotation Procedure
1. Generate a new `JWT_SECRET` and update it in Vercel Environment Variables (this invalidates all existing sessions on next deploy).
2. Rotate the MongoDB Atlas database user password in Atlas → Database Access, update `MONGODB_URI` in Vercel, and redeploy immediately.
3. Update local `.env` if used for seeding/maintenance (never commit `.env` to Git).
