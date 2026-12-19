import React, { useEffect, useState } from 'react';
import { Printer, CheckSquare, Square, QrCode, Copy, Check } from 'lucide-react';
import { apiRequest, buildQrScanUrl, IS_STATIC_DEMO } from '../api';
import type { InventoryItem } from '../types';
import { useAuth } from '../context/AuthContext';
import { QrCodeCanvas } from '../components/QrCodeCanvas';

export const LabelsPage: React.FC = () => {
  const { selectedSiteId } = useAuth();
  const [items, setItems] = useState<InventoryItem[]>([]);
  const [publicBaseUrl, setPublicBaseUrl] = useState(
    () => window.location.origin + (IS_STATIC_DEMO ? window.location.pathname.replace(/\/+$/, '') : '')
  );
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [density, setDensity] = useState<'standard' | 'compact'>('standard');
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    const qs = selectedSiteId ? `?siteId=${selectedSiteId}` : '';
    apiRequest<{ items: InventoryItem[]; publicBaseUrl: string }>(`/api/items${qs}`)
      .then((res) => {
        setItems(res.items);
        if (res.publicBaseUrl) setPublicBaseUrl(res.publicBaseUrl);
        setSelectedIds(new Set(res.items.map((it) => it.id)));
      })
      .finally(() => setLoading(false));
  }, [selectedSiteId]);

  const toggleItem = (id: number) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const selectAll = () => setSelectedIds(new Set(items.map((it) => it.id)));
  const clearAll = () => setSelectedIds(new Set());

  const copyScanUrl = async (it: InventoryItem) => {
    const url = buildQrScanUrl(publicBaseUrl, it.qr_code);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(it.id);
      setTimeout(() => setCopiedId((prev) => (prev === it.id ? null : prev)), 1500);
    } catch {
      // ignore clipboard error
    }
  };

  const printedItems = items.filter((it) => selectedIds.has(it.id));
  const examplePrefix = buildQrScanUrl(publicBaseUrl, '<QR_CODE>').replace('%3CQR_CODE%3E', '<QR_CODE>');

  return (
    <div>
      <div className="page-header no-print">
        <div>
          <h1 className="page-title">Printable QR Code Label Sheets</h1>
          <p className="page-subtitle">
            High-contrast, phone-scannable bin labels with 4-module quiet zones — replaces Barcode Maker.xlsx.
          </p>
        </div>
        <div className="header-actions">
          <select
            className="select filter-select"
            value={density}
            onChange={(e) => setDensity(e.target.value as 'standard' | 'compact')}
          >
            <option value="standard">Standard Labels (3 per row)</option>
            <option value="compact">Compact Labels (4 per row)</option>
          </select>
          <button
            type="button"
            id="btn-print-labels"
            className="btn btn-primary"
            disabled={printedItems.length === 0}
            onClick={() => window.print()}
          >
            <Printer size={16} /> Print {printedItems.length} QR Labels
          </button>
        </div>
      </div>

      {/* Item Picker Controls (hidden when printing) */}
      <div className="card no-print" style={{ marginBottom: 18 }}>
        <div className="card-header">
          <h2 className="card-title">
            <QrCode size={17} color="var(--brand-primary)" />
            Select Line Items to Print ({selectedIds.size} of {items.length})
          </h2>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={selectAll}>
              Select All
            </button>
            <button type="button" className="btn btn-ghost btn-sm" onClick={clearAll}>
              Clear
            </button>
          </div>
        </div>
        <div className="card-body" style={{ padding: '12px 18px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {items.map((it) => {
              const checked = selectedIds.has(it.id);
              return (
                <button
                  key={it.id}
                  type="button"
                  onClick={() => toggleItem(it.id)}
                  className={`btn btn-sm ${checked ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ fontWeight: 500 }}
                >
                  {checked ? <CheckSquare size={14} /> : <Square size={14} />}
                  <span>
                    {it.title} <span className="mono" style={{ opacity: 0.85 }}>({it.qr_code})</span>
                  </span>
                </button>
              );
            })}
          </div>
          <div style={{ marginTop: 10, fontSize: 12, color: 'var(--text-muted)' }}>
            Encoded QR target URL: <code className="mono">{examplePrefix}</code> (configurable in Admin Settings).
          </div>
        </div>
      </div>

      {/* Printable Label Sheet */}
      {loading ? (
        <div className="card card-body" style={{ textAlign: 'center', padding: 48 }}>
          Preparing QR label sheet…
        </div>
      ) : printedItems.length === 0 ? (
        <div className="card card-body no-print" style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}>
          Select at least one line item above to preview and print QR labels.
        </div>
      ) : (
        <div className={`label-grid ${density === 'compact' ? 'compact' : ''}`}>
          {printedItems.map((it) => {
            const scanUrl = buildQrScanUrl(publicBaseUrl, it.qr_code);
            return (
              <div key={it.id} className="qr-label-card">
                <QrCodeCanvas
                  value={scanUrl}
                  size={density === 'compact' ? 96 : 118}
                />
                <div className="qr-label-meta">
                  <div className="qr-label-title">{it.title}</div>
                  <div className="qr-label-detail">SKU: {it.product_number}</div>
                  <div className="qr-label-detail">
                    {it.site_code} &middot; {it.bin_location}
                  </div>
                  <div className="qr-label-detail">
                    Par: {it.reorder_limit} / Max: {it.maximum_quantity} {it.unit_of_issue}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 6 }}>
                    <span className="qr-label-code" style={{ marginTop: 0 }}>{it.qr_code}</span>
                    <button
                      type="button"
                      className="btn btn-ghost btn-icon no-print"
                      style={{ padding: 3 }}
                      title={`Copy scan URL: ${scanUrl}`}
                      onClick={() => copyScanUrl(it)}
                    >
                      {copiedId === it.id ? <Check size={13} color="#067647" /> : <Copy size={13} />}
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
