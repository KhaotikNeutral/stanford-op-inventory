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
  last_alert_sent_at: string | null;
  pending_alert_send_at: string | null;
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

export interface AlertPolicy {
  graceMinutes: number;
  cooldownHours: number;
  suppressWithOpenOrder: boolean;
}

export interface PendingParAlertRecord {
  item_id: number;
  scheduled_send_at: string;
  triggered_by_user_id: number | null;
  triggered_by_name: string;
  created_at: string;
  updated_at: string;
  item_title: string;
  item_product_number: string;
  qr_code: string;
  site_id: number;
  site_code: string;
  site_name: string;
  on_hand_quantity: number;
  reorder_limit: number;
  maximum_quantity: number;
  unit_of_issue: string;
  effective_alert_email: string;
}

export function getAlertPolicy(): AlertPolicy {
  const graceRaw = Number(getSetting('alert_grace_minutes', '10'));
  const cooldownRaw = Number(getSetting('alert_cooldown_hours', '24'));
  const suppressRaw = getSetting('suppress_alerts_with_open_order', 'true');
  return {
    graceMinutes: Number.isFinite(graceRaw) ? Math.min(120, Math.max(0, Math.round(graceRaw))) : 10,
    cooldownHours: Number.isFinite(cooldownRaw) ? Math.min(168, Math.max(0, Math.round(cooldownRaw))) : 24,
    suppressWithOpenOrder: suppressRaw !== 'false',
  };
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
    last_alert_sent_at: row.last_alert_sent_at ? String(row.last_alert_sent_at) : null,
    pending_alert_send_at: row.pending_alert_send_at ? String(row.pending_alert_send_at) : null,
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
      SELECT p.scheduled_send_at FROM pending_par_alerts p
      WHERE p.item_id = i.id LIMIT 1
    ) AS pending_alert_send_at,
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

function getCooldownUntilIso(lastAlertSentAt: string | null, cooldownHours: number): string | null {
  if (!lastAlertSentAt || cooldownHours <= 0) return null;
  const normalized = lastAlertSentAt.includes('T')
    ? lastAlertSentAt
    : `${lastAlertSentAt.replace(' ', 'T')}Z`;
  const sentMs = Date.parse(normalized);
  if (Number.isNaN(sentMs)) return null;
  const untilMs = sentMs + cooldownHours * 60 * 60 * 1000;
  return untilMs > Date.now() ? new Date(untilMs).toISOString() : null;
}

export interface ParFinalizationResult {
  item: InventoryItemRecord | null;
  autoOrderCreated: { id: number; order_number: string; requested_quantity: number } | null;
  emailAlert: EmailSendResult | null;
  suppressionReason: 'open_order' | 'cooldown' | 'already_sent' | 'above_par' | null;
  cooldownUntil: string | null;
}

