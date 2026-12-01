import { Navigate, Route, Routes } from 'react-router-dom';

import { RequireAuth } from './auth/RequireAuth';
import { AppShell } from './components/AppShell';
import { DashboardPage } from './pages/DashboardPage';
import { LoginPage } from './pages/LoginPage';
import { NewPaymentPage } from './pages/NewPaymentPage';
import { PaymentHistoryPage } from './pages/PaymentHistoryPage';

/**
 * The four routes of the app.
 *
 * `/login` is public. The other three need a session. The guard is a
 * navigation convenience; the server is the authority on what a user may
 * see.
 */
export function AppRoutes() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />

      <Route
        element={
          <RequireAuth>
            <AppShell />
          </RequireAuth>
        }
      >
        <Route path="/dashboard" element={<DashboardPage />} />
        <Route path="/payments/new" element={<NewPaymentPage />} />
        <Route path="/payments" element={<PaymentHistoryPage />} />
      </Route>

      <Route path="/" element={<Navigate to="/dashboard" replace />} />
      <Route path="*" element={<Navigate to="/dashboard" replace />} />
    </Routes>
  );
}
