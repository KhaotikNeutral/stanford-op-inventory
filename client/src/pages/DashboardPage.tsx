import React, { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ClipboardCheck,
  Package,
  DollarSign,
  QrCode,
  Check,
  X,
  ArrowRight,
  Building2,
  Mail,
  Activity,
} from 'lucide-react';
import { apiRequest, formatCurrency, formatTimestamp, resolveImageUrl } from '../api';
import type { DashboardData } from '../types';
import { useAuth } from '../context/AuthContext';
import { StockMeter, StockStatusBadge } from '../components/StockBadges';

export const DashboardPage: React.FC = () => {
  const { user, selectedSiteId, refreshPendingCount } = useAuth();
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busyOrderId, setBusyOrderId] = useState<number | null>(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const qs = selectedSiteId ? `?siteId=${selectedSiteId}` : '';
      const res = await apiRequest<DashboardData>(`/api/dashboard${qs}`);
      setData(res);
    } finally {
      setLoading(false);
    }
  }, [selectedSiteId]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const canApprove = user?.role === 'admin' || user?.role === 'approver';

  const quickDecision = async (orderId: number, action: 'approve' | 'disapprove') => {
    setBusyOrderId(orderId);
    try {
      await apiRequest(`/api/orders/${orderId}/${action}`, {
        method: 'POST',
        body: JSON.stringify({
          decision_notes:
            action === 'approve'
              ? 'Approved from Logistics Overview'
              : 'Disapproved from Logistics Overview',
        }),
      });
      await Promise.all([loadDashboard(), refreshPendingCount()]);
    } finally {
      setBusyOrderId(null);
    }
  };

  if (loading || !data) {
    return (
      <div className="card card-body" style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}>
        Loading central O&amp;P logistics summary…
      </div>
    );
  }

  const { kpis } = data;
  const alertsTotal = kpis.lowStockCount + kpis.outOfStockCount;

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Central Logistics Overview</h1>
          <p className="page-subtitle">
            Real-time O&amp;P stock health, automated par-limit alerts, and pending order approvals.
          </p>
        </div>
        <div className="header-actions">
          <Link to="/labels" className="btn btn-secondary">
            Print QR Labels
          </Link>
          <Link to="/scan" target="_blank" rel="noopener noreferrer" className="btn btn-primary">
            <QrCode size={16} />
            Open QR Scanner
          </Link>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="kpi-grid">
        <div className="kpi-card">
          <div className="kpi-label">
            <span>Active Line Items</span>
            <Package size={16} color="var(--brand-primary)" />
          </div>
          <div className="kpi-value">{kpis.totalSkus}</div>
          <div className="kpi-foot">
            {kpis.totalUnits.toLocaleString()} total units &bull; {kpis.healthyCount} above par
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Par Limit Alerts</span>
            <AlertTriangle size={16} color={alertsTotal > 0 ? '#b54708' : '#067647'} />
          </div>
          <div className="kpi-value" style={{ color: alertsTotal > 0 ? '#b42318' : '#067647' }}>
            {alertsTotal}
          </div>
          <div className="kpi-foot">
            {kpis.outOfStockCount} out of stock &bull; {kpis.lowStockCount} at/below par
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>Pending Order Approvals</span>
            <ClipboardCheck size={16} color="#1d5b9e" />
          </div>
          <div className="kpi-value" style={{ color: kpis.pendingOrdersCount > 0 ? '#b54708' : 'inherit' }}>
            {kpis.pendingOrdersCount}
          </div>
          <div className="kpi-foot">
            {kpis.approvedOrdersCount} approved / in-transit orders
          </div>
        </div>

        <div className="kpi-card">
          <div className="kpi-label">
            <span>On-Hand Valuation</span>
            <DollarSign size={16} color="#067647" />
          </div>
          <div className="kpi-value">{formatCurrency(kpis.totalValue)}</div>
          <div className="kpi-foot">Across {data.siteSummary.length} connected O&amp;P sites</div>
        </div>
      </div>

      {/* Primary Operational Grid */}
      <div className="grid-2">
        {/* Pending Orders Queue */}
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">
              <ClipboardCheck size={17} color="var(--brand-primary)" />
              Orders Awaiting Approval
            </h2>
            <Link to="/orders" className="btn btn-ghost btn-sm">
              Manage All <ArrowRight size={14} />
            </Link>
          </div>
          {data.pendingOrders.length === 0 ? (
            <div className="card-body" style={{ textAlign: 'center', color: 'var(--text-muted)', padding: 36 }}>
              No orders awaiting approval right now.
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Order &amp; Item</th>
                    <th>Qty</th>
                    <th>Est. Cost</th>
                    {canApprove && <th style={{ textAlign: 'right' }}>Decision</th>}
                  </tr>
                </thead>
                <tbody>
                  {data.pendingOrders.map((o) => (
                    <tr key={o.id}>
                      <td>
                        <div className="item-cell-title">{o.item_title}</div>
                        <div className="item-cell-sub">
                          <span className="mono">{o.order_number}</span> &middot; {o.site_code} &middot; {o.vendor}
                        </div>
                      </td>
                      <td className="mono">
                        <strong>
                          {o.requested_quantity} {o.item_unit_of_issue}
                        </strong>
                        <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>
                          Stock {o.quantity_at_request} / Par {o.par_limit_at_request}
                        </div>
                      </td>
                      <td className="mono">{formatCurrency(o.estimated_total)}</td>
                      {canApprove && (
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <button
                            type="button"
                            className="btn btn-success btn-sm"
                            style={{ marginRight: 6 }}
                            disabled={busyOrderId === o.id}
                            onClick={() => quickDecision(o.id, 'approve')}
                            title="Approve order"
                          >
                            <Check size={14} /> Approve
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger-outline btn-sm"
                            disabled={busyOrderId === o.id}
                            onClick={() => quickDecision(o.id, 'disapprove')}
                            title="Disapprove order"
                          >
                            <X size={14} />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Items At / Below Par */}
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">
              <AlertTriangle size={17} color="#b54708" />
              Line Items At or Below Par
            </h2>
            <Link to="/inventory?status=needs_reorder" className="btn btn-ghost btn-sm">
              View All <ArrowRight size={14} />
            </Link>
          </div>
          {data.attentionItems.length === 0 ? (
            <div className="card-body" style={{ textAlign: 'center', color: 'var(--status-ok-text)', padding: 36 }}>
              All line items are stocked above their par limits.
            </div>
          ) : (
            <div className="table-wrap">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Line Item</th>
                    <th>Stock vs Par</th>
                    <th>Status</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {data.attentionItems.map((it) => (
                    <tr key={it.id}>
                      <td>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                          <div
                            style={{
                              width: 36,
                              height: 36,
                              borderRadius: 7,
                              background: '#ffffff',
                              border: '1px solid var(--border-subtle)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              overflow: 'hidden',
                              flexShrink: 0,
                              padding: 2,
                            }}
                          >
                            {it.product_image ? (
                              <img
                                src={resolveImageUrl(it.product_image)}
                                alt={it.title}
                                style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                              />
                            ) : (
                              <Package size={15} color="var(--text-muted)" />
                            )}
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div className="item-cell-title">{it.title}</div>
                            <div className="item-cell-sub">
                              <span className="mono">{it.product_number}</span> &middot; {it.site_code} &middot; {it.bin_location}
                            </div>
                          </div>
                        </div>
                      </td>
                      <td style={{ minWidth: 140 }}>
                        <StockMeter
                          onHand={it.on_hand_quantity}
                          par={it.reorder_limit}
                          max={it.maximum_quantity}
                          unit={it.unit_of_issue}
                        />
                      </td>
                      <td>
                        <StockStatusBadge status={it.quantity_status} />
                      </td>
                      <td style={{ textAlign: 'right' }}>
                        <Link
                          to={`/scan/${encodeURIComponent(it.qr_code)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-secondary btn-sm"
                        >
                          Update
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>

      {/* Site Health + Recent Activity */}
      <div className="grid-2">
        <section className="card">
          <div className="card-header">
            <h2 className="card-title">
              <Building2 size={17} color="var(--brand-primary)" />
              Multi-Site Logistics Health
            </h2>
          </div>
          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            {data.siteSummary.map((s) => (
              <div
                key={s.id}
                style={{
                  padding: '12px 14px',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 10,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>
                    {s.name}{' '}
                    <span className="mono" style={{ color: 'var(--text-muted)', fontSize: 12 }}>
                      ({s.code})
                    </span>
                  </div>
                  <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>
                    Par Alerts &rarr; {s.default_alert_email}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                  <span className="badge badge-ok">{s.healthy} Healthy</span>
                  {s.lowStock > 0 && <span className="badge badge-warn">{s.lowStock} Low</span>}
                  {s.outOfStock > 0 && <span className="badge badge-danger">{s.outOfStock} Out</span>}
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="card">
          <div className="card-header">
            <h2 className="card-title">
              <Activity size={17} color="var(--brand-primary)" />
              Recent Stock Movements &amp; Alerts
            </h2>
            <Link to="/alerts" className="btn btn-ghost btn-sm">
              Full Log <ArrowRight size={14} />
            </Link>
          </div>
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Item</th>
                  <th>Change</th>
                  <th>Actor</th>
                  <th>When</th>
                </tr>
              </thead>
              <tbody>
                {data.recentTransactions.slice(0, 6).map((tx) => (
                  <tr key={tx.id}>
                    <td>
                      <div className="item-cell-title" style={{ fontSize: 13 }}>
                        {tx.item_title}
                      </div>
                      <div className="item-cell-sub">{tx.notes || tx.action_type}</div>
                    </td>
                    <td className="mono">
                      <span
                        className={`badge ${
                          tx.delta > 0 ? 'badge-ok' : tx.delta < 0 ? 'badge-warn' : 'badge-neutral'
                        }`}
                      >
                        {tx.delta > 0 ? `+${tx.delta}` : tx.delta} &rarr; {tx.new_quantity}
                      </span>
                    </td>
                    <td style={{ fontSize: 12.5 }}>{tx.actor_name}</td>
                    <td style={{ fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                      {formatTimestamp(tx.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {data.recentAlerts.length > 0 && (
            <div
              style={{
                padding: '10px 16px',
                borderTop: '1px solid var(--border-subtle)',
                background: 'var(--bg-subtle)',
                fontSize: 12.5,
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                color: 'var(--text-secondary)',
              }}
            >
              <Mail size={14} color="var(--brand-primary)" />
              <span>
                Latest email alert: <strong>{data.recentAlerts[0].recipient_email}</strong> —{' '}
                {data.recentAlerts[0].subject}
              </span>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
