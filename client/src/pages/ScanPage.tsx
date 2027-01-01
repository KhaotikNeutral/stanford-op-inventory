import React, { useEffect, useMemo, useRef, useState } from 'react';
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
  ChevronRight,
  ClipboardList,
  Image as ImageIcon,
  ZoomIn,
  X,
  Clock,
  Calendar,
  PackageCheck,
} from 'lucide-react';
import { apiRequest, formatDateOnly, formatTimestamp, resolveImageUrl } from '../api';
import type { InventoryItem, QuantityUpdateResponse, Site } from '../types';
import { useAuth } from '../context/AuthContext';
import { StockMeter, StockStatusBadge } from '../components/StockBadges';

function extractQrCodeFromScan(raw: string): string {
  const trimmed = raw.trim();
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

  // Standalone Scanner & Full Inventory Search state (when no :code in URL)
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState('');
  const [allItems, setAllItems] = useState<InventoryItem[]>([]);
  const [sites, setSites] = useState<Site[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [selectedHub, setSelectedHub] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const scannerRef = useRef<Html5Qrcode | null>(null);

  // Scanned Line Item state (when :code is present)
  const [item, setItem] = useState<InventoryItem | null>(null);
  const [loadingItem, setLoadingItem] = useState(false);
  const [itemError, setItemError] = useState('');
  const [quantity, setQuantity] = useState<number>(0);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [updateResult, setUpdateResult] = useState<QuantityUpdateResponse | null>(null);
  const [zoomOpen, setZoomOpen] = useState(false);

  // Load full active inventory and SHC hub list on /scan
  useEffect(() => {
    if (code) return;
    setLoadingList(true);
    Promise.all([
      apiRequest<{ items: InventoryItem[] }>('/api/items'),
      apiRequest<{ sites: Site[] }>('/api/items/meta'),
    ])
      .then(([itemsRes, metaRes]) => {
        setAllItems(itemsRes.items);
        setSites(metaRes.sites);
      })
      .catch(() => {})
      .finally(() => setLoadingList(false));
  }, [code]);

  // Load single line item when :code route param changes
  useEffect(() => {
    setZoomOpen(false);
    if (!code) {
      setItem(null);
      setUpdateResult(null);
      return;
    }
    setLoadingItem(true);
    setItemError('');
    setSaveError('');
    setUpdateResult(null);

    apiRequest<{ item: InventoryItem }>(`/api/items/by-code/${encodeURIComponent(code)}`)
      .then((res) => {
        setItem(res.item);
        setQuantity(res.item.on_hand_quantity);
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
          scannerRef.current = null;
          setCameraActive(false);
          navigate(`/scan/${encodeURIComponent(parsedCode)}`);
        },
        () => {
          // Ignore per-frame decode misses
        }
      );
    } catch (err) {
      scannerRef.current = null;
      setCameraActive(false);
      setCameraError(
        err instanceof Error
          ? `Camera unavailable (${err.message}). Scan using your phone's native camera app or search the full inventory list below.`
          : "Camera unavailable in this browser. Search the full inventory list below or use your phone's native camera app."
      );
    }
  };

  const stopCamera = async () => {
    if (scannerRef.current) {
      await scannerRef.current.stop().catch(() => {});
      try {
        scannerRef.current.clear();
      } catch {
        // Ignore clear errors if already stopped
      }
      scannerRef.current = null;
    }
    setCameraActive(false);
  };

  const hubCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const it of allItems) {
      counts[it.site_code] = (counts[it.site_code] || 0) + 1;
    }
    return counts;
  }, [allItems]);

  const filteredItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allItems.filter((it) => {
      if (selectedHub !== 'all' && it.site_code !== selectedHub) return false;
      if (!q) return true;
      return (
        it.title.toLowerCase().includes(q) ||
        it.product_number.toLowerCase().includes(q) ||
        it.qr_code.toLowerCase().includes(q) ||
        (it.barcode_value || '').toLowerCase().includes(q) ||
        it.bin_location.toLowerCase().includes(q) ||
        it.type_of_brace.toLowerCase().includes(q) ||
        it.site_code.toLowerCase().includes(q) ||
        it.site_name.toLowerCase().includes(q)
      );
    });
  }, [allItems, selectedHub, searchQuery]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = extractQrCodeFromScan(searchQuery);
    if (!cleaned) return;
    const lower = cleaned.toLowerCase();
    const exactMatch = allItems.find(
      (it) =>
        it.qr_code.toLowerCase() === lower ||
        (it.barcode_value && it.barcode_value.toLowerCase() === lower)
    );
    if (exactMatch) {
      navigate(`/scan/${encodeURIComponent(exactMatch.qr_code)}`);
      return;
    }
    if (filteredItems.length === 1) {
      navigate(`/scan/${encodeURIComponent(filteredItems[0].qr_code)}`);
      return;
    }
    if (/^OP-[A-Z0-9]+-\d+$/i.test(cleaned)) {
      navigate(`/scan/${encodeURIComponent(cleaned.toUpperCase())}`);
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
          }),
        }
      );
      setItem(res.item);
      setQuantity(res.item.on_hand_quantity);
      setUpdateResult(res);
      if (user) {
        await refreshPendingCount();
      }
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Failed to update quantity');
    } finally {
      setSaving(false);
    }
  };

  // ==================== VIEW A: STANDALONE QR SCANNER & FULL INVENTORY SEARCH ====================
  if (!code) {
    return (
      <div className="scan-container">
        <div className="card" style={{ marginBottom: 16 }}>
          <div className="card-body">
            <div style={{ marginBottom: 14 }}>
              <h1 style={{ margin: '0 0 4px', fontSize: 21, fontWeight: 800 }}>
                Scan QR or Search Inventory
              </h1>
              <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary)' }}>
                Scan a bin QR code or search any item below to update its on-hand stock.
              </p>
            </div>

            <form onSubmit={handleSearchSubmit} style={{ display: 'flex', gap: 8, alignItems: 'stretch' }}>
              <div className="search-input-wrap" style={{ flex: 1, minWidth: 0 }}>
                <Search size={16} />
                <input
                  id="scan-search-input"
                  type="search"
                  className="input"
                  placeholder="Search full inventory by name, SKU, QR code, bin, or hub…"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>
              {cameraActive ? (
                <button
                  type="button"
                  id="btn-stop-camera"
                  className="btn btn-danger-outline"
                  onClick={stopCamera}
                >
                  <CameraOff size={16} />
                  <span>Stop</span>
                </button>
              ) : (
                <button
                  type="button"
                  id="btn-start-camera"
                  className="btn btn-primary"
                  onClick={startCamera}
                >
                  <Camera size={16} />
                  <span>Scan QR</span>
                </button>
              )}
            </form>

            {cameraError && (
              <div className="alert-banner warn" style={{ marginTop: 12, marginBottom: 0 }}>
                {cameraError}
              </div>
            )}

            {/* Always mounted so Html5Qrcode immediately finds #qr-reader-region when starting */}
            <div
              className="qr-camera-frame"
              style={{ display: cameraActive ? 'block' : 'none', marginTop: 12, minHeight: 220 }}
            >
              <div id="qr-reader-region" style={{ width: '100%' }} />
            </div>

            {/* Compact Hub Filter Pills */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 14 }}>
              <button
                type="button"
                className={`btn btn-sm ${selectedHub === 'all' ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setSelectedHub('all')}
              >
                All Hubs ({allItems.length})
              </button>
              {sites.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  className={`btn btn-sm ${selectedHub === s.code ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => setSelectedHub(s.code)}
                  title={s.name}
                >
                  {s.code} ({hubCounts[s.code] || 0})
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Full Inventory Search Results (with read-only device thumbnails) */}
        <div className="card">
          <div className="card-header">
            <h2 className="card-title">
              <QrCode size={16} color="var(--brand-primary)" />
              {filteredItems.length === allItems.length
                ? `All Line Items (${allItems.length})`
                : `Matching Items (${filteredItems.length} of ${allItems.length})`}
            </h2>
            {(searchQuery || selectedHub !== 'all') && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setSearchQuery('');
                  setSelectedHub('all');
                }}
              >
                Clear Filter
              </button>
            )}
          </div>
          <div className="card-body" style={{ paddingTop: 12 }}>
            {loadingList ? (
              <div style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)', fontSize: 13.5 }}>
                Loading inventory list…
              </div>
            ) : filteredItems.length === 0 ? (
              <div style={{ textAlign: 'center', padding: 28, color: 'var(--text-muted)', fontSize: 13.5 }}>
                No line items matched your search. Try another name, SKU, QR code, or hub.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {filteredItems.map((it) => {
                  const imgSrc = resolveImageUrl(it.product_image);
                  return (
                    <Link
                      key={it.id}
                      to={`/scan/${encodeURIComponent(it.qr_code)}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: 12,
                        padding: '10px 14px',
                        borderRadius: 10,
                        border: '1px solid var(--border-subtle)',
                        background: 'var(--bg-surface)',
                        color: 'inherit',
                      }}
                    >
                      <div
                        style={{
                          width: 44,
                          height: 44,
                          borderRadius: 8,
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
                        {imgSrc ? (
                          <img
                            src={imgSrc}
                            alt={it.title}
                            loading="lazy"
                            style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                          />
                        ) : (
                          <ImageIcon size={18} color="var(--text-muted)" />
                        )}
                      </div>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div className="item-cell-title" style={{ marginBottom: 2 }}>
                          {it.title}
                        </div>
                        <div
                          className="item-cell-sub"
                          style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}
                        >
                          <span className="mono" style={{ fontWeight: 600, color: 'var(--brand-primary)' }}>
                            {it.qr_code}
                          </span>
                          <span>&middot;</span>
                          <span style={{ fontWeight: 600 }}>{it.site_code}</span>
                          <span>&middot;</span>
                          <span>{it.bin_location}</span>
                        </div>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexShrink: 0 }}>
                        <div style={{ textAlign: 'right' }}>
                          <div className="mono" style={{ fontWeight: 700, fontSize: 15 }}>
                            {it.on_hand_quantity} {it.unit_of_issue}
                          </div>
                          <div style={{ fontSize: 11, color: 'var(--text-muted)', marginBottom: 3 }}>
                            Par {it.reorder_limit}
                          </div>
                          <StockStatusBadge status={it.quantity_status} />
                        </div>
                        <ChevronRight size={18} color="var(--text-muted)" />
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // ==================== VIEW B: SIMPLIFIED STANDALONE ITEM STOCK UPDATE ====================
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
        <Link to="/scan" className="btn btn-primary" style={{ width: '100%' }}>
          <Search size={16} /> Search Inventory / Scan Again
        </Link>
      </div>
    );
  }

  const willTriggerPar = quantity <= item.reorder_limit;
  const delta = quantity - item.on_hand_quantity;
  const deviceImgSrc = resolveImageUrl(item.product_image);

  return (
    <div className="scan-container">
      {/* Post-save Confirmation Banner (plain text only — no portal links) */}
      {updateResult && (
        <div className="alert-banner ok" id="scan-save-confirmation" style={{ flexDirection: 'column', gap: 8 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700 }}>
            <CheckCircle2 size={18} />
            <span>
              Stock updated: {updateResult.previousQuantity} &rarr; {updateResult.newQuantity}{' '}
              {item.unit_of_issue}
            </span>
          </div>
          {updateResult.alertCancelled && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13 }}>
              <Clock size={15} />
              <span>Pending low-stock alert &amp; reorder were automatically canceled.</span>
            </div>
          )}
          {updateResult.pendingAlert && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13 }}>
              <Clock size={15} />
              <span>
                Low-stock alert &amp; reorder queued for <strong>{updateResult.pendingAlert.recipientEmail}</strong> —
                will send in {updateResult.pendingAlert.graceMinutes} min if stock stays at or below par (
                {item.reorder_limit} {item.unit_of_issue}). Update above par before then to cancel automatically.
              </span>
            </div>
          )}
          {updateResult.suppressionReason === 'open_order' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13 }}>
              <ClipboardList size={15} />
              <span>A refill order is already open for this item — duplicate low-stock email suppressed.</span>
            </div>
          )}
          {updateResult.suppressionReason === 'cooldown' && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13 }}>
              <Clock size={15} />
              <span>
                Recent low-stock alert already sent — duplicate email suppressed during cooldown
                {updateResult.cooldownUntil ? ` (until ${formatTimestamp(updateResult.cooldownUntil)})` : ''}.
              </span>
            </div>
          )}
          {updateResult.emailAlert && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13 }}>
              <Mail size={15} />
              <span>
                Low-stock par alert triggered for <strong>{updateResult.emailAlert.recipientEmail}</strong> (
                {updateResult.emailAlert.deliveryStatus === 'sent' ? 'Email Sent' : 'Recorded in Alert Outbox'}).
              </span>
            </div>
          )}
          {updateResult.autoOrderCreated && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 13 }}>
              <ClipboardList size={15} />
              <span>
                Automatic reorder request <strong>{updateResult.autoOrderCreated.order_number}</strong> queued for
                approval ({updateResult.autoOrderCreated.requested_quantity} {item.unit_of_issue}).
              </span>
            </div>
          )}
        </div>
      )}

      {/* Main Single-Item Mobile Stock Update Card */}
      <div className="card" style={{ marginBottom: 14 }}>
        <div className="card-body">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 8,
              marginBottom: 10,
              flexWrap: 'wrap',
            }}
          >
            <span className="qr-chip">
              <QrCode size={14} /> {item.qr_code}
            </span>
            <StockStatusBadge status={item.quantity_status} />
          </div>

          <div>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--brand-primary)', textTransform: 'uppercase' }}>
              {item.type_of_brace} &middot; {item.site_name}
            </div>
            <h1 style={{ margin: '4px 0 6px', fontSize: 22, fontWeight: 800, lineHeight: 1.2 }}>
              {item.title}
            </h1>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              <span className="mono">SKU: {item.product_number}</span>
              <span>&middot;</span>
              <span>{item.manufacturer || item.vendor}</span>
              <span>&middot;</span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                <MapPin size={13} /> {item.bin_location}
              </span>
            </div>
          </div>

          {/* Read-only Device Image (zero upload or edit controls in QR mode) */}
          <div style={{ marginTop: 14 }}>
            {deviceImgSrc ? (
              <button
                type="button"
                id="btn-scan-zoom-image"
                onClick={() => setZoomOpen(true)}
                aria-label={`View larger photo of ${item.title}`}
                style={{
                  position: 'relative',
                  width: '100%',
                  height: 170,
                  background: '#ffffff',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 12,
                  padding: 8,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'zoom-in',
                  overflow: 'hidden',
                }}
              >
                <img
                  src={deviceImgSrc}
                  alt={item.title}
                  style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                />
                <span
                  style={{
                    position: 'absolute',
                    right: 8,
                    bottom: 8,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontSize: 11,
                    fontWeight: 600,
                    color: '#475569',
                    background: 'rgba(248, 250, 252, 0.92)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 999,
                    padding: '3px 8px',
                  }}
                >
                  <ZoomIn size={12} /> Tap to enlarge
                </span>
              </button>
            ) : (
              <div
                style={{
                  width: '100%',
                  height: 82,
                  background: 'var(--bg-subtle)',
                  border: '1px dashed var(--border-strong)',
                  borderRadius: 12,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: 8,
                  color: 'var(--text-muted)',
                  fontSize: 12.5,
                }}
              >
                <ImageIcon size={18} />
                <span>No device image available</span>
              </div>
            )}
          </div>

          <div style={{ marginTop: 16 }}>
            <StockMeter
              onHand={quantity}
              par={item.reorder_limit}
              max={item.maximum_quantity}
              unit={item.unit_of_issue}
            />
          </div>

          <form onSubmit={handleSaveQuantity} style={{ marginTop: 22 }}>
            <div
              style={{
                textAlign: 'center',
                fontSize: 12.5,
                fontWeight: 700,
                color: 'var(--text-muted)',
                textTransform: 'uppercase',
              }}
            >
              On-Hand Quantity ({item.unit_of_issue})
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
                  <strong>
                    At or Below Par Limit ({item.reorder_limit} {item.unit_of_issue})
                  </strong>
                  <div style={{ fontSize: 12.5, marginTop: 2 }}>
                    {item.open_order_status
                      ? `A refill order is already ${item.open_order_status} for this item — duplicate low-stock emails are suppressed.`
                      : item.pending_alert_send_at
                        ? `Low-stock alert already queued (scheduled for ${formatTimestamp(item.pending_alert_send_at)}). Correct count above ${item.reorder_limit} ${item.unit_of_issue} before then to cancel.`
                        : item.alert_email_sent === 0
                          ? `Saving will queue a low-stock alert for ${item.effective_alert_email} and reorder request after the grace period.`
                          : `Low-stock alert already sent for this cycle (resets once restocked above ${item.reorder_limit} ${item.unit_of_issue}).`}
                  </div>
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
                ? 'Saving Quantity…'
                : delta === 0
                  ? `Confirm Count (${quantity} ${item.unit_of_issue})`
                  : `Save Quantity (${delta > 0 ? `+${delta}` : delta} → ${quantity} ${item.unit_of_issue})`}
            </button>
          </form>
        </div>
      </div>

      <Link to="/scan" className="btn btn-secondary" style={{ width: '100%' }}>
        <ArrowLeft size={16} /> Scan or Search Another Item
      </Link>

      {/* Bottom Read-Only Refill & Restock History Footer */}
      <div
        id="scan-refill-dates-footer"
        className="card"
        style={{ marginTop: 14, padding: '12px 14px' }}
      >
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                fontSize: 11,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.03em',
                color: 'var(--text-muted)',
              }}
            >
              <Calendar size={12} /> Last Ordered (Refill)
            </div>
            <div
              id="scan-last-ordered-date"
              style={{ fontSize: 13.5, fontWeight: 700, marginTop: 3, color: 'var(--text-primary)' }}
            >
              {item.reorder_date ? formatDateOnly(item.reorder_date) : 'Not ordered yet'}
            </div>
          </div>
          <div style={{ borderLeft: '1px solid var(--border-subtle)', paddingLeft: 12 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 5,
                fontSize: 11,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.03em',
                color: 'var(--text-muted)',
              }}
            >
              <PackageCheck size={12} /> Last Restocked
            </div>
            <div
              id="scan-last-restocked-date"
              style={{ fontSize: 13.5, fontWeight: 700, marginTop: 3, color: 'var(--text-primary)' }}
            >
              {item.last_restock_date ? formatDateOnly(item.last_restock_date) : 'Not restocked yet'}
            </div>
          </div>
        </div>
      </div>

      {/* Read-only Device Image Zoom Lightbox */}
      {zoomOpen && deviceImgSrc && (
        <div className="modal-backdrop" onClick={() => setZoomOpen(false)}>
          <div className="modal-panel narrow" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{item.title}</h2>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setZoomOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <div className="modal-body" style={{ textAlign: 'center' }}>
              <div
                style={{
                  background: '#ffffff',
                  border: '1px solid var(--border-subtle)',
                  borderRadius: 12,
                  padding: 12,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  maxHeight: '65vh',
                }}
              >
                <img
                  src={deviceImgSrc}
                  alt={item.title}
                  style={{ maxWidth: '100%', maxHeight: '55vh', objectFit: 'contain' }}
                />
              </div>
              <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 10 }}>
                <span className="mono">{item.qr_code}</span> &middot; SKU {item.product_number}
              </div>
            </div>
            <div className="modal-footer">
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setZoomOpen(false)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
