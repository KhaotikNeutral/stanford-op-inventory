import React, { useEffect, useState, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Plus,
  Search,
  QrCode,
  Edit3,
  Upload,
  Download,
  Mail,
  Trash2,
  X,
  ExternalLink,
  CheckCircle2,
  Image as ImageIcon,
} from 'lucide-react';
import QRCode from 'qrcode';
import {
  apiRequest,
  buildQrScanUrl,
  formatCurrency,
  formatDateOnly,
  IS_STATIC_DEMO,
  resolveImageUrl,
  validateImageFile,
} from '../api';
import type { InventoryItem, Site } from '../types';
import { useAuth } from '../context/AuthContext';
import { StockMeter, StockStatusBadge } from '../components/StockBadges';
import { QrCodeCanvas } from '../components/QrCodeCanvas';

interface ItemFormState {
  site_id: number;
  title: string;
  product_number: string;
  manufacturer: string;
  vendor: string;
  unit_of_issue: string;
  type_of_brace: string;
  bin_location: string;
  on_hand_quantity: number;
  maximum_quantity: number;
  reorder_limit: number;
  unit_cost: number;
  qr_code: string;
  barcode_value: string;
  alert_email: string;
  notes: string;
}

const emptyForm = (defaultSiteId: number): ItemFormState => ({
  site_id: defaultSiteId,
  title: '',
  product_number: '',
  manufacturer: '',
  vendor: 'Direct',
  unit_of_issue: 'EA',
  type_of_brace: 'AFO',
  bin_location: 'O&P Lab',
  on_hand_quantity: 5,
  maximum_quantity: 12,
  reorder_limit: 3,
  unit_cost: 0,
  qr_code: '',
  barcode_value: '',
  alert_email: '',
  notes: '',
});

