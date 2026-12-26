# Security Policy (`SECURITY.md`)

## Supported Versions
Only the latest `main` branch deployment of **SHIVSHAKTI ENTERPRISE** is actively maintained with security updates.

## Security Architecture Highlights
- **Authentication:** `bcryptjs` (cost 12), per-account brute-force lockout (8 failed attempts / 15-minute lock), constant-time timing-safe login failure handling, JWT with `tokenVersion` & `passwordChangedAt` revocation, HTTP-only `sse_token` cookie + double-submit `sse_csrf` / `X-CSRF-Token` protection.
- **Authorization:** Backend-enforced `requireAuth` and `requireRole('admin', 'accountant')` on all financial cancellations, deletions, settings, audit logs, and backups.
- **Input & Query Safety:** Recursive NoSQL operator sanitization (`$` and `.` key stripping), `escapeRegex` for search filters, and strict Zod request validation.
- **Headers & CORS:** Helmet CSP, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, HSTS in production, and origin-restricted CORS with credentials.
- **Financial Integrity:** Authoritative decimal-safe backend calculations (`decimal.js`), duplicate billing & payment prevention, and non-destructive cancellations with `AuditLog` tracking.

## Reporting a Vulnerability
If you discover a security vulnerability, **do not** open a public GitHub issue with exploit details. Report it privately to the repository administrator with:
1. Affected endpoint or component
2. Reproduction steps or proof of concept
3. Potential impact and suggested remediation
