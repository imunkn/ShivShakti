# SHIVSHAKTI ENTERPRISE — MERN Stack Accounting & Material Trading System

Production-ready, **Vercel-deployable** internal MERN stack application for managing construction material trading (Sand / Reti, Kapchi / Aggregate, Stone Chips, Steel Rods / Saliya, Cement, and custom materials).

## Features
- **Authentication & Security:** JWT (HTTP-only cookies + Bearer fallback), bcryptjs hashing, Helmet, CORS restrictions, rate limiting, NoSQL operator sanitization, first-time Admin setup, password reset flow, and audit logging.
- **Dashboard:** Real-time Sales/Purchase/Business overviews and interactive charts (Monthly trend, Material-wise sales, Outstanding comparison, Payment collection vs paid, Top companies/suppliers/projects).
- **Master Data CRUD:** Companies, Suppliers, Materials (Ton/Brass/CFT/CBM/KG/Bag/Piece/Custom), Projects.
- **Daily Sales Entry + Automatic Linked Purchases:** Multi-item challan entry, mandatory date & vehicle number, searchable dropdowns, automatic historical supplier purchase rate suggestions, 3 link modes (`Create New Linked Purchase`, `Link to Existing Purchase`, `No Linked Purchase`), separate purchase & sales rates/GST/discounts, transport/other charges, and live margin preview.
- **Independent Purchase Entry & Registers:** Complete Sales & Purchase registers with search, filters, sorting, pagination, safe cancellation, CSV & PDF exports.
- **Centralized Decimal-Safe GST Engine:** `decimal.js` precision on backend, GST Inclusive & Exclusive, fixed/% discounts (pre-GST), automatic intra-state (CGST+SGST) vs inter-state (IGST) split.
- **Company & Supplier Ledgers:** Opening balance, daily transactions, payments, running balances, CSV/PDF/Print.
- **Monthly Billing & Invoices:** Fetch unbilled challans by custom date range, material-wise grouping (different rates kept separate), duplicate billing prevention, Tax Invoice PDF/CSV/Print, safe invoice cancellation.
- **Payments & Outstanding:** Receive/Make payments, partial payments, advances, invoice/challan allocation, duplicate prevention (`idempotencyKey` + reference check), Receivables & Payables tracking.
- **Analytics, Profitability & 17 Reports:** Material, Supplier, Company, Project, Vehicle analytics, realized vs estimated profitability, and all 17 reports exportable as CSV, PDF, and Print.
- **Settings & Backup:** Business profile, GST defaults, document prefixes, financial year, full JSON backup & safe merge restore, audit logs.

## Local Development

1. **Install dependencies** (note: on Windows PowerShell with restricted script policy, use `npm.cmd`):
   ```bash
   npm install
   npm --prefix client install
   ```

2. **Configure environment variables:**
   Copy `.env.example` to `.env` and fill in your MongoDB Atlas `MONGODB_URI` and a strong `JWT_SECRET`.

3. **Optional — Seed initial admin & default construction materials:**
   ```bash
   npm run seed
   ```
   *(Alternatively, on an empty database, visiting the login page automatically offers the First-Time Admin Setup screen.)*

4. **Run locally:**
   - Terminal 1 (Express API): `npm run dev` (runs on `http://localhost:5000`)
   - Terminal 2 (Vite React Client): `npm run dev:client` (runs on `http://localhost:5173`, proxies `/api` to `:5000`)

5. **Run tests & production build:**
   ```bash
   npm test
   npm run build
   ```

## Deploying to Vercel

1. Push this repository to GitHub.
2. Import the repository in **Vercel → Add New Project**.
3. `vercel.json` is pre-configured with:
   - `installCommand`: `npm install && npm --prefix client install`
   - `buildCommand`: `npm --prefix client run build`
   - `outputDirectory`: `client/dist`
   - Serverless Express function: `api/index.js` mapped to `/api/(.*)`
   - SPA fallback rewrite so refreshing any React Router route works without 404.
4. Add Environment Variables in **Vercel Project Settings → Environment Variables**:
   - `MONGODB_URI` (MongoDB Atlas connection string; allow `0.0.0.0/0` or Vercel IP access in Atlas Network Access)
   - `JWT_SECRET` (strong random secret, 32+ chars)
   - `NODE_ENV=production`
   - `CLIENT_URL` (your deployed Vercel URL, e.g. `https://shivshakti-enterprise.vercel.app`)
   - `COOKIE_SAMESITE=lax`
5. Click **Deploy** and verify `/api/health` returns JSON with `db.state: "connected"`.
"# ShivShakti" 
"# ShivShakti" 
