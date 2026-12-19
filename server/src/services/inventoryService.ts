import { getDb, getSetting } from '../db/database.js';
import { config } from '../config.js';
import { sendLowStockAlert, EmailSendResult } from './emailService.js';

export type QuantityStatus = 'in_stock' | 'low_stock' | 'out_of_stock';

export interface InventoryItemRecord {
  id: number;
  site_id: number;
  site_code: string;
  site_name: string;
  site_default_alert_email: string;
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
  effective_alert_email: string;
  alert_email_sent: number;
  reorder_date: string | null;
  last_restock_date: string | null;
  product_image: string;
  notes: string;
  is_active: number;
  quantity_status: QuantityStatus;
  suggested_reorder_qty: number;
  open_order_id: number | null;
  open_order_status: string | null;
  created_at: string;
  updated_at: string;
}

export function computeQuantityStatus(onHand: number, reorderLimit: number): QuantityStatus {
  if (onHand <= 0) return 'out_of_stock';
  if (onHand <= reorderLimit) return 'low_stock';
  return 'in_stock';
}

export function generateQrCodeForSite(siteCode: string): string {
  const db = getDb();
  const cleanCode = siteCode.replace(/[^A-Z0-9]/gi, '').toUpperCase().slice(0, 6) || 'OP';
  const rows = db
    .prepare(`SELECT qr_code FROM inventory_items WHERE qr_code LIKE ?`)
    .all(`OP-${cleanCode}-%`) as { qr_code: string }[];

  let maxNum = 0;
  for (const r of rows) {
    const parts = r.qr_code.split('-');
    const num = Number(parts[parts.length - 1]);
    if (!Number.isNaN(num) && num > maxNum) maxNum = num;
  }
  const nextNum = String(maxNum + 1).padStart(4, '0');
  return `OP-${cleanCode}-${nextNum}`;
}

export function generateNextOrderNumber(): string {
  const db = getDb();
  const year = new Date().getFullYear();
  const prefix = `PO-${year}-`;
  const rows = db
    .prepare(`SELECT order_number FROM orders WHERE order_number LIKE ?`)
    .all(`${prefix}%`) as { order_number: string }[];

  let maxSeq = 100;
  for (const row of rows) {
    const parsed = Number(row.order_number.slice(prefix.length));
    if (!Number.isNaN(parsed) && parsed > maxSeq) maxSeq = parsed;
  }
  return `${prefix}${String(maxSeq + 1).padStart(4, '0')}`;
}

export function enrichItemRow(row: Record<string, unknown>): InventoryItemRecord {
  const globalEmail = getSetting('default_alert_email', config.defaultAlertEmail);
  const onHand = Number(row.on_hand_quantity ?? 0);
  const reorderLimit = Number(row.reorder_limit ?? 0);
  const maxQty = Number(row.maximum_quantity ?? 0);
  const alertEmail = String(row.alert_email ?? '').trim();
  const siteEmail = String(row.site_default_alert_email ?? '').trim();

  return {
    id: Number(row.id),
    site_id: Number(row.site_id),
    site_code: String(row.site_code ?? ''),
    site_name: String(row.site_name ?? ''),
    site_default_alert_email: siteEmail,
    title: String(row.title ?? ''),
    product_number: String(row.product_number ?? ''),
    manufacturer: String(row.manufacturer ?? ''),
    vendor: String(row.vendor ?? 'Direct'),
    unit_of_issue: String(row.unit_of_issue ?? 'EA'),
    type_of_brace: String(row.type_of_brace ?? 'General O&P'),
    bin_location: String(row.bin_location ?? 'O&P Lab'),
    on_hand_quantity: onHand,
    maximum_quantity: maxQty,
    reorder_limit: reorderLimit,
    unit_cost: Number(row.unit_cost ?? 0),
    qr_code: String(row.qr_code ?? ''),
    barcode_value: String(row.barcode_value ?? ''),
    alert_email: alertEmail,
    effective_alert_email: alertEmail || siteEmail || globalEmail,
    alert_email_sent: Number(row.alert_email_sent ?? 0),
    reorder_date: row.reorder_date ? String(row.reorder_date) : null,
    last_restock_date: row.last_restock_date ? String(row.last_restock_date) : null,
    product_image: String(row.product_image ?? ''),
    notes: String(row.notes ?? ''),
    is_active: Number(row.is_active ?? 1),
    quantity_status: computeQuantityStatus(onHand, reorderLimit),
    suggested_reorder_qty: Math.max(1, maxQty - onHand),
    open_order_id: row.open_order_id != null ? Number(row.open_order_id) : null,
    open_order_status: row.open_order_status ? String(row.open_order_status) : null,
    created_at: String(row.created_at ?? ''),
    updated_at: String(row.updated_at ?? ''),
  };
}