export async function finalizeParAlertForItem(params: {
  itemId: number;
  userId: number | null;
  actorName: string;
}): Promise<ParFinalizationResult> {
  const db = getDb();
  const item = getItemById(params.itemId);
  db.prepare(`DELETE FROM pending_par_alerts WHERE item_id = ?`).run(params.itemId);

  if (!item) {
    return {
      item: null,
      autoOrderCreated: null,
      emailAlert: null,
      suppressionReason: null,
      cooldownUntil: null,
    };
  }

  if (item.on_hand_quantity > item.reorder_limit) {
    return {
      item,
      autoOrderCreated: null,
      emailAlert: null,
      suppressionReason: 'above_par',
      cooldownUntil: null,
    };
  }

  const policy = getAlertPolicy();
  const suggestedQty = Math.max(1, item.maximum_quantity - item.on_hand_quantity);

  const openOrder = db
    .prepare(
      `SELECT id, order_number FROM orders
       WHERE item_id = ? AND status IN ('pending', 'approved', 'ordered')
       ORDER BY id DESC LIMIT 1`
    )
    .get(item.id) as { id: number; order_number: string } | undefined;

  let orderIdForAlert = openOrder?.id ?? null;
  let orderNumberForAlert = openOrder?.order_number ?? null;
  let autoOrderCreated: { id: number; order_number: string; requested_quantity: number } | null = null;
  let emailAlert: EmailSendResult | null = null;
  let suppressionReason: 'open_order' | 'cooldown' | 'already_sent' | null = null;
  const cooldownUntil = getCooldownUntilIso(item.last_alert_sent_at, policy.cooldownHours);

  if (openOrder && policy.suppressWithOpenOrder) {
    suppressionReason = 'open_order';
  } else {
    if (!openOrder) {
      const orderNumber = generateNextOrderNumber();
      const estimatedTotal = Number((suggestedQty * item.unit_cost).toFixed(2));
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
          item.id,
          item.site_id,
          suggestedQty,
          item.on_hand_quantity,
          item.reorder_limit,
          item.vendor,
          item.unit_cost,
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

    if (cooldownUntil) {
      suppressionReason = 'cooldown';
    } else if (item.alert_email_sent === 1) {
      suppressionReason = 'already_sent';
    } else {
      emailAlert = await sendLowStockAlert({
        itemId: item.id,
        orderId: orderIdForAlert,
        orderNumber: orderNumberForAlert,
        siteId: item.site_id,
        siteName: item.site_name,
        itemTitle: item.title,
        productNumber: item.product_number,
        vendor: item.vendor,
        binLocation: item.bin_location,
        unitOfIssue: item.unit_of_issue,
        onHandQuantity: item.on_hand_quantity,
        reorderLimit: item.reorder_limit,
        maximumQuantity: item.maximum_quantity,
        suggestedReorderQty: suggestedQty,
        recipientEmail: item.effective_alert_email,
        actorName: params.actorName,
      });

      const nowIso = new Date().toISOString();
      db.prepare(
        `UPDATE inventory_items
         SET alert_email_sent = 1, last_alert_sent_at = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(nowIso, item.id);
    }
  }

  return {
    item: getItemById(item.id),
    autoOrderCreated,
    emailAlert,
    suppressionReason,
    cooldownUntil,
  };
}

let processingPending = false;

export async function processDuePendingParAlerts(): Promise<number> {
  if (processingPending) return 0;
  processingPending = true;
  let processed = 0;
  try {
    const db = getDb();
    const nowIso = new Date().toISOString();
    const dueRows = db
      .prepare(
        `SELECT item_id, triggered_by_user_id, triggered_by_name
         FROM pending_par_alerts
         WHERE scheduled_send_at <= ?
         ORDER BY scheduled_send_at ASC`
      )
      .all(nowIso) as {
      item_id: number;
      triggered_by_user_id: number | null;
      triggered_by_name: string;
    }[];

    for (const row of dueRows) {
      await finalizeParAlertForItem({
        itemId: row.item_id,
        userId: row.triggered_by_user_id,
        actorName: row.triggered_by_name,
      });
      processed++;
    }
  } finally {
    processingPending = false;
  }
  return processed;
}

export function listPendingParAlerts(): PendingParAlertRecord[] {
  const db = getDb();
  const globalEmail = getSetting('default_alert_email', config.defaultAlertEmail);
  const rows = db
    .prepare(
      `SELECT
         p.item_id, p.scheduled_send_at, p.triggered_by_user_id, p.triggered_by_name,
         p.created_at, p.updated_at,
         i.title AS item_title, i.product_number AS item_product_number, i.qr_code,
         i.site_id, i.on_hand_quantity, i.reorder_limit, i.maximum_quantity,
         i.unit_of_issue, i.alert_email,
         s.code AS site_code, s.name AS site_name, s.default_alert_email AS site_default_alert_email
       FROM pending_par_alerts p
       JOIN inventory_items i ON i.id = p.item_id AND i.is_active = 1
       JOIN sites s ON s.id = i.site_id
       ORDER BY p.scheduled_send_at ASC`
    )
    .all() as Record<string, unknown>[];

  return rows.map((r) => {
    const itemEmail = String(r.alert_email ?? '').trim();
    const siteEmail = String(r.site_default_alert_email ?? '').trim();
    return {
      item_id: Number(r.item_id),
      scheduled_send_at: String(r.scheduled_send_at),
      triggered_by_user_id: r.triggered_by_user_id != null ? Number(r.triggered_by_user_id) : null,
      triggered_by_name: String(r.triggered_by_name),
      created_at: String(r.created_at),
      updated_at: String(r.updated_at),
      item_title: String(r.item_title),
      item_product_number: String(r.item_product_number),
      qr_code: String(r.qr_code),
      site_id: Number(r.site_id),
      site_code: String(r.site_code),
      site_name: String(r.site_name),
      on_hand_quantity: Number(r.on_hand_quantity),
      reorder_limit: Number(r.reorder_limit),
      maximum_quantity: Number(r.maximum_quantity),
      unit_of_issue: String(r.unit_of_issue),
      effective_alert_email: itemEmail || siteEmail || globalEmail,
    };
  });
}

export function cancelPendingParAlert(itemId: number): boolean {
  const db = getDb();
  const res = db.prepare(`DELETE FROM pending_par_alerts WHERE item_id = ?`).run(itemId);
  return Number(res.changes) > 0;
}

export interface QuantityUpdateResult {
  item: InventoryItemRecord;
  previousQuantity: number;
  newQuantity: number;
  delta: number;
  parTriggered: boolean;
  autoOrderCreated: { id: number; order_number: string; requested_quantity: number } | null;
  emailAlert: EmailSendResult | null;
  pendingAlert: {
    scheduledSendAt: string;
    graceMinutes: number;
    recipientEmail: string;
  } | null;
  alertCancelled: boolean;
  suppressionReason: 'open_order' | 'cooldown' | 'already_sent' | null;
  cooldownUntil: string | null;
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

  // Only update last_restock_date on explicit restock / received order — NOT on upward QR typo corrections
  if (params.actionType === 'restock') {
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
  let autoOrderCreated: { id: number; order_number: string; requested_quantity: number } | null = null;
  let emailAlert: EmailSendResult | null = null;
  let pendingAlert: { scheduledSendAt: string; graceMinutes: number; recipientEmail: string } | null =
    null;
  let alertCancelled = false;
  let suppressionReason: 'open_order' | 'cooldown' | 'already_sent' | null = null;
  let cooldownUntil: string | null = null;

  if (clampedQty > existing.reorder_limit) {
    // Stock is back above par limit — cancel any queued grace-period alert immediately
    alertCancelled = cancelPendingParAlert(existing.id);

    if (params.actionType === 'restock') {
      // Genuine replenishment above par resets both sent flag and cooldown timer
      db.prepare(
        `UPDATE inventory_items SET alert_email_sent = 0, last_alert_sent_at = NULL WHERE id = ?`
      ).run(existing.id);
    } else if (existing.alert_email_sent === 1) {
      // Upward count correction resets alert_email_sent, while preserving last_alert_sent_at cooldown
      db.prepare(`UPDATE inventory_items SET alert_email_sent = 0 WHERE id = ?`).run(existing.id);
    }
  } else {
    // Stock is at or below par limit
    parTriggered = true;
    const policy = getAlertPolicy();
    const openOrder = db
      .prepare(
        `SELECT id, order_number FROM orders
         WHERE item_id = ? AND status IN ('pending', 'approved', 'ordered')
         ORDER BY id DESC LIMIT 1`
      )
      .get(existing.id) as { id: number; order_number: string } | undefined;

    cooldownUntil = getCooldownUntilIso(existing.last_alert_sent_at, policy.cooldownHours);

    if (openOrder && policy.suppressWithOpenOrder) {
      cancelPendingParAlert(existing.id);
      suppressionReason = 'open_order';
    } else if (cooldownUntil) {
      cancelPendingParAlert(existing.id);
      suppressionReason = 'cooldown';
    } else if (existing.alert_email_sent === 1) {
      cancelPendingParAlert(existing.id);
      suppressionReason = 'already_sent';
    } else if (policy.graceMinutes > 0) {
      // Delay both alert email and auto-pending order so accidental miscounts can self-cancel
      const existingPending = db
        .prepare(`SELECT scheduled_send_at FROM pending_par_alerts WHERE item_id = ?`)
        .get(existing.id) as { scheduled_send_at: string } | undefined;

      const scheduledSendAt =
        existingPending?.scheduled_send_at ??
        new Date(Date.now() + policy.graceMinutes * 60 * 1000).toISOString();

      db.prepare(
        `INSERT INTO pending_par_alerts (
           item_id, scheduled_send_at, triggered_by_user_id, triggered_by_name, created_at, updated_at
         ) VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))
         ON CONFLICT(item_id) DO UPDATE SET
           triggered_by_user_id = excluded.triggered_by_user_id,
           triggered_by_name = excluded.triggered_by_name,
           updated_at = datetime('now')`
      ).run(existing.id, scheduledSendAt, params.userId, params.actorName);

      pendingAlert = {
        scheduledSendAt,
        graceMinutes: policy.graceMinutes,
        recipientEmail: existing.effective_alert_email,
      };
    } else {
      // Grace period is 0 — finalize immediately
      const finalized = await finalizeParAlertForItem({
        itemId: existing.id,
        userId: params.userId,
        actorName: params.actorName,
      });
      autoOrderCreated = finalized.autoOrderCreated;
      emailAlert = finalized.emailAlert;
      suppressionReason =
        finalized.suppressionReason === 'above_par' ? null : finalized.suppressionReason;
      cooldownUntil = finalized.cooldownUntil;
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
    pendingAlert,
    alertCancelled,
    suppressionReason,
    cooldownUntil,
  };
}
