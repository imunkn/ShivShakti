# SHIVSHAKTI ENTERPRISE — PROJECT REQUIREMENTS

## 1. Overview
Internal MERN stack accounting and construction material trading management system for **SHIVSHAKTI ENTERPRISE**, designed to be deployed on **Vercel** (React/Vite static frontend + Express.js serverless API) with **MongoDB Atlas** as the permanent database.

Materials traded: Sand (Reti), Kapchi (Aggregate), Stone Chips, Steel Rods (Saliya), Cement, and custom construction materials.

## 2. Technology Stack
- **Frontend:** React 18, Vite, Tailwind CSS, React Router v6, React Hook Form, Zod, Axios, Recharts, Lucide React, react-hot-toast
- **Backend:** Node.js, Express.js (v4.21+), Mongoose (v8), Zod validation, decimal.js
- **Security:** JWT (HTTP-only cookies + Bearer fallback), bcryptjs, Helmet, CORS, express-rate-limit, custom NoSQL key sanitizer
- **Exports:** Server-side PDFKit (serverless-compatible), server-side & client-side CSV generation, print-optimized React views
- **Database:** MongoDB Atlas (Mongoose ODM with cached serverless connection pooling)
- **Deployment:** Vercel (`api/index.js` serverless entry + `client/dist` Vite build)

## 3. Architecture
```text
shivshakti-enterprise/
├── api/index.js                  # Vercel Serverless Express entry point
├── client/                       # React + Vite + Tailwind CSS frontend
│   ├── src/components/
│   ├── src/context/
│   ├── src/features/
│   ├── src/hooks/
│   ├── src/layouts/
│   ├── src/pages/
│   ├── src/services/
│   └── src/utils/
├── server/
│   ├── config/                   # Serverless DB pool & env loader
│   ├── controllers/              # REST API controllers
│   ├── middleware/               # Auth, error, validation, rate-limit, audit
│   ├── models/                   # 16 Mongoose collections
│   ├── routes/                   # /api/* Express routers
│   ├── services/                 # Calculation engine, counters, linked txns, ledgers
│   ├── utils/                    # Sanitizers, CSV/PDF exporters, errors
│   ├── app.js                    # Express app (no app.listen)
│   └── dev.js                    # Local dev server (app.listen)
├── scripts/seed.js               # Idempotent seed script
├── tests/                        # Unit & API tests (node:test)
├── vercel.json
├── package.json
├── .env.example
├── PROJECT_REQUIREMENTS.md
├── completed.md
└── README.md
```

## 4. Database Collections (MongoDB Atlas)
1. `users` — Auth accounts (admin/staff), bcrypt hashed passwords, reset tokens, roles
2. `companies` — Customer companies, GSTIN, state, credit period, opening balance
3. `suppliers` — Material suppliers, GSTIN, state, credit period, opening balance
4. `materials` — Material master, category, unit, default purchase/selling rates, active flag
5. `projects` — Company projects, location, dates, status
6. `saleschallans` — Daily sales challans (unique challan no, date, company, project, vehicle no, totals, billing/payment status)
7. `saleschallanitems` — Line items per sales challan (supplier, material, separate purchase & sales qty/rate/GST/discount, charges, linked purchase item ref, margin)
8. `purchasechallans` — Daily/independent & auto-linked purchase challans (unique no, date, supplier, project, vehicle no, linked sales ref, totals, payment status)
9. `purchasechallanitems` — Line items per purchase challan (material, qty, unit, rate, GST, discount, freight/other, allocated sales qty)
10. `salesinvoices` — Monthly billing invoices (unique invoice no, billing period, challan refs, grouped material rows, GST breakdown, due date, payment status)
11. `payments` — Incoming (company) and outgoing (supplier) payments, mode, reference, unallocated advance
12. `paymentallocations` — Allocation records linking payments to invoices, sales challans, or purchase challans
13. `expenses` — Additional freight/operational expenses linked optionally to challan/project
14. `gstconfigurations` — Business profile, GSTIN, state, default tax rates, challan/invoice numbering, financial year settings
15. `auditlogs` — Immutable audit trail of creates, edits, cancellations, logins, settings changes, and backups
16. `counters` — Atomic sequence generator for challan, purchase challan, invoice, and payment numbers

## 5. Core Functional Requirements Checklist
- [ ] Phase 1: Repo inspection, docs, MERN + Vercel config, Auth, Login landing page, Dashboard
- [ ] Phase 2: Master Data CRUD (Companies, Suppliers, Materials, Projects)
- [ ] Phase 3: Sales Entry (multi-item, mandatory date & vehicle no) & Sales Challan Register
- [ ] Phase 4: Automatic Supplier-Linked Purchase Entry (new linked, link existing, none) & Independent Purchase Entry
- [ ] Phase 5: Purchase Register, Company Ledger, Supplier Ledger
- [ ] Phase 6: Centralized Decimal-Safe GST & Calculation Engine (Inclusive/Exclusive, Fixed/% Discount, CGST/SGST/IGST)
- [ ] Phase 7: Payments (Receive/Make), Partial Payments, Advances, Allocations, Outstanding Balances
- [ ] Phase 8: Monthly Billing & Invoice Generation (custom date range, material grouping, duplicate billing prevention)
- [ ] Phase 9: Custom Date Range Filters, Grouping, Analytics, Profitability (actual linked + weighted average)
- [ ] Phase 10: 17 Reports, CSV export, Serverless PDF export, Print views
- [ ] Phase 11: Settings (Company Profile, GST, Numbering, Financial Year), Backup/Restore, Audit Logs, Security Hardening
- [ ] Phase 12: Production build checks, unit tests, Vercel config verification, README & deployment guide

## 6. API Namespace (`/api/*`)
- `/api/health`
- `/api/auth/*`
- `/api/dashboard/*`
- `/api/companies/*`
- `/api/suppliers/*`
- `/api/materials/*`
- `/api/projects/*`
- `/api/sales/*`
- `/api/purchases/*`
- `/api/invoices/*`
- `/api/payments/*`
- `/api/ledgers/*`
- `/api/analytics/*`
- `/api/reports/*`
- `/api/settings/*`
- `/api/audit-logs/*`
- `/api/expenses/*`

## 7. Design System
- Background: `#F7F9FC`
- Surface / Cards: `#FFFFFF`
- Primary Brand: `#0F2C59`
- Accent / CTA: `#F26419`
- Secondary / Steel: `#64748B`
- Text Primary: `#0F172A`

## 8. Key Financial Integrity Rules
1. Backend always recalculates and validates all monetary totals using `decimal.js`. Frontend previews are advisory only.
2. Separate purchase & selling quantities, units, rates, GST rates, GST modes, and discounts.
3. Prevent duplicate purchase allocation when linking existing purchases.
4. Prevent duplicate billing of sales challans across monthly invoices.
5. Never silently hard-delete finalized financial records — use safe cancellation/reversal status with audit trail and link integrity maintenance.
6. Mandatory `date` and `vehicleNumber` stored permanently and shown in all registers, ledgers, reports, and PDFs.
