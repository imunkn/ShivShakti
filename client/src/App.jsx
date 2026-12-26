import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LoadingState } from './components/UI';
import AppLayout from './layouts/AppLayout';
import LoginPage from './pages/LoginPage';

// Route-based code splitting for heavy accounting & chart modules
const DashboardPage = lazy(() => import('./pages/DashboardPage'));
const MasterDataPage = lazy(() => import('./pages/MasterDataPage'));
const SalesEntryPage = lazy(() => import('./pages/SalesEntryPage'));
const SalesRegisterPage = lazy(() => import('./pages/SalesRegisterPage'));
const PurchaseEntryPage = lazy(() => import('./pages/PurchaseEntryPage'));
const PurchaseRegisterPage = lazy(() => import('./pages/PurchaseRegisterPage'));
const LedgerPage = lazy(() => import('./pages/LedgerPage'));
const MonthlyBillingPage = lazy(() => import('./pages/MonthlyBillingPage'));
const PaymentEntryPage = lazy(() => import('./pages/PaymentsPage').then((m) => ({ default: m.PaymentEntryPage })));
const PaymentHistoryPage = lazy(() => import('./pages/PaymentsPage').then((m) => ({ default: m.PaymentHistoryPage })));
const OutstandingPage = lazy(() => import('./pages/PaymentsPage').then((m) => ({ default: m.OutstandingPage })));
const AnalyticsPage = lazy(() => import('./pages/AnalyticsPage'));
const ReportsPage = lazy(() => import('./pages/ReportsPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));

function ProtectedRoute({ children }) {
  const { isAuthenticated, loading } = useAuth();
  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#F7F9FC]">
        <LoadingState message="Verifying secure session..." />
      </div>
    );
  }
  return isAuthenticated ? children : <Navigate to="/login" replace />;
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Suspense
          fallback={
            <div className="min-h-[60vh] flex items-center justify-center">
              <LoadingState message="Loading module..." />
            </div>
          }
        >
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route
              element={
                <ProtectedRoute>
                  <AppLayout />
                </ProtectedRoute>
              }
            >
              <Route path="/" element={<Navigate to="/dashboard" replace />} />
              <Route path="/dashboard" element={<DashboardPage />} />

              {/* Sales */}
              <Route path="/sales/new" element={<SalesEntryPage />} />
              <Route path="/sales" element={<SalesRegisterPage />} />
              <Route path="/billing" element={<MonthlyBillingPage />} />

              {/* Purchases */}
              <Route path="/purchases/new" element={<PurchaseEntryPage />} />
              <Route path="/purchases" element={<PurchaseRegisterPage />} />

              {/* Ledgers */}
              <Route path="/ledgers/company" element={<LedgerPage partyType="company" />} />
              <Route path="/ledgers/supplier" element={<LedgerPage partyType="supplier" />} />

              {/* Masters */}
              <Route path="/masters/companies" element={<MasterDataPage entity="companies" />} />
              <Route path="/masters/suppliers" element={<MasterDataPage entity="suppliers" />} />
              <Route path="/masters/materials" element={<MasterDataPage entity="materials" />} />
              <Route path="/masters/projects" element={<MasterDataPage entity="projects" />} />

              {/* Payments */}
              <Route path="/payments" element={<PaymentHistoryPage />} />
              <Route path="/payments/receive" element={<PaymentEntryPage direction="receive" />} />
              <Route path="/payments/make" element={<PaymentEntryPage direction="make" />} />
              <Route path="/payments/outstanding/receivables" element={<OutstandingPage type="receivables" />} />
              <Route path="/payments/outstanding/payables" element={<OutstandingPage type="payables" />} />

              {/* Analytics, Reports, Settings */}
              <Route path="/analytics" element={<AnalyticsPage />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="/settings" element={<SettingsPage />} />
            </Route>

            <Route path="*" element={<Navigate to="/dashboard" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