export const InventoryPage: React.FC = () => {
  const { user, sites, selectedSiteId } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();

  const [items, setItems] = useState<InventoryItem[]>([]);
  const [publicBaseUrl, setPublicBaseUrl] = useState(window.location.origin);
  const [braceTypes, setBraceTypes] = useState<string[]>([]);
  const [vendors, setVendors] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);

  const [search, setSearch] = useState('');
  const [braceType, setBraceType] = useState('all');
  const [vendor, setVendor] = useState('all');
  const [status, setStatus] = useState(searchParams.get('status') || 'all');

  // Modals
  const [editingItem, setEditingItem] = useState<InventoryItem | null>(null);
  const [showItemModal, setShowItemModal] = useState(false);
  const [form, setForm] = useState<ItemFormState>(() => emptyForm(sites[0]?.id || 1));
  const [formError, setFormError] = useState('');
  const [savingItem, setSavingItem] = useState(false);
  const [pendingImageFile, setPendingImageFile] = useState<File | null>(null);
  const [pendingImagePreview, setPendingImagePreview] = useState('');
  const [removeImageFlag, setRemoveImageFlag] = useState(false);

  const [imageModalItem, setImageModalItem] = useState<InventoryItem | null>(null);
  const [imageModalBusy, setImageModalBusy] = useState(false);
  const [imageModalError, setImageModalError] = useState('');

  const [qrModalItem, setQrModalItem] = useState<InventoryItem | null>(null);
  const [showCsvModal, setShowCsvModal] = useState(false);
  const [csvText, setCsvText] = useState(
    'Title,Product Number,Manufacturer,Vendor,Unit of Issue,Type of Brace,Bin Location,On-hand Quantity,Maximum Quantity,Re-order Limit,Unit Cost,Barcode Value,Alert Email\nSurestep Pediatric AFO RT,SS-AFO-R-S,Surestep,Direct,EA,AFO,O&P Lab · Bin A3,6,12,3,92.00,8812004411,'
  );
  const [csvSiteId, setCsvSiteId] = useState<number>(sites[0]?.id || 1);
  const [csvStatus, setCsvStatus] = useState('');

  const canManage = user?.role === 'admin' || user?.role === 'approver';

  const clearPendingImage = useCallback(() => {
    setPendingImagePreview((prev) => {
      if (prev.startsWith('blob:')) URL.revokeObjectURL(prev);
      return '';
    });
    setPendingImageFile(null);
    setRemoveImageFlag(false);
  }, []);

  useEffect(() => {
    return () => {
      if (pendingImagePreview.startsWith('blob:')) {
        URL.revokeObjectURL(pendingImagePreview);
      }
    };
  }, [pendingImagePreview]);

  const loadMeta = useCallback(async () => {
    const meta = await apiRequest<{
      sites: Site[];
      braceTypes: string[];
      vendors: string[];
    }>('/api/items/meta');
    setBraceTypes(meta.braceTypes);
    setVendors(meta.vendors);
    if (meta.sites.length > 0) {
      setCsvSiteId((prev) => prev || meta.sites[0].id);
    }
  }, []);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (selectedSiteId) params.set('siteId', String(selectedSiteId));
      if (search.trim()) params.set('search', search.trim());
      if (braceType !== 'all') params.set('braceType', braceType);
      if (vendor !== 'all') params.set('vendor', vendor);
      if (status !== 'all') params.set('status', status);

      const res = await apiRequest<{ items: InventoryItem[]; publicBaseUrl: string }>(
        `/api/items?${params.toString()}`
      );
      setItems(res.items);
      if (res.publicBaseUrl) setPublicBaseUrl(res.publicBaseUrl);
    } finally {
      setLoading(false);
    }
  }, [selectedSiteId, search, braceType, vendor, status]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  useEffect(() => {
    const timer = setTimeout(loadItems, 140);
    return () => clearTimeout(timer);
  }, [loadItems]);

  const openCreateModal = () => {
    setEditingItem(null);
    setForm(emptyForm(selectedSiteId || sites[0]?.id || 1));
    setFormError('');
    clearPendingImage();
    setShowItemModal(true);
  };

  const openEditModal = (it: InventoryItem) => {
    setEditingItem(it);
    setForm({
      site_id: it.site_id,
      title: it.title,
      product_number: it.product_number,
      manufacturer: it.manufacturer,
      vendor: it.vendor,
      unit_of_issue: it.unit_of_issue,
      type_of_brace: it.type_of_brace,
      bin_location: it.bin_location,
      on_hand_quantity: it.on_hand_quantity,
      maximum_quantity: it.maximum_quantity,
      reorder_limit: it.reorder_limit,
      unit_cost: it.unit_cost,
      qr_code: it.qr_code,
      barcode_value: it.barcode_value,
      alert_email: it.alert_email,
      notes: it.notes,
    });
    setFormError('');
    clearPendingImage();
    setShowItemModal(true);
  };

  const closeItemModal = () => {
    clearPendingImage();
    setShowItemModal(false);
  };

  const handleFormImagePick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const err = validateImageFile(file);
    if (err) {
      setFormError(err);
      return;
    }
    setFormError('');
    setPendingImagePreview((prev) => {
      if (prev.startsWith('blob:')) URL.revokeObjectURL(prev);
      return URL.createObjectURL(file);
    });
    setPendingImageFile(file);
    setRemoveImageFlag(false);
  };

  const handleFormImageRemove = () => {
    setPendingImagePreview((prev) => {
      if (prev.startsWith('blob:')) URL.revokeObjectURL(prev);
      return '';
    });
    setPendingImageFile(null);
    setRemoveImageFlag(true);
  };

  const openImageModal = (it: InventoryItem) => {
    setImageModalError('');
    setImageModalItem(it);
  };

  const handleModalImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !imageModalItem || !canManage) return;
    const err = validateImageFile(file);
    if (err) {
      setImageModalError(err);
      return;
    }
    setImageModalBusy(true);
    setImageModalError('');
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await apiRequest<{ item: InventoryItem }>(`/api/items/${imageModalItem.id}/image`, {
        method: 'POST',
        body: fd,
      });
      setImageModalItem(res.item);
      await loadItems();
    } catch (uploadErr) {
      setImageModalError(uploadErr instanceof Error ? uploadErr.message : 'Failed to upload image');
    } finally {
      setImageModalBusy(false);
    }
  };

  const handleModalImageRemove = async () => {
    if (!imageModalItem || !canManage) return;
    setImageModalBusy(true);
    setImageModalError('');
    try {
      const res = await apiRequest<{ item: InventoryItem }>(`/api/items/${imageModalItem.id}/image`, {
        method: 'DELETE',
      });
      setImageModalItem(res.item);
      await loadItems();
    } catch (removeErr) {
      setImageModalError(removeErr instanceof Error ? removeErr.message : 'Failed to remove image');
    } finally {
      setImageModalBusy(false);
    }
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingItem(true);
    setFormError('');
    try {
      let targetItemId: number;
      if (editingItem) {
        await apiRequest(`/api/items/${editingItem.id}`, {
          method: 'PUT',
          body: JSON.stringify(form),
        });
        targetItemId = editingItem.id;
      } else {
        const created = await apiRequest<{ item: InventoryItem }>('/api/items', {
          method: 'POST',
          body: JSON.stringify(form),
        });
        targetItemId = created.item.id;
      }

      if (pendingImageFile) {
        const fd = new FormData();
        fd.append('image', pendingImageFile);
        await apiRequest(`/api/items/${targetItemId}/image`, {
          method: 'POST',
          body: fd,
        });
      } else if (editingItem && removeImageFlag && editingItem.product_image) {
        await apiRequest(`/api/items/${targetItemId}/image`, {
          method: 'DELETE',
        });
      }

      clearPendingImage();
      setShowItemModal(false);
      await Promise.all([loadItems(), loadMeta()]);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save item');
    } finally {
      setSavingItem(false);
    }
  };

  const handleArchiveItem = async (it: InventoryItem) => {
    if (!window.confirm(`Archive "${it.title}" (${it.qr_code})?`)) return;
    await apiRequest(`/api/items/${it.id}`, { method: 'DELETE' });
    await loadItems();
  };

  const handleCsvImport = async (e: React.FormEvent) => {
    e.preventDefault();
    setCsvStatus('');
    const lines = csvText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length < 2) {
      setCsvStatus('Please include a header row and at least one item row.');
      return;
    }

    const rows = lines.slice(1).map((line) => {
      const cols = line.split(',').map((c) => c.trim());
      return {
        title: cols[0] || '',
        product_number: cols[1] || '',
        manufacturer: cols[2] || '',
        vendor: cols[3] || 'Direct',
        unit_of_issue: cols[4] || 'EA',
        type_of_brace: cols[5] || 'General O&P',
        bin_location: cols[6] || 'O&P Lab',
        on_hand_quantity: Number(cols[7] || 0),
        maximum_quantity: Number(cols[8] || 10),
        reorder_limit: Number(cols[9] || 3),
        unit_cost: Number(cols[10] || 0),
        barcode_value: cols[11] || '',
        alert_email: cols[12] || '',
      };
    }).filter((r) => r.title.length > 0);

    try {
      const res = await apiRequest<{ imported: number }>('/api/items/import-csv', {
        method: 'POST',
        body: JSON.stringify({ site_id: csvSiteId, rows }),
      });
      setCsvStatus(`Successfully imported ${res.imported} line item(s) with unique QR codes!`);
      await Promise.all([loadItems(), loadMeta()]);
    } catch (err) {
      setCsvStatus(err instanceof Error ? err.message : 'Import failed');
    }
  };

  const exportCsv = () => {
    const header = [
      'QR Code',
      'Site',
      'Title',
      'Product Number',
      'Manufacturer',
      'Vendor',
      'Unit of Issue',
      'Type of Brace',
      'Bin Location',
      'On-Hand Qty',
      'Par Limit',
      'Max Qty',
      'Unit Cost',
      'Alert Email',
      'Status',
    ];
    const csvRows = [
      header.join(','),
      ...items.map((it) =>
        [
          it.qr_code,
          it.site_code,
          `"${it.title.replace(/"/g, '""')}"`,
          it.product_number,
          `"${it.manufacturer.replace(/"/g, '""')}"`,
          `"${it.vendor.replace(/"/g, '""')}"`,
          it.unit_of_issue,
          `"${it.type_of_brace.replace(/"/g, '""')}"`,
          `"${it.bin_location.replace(/"/g, '""')}"`,
          it.on_hand_quantity,
          it.reorder_limit,
          it.maximum_quantity,
          it.unit_cost,
          it.effective_alert_email,
          it.quantity_status,
        ].join(',')
      ),
    ].join('\n');

    const blob = new Blob([csvRows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `op-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div>
      <div className="page-header">
        <div>
          <h1 className="page-title">O&amp;P Inventory Catalog</h1>
          <p className="page-subtitle">
            Central logistics database for braces, prosthetic components, fabrication stock, par limits, and QR codes.
          </p>
        </div>
        <div className="header-actions">
          <button type="button" className="btn btn-secondary" onClick={exportCsv}>
            <Download size={15} /> Export CSV
          </button>
          {canManage && (
            <>
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  setCsvStatus('');
                  setShowCsvModal(true);
                }}
              >
                <Upload size={15} /> Import CSV
              </button>
              <button type="button" id="btn-add-item" className="btn btn-primary" onClick={openCreateModal}>
                <Plus size={16} /> Add Line Item
              </button>
            </>
          )}
        </div>
      </div>

      <div className="card">
        <div className="filter-bar">
          <div className="search-input-wrap">
            <Search size={16} />
            <input
              id="inventory-search-input"
              type="text"
              className="input"
              placeholder="Search item title, SKU, manufacturer, vendor, bin, or QR code…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>

          <select
            className="select filter-select"
            aria-label="Filter by stock status"
            value={status}
            onChange={(e) => {
              setStatus(e.target.value);
              if (e.target.value === 'all') {
                searchParams.delete('status');
                setSearchParams(searchParams);
              }
            }}
          >
            <option value="all">All Stock Statuses</option>
            <option value="needs_reorder">Needs Reorder (Low &amp; Out)</option>
            <option value="out_of_stock">Out of Stock</option>
            <option value="low_stock">Low Stock (At/Below Par)</option>
            <option value="in_stock">In Stock (Above Par)</option>
          </select>

          <select
            className="select filter-select"
            aria-label="Filter by brace type"
            value={braceType}
            onChange={(e) => setBraceType(e.target.value)}
          >
            <option value="all">All Categories</option>
            {braceTypes.map((bt) => (
              <option key={bt} value={bt}>
                {bt}
              </option>
            ))}
          </select>

          <select
            className="select filter-select"
            aria-label="Filter by vendor"
            value={vendor}
            onChange={(e) => setVendor(e.target.value)}
          >
            <option value="all">All Vendors</option>
            {vendors.map((v) => (
              <option key={v} value={v}>
                {v}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <div className="card-body" style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}>
            Loading inventory items…
          </div>
        ) : items.length === 0 ? (
          <div className="card-body" style={{ textAlign: 'center', padding: 48, color: 'var(--text-muted)' }}>
            No inventory items match your filters.
          </div>
        ) : (
          <div className="table-wrap">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Line Item &amp; SKU</th>
                  <th>Device Image</th>
                  <th>Site &amp; Bin</th>
                  <th>Vendor / Category</th>
                  <th>Stock vs. Par</th>
                  <th>Status &amp; Alert</th>
                  <th>QR Code</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {items.map((it) => {
                  const thumbSrc = resolveImageUrl(it.product_image);
                  return (
                  <tr key={it.id}>
                    <td>
                      <div className="item-cell-title">{it.title}</div>
                      <div className="item-cell-sub">
                        <span className="mono">{it.product_number}</span>
                        {it.manufacturer ? ` · ${it.manufacturer}` : ''}
                        {it.unit_cost > 0 ? ` · ${formatCurrency(it.unit_cost)}/${it.unit_of_issue}` : ''}
                      </div>
                    </td>
                    <td>
                      <button
                        type="button"
                        onClick={() => openImageModal(it)}
                        title={canManage ? 'View, upload, or replace device image' : 'View device image'}
                        aria-label={`View image for ${it.title}`}
                        style={{
                          width: 52,
                          height: 52,
                          borderRadius: 8,
                          background: '#ffffff',
                          border: '1px solid var(--border-subtle)',
                          padding: 2,
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          overflow: 'hidden',
                          cursor: 'pointer',
                        }}
                      >
                        {thumbSrc ? (
                          <img
                            src={thumbSrc}
                            alt={it.title}
                            loading="lazy"
                            style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                          />
                        ) : (
                          <ImageIcon size={20} color="var(--text-muted)" />
                        )}
                      </button>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600, fontSize: 13 }}>{it.site_code}</div>
                      <div className="item-cell-sub">{it.bin_location}</div>
                    </td>
                    <td>
                      <div style={{ fontSize: 13, fontWeight: 600 }}>{it.vendor}</div>
                      <div className="item-cell-sub">{it.type_of_brace}</div>
                    </td>
                    <td style={{ minWidth: 155 }}>
                      <StockMeter
                        onHand={it.on_hand_quantity}
                        par={it.reorder_limit}
                        max={it.maximum_quantity}
                        unit={it.unit_of_issue}
                      />
                      <div className="item-cell-sub">
                        Restocked: {formatDateOnly(it.last_restock_date)}
                      </div>
                    </td>
                    <td>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 5, alignItems: 'flex-start' }}>
                        <StockStatusBadge status={it.quantity_status} />
                        <span
                          style={{
                            fontSize: 11,
                            color: it.alert_email_sent ? '#b54708' : 'var(--text-muted)',
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: 4,
                          }}
                          title={`Alert email recipient: ${it.effective_alert_email}`}
                        >
                          <Mail size={11} />
                          {it.alert_email_sent ? 'Alert Sent' : it.effective_alert_email}
                        </span>
                      </div>
                    </td>
                    <td>
                      <button
                        type="button"
                        className="qr-chip"
                        onClick={() => setQrModalItem(it)}
                        title="View or download printable QR code"
                      >
                        <QrCode size={13} />
                        {it.qr_code}
                      </button>
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <Link
                        to={`/scan/${encodeURIComponent(it.qr_code)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-secondary btn-sm"
                        style={{ marginRight: 6 }}
                      >
                        Adjust Qty
                      </Link>
                      {canManage && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          onClick={() => openEditModal(it)}
                          title="Edit line item"
                        >
                          <Edit3 size={15} />
                        </button>
                      )}
                      {user?.role === 'admin' && (
                        <button
                          type="button"
                          className="btn btn-ghost btn-icon"
                          onClick={() => handleArchiveItem(it)}
                          title="Archive line item"
                          style={{ color: '#b42318' }}
                        >
                          <Trash2 size={15} />
                        </button>
                      )}
                    </td>
                  </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Item Modal */}
      {showItemModal && (
        <div className="modal-backdrop" onClick={closeItemModal}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>{editingItem ? `Edit Line Item — ${editingItem.qr_code}` : 'Add New O&P Line Item'}</h2>
              <button type="button" className="btn btn-ghost btn-icon" onClick={closeItemModal}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleSaveItem}>
              <div className="modal-body">
                {formError && <div className="alert-banner danger">{formError}</div>}
                <div className="form-grid">
                  <div className="form-field full">
                    <label className="form-label" htmlFor="item-title">
                      Product Title *
                    </label>
                    <input
                      id="item-title"
                      className="input"
                      required
                      placeholder="e.g. Freeflow AFO RT (Medium)"
                      value={form.title}
                      onChange={(e) => setForm({ ...form, title: e.target.value })}
                    />
                  </div>

                  {/* Admin / Approver Device Image Picker */}
                  {canManage && (() => {
                    const effectivePreview =
                      pendingImagePreview || (!removeImageFlag && editingItem ? resolveImageUrl(editingItem.product_image) : '');
                    return (
                      <div className="form-field full">
                        <label className="form-label" htmlFor="item-image-file">
                          Device Image (PNG, JPEG, WebP, GIF · max 5 MB)
                        </label>
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 14,
                            padding: 12,
                            border: '1px solid var(--border-subtle)',
                            borderRadius: 10,
                            background: 'var(--bg-subtle)',
                            flexWrap: 'wrap',
                          }}
                        >
                          <div
                            style={{
                              width: 72,
                              height: 72,
                              borderRadius: 8,
                              background: '#ffffff',
                              border: '1px solid var(--border-subtle)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              overflow: 'hidden',
                              padding: 3,
                              flexShrink: 0,
                            }}
                          >
                            {effectivePreview ? (
                              <img
                                src={effectivePreview}
                                alt={form.title || 'Device preview'}
                                style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                              />
                            ) : (
                              <ImageIcon size={26} color="var(--text-muted)" />
                            )}
                          </div>
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, flex: 1, minWidth: 180 }}>
                            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                              <input
                                id="item-image-file"
                                type="file"
                                accept="image/png,image/jpeg,image/webp,image/gif"
                                onChange={handleFormImagePick}
                                style={{ display: 'none' }}
                              />
                              <label htmlFor="item-image-file" className="btn btn-secondary btn-sm" style={{ cursor: 'pointer' }}>
                                <Upload size={14} /> {effectivePreview ? 'Change Image' : 'Choose Image'}
                              </label>
                              {effectivePreview && (
                                <button
                                  type="button"
                                  className="btn btn-danger-outline btn-sm"
                                  onClick={handleFormImageRemove}
                                >
                                  <Trash2 size={14} /> Remove Image
                                </button>
                              )}
                            </div>
                            <span className="form-help">
                              {pendingImageFile
                                ? `Selected: ${pendingImageFile.name} (uploads on Save)`
                                : removeImageFlag
                                  ? 'Image will be removed when you save.'
                                  : 'Shown on the Inventory Catalog and in read-only QR mode.'}
                            </span>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="form-field">
                    <label className="form-label" htmlFor="item-site">
                      Clinic / Lab Site *
                    </label>
                    <select
                      id="item-site"
                      className="select"
                      value={form.site_id}
                      onChange={(e) => setForm({ ...form, site_id: Number(e.target.value) })}
                    >
                      {sites.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="item-sku">
                      Product Number / SKU *
                    </label>
                    <input
                      id="item-sku"
                      className="input mono"
                      required
                      placeholder="e.g. FF-AFO-R-M"
                      value={form.product_number}
                      onChange={(e) => setForm({ ...form, product_number: e.target.value })}
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="item-manufacturer">
                      Manufacturer
                    </label>
                    <input
                      id="item-manufacturer"
                      className="input"
                      placeholder="e.g. Trulife, Ottobock, Becker"
                      value={form.manufacturer}
                      onChange={(e) => setForm({ ...form, manufacturer: e.target.value })}
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="item-vendor">
                      Re-order Vendor
                    </label>
                    <input
                      id="item-vendor"
                      className="input"
                      placeholder="e.g. SPS, Cascade Orthopedic, Direct"
                      value={form.vendor}
                      onChange={(e) => setForm({ ...form, vendor: e.target.value })}
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="item-brace">
                      Type of Brace / Category
                    </label>
                    <input
                      id="item-brace"
                      className="input"
                      placeholder="AFO, KAFO, Spinal / TLSO, Liners & Sleeves…"
                      value={form.type_of_brace}
                      onChange={(e) => setForm({ ...form, type_of_brace: e.target.value })}
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="item-bin">
                      Bin Location
                    </label>
                    <input
                      id="item-bin"
                      className="input"
                      placeholder="e.g. O&P Lab · Rack A1"
                      value={form.bin_location}
                      onChange={(e) => setForm({ ...form, bin_location: e.target.value })}
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="item-uoi">
                      Unit of Issue
                    </label>
                    <select
                      id="item-uoi"
                      className="select"
                      value={form.unit_of_issue}
                      onChange={(e) => setForm({ ...form, unit_of_issue: e.target.value })}
                    >
                      {['EA', 'PR', 'BX', 'PK', 'RO', 'CS', 'FT', 'LB'].map((u) => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="item-cost">
                      Unit Cost (USD)
                    </label>
                    <input
                      id="item-cost"
                      type="number"
                      min={0}
                      step="0.01"
                      className="input mono"
                      value={form.unit_cost}
                      onChange={(e) => setForm({ ...form, unit_cost: Number(e.target.value) })}
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="item-onhand">
                      On-Hand Quantity *
                    </label>
                    <input
                      id="item-onhand"
                      type="number"
                      min={0}
                      className="input mono"
                      value={form.on_hand_quantity}
                      onChange={(e) => setForm({ ...form, on_hand_quantity: Number(e.target.value) })}
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="item-par">
                      Par / Re-order Limit *
                    </label>
                    <input
                      id="item-par"
                      type="number"
                      min={0}
                      className="input mono"
                      value={form.reorder_limit}
                      onChange={(e) => setForm({ ...form, reorder_limit: Number(e.target.value) })}
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="item-max">
                      Maximum Target Quantity *
                    </label>
                    <input
                      id="item-max"
                      type="number"
                      min={1}
                      className="input mono"
                      value={form.maximum_quantity}
                      onChange={(e) => setForm({ ...form, maximum_quantity: Number(e.target.value) })}
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="item-qr">
                      Assigned QR Code (leave blank to auto-generate)
                    </label>
                    <input
                      id="item-qr"
                      className="input mono"
                      placeholder="Auto: OP-PAL-00XX"
                      value={form.qr_code}
                      onChange={(e) => setForm({ ...form, qr_code: e.target.value })}
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="item-alert-email">
                      Low-Stock Alert Email Override
                    </label>
                    <input
                      id="item-alert-email"
                      type="email"
                      className="input"
                      placeholder="Leave blank to use Site default alert email"
                      value={form.alert_email}
                      onChange={(e) => setForm({ ...form, alert_email: e.target.value })}
                    />
                  </div>

                  <div className="form-field">
                    <label className="form-label" htmlFor="item-barcode">
                      Legacy Barcode Value (Optional)
                    </label>
                    <input
                      id="item-barcode"
                      className="input mono"
                      placeholder="e.g. 2314539366"
                      value={form.barcode_value}
                      onChange={(e) => setForm({ ...form, barcode_value: e.target.value })}
                    />
                  </div>

                  <div className="form-field full">
                    <label className="form-label" htmlFor="item-notes">
                      Clinical / Logistics Notes
                    </label>
                    <textarea
                      id="item-notes"
                      rows={2}
                      className="textarea"
                      value={form.notes}
                      onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={closeItemModal}>
                  Cancel
                </button>
                <button type="submit" id="btn-save-item" className="btn btn-primary" disabled={savingItem}>
                  {savingItem ? 'Saving…' : editingItem ? 'Save Changes' : 'Create Line Item & QR'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Device Image Viewer / Manager Modal (Upload & Remove strictly Admin/Approver only) */}
      {imageModalItem && (() => {
        const modalImgSrc = resolveImageUrl(imageModalItem.product_image);
        return (
          <div className="modal-backdrop" onClick={() => setImageModalItem(null)}>
            <div className="modal-panel narrow" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <h2>Device Image — {imageModalItem.qr_code}</h2>
                <button type="button" className="btn btn-ghost btn-icon" onClick={() => setImageModalItem(null)}>
                  <X size={18} />
                </button>
              </div>
              <div className="modal-body" style={{ textAlign: 'center' }}>
                {imageModalError && <div className="alert-banner danger">{imageModalError}</div>}
                <div
                  style={{
                    width: '100%',
                    maxWidth: 360,
                    height: 280,
                    margin: '0 auto 14px',
                    background: '#ffffff',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 12,
                    padding: 10,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    overflow: 'hidden',
                  }}
                >
                  {modalImgSrc ? (
                    <img
                      src={modalImgSrc}
                      alt={imageModalItem.title}
                      style={{ maxWidth: '100%', maxHeight: '100%', objectFit: 'contain' }}
                    />
                  ) : (
                    <div style={{ color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
                      <ImageIcon size={40} />
                      <span style={{ fontSize: 13 }}>No device image uploaded yet</span>
                    </div>
                  )}
                </div>
                <div style={{ fontWeight: 700, fontSize: 15.5 }}>{imageModalItem.title}</div>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 3 }}>
                  SKU <span className="mono">{imageModalItem.product_number}</span> &middot; {imageModalItem.site_name}
                </div>
                {!canManage && (
                  <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 10 }}>
                    Read-only — Administrators and Approvers can update device images.
                  </div>
                )}
              </div>
              <div className="modal-footer" style={{ justifyContent: canManage ? 'space-between' : 'flex-end', flexWrap: 'wrap', gap: 8 }}>
                {canManage && (
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <input
                      id="modal-image-upload-input"
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      onChange={handleModalImageUpload}
                      disabled={imageModalBusy}
                      style={{ display: 'none' }}
                    />
                    <label
                      htmlFor="modal-image-upload-input"
                      className="btn btn-primary btn-sm"
                      style={{ cursor: imageModalBusy ? 'not-allowed' : 'pointer' }}
                    >
                      <Upload size={14} /> {imageModalBusy ? 'Uploading…' : modalImgSrc ? 'Upload / Replace Image' : 'Upload Image'}
                    </label>
                    {modalImgSrc && (
                      <button
                        type="button"
                        id="btn-modal-remove-image"
                        className="btn btn-danger-outline btn-sm"
                        onClick={handleModalImageRemove}
                        disabled={imageModalBusy}
                      >
                        <Trash2 size={14} /> Remove Image
                      </button>
                    )}
                  </div>
                )}
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setImageModalItem(null)}>
                  Close
                </button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* QR Code Preview & Download Modal */}
      {qrModalItem && (() => {
        const scanUrl = buildQrScanUrl(publicBaseUrl, qrModalItem.qr_code);
        const handleDownloadPng = async () => {
          if (!IS_STATIC_DEMO) {
            const a = document.createElement('a');
            a.href = `/api/items/${qrModalItem.id}/qr.png`;
            a.download = `${qrModalItem.qr_code}.png`;
            a.click();
            return;
          }
          const dataUrl = await QRCode.toDataURL(scanUrl, {
            width: 420,
            margin: 4,
            errorCorrectionLevel: 'M',
            color: { dark: '#000000', light: '#FFFFFF' },
          });
          const a = document.createElement('a');
          a.href = dataUrl;
          a.download = `${qrModalItem.qr_code}.png`;
          a.click();
        };
        return (
          <div className="modal-backdrop" onClick={() => setQrModalItem(null)}>
            <div className="modal-panel narrow" onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <h2>Line-Item QR Code</h2>
                <button type="button" className="btn btn-ghost btn-icon" onClick={() => setQrModalItem(null)}>
                  <X size={18} />
                </button>
              </div>
              <div className="modal-body" style={{ textAlign: 'center' }}>
                <div style={{ display: 'inline-block', padding: 14, border: '1px solid var(--border-subtle)', borderRadius: 12, background: '#fff' }}>
                  <QrCodeCanvas value={scanUrl} size={216} />
                </div>
                <h3 style={{ margin: '14px 0 4px', fontSize: 17 }}>{qrModalItem.title}</h3>
                <div className="mono" style={{ fontSize: 13, color: 'var(--brand-primary)', fontWeight: 700 }}>
                  {qrModalItem.qr_code}
                </div>
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 6 }}>
                  SKU {qrModalItem.product_number} &middot; {qrModalItem.site_name} &middot; {qrModalItem.bin_location}
                </div>
                <div style={{ fontSize: 12, color: 'var(--text-muted)', marginTop: 4 }}>
                  Par Limit: {qrModalItem.reorder_limit} {qrModalItem.unit_of_issue} &middot; Alerts &rarr;{' '}
                  {qrModalItem.effective_alert_email}
                </div>
                <div
                  className="mono"
                  style={{
                    fontSize: 11,
                    color: 'var(--text-muted)',
                    background: 'var(--bg-subtle)',
                    border: '1px solid var(--border-subtle)',
                    borderRadius: 6,
                    padding: '6px 8px',
                    marginTop: 10,
                    wordBreak: 'break-all',
                  }}
                >
                  {scanUrl}
                </div>
              </div>
              <div className="modal-footer" style={{ justifyContent: 'space-between' }}>
                <button type="button" onClick={handleDownloadPng} className="btn btn-secondary btn-sm">
                  <Download size={14} /> Download PNG
                </button>
                <Link
                  to={`/scan/${encodeURIComponent(qrModalItem.qr_code)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-primary btn-sm"
                  onClick={() => setQrModalItem(null)}
                >
                  <ExternalLink size={14} /> Open Mobile Scan View
                </Link>
              </div>
            </div>
          </div>
        );
      })()}

      {/* CSV Bulk Import Modal */}
      {showCsvModal && (
        <div className="modal-backdrop" onClick={() => setShowCsvModal(false)}>
          <div className="modal-panel" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2>Bulk Import Items from SharePoint / Excel CSV</h2>
              <button type="button" className="btn btn-ghost btn-icon" onClick={() => setShowCsvModal(false)}>
                <X size={18} />
              </button>
            </div>
            <form onSubmit={handleCsvImport}>
              <div className="modal-body">
                {csvStatus && (
                  <div className={`alert-banner ${csvStatus.startsWith('Success') ? 'ok' : 'danger'}`}>
                    <CheckCircle2 size={16} />
                    <span>{csvStatus}</span>
                  </div>
                )}
                <div className="form-field" style={{ marginBottom: 12 }}>
                  <label className="form-label">Target Clinic / Lab Site</label>
                  <select
                    className="select"
                    value={csvSiteId}
                    onChange={(e) => setCsvSiteId(Number(e.target.value))}
                  >
                    {sites.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.code})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="form-field">
                  <label className="form-label">CSV Rows (QR Codes are auto-assigned to every imported item)</label>
                  <textarea
                    rows={7}
                    className="textarea mono"
                    style={{ fontSize: 12 }}
                    value={csvText}
                    onChange={(e) => setCsvText(e.target.value)}
                  />
                </div>
              </div>
              <div className="modal-footer">
                <button type="button" className="btn btn-secondary" onClick={() => setShowCsvModal(false)}>
                  Close
                </button>
                <button type="submit" className="btn btn-primary">
                  <Upload size={15} /> Import Line Items
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