const ITEM_SELECT_SQL = `
  SELECT
    i.*,
    s.code AS site_code,
    s.name AS site_name,
    s.default_alert_email AS site_default_alert_email,
    (
      SELECT o.id FROM orders o
      WHERE o.item_id = i.id AND o.status IN ('pending', 'approved', 'ordered')
      ORDER BY o.id DESC LIMIT 1
    ) AS open_order_id,
    (
      SELECT o.status FROM orders o
      WHERE o.item_id = i.id AND o.status IN ('pending', 'approved', 'ordered')
      ORDER BY o.id DESC LIMIT 1
    ) AS open_order_status
  FROM inventory_items i
  JOIN sites s ON s.id = i.site_id
`;

export function getItemById(id: number): InventoryItemRecord | null {
  const db = getDb();
  const row = db
    .prepare(`${ITEM_SELECT_SQL} WHERE i.id = ? AND i.is_active = 1`)
    .get(id) as Record<string, unknown> | undefined;
  return row ? enrichItemRow(row) : null;
}

export function getItemByCode(code: string): InventoryItemRecord | null {
  const db = getDb();
  const trimmed = code.trim();
  const row = db
    .prepare(
      `${ITEM_SELECT_SQL}
       WHERE i.is_active = 1 AND (LOWER(i.qr_code) = LOWER(?) OR LOWER(i.barcode_value) = LOWER(?))
       LIMIT 1`
    )
    .get(trimmed, trimmed) as Record<string, unknown> | undefined;
  return row ? enrichItemRow(row) : null;
}

export function listItems(filters?: {
  siteId?: number;
  search?: string;
  braceType?: string;
  vendor?: string;
  status?: string;
}): InventoryItemRecord[] {
  const db = getDb();
  const clauses: string[] = ['i.is_active = 1'];
  const params: (string | number)[] = [];

  if (filters?.siteId) {
    clauses.push('i.site_id = ?');
    params.push(filters.siteId);
  }
  if (filters?.braceType && filters.braceType !== 'all') {
    clauses.push('i.type_of_brace = ?');
    params.push(filters.braceType);
  }
  if (filters?.vendor && filters.vendor !== 'all') {
    clauses.push('i.vendor = ?');
    params.push(filters.vendor);
  }
  if (filters?.search && filters.search.trim()) {
    const q = `%${filters.search.trim()}%`;
    clauses.push(
      `(i.title LIKE ? OR i.product_number LIKE ? OR i.manufacturer LIKE ? OR i.vendor LIKE ? OR i.bin_location LIKE ? OR i.qr_code LIKE ? OR i.barcode_value LIKE ?)`
    );
    params.push(q, q, q, q, q, q, q);
  }

  const sql = `${ITEM_SELECT_SQL} WHERE ${clauses.join(' AND ')} ORDER BY i.title ASC`;
  const rows = db.prepare(sql).all(...params) as Record<string, unknown>[];
  let enriched = rows.map(enrichItemRow);

  if (filters?.status && filters.status !== 'all') {
    if (filters.status === 'needs_reorder') {
      enriched = enriched.filter((it) => it.quantity_status !== 'in_stock');
    } else {
      enriched = enriched.filter((it) => it.quantity_status === filters.status);
    }
  }
  return enriched;
}

export interface QuantityUpdateResult {
  item: InventoryItemRecord;
  previousQuantity: number;
  newQuantity: number;
  delta: number;
  parTriggered: boolean;
  autoOrderCreated: { id: number; order_number: string; requested_quantity: number } | null;
  emailAlert: EmailSendResult | null;
}

