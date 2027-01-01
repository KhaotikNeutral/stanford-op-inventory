import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { Mail, Activity, Eye, X, ExternalLink, Clock, Send, Trash2 } from 'lucide-react';
import { apiRequest, formatTimestamp } from '../api';
import type { EmailAlertRecord, PendingParAlertRecord, StockTransaction } from '../types';
import { useAuth } from '../context/AuthContext';

export const AlertsPage: React.FC = () => {
  const { user, selectedSiteId, refreshPendingCount } = useAuth();
  const canManage = user?.role === 'admin' || user?.role === 'approver';

  const [tab, setTab] = useState<'alerts' | 'transactions'>('alerts');
  const [alerts, setAlerts] = useState<EmailAlertRecord[]>([]);
  const [pendingAlerts, setPendingAlerts] = useState<PendingParAlertRecord[]>([]);
  const [transactions, setTransactions] = useState<StockTransaction[]>([]);
  const [previewAlert, setPreviewAlert] = useState<EmailAlertRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyItemId, setBusyItemId] = useState<number | null>(null);
  const [actionMsg, setActionMsg] = useState<string>('');

  const loadLogs = useCallback(async () => {
    setLoading(true);
    try {
      const qs = selectedSiteId ? `?siteId=${selectedSiteId}` : '';
      const [aRes, tRes] = await Promise.all([
        apiRequest<{ alerts: EmailAlertRecord[]; pendingAlerts?: PendingParAlertRecord[] }>('/api/alerts'),
        apiRequest<{ transactions: StockTransaction[] }>(`/api/transactions${qs}`),
      ]);
      setAlerts(
        selectedSiteId ? aRes.alerts.filter((a) => !a.site_id || a.site_id === selectedSiteId) : aRes.alerts
      );
      const pending = aRes.pendingAlerts || [];
      setPendingAlerts(
        selectedSiteId ? pending.filter((p) => p.site_id === selectedSiteId) : pending
      );
      setTransactions(tRes.transactions);
    } finally {
      setLoading(false);
    }
  }, [selectedSiteId]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  const handleSendPendingNow = async (p: PendingParAlertRecord) => {
    setBusyItemId(p.item_id);
    setActionMsg('');
    try {
      await apiRequest(`/api/alerts/pending/${p.item_id}/send-now`, { method: 'POST' });
      setActionMsg(`Sent queued alert & processed reorder for ${p.item_title}.`);
      await Promise.all([loadLogs(), refreshPendingCount()]);
    } finally {
      setBusyItemId(null);
    }
  };

  const handleCancelPending = async (p: PendingParAlertRecord) => {
    setBusyItemId(p.item_id);
    setActionMsg('');
    try {
      await apiRequest(`/api/alerts/pending/${p.item_id}`, { method: 'DELETE' });
      setActionMsg(`Canceled queued grace-period alert for ${p.item_title}.`);
      await loadLogs();
    } finally {
      setBusyItemId(null);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Par-Limit Email Alerts &amp; Stock Audit Log</h1>
          <p className="page-subtitle">
            Inspect queued grace-period alerts, dispatched low-stock emails, and full chain-of-custody quantity updates.
          </p>
        </div>
      </div>

      {actionMsg && (
        <div className="alert-banner ok" style={{ marginBottom: 14 }}>
          <span>{actionMsg}</span>
        </div>
      )}

      {/* Queued Alerts Waiting in Grace Period */}
      {pendingAlerts.length > 0 && (
        <div
          id="pending-grace-alerts-card"
          className="card"
          style={{
            marginBottom: 18,
            borderColor: '#fedf89',
            background: '#fffcf5',
          }}
        >
          <div className="card-header" style={{ background: '#fffaeb', borderBottomColor: '#fedf89' }}>
            <h2 className="card-title" style={{ color: '#b54708' }}>
              <Clock size={16} />
              Queued Alerts — In Grace Window ({pendingAlerts.length})
            </h2>
            <span style={{ fontSize: 12, color: '#92400e' }}>
              Auto-cancels if stock is corrected above par before scheduled send time
            </span>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Line Item</th>
                  <th>Stock vs. Par</th>
                  <th>Recipient</th>
                  <th>Scheduled Send</th>
                  {canManage && <th style={{ textAlign: 'right' }}>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {pendingAlerts.map((p) => (
                  <tr key={p.item_id}>
                    <td>
                      <div className="item-cell-title">{p.item_title}</div>
                      <div className="item-cell-sub">
                        <span className="mono">{p.qr_code}</span> &middot; {p.site_code} &middot; Triggered by{' '}
                        {p.triggered_by_name}
                      </div>
                    </td>
                    <td className="mono" style={{ whiteSpace: 'nowrap' }}>
                      <strong>
                        {p.on_hand_quantity} {p.unit_of_issue}
                      </strong>{' '}
                      <span style={{ color: 'var(--text-muted)' }}>(Par {p.reorder_limit})</span>
                    </td>
                    <td className="mono" style={{ fontSize: 12.5 }}>
                      {p.effective_alert_email}
                    </td>
                    <td style={{ whiteSpace: 'nowrap', fontSize: 12.5, color: '#b54708', fontWeight: 600 }}>
                      {formatTimestamp(p.scheduled_send_at)}
                    </td>
                    {canManage && (
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          id={`btn-send-pending-${p.item_id}`}
                          className="btn btn-primary btn-sm"
                          style={{ marginRight: 6 }}
                          disabled={busyItemId === p.item_id}
                          onClick={() => handleSendPendingNow(p)}
                        >
                          <Send size={13} /> Send Now
                        </button>
                        <button
                          type="button"
                          id={`btn-cancel-pending-${p.item_id}`}
                          className="btn btn-danger-outline btn-sm"
                          disabled={busyItemId === p.item_id}
                          onClick={() => handleCancelPending(p)}
                        >
                          <Trash2 size={13} /> Cancel
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <div className="tabs">
        <button
          type="button"
          id="tab-email-alerts"
          className={`tab-btn ${tab === 'alerts' ? 'active' : ''}`}
          onClick={() => setTab('alerts')}
        >
          <Mail size={15} />
          Email Alert Outbox
          <span className="tab-count">{alerts.length}</span>
        </button>
        <button
          type="button"
          id="tab-stock-audit"
          className={`tab-btn ${tab === 'transactions' ? 'active' : ''}`}
          onClick={() => setTab('transactions')}
        >
          <Activity size={15} />
          Stock Movement Audit
          <span className="tab-count">{transactions.length}</span>
        </button>
      </div>

      {loading ? (
        <div className="card card-body" style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}>
          Loading logs…
        </div>
      ) : tab === 'alerts' ? (
        <div className="card">
          {alerts.length === 0 ? (
            <div className="card-body" style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}>
              No low-stock alert emails have been triggered yet.
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Sent At</th>
                    <th>Recipient Email</th>
                    <th>Subject &amp; Linked Order</th>
                    <th>Delivery Status</th>
                    <th style={{ textAlign: 'right' }}>Inspect</th>
                  </tr>
                </thead>
                <tbody>
                  {alerts.map((a) => (
                    <tr key={a.id}>
                      <td style={{ whiteSpace: 'nowrap', fontSize: 12.5, color: 'var(--text-muted)' }}>
                        {formatTimestamp(a.sent_at)}
                      </td>
                      <td className="mono" style={{ fontSize: 12.5, fontWeight: 600 }}>
                        {a.recipient_email}
                      </td>
                      <td>
                        <div className="item-cell-title" style={{ fontSize: 13.5 }}>
                          {a.subject}
                        </div>
                        <div className="item-cell-sub">
                          {a.site_code ? `${a.site_code} · ` : ''}
                          {a.order_number ? `Order ${a.order_number}` : 'System Alert'}
                        </div>
                      </td>
                      <td>
                        {a.delivery_status === 'sent' && <span className="badge badge-ok">Sent via SMTP</span>}
                        {a.delivery_status === 'logged_preview' && (
                          <span className="badge badge-info">Preview Outbox</span>
                        )}
                        {a.delivery_status === 'failed' && (
                          <span className="badge badge-danger" title={a.error_message}>
                            SMTP Failed
                          </span>
                        )}
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => setPreviewAlert(a)}
                        >
                          <Eye size={14} /> View Email
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="card">
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Site</th>
                  <th>Line Item</th>
                  <th>Action</th>
                  <th>Quantity Change</th>
                  <th>Staff / Actor</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {transactions.map((tx) => (
                  <tr key={tx.id}>
                    <td style={{ whiteSpace: 'nowrap', fontSize: 12.5, color: 'var(--text-muted)' }}>
                      {formatTimestamp(tx.created_at)}
                    </td>
                    <td className="mono" style={{ fontWeight: 600 }}>
                      {tx.site_code}
                    </td>
                    <td>
                      <div className="item-cell-title">{tx.item_title}</div>
                      <div className="item-cell-sub mono">{tx.item_product_number}</div>
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          tx.action_type === 'restock'
                            ? 'badge-ok'
                            : tx.action_type === 'qr_update'
                              ? 'badge-info'
                              : 'badge-neutral'
                        }`}
                      >
                        {tx.action_type.replace('_', ' ')}
                      </span>
                    </td>
                    <td className="mono">
                      {tx.previous_quantity} &rarr; <strong>{tx.new_quantity}</strong>{' '}
                      <span style={{ color: tx.delta >= 0 ? '#067647' : '#b54708', fontWeight: 700 }}>
                        ({tx.delta > 0 ? `+${tx.delta}` : tx.delta})
                      </span>
                    </td>
                    <td>{tx.actor_name}</td>
                    <td style={{ color: 'var(--text-secondary)', fontSize: 13 }}>{tx.notes || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Email HTML Preview Modal */}
      {previewAlert && (
        <div className="modal-backdrop" onClick={() => setPreviewAlert(null)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Alert Email Preview</h2>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setPreviewAlert(null)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body">
              <div
                style={{
                  fontSize: 13,
                  background: 'var(--bg-subtle)',
                  padding: 12,
                  borderRadius: 8,
                  marginBottom: 16,
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <div>
                  <strong>To:</strong> <span className="mono">{previewAlert.recipient_email}</span>
                </div>
                <div>
                  <strong>Subject:</strong> {previewAlert.subject}
                </div>
                <div>
                  <strong>Sent:</strong> {formatTimestamp(previewAlert.sent_at)}
                </div>
                {previewAlert.error_message && (
                  <div style={{ color: 'var(--text-muted)', marginTop: 4 }}>
                    <strong>Status Info:</strong> {previewAlert.error_message}
                  </div>
                )}
              </div>
              <div
                style={{
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 10,
                  padding: 16,
                  background: '#ffffff',
                }}
                dangerouslySetInnerHTML={{ __html: previewAlert.body_html }}
              />
            </div>
            <div className="modal-footer">
              {previewAlert.order_id && (
                <Link to="/orders" className="btn btn-primary btn-sm" onClick={() => setPreviewAlert(null)}>
                  <ExternalLink size={14} /> Open Order Approval Queue
                </Link>
              )}
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setPreviewAlert(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
