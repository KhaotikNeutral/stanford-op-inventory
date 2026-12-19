import React from 'react';
import { BrowserRouter, HashRouter, Link, Navigate, Route, Routes, useLocation } from 'react-router-dom';
import { AuthProvider, useAuth } from './context/AuthContext';
import { IS_STATIC_DEMO } from './api';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { InventoryPage } from './pages/InventoryPage';
import { OrdersPage } from './pages/OrdersPage';
import { ScanPage } from './pages/ScanPage';
import { LabelsPage } from './pages/LabelsPage';
import { AlertsPage } from './pages/AlertsPage';
import { SettingsPage } from './pages/SettingsPage';

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div style={{ display: 'flex', minHeight: '100vh', alignItems: 'center', justifyContent: 'center', color: '#475569' }}>
        Loading Stanford Health Care O&amp;P Inventory…
      </div>
    );
  }
  if (!user) {
    return <Navigate to="/login" state={{ from: location.pathname + location.search }} replace />;
  }
  return <Layout>{children}</Layout>;
};

// Mobile QR scan routes work both when logged in (inside Layout) AND when scanned cold on a phone (with inline 4-digit PIN)
const ScanWrapper: React.FC = () => {
  const { user, loading } = useAuth();
  if (loading) {
    return (
      <div style={{ display: 'flex', minHeight: '100vh', alignItems: 'center', justifyContent: 'center' }}>
        Loading QR Scanner…
      </div>
    );
  }
  if (user) {
    return (
      <Layout>
        <ScanPage />
      </Layout>
    );
  }
  return (
    <div style={{ minHeight: '100vh', background: 'var(--bg-canvas)' }}>
      <header
        style={{
          background: 'var(--navy-900)',
          color: '#ffffff',
          padding: '12px 16px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <div className="brand-mark" style={{ width: 32, height: 32, fontSize: 11 }}>
            SHC
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700, lineHeight: 1.2 }}>Stanford Health Care</div>
            <div style={{ fontSize: 11, color: '#cbd5e1' }}>O&amp;P Central Inventory</div>
          </div>
        </div>
        <Link
          to="/login"
          className="btn btn-secondary btn-sm"
          style={{ background: 'rgba(255,255,255,0.12)', color: '#fff', borderColor: 'rgba(255,255,255,0.2)' }}
        >
          Central Portal
        </Link>
      </header>
      <div style={{ padding: '18px 14px 40px' }}>
        <ScanPage />
      </div>
    </div>
  );
};

export function App() {
  const Router = IS_STATIC_DEMO ? HashRouter : BrowserRouter;
  return (
    <AuthProvider>
      <Router>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route path="/scan" element={<ScanWrapper />} />
          <Route path="/scan/:code" element={<ScanWrapper />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <DashboardPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/inventory"
            element={
              <ProtectedRoute>
                <InventoryPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/orders"
            element={
              <ProtectedRoute>
                <OrdersPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/labels"
            element={
              <ProtectedRoute>
                <LabelsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/alerts"
            element={
              <ProtectedRoute>
                <AlertsPage />
              </ProtectedRoute>
            }
          />
          <Route
            path="/settings"
            element={
              <ProtectedRoute>
                <SettingsPage />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Router>
    </AuthProvider>
  );
}

export default App;