export async function updateItemQuantity(params: {
  itemId: number;
  newQuantity: number;
  actionType: 'qr_update' | 'manual_adjust' | 'restock';
  userId: number | null;
  actorName: string;
  notes?: string;
}): Promise<QuantityUpdateResult> {
  const db = getDb();
  const existing = getItemById(params.itemId);
  if (!existing) {
    throw new Error('Inventory item not found');
  }

  const clampedQty = Math.max(0, Math.round(params.newQuantity));
  const previousQuantity = existing.on_hand_quantity;
  const delta = clampedQty - previousQuantity;
  const todayIso = new Date().toISOString().slice(0, 10);

  // Update quantity & restock date if increased
  if (delta > 0 || params.actionType === 'restock') {
    db.prepare(
      `UPDATE inventory_items
       SET on_hand_quantity = ?,
           last_restock_date = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(clampedQty, todayIso, existing.id);
  } else {
    db.prepare(
      `UPDATE inventory_items
       SET on_hand_quantity = ?,
           updated_at = datetime('now')
       WHERE id = ?`
    ).run(clampedQty, existing.id);
  }

  // Record audit trail transaction
  db.prepare(
    `INSERT INTO stock_transactions (
       item_id, site_id, user_id, actor_name, action_type,
       previous_quantity, new_quantity, delta, notes
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    existing.id,
    existing.site_id,
    params.userId,
    params.actorName,
    params.actionType,
    previousQuantity,
    clampedQty,
    delta,
    params.notes ?? ''
  );

  let parTriggered = false;
  let autoOrderCreated: { id: number; order_number: string; requested_quantity: number } | null =
    null;
  let emailAlert: EmailSendResult | null = null;

  if (clampedQty > existing.reorder_limit) {
    // Stock is back above par limit — reset anti-spam flag so future dips alert again
    if (existing.alert_email_sent === 1) {
      db.prepare(`UPDATE inventory_items SET alert_email_sent = 0 WHERE id = ?`).run(existing.id);
    }
  } else {
    // Stock is at or below par limit!
    parTriggered = true;
    const suggestedQty = Math.max(1, existing.maximum_quantity - clampedQty);

    // Check if there is already an open order (pending / approved / ordered) for this item
    const openOrder = db
      .prepare(
        `SELECT id, order_number FROM orders
         WHERE item_id = ? AND status IN ('pending', 'approved', 'ordered')
         ORDER BY id DESC LIMIT 1`
      )
      .get(existing.id) as { id: number; order_number: string } | undefined;

    let orderIdForAlert = openOrder?.id ?? null;
    let orderNumberForAlert = openOrder?.order_number ?? null;

    if (!openOrder) {
      const orderNumber = generateNextOrderNumber();
      const estimatedTotal = Number((suggestedQty * existing.unit_cost).toFixed(2));
      const orderRes = db
        .prepare(
          `INSERT INTO orders (
             order_number, item_id, site_id, trigger_source, status,
             requested_quantity, quantity_at_request, par_limit_at_request,
             vendor, unit_cost, estimated_total, requested_by_user_id, requested_by_name
           ) VALUES (?, ?, ?, 'auto_par', 'pending', ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          orderNumber,
          existing.id,
          existing.site_id,
          suggestedQty,
          clampedQty,
          existing.reorder_limit,
          existing.vendor,
          existing.unit_cost,
          estimatedTotal,
          params.userId,
          `${params.actorName} · Par Alert`
        );
      orderIdForAlert = Number(orderRes.lastInsertRowid);
      orderNumberForAlert = orderNumber;
      autoOrderCreated = {
        id: orderIdForAlert,
        order_number: orderNumber,
        requested_quantity: suggestedQty,
      };
    }

    // Only send email alert if not already sent since last replenishment above par
    if (existing.alert_email_sent === 0) {
      emailAlert = await sendLowStockAlert({
        itemId: existing.id,
        orderId: orderIdForAlert,
        orderNumber: orderNumberForAlert,
        siteId: existing.site_id,
        siteName: existing.site_name,
        itemTitle: existing.title,
        productNumber: existing.product_number,
        vendor: existing.vendor,
        binLocation: existing.bin_location,
        unitOfIssue: existing.unit_of_issue,
        onHandQuantity: clampedQty,
        reorderLimit: existing.reorder_limit,
        maximumQuantity: existing.maximum_quantity,
        suggestedReorderQty: suggestedQty,
        recipientEmail: existing.effective_alert_email,
        actorName: params.actorName,
      });

      db.prepare(`UPDATE inventory_items SET alert_email_sent = 1 WHERE id = ?`).run(existing.id);
    }
  }

  const updatedItem = getItemById(existing.id)!;
  return {
    item: updatedItem,
    previousQuantity,
    newQuantity: clampedQty,
    delta,
    parTriggered,
    autoOrderCreated,
    emailAlert,
  };
}
