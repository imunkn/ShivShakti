import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { useAuth } from './context/AuthContext';
import AppLayout from './layouts/AppLayout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './pages/DashboardPage';
import MasterDataPage from './pages/MasterDataPage';
import SalesEntryPage from './pages/SalesEntryPage';
import SalesRegisterPage from './pages/SalesRegisterPage';
import PurchaseEntryPage from './pages/PurchaseEntryPage';
import PurchaseRegisterPage from './pages/PurchaseRegisterPage';
import LedgerPage from './pages/LedgerPage';
import MonthlyBillingPage from './pages/MonthlyBillingPage';
import { PaymentEntryPage, PaymentHistoryPage, OutstandingPage } from './pages/PaymentsPage';
import AnalyticsPage from './pages/AnalyticsPage';
import ReportsPage from './pages/ReportsPage';
import SettingsPage from './pages/SettingsPage';
import { LoadingState } from './components/UI';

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
    <BrowserRouter>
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
    </BrowserRouter>
  );
}
