import React, { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { Html5Qrcode } from 'html5-qrcode';
import {
  QrCode,
  Camera,
  CameraOff,
  Search,
  Minus,
  Plus,
  CheckCircle2,
  AlertTriangle,
  Mail,
  ArrowLeft,
  MapPin,
  KeyRound,
  ClipboardList,
} from 'lucide-react';
import { apiRequest, formatTimestamp, IS_STATIC_DEMO } from '../api';
import type { InventoryItem, QuantityUpdateResponse, StockTransaction } from '../types';
import { useAuth } from '../context/AuthContext';
import { StockMeter, StockStatusBadge } from '../components/StockBadges';

function extractQrCodeFromScan(raw: string): string {
  const trimmed = raw.trim();
  // If scanned QR encodes full URL like https://server/#/scan/OP-PAL-0001
  const match = trimmed.match(/\/scan\/([^/?#]+)/i);
  if (match && match[1]) {
    return decodeURIComponent(match[1]);
  }
  return trimmed;
}

export const ScanPage: React.FC = () => {
  const { code } = useParams<{ code?: string }>();
  const navigate = useNavigate();
  const { user, refreshPendingCount } = useAuth();

  // Scanner Hub state (when no :code in URL)
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [quickItems, setQuickItems] = useState<InventoryItem[]>([]);
  const [searchFilter, setSearchFilter] = useState('');
  const scannerRef = useRef<Html5Qrcode | null>(null);

  // Scanned Line Item state (when :code is present)
  const [item, setItem] = useState<InventoryItem | null>(null);
  const [recentTx, setRecentTx] = useState<StockTransaction[]>([]);
  const [loadingItem, setLoadingItem] = useState(false);
  const [itemError, setItemError] = useState('');
  const [quantity, setQuantity] = useState<number>(0);
  const [notes, setNotes] = useState('');
  const [staffPin, setStaffPin] = useState('');
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [updateResult, setUpdateResult] = useState<QuantityUpdateResponse | null>(null);

  // Load quick-pick item list on Scanner Hub
  useEffect(() => {
    if (!code) {
      apiRequest<{ items: InventoryItem[] }>('/api/items')
        .then((res) => setQuickItems(res.items))
        .catch(() => {});
    }
  }, [code]);

  // Load specific item when :code route param changes
  useEffect(() => {
    if (!code) {
      setItem(null);
      setUpdateResult(null);
      return;
    }
    setLoadingItem(true);
    setItemError('');
    setSaveError('');
    setUpdateResult(null);

    apiRequest<{ item: InventoryItem; recentTransactions: StockTransaction[] }>(
      `/api/items/by-code/${encodeURIComponent(code)}`
    )
      .then((res) => {
        setItem(res.item);
        setQuantity(res.item.on_hand_quantity);
        setRecentTx(res.recentTransactions);
      })
      .catch((err) => {
        setItem(null);
        setItemError(err instanceof Error ? err.message : 'Item not found');
      })
      .finally(() => setLoadingItem(false));
  }, [code]);

  // Cleanup camera on unmount or route change
  useEffect(() => {
    return () => {
      if (scannerRef.current) {
        scannerRef.current
          .stop()
          .then(() => scannerRef.current?.clear())
          .catch(() => {});
        scannerRef.current = null;
      }
    };
  }, [code]);

  const startCamera = async () => {
    setCameraError('');
    try {
      const html5Qr = new Html5Qrcode('qr-reader-region');
      scannerRef.current = html5Qr;
      setCameraActive(true);
      await html5Qr.start(
        { facingMode: 'environment' },
        { fps: 10, qrbox: { width: 240, height: 240 } },
        (decodedText) => {
          const parsedCode = extractQrCodeFromScan(decodedText);
          html5Qr
            .stop()
            .then(() => html5Qr.clear())
            .catch(() => {});
          setCameraActive(false);
          navigate(`/scan/${encodeURIComponent(parsedCode)}`);
        },
        () => {
          // Ignore per-frame decode misses
        }
      );
    } catch (err) {
      setCameraActive(false);
      setCameraError(
        err instanceof Error
          ? `Camera unavailable (${err.message}). You can still scan using your phone's native camera app or look up the QR code below.`
          : 'Camera unavailable in this browser.'
      );
    }
  };

  const stopCamera = async () => {
    if (scannerRef.current) {
      await scannerRef.current.stop().catch(() => {});
      scannerRef.current.clear();
      scannerRef.current = null;
    }
    setCameraActive(false);
  };

  const handleManualLookup = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = extractQrCodeFromScan(manualCode);
    if (cleaned) {
      navigate(`/scan/${encodeURIComponent(cleaned)}`);
    }
  };

  const handleSaveQuantity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) return;
    setSaving(true);
    setSaveError('');
    try {
      const res = await apiRequest<QuantityUpdateResponse>(
        `/api/items/by-code/${encodeURIComponent(item.qr_code)}/quantity`,
        {
          method: 'POST',
          body: JSON.stringify({
            new_quantity: quantity,
            action_type: 'qr_update',
            notes,
            pin: !user && staffPin ? staffPin : undefined,
          }),
        }
      );
      setItem(res.item);
      setQuantity(res.item.on_hand_quantity);
      setNotes('');
      setUpdateResult(res);
      await refreshPendingCount();
      // Reload recent tx
      const refreshed = await apiRequest<{ recentTransactions: StockTransaction[] }>(
        `/api/items/by-code/${encodeURIComponent(item.qr_code)}`
      );
      setRecentTx(refreshed.recentTransactions);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to update quantity');
    } finally {
      setSaving(false);
    }
  };

  // ==================== VIEW A: QR SCANNER HUB ====================
  if (!code) {
    const filteredQuick = quickItems.filter((it) => {
      if (!searchFilter.trim()) return true;
      const q = searchFilter.toLowerCase();
      return (
        it.title.toLowerCase().includes(q) ||
        it.product_number.toLowerCase().includes(q) ||
        it.qr_code.toLowerCase().includes(q) ||
        it.bin_location.toLowerCase().includes(q)
      );
    });

    return (
      <div className="scan-container">
        <div className="page-header">
          <div>
            <h1 className="page-title">Mobile QR Stock Scanner</h1>
            <p className="page-subtitle">
              Scan any line-item QR label with your phone camera to adjust on-hand stock immediately.
            </p>
          </div>
        </div>

        <div className="card" style={{ marginBottom: 18 }}>
          <div className="card-header">
            <h2 className="card-title">
              <Camera size={17} color="var(--brand-primary)" />
              Live Camera QR Reader
            </h2>
            {cameraActive ? (
              <button type="button" className="btn btn-danger-outline btn-sm" onClick={stopCamera}>
                <CameraOff size={15} /> Stop Camera
              </button>
            ) : (
              <button type="button" id="btn-start-camera" className="btn btn-primary btn-sm" onClick={startCamera}>
                <Camera size={15} /> Start Camera
              </button>
            )}
          </div>
          <div className="card-body">
            {cameraError && <div className="alert-banner warn">{cameraError}</div>}
            <div className="qr-camera-frame">
              <div id="qr-reader-region" style={{ width: '100%' }} />
              {!cameraActive && (
                <div style={{ textAlign: 'center', padding: 28 }}>
                  <QrCode size={48} style={{ opacity: 0.6, marginBottom: 10 }} />
                  <div style={{ fontWeight: 600, fontSize: 15, marginBottom: 4 }}>
                    Ready to Scan O&amp;P Bin QR Labels
                  </div>
                  <div style={{ fontSize: 13, color: '#94a3b8', maxWidth: 360, margin: '0 auto 14px' }}>
                    Point your phone camera at any printed QR code, or open a QR link directly from your phone&apos;s native Camera app.
                  </div>
                  <button type="button" className="btn btn-primary" onClick={startCamera}>
                    <Camera size={16} /> Launch Camera Scanner
                  </button>
                </div>
              )}
            </div>

            <form onSubmit={handleManualLookup} style={{ display: 'flex', gap: 10, marginTop: 16 }}>
              <input
                id="manual-qr-input"
                type="text"
                className="input mono"
                placeholder="Enter QR code or legacy barcode (e.g. OP-PAL-0004 or 2314539366)"
                value={manualCode}
                onChange={(e) => setManualCode(e.target.value)}
              />
              <button type="submit" id="btn-lookup-qr" className="btn btn-primary">
                Open Item
              </button>
            </form>
          </div>
        </div>

        {/* Manual Inventory List Fallback (matches PowerApps Home -> Inventory List) */}
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">
              <Search size={17} color="var(--brand-primary)" />
              Quick Item Lookup ({filteredQuick.length})
            </h2>
          </div>
          <div className="card-body" style={{ paddingTop: 14 }}>
            <div className="search-input-wrap" style={{ marginBottom: 14 }}>
              <Search size={16} />
              <input
                type="text"
                className="input"
                placeholder="Search by brace name, SKU, bin location, or QR code…"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
              />
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              {filteredQuick.slice(0, 12).map((it) => (
                <Link
                  key={it.id}
                  to={`/scan/${encodeURIComponent(it.qr_code)}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 12,
                    padding: '12px 14px',
                    borderRadius: 10,
                    border: '1px solid var(--border-subtle)',
                    background: 'var(--bg-surface)',
                    color: 'inherit',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div className="item-cell-title">{it.title}</div>
                    <div className="item-cell-sub">
                      <span className="mono">{it.qr_code}</span> &middot; {it.site_code} &middot; {it.bin_location}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right', flexShrink: 0 }}>
                    <div className="mono" style={{ fontWeight: 700, fontSize: 15 }}>
                      {it.on_hand_quantity} {it.unit_of_issue}
                    </div>
                    <div style={{ fontSize: 11, color: 'var(--text-muted)' }}>Par {it.reorder_limit}</div>
                  </div>
                </Link>
              ))}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ==================== VIEW B: SCANNED LINE ITEM QUICK UPDATE ====================
  if (loadingItem) {
    return (
      <div className="scan-container">
        <div className="card card-body" style={{ textAlign: 'center', padding: 48 }}>
          Loading line item <span className="mono">{code}</span>…
        </div>
      </div>
    );
  }

  if (itemError || !item) {
    return (
      <div className="scan-container">
        <div className="alert-banner danger">
          <AlertTriangle size={18} />
          <div>
            <strong>Line Item Not Found</strong>
            <div>{itemError || `No item matched QR code "${code}".`}</div>
          </div>
        </div>
        <Link to="/scan" className="btn btn-primary">
          <ArrowLeft size={16} /> Back to QR Scanner
        </Link>
      </div>
    );
  }

  const willTriggerPar = quantity <= item.reorder_limit;
  const delta = quantity - item.on_hand_quantity;

  return (
    <div className="scan-container">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14 }}>
        <Link to="/scan" className="btn btn-secondary btn-sm">
          <ArrowLeft size={15} /> Scan Another Item
        </Link>
        <span className="qr-chip">
          <QrCode size={14} /> {item.qr_code}
        </span>
      </div>

      {/* Confirmation Banner after saving */}
      {updateResult && (
        <div className="alert-banner ok" id="scan-save-confirmation" style={{ flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
            <CheckCircle2 size={18} />
            <span>
              Stock updated: {updateResult.previousQuantity} &rarr; {updateResult.newQuantity}{' '}
              {item.unit_of_issue}
            </span>
          </div>
          {updateResult.emailAlert && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13 }}>
              <Mail size={15} />
              <span>
                Low-stock par alert sent to <strong>{updateResult.emailAlert.recipientEmail}</strong> (
                {updateResult.emailAlert.deliveryStatus === 'sent' ? 'SMTP Sent' : 'Logged in Alert Outbox'})
              </span>
            </div>
          )}
          {updateResult.autoOrderCreated && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13 }}>
              <ClipboardList size={15} />
              <span>
                Pending order{' '}
                <Link to="/orders" style={{ fontWeight: 700, textDecoration: 'underline' }}>
                  {updateResult.autoOrderCreated.order_number}
                </Link>{' '}
                queued for approval ({updateResult.autoOrderCreated.requested_quantity} {item.unit_of_issue}).
              </span>
            </div>
          )}
        </div>
      )}

      {/* Main Mobile Item Update Card */}
      <div className="card" style={{ marginBottom: 18 }}>
        <div className="card-body">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 12 }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--brand-primary)', textTransform: 'uppercase' }}>
                {item.type_of_brace} &middot; {item.site_name}
              </div>
              <h1 style={{ margin: '4px 0 6px', fontSize: 22, fontWeight: 800, lineHeight: 1.2 }}>
                {item.title}
              </h1>
              <div style={{ fontSize: 13, color: 'var(--text-secondary)', display: 'flex', flexWrap: 'wrap', gap: 10 }}>
                <span className="mono">SKU: {item.product_number}</span>
                <span>&middot;</span>
                <span>{item.manufacturer || item.vendor}</span>
                <span>&middot;</span>
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <MapPin size={13} /> {item.bin_location}
                </span>
              </div>
            </div>
            <StockStatusBadge status={item.quantity_status} />
          </div>

          <div style={{ marginTop: 16 }}>
            <StockMeter
              onHand={quantity}
              par={item.reorder_limit}
              max={item.maximum_quantity}
              unit={item.unit_of_issue}
            />
          </div>

          <form onSubmit={handleSaveQuantity} style={{ marginTop: 20 }}>
            <div style={{ textAlign: 'center', fontSize: 12.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>
              New On-Hand Quantity ({item.unit_of_issue})
            </div>

            <div className="stepper-box">
              <button
                type="button"
                id="btn-qty-minus"
                className="stepper-btn"
                aria-label="Decrease quantity by 1"
                onClick={() => setQuantity((q) => Math.max(0, q - 1))}
              >
                <Minus size={26} />
              </button>
              <input
                id="input-scan-quantity"
                type="number"
                min={0}
                className="stepper-input"
                value={quantity}
                onChange={(e) => setQuantity(Math.max(0, Number(e.target.value) || 0))}
              />
              <button
                type="button"
                id="btn-qty-plus"
                className="stepper-btn"
                aria-label="Increase quantity by 1"
                onClick={() => setQuantity((q) => q + 1)}
              >
                <Plus size={26} />
              </button>
            </div>

            <div className="quick-delta-row">
              {[-5, -2, -1, +1, +2, +5].map((d) => (
                <button
                  key={d}
                  type="button"
                  className="delta-chip"
                  onClick={() => setQuantity((q) => Math.max(0, q + d))}
                >
                  {d > 0 ? `+${d}` : d}
                </button>
              ))}
            </div>

            {willTriggerPar && (
              <div className="alert-banner warn" style={{ marginBottom: 16 }}>
                <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 1 }} />
                <div>
                  <strong>At or Below Par Limit ({item.reorder_limit} {item.unit_of_issue})</strong>
                  <div style={{ fontSize: 12.5, marginTop: 2 }}>
                    {item.alert_email_sent === 0
                      ? `Saving will automatically email ${item.effective_alert_email} and queue a pending reorder for approval.`
                      : `Low-stock alert already sent for this cycle (will reset once replenished above ${item.reorder_limit} ${item.unit_of_issue}).`}
                  </div>
                </div>
              </div>
            )}

            <div className="form-field" style={{ marginBottom: 14 }}>
              <label className="form-label" htmlFor="scan-notes">
                Note (Optional — e.g. patient fitting, clinic room, shipment)
              </label>
              <input
                id="scan-notes"
                type="text"
                className="input"
                placeholder="Pulled for clinic fitting / restocked from shipment…"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            {/* If scanning on a phone without an active session, allow instant 4-digit PIN */}
            {!user && (
              <div
                style={{
                  padding: 14,
                  background: 'var(--bg-subtle)',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 10,
                  marginBottom: 14,
                }}
              >
                <label
                  className="form-label"
                  htmlFor="scan-staff-pin"
                  style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 6 }}
                >
                  <KeyRound size={15} color="var(--brand-primary)" />
                  Enter Your 4-Digit Staff PIN to Confirm Update
                </label>
                <input
                  id="scan-staff-pin"
                  type="password"
                  inputMode="numeric"
                  maxLength={6}
                  className="input mono"
                  placeholder="e.g. 3003"
                  value={staffPin}
                  onChange={(e) => setStaffPin(e.target.value.replace(/\D/g, ''))}
                  required
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 6, flexWrap: 'wrap', gap: 6 }}>
                  <span className="form-help">
                    {IS_STATIC_DEMO
                      ? 'Demo PINs: 3003 Staff · 2002 Approver · 1001 Admin'
                      : 'Enter your assigned 4-digit staff PIN to record this scan.'}
                  </span>
                  <Link to="/login" style={{ fontSize: 12, fontWeight: 600 }}>
                    Sign In / Switch Account
                  </Link>
                </div>
              </div>
            )}

            {saveError && <div className="alert-banner danger">{saveError}</div>}

            <button
              type="submit"
              id="btn-save-scan-qty"
              className="btn btn-primary btn-lg"
              disabled={saving}
              style={{ width: '100%' }}
            >
              {saving
                ? 'Updating Central Server…'
                : delta === 0
                  ? `Confirm Count (${quantity} ${item.unit_of_issue})`
                  : `Save Quantity (${delta > 0 ? `+${delta}` : delta} → ${quantity} ${item.unit_of_issue})`}
            </button>
          </form>
        </div>
      </div>

      {/* Item Specs + Recent Scans */}
      <div className="card">
        <div className="card-header">
          <h2 className="card-title">Recent Updates for This Line Item</h2>
        </div>
        {recentTx.length === 0 ? (
          <div className="card-body" style={{ color: 'var(--text-muted)', fontSize: 13 }}>
            No updates recorded yet.
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Change</th>
                  <th>Staff</th>
                  <th>Note</th>
                  <th>Time</th>
                </tr>
              </thead>
              <tbody>
                {recentTx.slice(0, 5).map((tx) => (
                  <tr key={tx.id}>
                    <td className="mono">
                      <strong>
                        {tx.previous_quantity} &rarr; {tx.new_quantity}
                      </strong>{' '}
                      ({tx.delta > 0 ? `+${tx.delta}` : tx.delta})
                    </td>
                    <td>{tx.actor_name}</td>
                    <td style={{ color: 'var(--text-secondary)' }}>{tx.notes || '—'}</td>
                    <td style={{ fontSize: 12, color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>
                      {formatTimestamp(tx.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
