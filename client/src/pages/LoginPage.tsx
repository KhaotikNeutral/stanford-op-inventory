import React, { useState } from 'react';
import { useNavigate, useLocation, Link } from 'react-router-dom';
import { KeyRound, Lock, QrCode, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const LoginPage: React.FC = () => {
  const { login, pinLogin } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from || '/';

  const [mode, setMode] = useState<'password' | 'pin'>('password');
  const [email, setEmail] = useState('admin@stanfordhealthcare.org');
  const [password, setPassword] = useState('admin123');
  const [pin, setPin] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handlePasswordSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await login(email, password);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePinSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await pinLogin(pin);
      navigate(from, { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PIN login failed');
    } finally {
      setSubmitting(false);
    }
  };

  const quickFill = (em: string, pw: string, staffPin: string) => {
    setEmail(em);
    setPassword(pw);
    setPin(staffPin);
    setError('');
  };

  return (
    <div className="login-shell">
      <div className="login-card">
        <div className="login-hero">
          <div className="brand-mark" style={{ width: 42, height: 42, fontSize: 13 }}>
            SHC
          </div>
          <h1>Stanford Health Care · O&amp;P Inventory</h1>
          <p>Centralized Orthotics &amp; Prosthetics Logistics, QR Tracking &amp; Order Approvals — 5 Clinical Hubs</p>
        </div>

        <div className="login-body">
          <div className="tabs" style={{ marginBottom: 18 }}>
            <button
              type="button"
              id="tab-password-login"
              className={`tab-btn ${mode === 'password' ? 'active' : ''}`}
              onClick={() => {
                setMode('password');
                setError('');
              }}
            >
              <Lock size={15} />
              Account Login
            </button>
            <button
              type="button"
              id="tab-pin-login"
              className={`tab-btn ${mode === 'pin' ? 'active' : ''}`}
              onClick={() => {
                setMode('pin');
                setError('');
              }}
            >
              <KeyRound size={15} />
              4-Digit Staff PIN
            </button>
          </div>

          {error && (
            <div className="alert-banner danger">
              <AlertCircle size={17} style={{ flexShrink: 0, marginTop: 1 }} />
              <span>{error}</span>
            </div>
          )}

          {mode === 'password' ? (
            <form onSubmit={handlePasswordSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="form-field">
                <label className="form-label" htmlFor="login-email">
                  Work Email
                </label>
                <input
                  id="login-email"
                  type="email"
                  className="input"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  autoComplete="email"
                />
              </div>
              <div className="form-field">
                <label className="form-label" htmlFor="login-password">
                  Password
                </label>
                <input
                  id="login-password"
                  type="password"
                  className="input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoComplete="current-password"
                />
              </div>
              <button
                type="submit"
                id="btn-login-submit"
                className="btn btn-primary btn-lg"
                disabled={submitting}
                style={{ width: '100%', marginTop: 4 }}
              >
                {submitting ? 'Signing in…' : 'Sign In to Central Portal'}
              </button>
            </form>
          ) : (
            <form onSubmit={handlePinSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="form-field">
                <label className="form-label" htmlFor="login-pin">
                  4-Digit Staff PIN (Fast Mobile Access)
                </label>
                <input
                  id="login-pin"
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4,6}"
                  maxLength={6}
                  className="input mono"
                  style={{ fontSize: 22, letterSpacing: '0.35em', textAlign: 'center', padding: '12px' }}
                  placeholder="••••"
                  value={pin}
                  onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                  required
                />
                <span className="form-help">
                  Sessions stay signed in on your phone — no Authenticator app required.
                </span>
              </div>
              <button
                type="submit"
                id="btn-pin-submit"
                className="btn btn-primary btn-lg"
                disabled={submitting || pin.length < 4}
                style={{ width: '100%' }}
              >
                {submitting ? 'Verifying PIN…' : 'Unlock with PIN'}
              </button>
            </form>
          )}

          <div style={{ marginTop: 14, textAlign: 'center' }}>
            <Link to="/scan" className="btn btn-ghost btn-sm" style={{ width: '100%' }}>
              <QrCode size={15} />
              Jump straight to Mobile QR Scanner
            </Link>
          </div>

          <div className="demo-accounts">
            <div style={{ fontSize: 12, fontWeight: 600, color: 'var(--text-muted)' }}>
              Seeded Stanford Health Care Role Accounts (click to fill):
            </div>
            <div className="demo-grid">
              <button
                type="button"
                className="demo-pill"
                onClick={() => quickFill('admin@stanfordhealthcare.org', 'admin123', '1001')}
              >
                <strong>Admin</strong>
                <span>PIN 1001</span>
              </button>
              <button
                type="button"
                className="demo-pill"
                onClick={() => quickFill('approver@stanfordhealthcare.org', 'approve123', '2002')}
              >
                <strong>Approver</strong>
                <span>PIN 2002</span>
              </button>
              <button
                type="button"
                className="demo-pill"
                onClick={() => quickFill('staff@stanfordhealthcare.org', 'staff123', '3003')}
              >
                <strong>CPO Staff</strong>
                <span>PIN 3003</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
