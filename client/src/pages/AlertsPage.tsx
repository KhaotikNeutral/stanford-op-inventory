import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Mail, Activity, Eye, X, ExternalLink } from 'lucide-react';
import { apiRequest, formatTimestamp } from '../api';
import type { EmailAlertRecord, StockTransaction } from '../types';
import { useAuth } from '../context/AuthContext';

export const AlertsPage: React.FC = () => {
  const { selectedSiteId } = useAuth();
  const [tab, setTab] = useState<'alerts' | 'transactions'>('alerts');
  const [alerts, setAlerts] = useState<EmailAlertRecord[]>([]);
  const [transactions, setTransactions] = useState<StockTransaction[]>([]);
  const [previewAlert, setPreviewAlert] = useState<EmailAlertRecord | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const qs = selectedSiteId ? `?siteId=${selectedSiteId}` : '';
    Promise.all([
      apiRequest<{ alerts: EmailAlertRecord[] }>('/api/alerts'),
      apiRequest<{ transactions: StockTransaction[] }>(`/api/transactions${qs}`),
    ])
      .then(([aRes, tRes]) => {
        setAlerts(
          selectedSiteId ? aRes.alerts.filter((a) => !a.site_id || a.site_id === selectedSiteId) : aRes.alerts
        );
        setTransactions(tRes.transactions);
      })
      .finally(() => setLoading(false));
  }, [selectedSiteId]);

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Par-Limit Email Alerts &amp; Stock Audit Log</h1>
          <p className="page-subtitle">
            Inspect every automated low-stock warning email and full chain-of-custody quantity updates.
          </p>
        </div>
      </div>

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
