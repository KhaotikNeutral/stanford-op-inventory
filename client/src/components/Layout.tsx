import React from 'react';
import { NavLink, useNavigate } from 'react-router-dom';
import {
  LayoutDashboard,
  Package,
  ClipboardCheck,
  QrCode,
  Printer,
  Mail,
  Settings,
  LogOut,
  Building2,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, sites, selectedSiteId, setSelectedSiteId, pendingOrdersCount, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const initials = user
    ? user.name
        .split(' ')
        .map((w) => w[0])
        .slice(0, 2)
        .join('')
        .toUpperCase()
    : 'OP';

  return (
    <div className="app-shell">
      {/* Desktop Sidebar */}
      <aside className="sidebar no-print">
        <div className="sidebar-brand">
          <div className="brand-mark">SHC</div>
          <div>
            <div className="brand-title">Stanford Health Care</div>
            <div className="brand-sub">O&amp;P Central Inventory</div>
          </div>
        </div>

        <nav className="sidebar-nav" aria-label="Main navigation">
          <div className="nav-section-label">Operations</div>
          <NavLink to="/" end className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <LayoutDashboard size={18} />
            <span>Logistics Overview</span>
          </NavLink>
          <NavLink to="/inventory" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <Package size={18} />
            <span>Inventory Catalog</span>
          </NavLink>
          <NavLink to="/orders" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <ClipboardCheck size={18} />
            <span>Order Approvals</span>
            {pendingOrdersCount > 0 && <span className="nav-badge">{pendingOrdersCount}</span>}
          </NavLink>

          <div className="nav-section-label">Floor &amp; Barcoding</div>
          <NavLink
            to="/scan"
            target="_blank"
            rel="noopener noreferrer"
            className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}
          >
            <QrCode size={18} />
            <span>QR Stock Scanner</span>
          </NavLink>
          <NavLink to="/labels" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <Printer size={18} />
            <span>QR Label Printer</span>
          </NavLink>

          <div className="nav-section-label">Monitoring &amp; Admin</div>
          <NavLink to="/alerts" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
            <Mail size={18} />
            <span>Par Alerts &amp; Audit</span>
          </NavLink>
          {user && (user.role === 'admin' || user.role === 'approver') && (
            <NavLink to="/settings" className={({ isActive }) => `nav-link ${isActive ? 'active' : ''}`}>
              <Settings size={18} />
              <span>Sites, Users &amp; SMTP</span>
            </NavLink>
          )}
        </nav>

        <div className="sidebar-footer">
          {user && (
            <>
              <div className="user-chip">
                <div className="user-avatar">{initials}</div>
                <div className="user-meta">
                  <div className="user-name">{user.name}</div>
                  <div className="user-role">{user.role}</div>
                </div>
              </div>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                style={{
                  width: '100%',
                  background: 'rgba(255,255,255,0.08)',
                  color: '#e2e8f0',
                  borderColor: 'rgba(255,255,255,0.14)',
                }}
                onClick={handleLogout}
              >
                <LogOut size={15} />
                Sign Out
              </button>
            </>
          )}
        </div>
      </aside>

      {/* Main Content Column */}
      <div className="main-area">
        <header className="topbar no-print">
          <div className="topbar-left">
            <div className="site-selector">
              <Building2 size={15} />
              <label htmlFor="global-site-filter" style={{ fontSize: 12, fontWeight: 600 }}>
                Hub:
              </label>
              <select
                id="global-site-filter"
                value={selectedSiteId ?? ''}
                onChange={(e) => setSelectedSiteId(e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">All SHC Hubs ({sites.length})</option>
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="topbar-right">
            <NavLink
              to="/scan"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary btn-sm"
              id="topbar-qr-scan-btn"
            >
              <QrCode size={15} />
              Scan QR Code
            </NavLink>
          </div>
        </header>

        <main className="page-content">{children}</main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="mobile-bottom-nav no-print" aria-label="Mobile navigation">
        <NavLink
          to="/scan"
          target="_blank"
          rel="noopener noreferrer"
          className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}
        >
          <QrCode size={20} />
          <span>Scan</span>
        </NavLink>
        <NavLink to="/" end className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}>
          <LayoutDashboard size={20} />
          <span>Home</span>
        </NavLink>
        <NavLink to="/inventory" className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}>
          <Package size={20} />
          <span>Items</span>
        </NavLink>
        <NavLink to="/orders" className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}>
          <ClipboardCheck size={20} />
          <span>Orders{pendingOrdersCount > 0 ? ` (${pendingOrdersCount})` : ''}</span>
        </NavLink>
        <NavLink to="/alerts" className={({ isActive }) => `mobile-nav-item ${isActive ? 'active' : ''}`}>
          <Mail size={20} />
          <span>Alerts</span>
        </NavLink>
      </nav>
    </div>
  );
};
