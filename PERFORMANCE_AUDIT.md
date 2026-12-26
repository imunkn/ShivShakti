# SHIVSHAKTI ENTERPRISE — PERFORMANCE AUDIT (`PERFORMANCE_AUDIT.md`)

Audit Date: 2026-12-26  
Baseline Measurements:
- `npm.cmd run build`: `4.00s`, `2,079` modules
  - `dist/index.html`: `0.82 kB`
  - `dist/assets/index-*.css`: `29.82 kB` (`5.78 kB` gzip)
  - `dist/assets/vendor-*.js`: `165.68 kB` (`54.21 kB` gzip)
  - `dist/assets/index-*.js`: `309.58 kB` (`80.92 kB` gzip)
  - `dist/assets/charts-*.js`: `435.32 kB` (`116.61 kB` gzip)
- `npm.cmd test`: `10 / 10` passed in `735 ms`

---

## Findings Summary

| ID | Severity | Area | Affected File(s) | Status |
|---|---|---|---|---|
| PERF-01 | High | Eager Loading of All 14 Pages & Recharts in Main Bundle | `client/src/App.jsx` | Pending Fix |
| PERF-02 | High | Dashboard Executes 28 Separate DB Queries per Request | `server/controllers/dashboardController.js` | Pending Fix |
| PERF-03 | High | Repeated Master Data Fetches Across Pages | `client/src/services/api.js`, `client/src/pages/*.jsx` | Pending Fix |
| PERF-04 | Medium | Unbounded Export Queries Without `.select()` Projections | `server/controllers/salesController.js`, `purchaseController.js` | Pending Fix |
| PERF-05 | Medium | Missing Compound Indexes on Ledger / Payment / Invoice Queries | `server/models/*.js` | Pending Fix |
| PERF-06 | Medium | No Dashboard Skeleton / ErrorBoundary | `client/src/pages/DashboardPage.jsx`, `client/src/App.jsx` | Pending Fix |

---

## Detailed Findings

### PERF-01 — No Route-Based Code Splitting (High)
- **Affected file:** `client/src/App.jsx`
- **Explanation:** All 14 page components (including `DashboardPage` and `AnalyticsPage` which import `recharts`) are statically imported in `App.jsx`, forcing the browser to download and parse `309.58 KB` app JS + `435.32 KB` Recharts before rendering `/login`.
- **Proposed fix:** Use `React.lazy()` for all authenticated pages wrapped in `<Suspense fallback={<PageLoader />}>` and an `<ErrorBoundary>`.
- **Verification method:** Compare `vite build` initial entry chunk sizes before and after.

### PERF-02 — 28 Parallel DB Queries in `getDashboardSummary` (High)
- **Affected file:** `server/controllers/dashboardController.js`
- **Explanation:** Every dashboard load fires 28 separate Mongoose queries/aggregations (3 separate `SalesChallan` sums, 3 separate `PurchaseChallan` sums, etc.) with no caching.
- **Proposed fix:** Combine `SalesChallan` today/month/total/monthlyTrend/companyWise/projectWise into a single `$facet` aggregation; combine `PurchaseChallan` today/month/total/monthlyTrend/supplierWise into a single `$facet` aggregation; combine `Payment` received/paid/monthlyTrend into a single `$facet` aggregation. Add a 20-second TTL in-memory cache invalidated on any write mutation.
- **Verification method:** Measure aggregation count reduction and dashboard controller response time.

### PERF-03 — Duplicate Master Data Fetches & Missing Client GET Cache (High)
- **Affected files:** `client/src/services/api.js`, pages fetching `/companies?all=true`, `/suppliers?all=true`, `/materials?all=true`, `/projects?all=true`
- **Explanation:** Navigating between `SalesEntryPage`, `SalesRegisterPage`, `MonthlyBillingPage`, `LedgerPage`, and `ReportsPage` re-fetches identical master lists from Atlas every time.
- **Proposed fix:** Add an in-flight request deduplicator and short-TTL (30s) `cachedGet()` helper in `client/src/services/api.js` with automatic cache invalidation on `POST`/`PUT`/`DELETE` to master endpoints.
- **Verification method:** Unit test / inspection confirming duplicate concurrent `cachedGet` calls issue only 1 network request and invalidate on mutation.

### PERF-04 — Unbounded Exports & Missing Projections (Medium)
- **Affected files:** `server/controllers/salesController.js`, `server/controllers/purchaseController.js`
- **Explanation:** `exportSalesRegister` and `exportPurchaseRegister` fetch unlimited documents with all fields into memory before generating CSV/PDF.
- **Proposed fix:** Apply `.select(...)` projections to load only required export fields and cap synchronous exports at `10,000` rows to protect serverless memory (`1024 MB`).

### PERF-05 — Missing Compound Indexes (Medium)
- **Affected files:** `server/models/SalesInvoice.js`, `server/models/Payment.js`, `server/models/PurchaseChallan.js`, `server/models/SalesChallan.js`
- **Explanation:** Frequent queries filter by `{ company, status, paymentStatus }`, `{ supplier, status, paymentStatus }`, and `{ company, direction, status, date }`.
- **Proposed fix:** Add targeted compound indexes matching actual controller queries.
