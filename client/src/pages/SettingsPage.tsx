import React, { useEffect, useState } from 'react';
import {
  Mail,
  Building2,
  Users,
  Send,
  Plus,
  CheckCircle2,
  KeyRound,
  Trash2,
  AlertTriangle,
  X,
} from 'lucide-react';
import { apiRequest } from '../api';
import type { AppSettings, Site, UserAccount, UserRole } from '../types';
import { useAuth } from '../context/AuthContext';

export const SettingsPage: React.FC = () => {
  const { user, refreshSites } = useAuth();
  const isAdmin = user?.role === 'admin';

  const [tab, setTab] = useState<'smtp' | 'sites' | 'users'>('smtp');
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [smtpPassInput, setSmtpPassInput] = useState('');
  const [testEmail, setTestEmail] = useState('');
  const [sites, setSites] = useState<Site[]>([]);
  const [users, setUsers] = useState<UserAccount[]>([]);
  const [banner, setBanner] = useState<{ type: 'ok' | 'danger'; text: string } | null>(null);

  // Add Site Form
  const [newSite, setNewSite] = useState({
    code: '',
    name: '',
    address: '',
    default_alert_email: '',
  });

  // Add User Form
  const [newUser, setNewUser] = useState({
    name: '',
    email: '',
    password: '',
    role: 'staff' as UserRole,
    site_id: '',
    pin: '',
  });

  // Remove User Confirmation Modal
  const [removingUser, setRemovingUser] = useState<UserAccount | null>(null);
  const [confirmRemoveName, setConfirmRemoveName] = useState('');
  const [removingBusy, setRemovingBusy] = useState(false);
  const [removeError, setRemoveError] = useState('');

  const loadAll = async () => {
    const [sRes, siteRes] = await Promise.all([
      apiRequest<{ settings: AppSettings }>('/api/settings'),
      apiRequest<{ sites: Site[] }>('/api/sites'),
    ]);
    setSettings(sRes.settings);
    setTestEmail((prev) => prev || sRes.settings.default_alert_email || 'op-purchasing@stanfordhealthcare.org');
    setSites(siteRes.sites);
    if (isAdmin) {
      const uRes = await apiRequest<{ users: UserAccount[] }>('/api/users');
      setUsers(uRes.users);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    setBanner(null);
    try {
      await apiRequest('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          ...settings,
          smtp_pass: smtpPassInput,
        }),
      });
      setSmtpPassInput('');
      setBanner({ type: 'ok', text: 'Central server & SMTP alert settings saved.' });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'danger', text: err instanceof Error ? err.message : 'Save failed' });
    }
  };

  const handleTestEmail = async () => {
    setBanner(null);
    try {
      const res = await apiRequest<{ result: { deliveryStatus: string; recipientEmail: string; errorMessage: string } }>(
        '/api/alerts/test',
        {
          method: 'POST',
          body: JSON.stringify({ recipient_email: testEmail }),
        }
      );
      if (res.result.deliveryStatus === 'sent') {
        setBanner({ type: 'ok', text: `Test alert sent live via SMTP to ${res.result.recipientEmail}!` });
      } else if (res.result.deliveryStatus === 'logged_preview') {
        setBanner({
          type: 'ok',
          text: `Test alert logged in Email Alert Outbox for ${res.result.recipientEmail} (configure SMTP Host above to send external emails).`,
        });
      } else {
        setBanner({ type: 'danger', text: `SMTP error: ${res.result.errorMessage}` });
      }
    } catch (err) {
      setBanner({ type: 'danger', text: err instanceof Error ? err.message : 'Test failed' });
    }
  };

  const handleAddSite = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    try {
      await apiRequest('/api/sites', {
        method: 'POST',
        body: JSON.stringify(newSite),
      });
      setNewSite({ code: '', name: '', address: '', default_alert_email: '' });
      setBanner({ type: 'ok', text: 'New O&P clinic/lab site added.' });
      await Promise.all([loadAll(), refreshSites()]);
    } catch (err) {
      setBanner({ type: 'danger', text: err instanceof Error ? err.message : 'Failed to add site' });
    }
  };

  const handleAddUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setBanner(null);
    try {
      await apiRequest('/api/users', {
        method: 'POST',
        body: JSON.stringify({
          name: newUser.name,
          email: newUser.email,
          password: newUser.password,
          role: newUser.role,
          site_id: newUser.site_id ? Number(newUser.site_id) : null,
          pin: newUser.pin,
        }),
      });
      setNewUser({ name: '', email: '', password: '', role: 'staff', site_id: '', pin: '' });
      setBanner({ type: 'ok', text: 'Staff account created.' });
      await loadAll();
    } catch (err) {
      setBanner({ type: 'danger', text: err instanceof Error ? err.message : 'Failed to create user' });
    }
  };

  const openRemoveUserModal = (target: UserAccount) => {
    setRemovingUser(target);
    setConfirmRemoveName('');
    setRemoveError('');
  };

  const closeRemoveUserModal = () => {
    if (removingBusy) return;
    setRemovingUser(null);
    setConfirmRemoveName('');
    setRemoveError('');
  };

  const handleConfirmRemoveUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!removingUser) return;
    if (confirmRemoveName.trim() !== removingUser.name.trim()) {
      setRemoveError("Please enter the employee's exact full name to confirm.");
      return;
    }
    setRemovingBusy(true);
    setRemoveError('');
    setBanner(null);
    try {
      await apiRequest(`/api/users/${removingUser.id}`, {
        method: 'DELETE',
        body: JSON.stringify({ confirm_name: confirmRemoveName.trim() }),
      });
      const removedName = removingUser.name;
      const removedEmail = removingUser.email;
      setRemovingUser(null);
      setConfirmRemoveName('');
      setBanner({ type: 'ok', text: `Removed user account for ${removedName} (${removedEmail}).` });
      await loadAll();
    } catch (err) {
      setRemoveError(err instanceof Error ? err.message : 'Failed to remove user');
    } finally {
      setRemovingBusy(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Central Server Administration</h1>
          <p className="page-subtitle">
            Configure SMTP low-stock alert delivery, QR code base URL, multi-site O&amp;P facilities, and staff PINs.
          </p>
        </div>
      </div>

      {banner && (
        <div className={`alert-banner ${banner.type}`}>
          <CheckCircle2 size={16} />
          <span>{banner.text}</span>
        </div>
      )}

      <div className="tabs">
        <button
          type="button"
          className={`tab-btn ${tab === 'smtp' ? 'active' : ''}`}
          onClick={() => setTab('smtp')}
        >
          <Mail size={15} /> SMTP &amp; QR URL Settings
        </button>
        <button
          type="button"
          className={`tab-btn ${tab === 'sites' ? 'active' : ''}`}
          onClick={() => setTab('sites')}
        >
          <Building2 size={15} /> O&amp;P Sites ({sites.length})
        </button>
        {isAdmin && (
          <button
            type="button"
            className={`tab-btn ${tab === 'users' ? 'active' : ''}`}
            onClick={() => setTab('users')}
          >
            <Users size={15} /> Staff Accounts &amp; PINs ({users.length})
          </button>
        )}
      </div>

      {tab === 'smtp' && settings && (
        <div className="grid-2">
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Server, QR URL &amp; SMTP Configuration</h2>
            </div>
            <form onSubmit={handleSaveSettings}>
              <div className="card-body">
                <div className="form-grid">
                  <div className="form-field full">
                    <label className="form-label">Organization Name</label>
                    <input
                      className="input"
                      disabled={!isAdmin}
                      value={settings.organization_name}
                      onChange={(e) => setSettings({ ...settings, organization_name: e.target.value })}
                    />
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Public Server Base URL (Encoded in Printable QR Codes)</label>
                    <input
                      className="input mono"
                      disabled={!isAdmin}
                      placeholder="https://inventory.yourclinic.org"
                      value={settings.public_base_url}
                      onChange={(e) => setSettings({ ...settings, public_base_url: e.target.value })}
                    />
                    <span className="form-help">
                      Set this to your central server&apos;s domain or internal LAN address so employee phones open the scan page directly.
                    </span>
                  </div>
                  <div className="form-field full">
                    <label className="form-label">Global Fallback Low-Stock Alert Email</label>
                    <input
                      type="email"
                      className="input"
                      disabled={!isAdmin}
                      value={settings.default_alert_email}
                      onChange={(e) => setSettings({ ...settings, default_alert_email: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">SMTP Host (e.g. smtp.office365.com)</label>
                    <input
                      className="input mono"
                      disabled={!isAdmin}
                      placeholder="Leave blank for Preview Outbox mode"
                      value={settings.smtp_host}
                      onChange={(e) => setSettings({ ...settings, smtp_host: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">SMTP Port</label>
                    <input
                      className="input mono"
                      disabled={!isAdmin}
                      value={settings.smtp_port}
                      onChange={(e) => setSettings({ ...settings, smtp_port: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">SMTP Username</label>
                    <input
                      className="input"
                      disabled={!isAdmin}
                      value={settings.smtp_user}
                      onChange={(e) => setSettings({ ...settings, smtp_user: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">
                      SMTP Password {settings.smtp_pass_configured ? '(Configured)' : ''}
                    </label>
                    <input
                      type="password"
                      className="input"
                      disabled={!isAdmin}
                      placeholder={settings.smtp_pass_configured ? '•••••••• (unchanged)' : 'Enter SMTP password'}
                      value={smtpPassInput}
                      onChange={(e) => setSmtpPassInput(e.target.value)}
                    />
                  </div>
                  <div className="form-field full">
                    <label className="form-label">From Header</label>
                    <input
                      className="input"
                      disabled={!isAdmin}
                      value={settings.smtp_from}
                      onChange={(e) => setSettings({ ...settings, smtp_from: e.target.value })}
                    />
                  </div>

                  {/* Low-Stock Alert Anti-Spam Policy */}
                  <div
                    className="form-field full"
                    style={{
                      marginTop: 6,
                      paddingTop: 14,
                      borderTop: '1px solid var(--border-subtle)',
                    }}
                  >
                    <div style={{ fontSize: 13.5, fontWeight: 700, color: 'var(--text-primary)' }}>
                      Low-Stock Alert Anti-Spam Protection
                    </div>
                    <div className="form-help" style={{ marginTop: 2 }}>
                      Prevent duplicate emails and bogus orders when staff accidentally enter a wrong count and correct it shortly after.
                    </div>
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="setting-alert-grace">
                      Grace Period Before Sending (Minutes)
                    </label>
                    <input
                      id="setting-alert-grace"
                      type="number"
                      min={0}
                      max={120}
                      className="input mono"
                      disabled={!isAdmin}
                      value={settings.alert_grace_minutes ?? '10'}
                      onChange={(e) => setSettings({ ...settings, alert_grace_minutes: e.target.value })}
                    />
                    <span className="form-help">
                      Delays both the email alert and auto-pending order so quick typos self-cancel (0 = send immediately).
                    </span>
                  </div>
                  <div className="form-field">
                    <label className="form-label" htmlFor="setting-alert-cooldown">
                      Per-Item Alert Cooldown (Hours)
                    </label>
                    <input
                      id="setting-alert-cooldown"
                      type="number"
                      min={0}
                      max={168}
                      className="input mono"
                      disabled={!isAdmin}
                      value={settings.alert_cooldown_hours ?? '24'}
                      onChange={(e) => setSettings({ ...settings, alert_cooldown_hours: e.target.value })}
                    />
                    <span className="form-help">
                      Max 1 alert email per item during this window (resets immediately when a refill order is received).
                    </span>
                  </div>
                  <div className="form-field full">
                    <label
                      htmlFor="setting-suppress-open-order"
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 9,
                        cursor: isAdmin ? 'pointer' : 'default',
                        fontSize: 13.5,
                        fontWeight: 600,
                      }}
                    >
                      <input
                        id="setting-suppress-open-order"
                        type="checkbox"
                        disabled={!isAdmin}
                        checked={(settings.suppress_alerts_with_open_order ?? 'true') !== 'false'}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            suppress_alerts_with_open_order: e.target.checked ? 'true' : 'false',
                          })
                        }
                      />
                      <span>Suppress new low-stock alert emails while a refill order is already open</span>
                    </label>
                    <span className="form-help">
                      Prevents repeat emails when stock bounces while a Pending, Approved, or Ordered refill is in progress.
                    </span>
                  </div>
                </div>
                {isAdmin && (
                  <div style={{ marginTop: 18 }}>
                    <button type="submit" id="btn-save-server-settings" className="btn btn-primary">
                      Save Server Settings
                    </button>
                  </div>
                )}
              </div>
            </form>
          </section>

          <section className="card" style={{ alignSelf: 'start' }}>
            <div className="card-header">
              <h2 className="card-title">Test Low-Stock Alert Email Delivery</h2>
            </div>
            <div className="card-body">
              <p style={{ marginTop: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
                Send a test email to verify SMTP delivery. If no SMTP host is set, the email is recorded in the{' '}
                <strong>Par Alerts &amp; Audit</strong> outbox so you can preview its exact HTML layout.
              </p>
              <div className="form-field" style={{ marginBottom: 12 }}>
                <label className="form-label">Recipient Email</label>
                <input
                  type="email"
                  className="input"
                  value={testEmail}
                  onChange={(e) => setTestEmail(e.target.value)}
                />
              </div>
              <button type="button" className="btn btn-secondary" onClick={handleTestEmail}>
                <Send size={15} /> Send Verification Alert
              </button>
            </div>
          </section>
        </div>
      )}

      {tab === 'sites' && (
        <div className="grid-2">
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Connected O&amp;P Clinic &amp; Lab Sites</h2>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Facility Name</th>
                    <th>Default Par Alert Email</th>
                  </tr>
                </thead>
                <tbody>
                  {sites.map((s) => (
                    <tr key={s.id}>
                      <td className="mono" style={{ fontWeight: 700 }}>
                        {s.code}
                      </td>
                      <td>
                        <div className="item-cell-title">{s.name}</div>
                        <div className="item-cell-sub">{s.address || '—'}</div>
                      </td>
                      <td className="mono" style={{ fontSize: 12.5 }}>
                        {s.default_alert_email}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {isAdmin && (
            <section className="card" style={{ alignSelf: 'start' }}>
              <div className="card-header">
                <h2 className="card-title">Add New Clinic / Warehouse Site</h2>
              </div>
              <form onSubmit={handleAddSite}>
                <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  <div className="form-field">
                    <label className="form-label">Hub Code (2–10 chars, e.g. SNJ)</label>
                    <input
                      className="input mono"
                      required
                      value={newSite.code}
                      onChange={(e) => setNewSite({ ...newSite, code: e.target.value.toUpperCase() })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Facility Name</label>
                    <input
                      className="input"
                      required
                      placeholder="Stanford Health Care — San Jose"
                      value={newSite.name}
                      onChange={(e) => setNewSite({ ...newSite, name: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Address</label>
                    <input
                      className="input"
                      value={newSite.address}
                      onChange={(e) => setNewSite({ ...newSite, address: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">Default Low-Stock Alert Email</label>
                    <input
                      type="email"
                      className="input"
                      required
                      placeholder="sanjose-op-supply@stanfordhealthcare.org"
                      value={newSite.default_alert_email}
                      onChange={(e) => setNewSite({ ...newSite, default_alert_email: e.target.value })}
                    />
                  </div>
                  <button type="submit" className="btn btn-primary">
                    <Plus size={15} /> Create Site
                  </button>
                </div>
              </form>
            </section>
          )}
        </div>
      )}

      {tab === 'users' && isAdmin && (
        <div className="grid-2">
          <section className="card">
            <div className="card-header">
              <h2 className="card-title">Staff Accounts &amp; Roles</h2>
            </div>
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Name &amp; Email</th>
                    <th>Role</th>
                    <th>Primary Site</th>
                    <th>Mobile PIN</th>
                    <th style={{ textAlign: 'right' }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => {
                    const isSelf = u.id === user?.id;
                    return (
                      <tr key={u.id}>
                        <td>
                          <div className="item-cell-title">{u.name}</div>
                          <div className="item-cell-sub">{u.email}</div>
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              u.role === 'admin'
                                ? 'badge-info'
                                : u.role === 'approver'
                                  ? 'badge-ok'
                                  : 'badge-neutral'
                            }`}
                          >
                            {u.role}
                          </span>
                        </td>
                        <td>{u.site_name || 'All Sites'}</td>
                        <td>
                          {u.has_pin ? (
                            <span className="badge badge-ok">
                              <KeyRound size={11} /> Enabled
                            </span>
                          ) : (
                            <span className="badge badge-neutral">None</span>
                          )}
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          {isSelf ? (
                            <span className="badge badge-neutral">Current Account</span>
                          ) : (
                            <button
                              type="button"
                              id={`btn-remove-user-${u.id}`}
                              className="btn btn-danger-outline btn-sm"
                              onClick={() => openRemoveUserModal(u)}
                              title={`Remove ${u.name}`}
                            >
                              <Trash2 size={14} /> Remove
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          <section className="card" style={{ alignSelf: 'start' }}>
            <div className="card-header">
              <h2 className="card-title">Add Staff / Approver Account</h2>
            </div>
            <form onSubmit={handleAddUser}>
              <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                <div className="form-field">
                  <label className="form-label">Full Name</label>
                  <input
                    className="input"
                    required
                    value={newUser.name}
                    onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">Work Email</label>
                  <input
                    type="email"
                    className="input"
                    required
                    value={newUser.email}
                    onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
                  />
                </div>
                <div className="form-grid">
                  <div className="form-field">
                    <label className="form-label">Password (min 6 chars)</label>
                    <input
                      type="password"
                      className="input"
                      required
                      minLength={6}
                      value={newUser.password}
                      onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
                    />
                  </div>
                  <div className="form-field">
                    <label className="form-label">4-Digit Mobile QR PIN</label>
                    <input
                      className="input mono"
                      maxLength={6}
                      placeholder="e.g. 5005"
                      value={newUser.pin}
                      onChange={(e) => setNewUser({ ...newUser, pin: e.target.value.replace(/\D/g, '') })}
                    />
                  </div>
                </div>
                <div className="form-grid">
                  <div className="form-field">
                    <label className="form-label">Role</label>
                    <select
                      className="select"
                      value={newUser.role}
                      onChange={(e) => setNewUser({ ...newUser, role: e.target.value as UserRole })}
                    >
                      <option value="staff">Staff (QR Scan &amp; Request)</option>
                      <option value="approver">Approver (Approve/Disapprove Orders)</option>
                      <option value="admin">Admin (Full Control)</option>
                    </select>
                  </div>
                  <div className="form-field">
                    <label className="form-label">Primary Site</label>
                    <select
                      className="select"
                      value={newUser.site_id}
                      onChange={(e) => setNewUser({ ...newUser, site_id: e.target.value })}
                    >
                      <option value="">All Sites</option>
                      {sites.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
                <button type="submit" className="btn btn-primary">
                  <Plus size={15} /> Create Account
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {/* Remove User Full-Name Confirmation Modal (Admin only) */}
      {removingUser && isAdmin && (() => {
        const nameMatches = confirmRemoveName.trim() === removingUser.name.trim();
        return (
          <div className="modal-backdrop" onClick={closeRemoveUserModal}>
            <div className="modal-panel narrow" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <h2>Remove User Account</h2>
                <button
                  type="button"
                  className="btn btn-ghost btn-icon"
                  onClick={closeRemoveUserModal}
                  disabled={removingBusy}
                >
                  <X size={18} />
                </button>
              </div>
              <form onSubmit={handleConfirmRemoveUser}>
                <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div className="alert-banner danger" style={{ marginBottom: 0 }}>
                    <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                    <div>
                      <strong>This action permanently removes the user account.</strong>
                      <div style={{ fontSize: 12.5, marginTop: 2 }}>
                        Their portal login and mobile PIN will be revoked immediately. Historical stock updates and
                        order approval audit trails will be preserved.
                      </div>
                    </div>
                  </div>

                  <div
                    style={{
                      padding: 12,
                      borderRadius: 10,
                      border: '1px solid var(--border-subtle)',
                      background: 'var(--bg-subtle)',
                      fontSize: 13,
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{removingUser.name}</div>
                    <div style={{ color: 'var(--text-secondary)', marginTop: 2 }}>
                      {removingUser.email} &middot;{' '}
                      <span style={{ textTransform: 'capitalize', fontWeight: 600 }}>{removingUser.role}</span>
                      {removingUser.site_name ? ` · ${removingUser.site_name}` : ''}
                    </div>
                  </div>

                  {removeError && (
                    <div className="alert-banner danger" style={{ marginBottom: 0 }}>
                      {removeError}
                    </div>
                  )}

                  <div className="form-field">
                    <label className="form-label" htmlFor="confirm-remove-user-name">
                      Type <strong className="mono">{removingUser.name}</strong> to confirm removal
                    </label>
                    <input
                      id="confirm-remove-user-name"
                      type="text"
                      className="input"
                      autoComplete="off"
                      autoFocus
                      placeholder={removingUser.name}
                      value={confirmRemoveName}
                      onChange={(e) => {
                        setConfirmRemoveName(e.target.value);
                        if (removeError) setRemoveError('');
                      }}
                    />
                    <span className="form-help">
                      Enter the employee&apos;s exact full name as shown above to enable removal.
                    </span>
                  </div>
                </div>
                <div className="modal-footer">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={closeRemoveUserModal}
                    disabled={removingBusy}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    id="btn-confirm-remove-user"
                    className="btn btn-danger"
                    disabled={!nameMatches || removingBusy}
                  >
                    <Trash2 size={14} /> {removingBusy ? 'Removing…' : 'Remove User'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        );
      })()}
    </div>
  );
};
