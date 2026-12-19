import React, { useEffect, useState, useCallback } from 'react';
import {
  Check,
  X,
  Truck,
  PackageCheck,
  Plus,
  Search,
  AlertTriangle,
  ClipboardCheck,
} from 'lucide-react';
import { apiRequest, formatCurrency, formatTimestamp } from '../api';
import type { InventoryItem, OrderRecord, OrderStatus } from '../types';
import { useAuth } from '../context/AuthContext';
import { OrderStatusBadge } from '../components/StockBadges';

export const OrdersPage: React.FC = () => {
  const { user, selectedSiteId, refreshPendingCount } = useAuth();
  const [orders, setOrders] = useState<OrderRecord[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({
    all: 0,
    pending: 0,
    approved: 0,
    ordered: 0,
    received: 0,
    disapproved: 0,
  });
  const [statusTab, setStatusTab] = useState<'all' | OrderStatus>('pending');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'danger'; text: string } | null>(null);

  // Action modal (Approve / Disapprove / Mark Ordered / Receive)
  const [actionOrder, setActionOrder] = useState<OrderRecord | null>(null);
  const [actionMode, setActionMode] = useState<'approve' | 'disapprove' | 'ordered' | 'receive' | null>(
    null
  );
  const [actionQty, setActionQty] = useState<number>(1);
  const [actionNotes, setActionNotes] = useState('');
  const [poRef, setPoRef] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // New manual reorder request modal
  const [showNewModal, setShowNewModal] = useState(false);
  const [allItems, setAllItems] = useState<InventoryItem[]>([]);
  const [newItemId, setNewItemId] = useState<number>(0);
  const [newQty, setNewQty] = useState<number>(5);
  const [newNotes, setNewNotes] = useState('');

  const canApprove = user?.role === 'admin' || user?.role === 'approver';

  const loadOrders = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusTab !== 'all') params.set('status', statusTab);
      if (selectedSiteId) params.set('siteId', String(selectedSiteId));
      if (search.trim()) params.set('search', search.trim());

      const res = await apiRequest<{ orders: OrderRecord[]; counts: Record<string, number> }>(
        `/api/orders?${params.toString()}`
      );
      setOrders(res.orders);
      setCounts(res.counts);
    } finally {
      setLoading(false);
    }
  }, [statusTab, selectedSiteId, search]);

  useEffect(() => {
    const t = setTimeout(loadOrders, 120);
    return () => clearTimeout(t);
  }, [loadOrders]);

  const openActionModal = (
    order: OrderRecord,
    mode: 'approve' | 'disapprove' | 'ordered' | 'receive'
  ) => {
    setActionOrder(order);
    setActionMode(mode);
    setActionQty(order.approved_quantity ?? order.requested_quantity);
    setActionNotes('');
    setPoRef(order.po_reference || '');
  };

  const handleConfirmAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionOrder || !actionMode) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      if (actionMode === 'approve') {
        await apiRequest(`/api/orders/${actionOrder.id}/approve`, {
          method: 'POST',
          body: JSON.stringify({ approved_quantity: actionQty, decision_notes: actionNotes }),
        });
        setFeedback({
          type: 'ok',
          text: `Order ${actionOrder.order_number} approved for ${actionQty} ${actionOrder.item_unit_of_issue}.`,
        });
      } else if (actionMode === 'disapprove') {
        await apiRequest(`/api/orders/${actionOrder.id}/disapprove`, {
          method: 'POST',
          body: JSON.stringify({ decision_notes: actionNotes }),
        });
        setFeedback({
          type: 'ok',
          text: `Order ${actionOrder.order_number} marked as disapproved.`,
        });
      } else if (actionMode === 'ordered') {
        await apiRequest(`/api/orders/${actionOrder.id}/mark-ordered`, {
          method: 'POST',
          body: JSON.stringify({ po_reference: poRef }),
        });
        setFeedback({
          type: 'ok',
          text: `Order ${actionOrder.order_number} marked as ordered with vendor ${actionOrder.vendor}.`,
        });
      } else if (actionMode === 'receive') {
        await apiRequest(`/api/orders/${actionOrder.id}/receive`, {
          method: 'POST',
          body: JSON.stringify({ received_quantity: actionQty, notes: actionNotes }),
        });
        setFeedback({
          type: 'ok',
          text: `Received +${actionQty} ${actionOrder.item_unit_of_issue} into stock for ${actionOrder.item_title}. Low-stock alert flag reset if above par.`,
        });
      }
      setActionOrder(null);
      setActionMode(null);
      await Promise.all([loadOrders(), refreshPendingCount()]);
    } catch (err) {
      setFeedback({ type: 'danger', text: err instanceof Error ? err.message : 'Action failed' });
    } finally {
      setSubmitting(false);
    }
  };

  const openNewOrderModal = async () => {
    const res = await apiRequest<{ items: InventoryItem[] }>('/api/items');
    setAllItems(res.items);
    if (res.items.length > 0) {
      setNewItemId(res.items[0].id);
      setNewQty(res.items[0].suggested_reorder_qty);
    }
    setNewNotes('');
    setShowNewModal(true);
  };

  const handleCreateOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await apiRequest('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          item_id: newItemId,
          requested_quantity: newQty,
          decision_notes: newNotes,
        }),
      });
      setShowNewModal(false);
      setStatusTab('pending');
      setFeedback({ type: 'ok', text: 'Manual reorder request submitted for approval.' });
      await Promise.all([loadOrders(), refreshPendingCount()]);
    } catch (err) {
      setFeedback({ type: 'danger', text: err instanceof Error ? err.message : 'Failed to create order' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">Central Order Approvals</h1>
          <p className="page-subtitle">
            Review, approve, or disapprove automated par-limit replenishment orders and track receipts into stock.
          </p>
        </div>
        <div className="header-actions">
          <button type="button" id="btn-new-manual-order" className="btn btn-primary" onClick={openNewOrderModal}>
            <Plus size={16} /> New Reorder Request
          </button>
        </div>
      </div>

      {feedback && (
        <div className={`alert-banner ${feedback.type}`}>
          <span>{feedback.text}</span>
        </div>
      )}

      {!canApprove && (
        <div className="alert-banner info">
          <AlertTriangle size={16} />
          <span>
            You are signed in as <strong>Staff</strong>. You can submit reorder requests and mark shipments received; an{' '}
            <strong>Approver</strong> or <strong>Admin</strong> approves or disapproves orders.
          </span>
        </div>
      )}

      <div className="tabs">
        {(
          [
            ['pending', 'Pending Approval'],
            ['approved', 'Approved'],
            ['ordered', 'Ordered'],
            ['received', 'Received'],
            ['disapproved', 'Disapproved'],
            ['all', 'All Orders'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            id={`tab-orders-${key}`}
            className={`tab-btn ${statusTab === key ? 'active' : ''}`}
            onClick={() => setStatusTab(key)}
          >
            {label}
            <span className="tab-count">{counts[key] ?? 0}</span>
          </button>
        ))}
      </div>

      <div className="card">
        <div className="filter-bar">
          <div className="search-input-wrap">
            <Search size={16} />
            <input
              type="text"
              className="input"
              placeholder="Search order #, item title, SKU, or vendor…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>

        {loading ? (
          <div className="card-body" style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}>
            Loading orders…
          </div>
        ) : orders.length === 0 ? (
          <div className="card-body" style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}>
            <ClipboardCheck size={32} style={{ opacity: 0.4, marginBottom: 8 }} />
            <div>No orders in this queue.</div>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Order &amp; Source</th>
                  <th>Line Item &amp; Site</th>
                  <th>Stock / Par</th>
                  <th>Order Qty &amp; Cost</th>
                  <th>Status &amp; Review</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {orders.map((o) => (
                  <tr key={o.id}>
                    <td>
                      <div className="mono" style={{ fontWeight: 700, fontSize: 13.5 }}>
                        {o.order_number}
                      </div>
                      <div className="item-cell-sub">
                        {o.trigger_source === 'auto_par' ? (
                          <span className="badge badge-warn" style={{ padding: '1px 7px', fontSize: 10.5 }}>
                            Auto Par Alert
                          </span>
                        ) : (
                          <span className="badge badge-neutral" style={{ padding: '1px 7px', fontSize: 10.5 }}>
                            Manual Request
                          </span>
                        )}
                      </div>
                      <div className="item-cell-sub">{formatTimestamp(o.created_at)}</div>
                    </td>
                    <td>
                      <div className="item-cell-title">{o.item_title}</div>
                      <div className="item-cell-sub">
                        <span className="mono">{o.item_product_number}</span> &middot; {o.site_name} ({o.site_code})
                      </div>
                      <div className="item-cell-sub">
                        Vendor: <strong>{o.vendor}</strong>
                        {o.po_reference ? ` · PO Ref: ${o.po_reference}` : ''}
                      </div>
                    </td>
                    <td className="mono">
                      <div>
                        Now: <strong>{o.item_current_on_hand}</strong> {o.item_unit_of_issue}
                      </div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                        Par {o.item_current_par} / Max {o.item_current_max}
                      </div>
                    </td>
                    <td className="mono">
                      <div>
                        <strong>
                          {o.approved_quantity ?? o.requested_quantity} {o.item_unit_of_issue}
                        </strong>
                      </div>
                      <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                        {formatCurrency(o.estimated_total)}
                      </div>
                    </td>
                    <td>
                      <OrderStatusBadge status={o.status} />
                      <div className="item-cell-sub" style={{ marginTop: 4 }}>
                        Req: {o.requested_by_name}
                      </div>
                      {o.reviewed_by_name && (
                        <div className="item-cell-sub">
                          Reviewed by {o.reviewed_by_name}
                        </div>
                      )}
                      {o.decision_notes && (
                        <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 2, maxWidth: 230 }}>
                          “{o.decision_notes}”
                        </div>
                      )}
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      {o.status === 'pending' && canApprove && (
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          <button
                            type="button"
                            className="btn btn-success btn-sm"
                            onClick={() => openActionModal(o, 'approve')}
                          >
                            <Check size={14} /> Approve
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger-outline btn-sm"
                            onClick={() => openActionModal(o, 'disapprove')}
                          >
                            <X size={14} /> Disapprove
                          </button>
                        </div>
                      )}
                      {o.status === 'approved' && (
                        <div style={{ display: 'inline-flex', gap: 6 }}>
                          {canApprove && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              onClick={() => openActionModal(o, 'ordered')}
                            >
                              <Truck size={14} /> Mark Ordered
                            </button>
                          )}
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            onClick={() => openActionModal(o, 'receive')}
                          >
                            <PackageCheck size={14} /> Receive Stock
                          </button>
                        </div>
                      )}
                      {o.status === 'ordered' && (
                        <button
                          type="button"
                          className="btn btn-primary btn-sm"
                          onClick={() => openActionModal(o, 'receive')}
                        >
                          <PackageCheck size={14} /> Receive &amp; Restock
                        </button>
                      )}
                      {o.status === 'disapproved' && canApprove && (
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => openActionModal(o, 'approve')}
                        >
                          Re-Approve
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Decision / Workflow Action Modal */}
      {actionOrder && actionMode && (
        <div className="modal-backdrop" onClick={() => setActionOrder(null)}>
          <div className="modal-panel narrow" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>
                {actionMode === 'approve' && `Approve Order ${actionOrder.order_number}`}
                {actionMode === 'disapprove' && `Disapprove Order ${actionOrder.order_number}`}
                {actionMode === 'ordered' && `Mark Ordered — ${actionOrder.order_number}`}
                {actionMode === 'receive' && `Receive Shipment — ${actionOrder.order_number}`}
              </h2>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setActionOrder(null)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleConfirmAction}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div
                  style={{
                    padding: 12,
                    background: 'var(--bg-subtle)',
                    borderRadius: 8,
                    border: '1px solid var(--border-subtle)',
                    fontSize: 13,
                  }}
                >
                  <strong>{actionOrder.item_title}</strong>
                  <div style={{ color: 'var(--text-secondary)', marginTop: 2 }}>
                    {actionOrder.site_name} &middot; Vendor: {actionOrder.vendor} &middot; Current Stock:{' '}
                    {actionOrder.item_current_on_hand} {actionOrder.item_unit_of_issue}
                  </div>
                </div>

                {(actionMode === 'approve' || actionMode === 'receive') && (
                  <div className="form-field">
                    <label className="form-label">
                      {actionMode === 'approve' ? 'Approved Quantity' : 'Quantity Received Into Stock'} (
                      {actionOrder.item_unit_of_issue})
                    </label>
                    <input
                      type="number"
                      min={1}
                      className="input mono"
                      value={actionQty}
                      onChange={(e) => setActionQty(Math.max(1, Number(e.target.value) || 1))}
                      required
                    />
                  </div>
                )}

                {actionMode === 'ordered' && (
                  <div className="form-field">
                    <label className="form-label">Vendor PO / Confirmation Number</label>
                    <input
                      className="input mono"
                      placeholder="e.g. SPS-994102"
                      value={poRef}
                      onChange={(e) => setPoRef(e.target.value)}
                    />
                  </div>
                )}

                {actionMode !== 'ordered' && (
                  <div className="form-field">
                    <label className="form-label">
                      {actionMode === 'disapprove' ? 'Reason for Disapproval' : 'Notes (Optional)'}
                    </label>
                    <textarea
                      rows={3}
                      className="textarea"
                      placeholder={
                        actionMode === 'disapprove'
                          ? 'e.g. Stock being transferred from Central Warehouse instead'
                          : 'Add approval or receiving notes…'
                      }
                      value={actionNotes}
                      onChange={(e) => setActionNotes(e.target.value)}
                    />
                  </div>
                )}
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setActionOrder(null)}>
                  Cancel
                </button>
                <button
                  type="submit"
                  id="btn-confirm-order-action"
                  disabled={submitting}
                  className={`btn ${
                    actionMode === 'disapprove'
                      ? 'btn-danger'
                      : actionMode === 'approve'
                        ? 'btn-success'
                        : 'btn-primary'
                  }`}
                >
                  {submitting
                    ? 'Saving…'
                    : actionMode === 'approve'
                      ? 'Confirm Approval'
                      : actionMode === 'disapprove'
                        ? 'Confirm Disapproval'
                        : actionMode === 'ordered'
                          ? 'Save as Ordered'
                          : 'Receive & Update Stock'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Manual Reorder Modal */}
      {showNewModal && (
        <div className="modal-backdrop" onClick={() => setShowNewModal(false)}>
          <div className="modal-panel narrow" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Submit Manual Reorder Request</h2>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setShowNewModal(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCreateOrder}>
              <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                <div className="form-field">
                  <label className="form-label">Select Line Item</label>
                  <select
                    className="select"
                    value={newItemId}
                    onChange={(e) => {
                      const id = Number(e.target.value);
                      setNewItemId(id);
                      const found = allItems.find((i) => i.id === id);
                      if (found) setNewQty(found.suggested_reorder_qty);
                    }}
                  >
                    {allItems.map((it) => (
                      <option key={it.id} value={it.id}>
                        [{it.site_code}] {it.title} (On-hand: {it.on_hand_quantity} {it.unit_of_issue})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label">Requested Quantity</label>
                  <input
                    type="number"
                    min={1}
                    className="input mono"
                    value={newQty}
                    onChange={(e) => setNewQty(Math.max(1, Number(e.target.value) || 1))}
                    required
                  />
                </div>
                <div className="form-field">
                  <label className="form-label">Request Notes</label>
                  <textarea
                    rows={2}
                    className="textarea"
                    placeholder="Upcoming scheduled clinic demand or custom patient build…"
                    value={newNotes}
                    onChange={(e) => setNewNotes(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowNewModal(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn btn-primary" disabled={submitting}>
                  Submit for Approval
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
