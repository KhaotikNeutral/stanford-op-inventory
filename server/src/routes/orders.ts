import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  generateNextOrderNumber,
  getItemById,
  updateItemQuantity,
} from '../services/inventoryService.js';

export const ordersRouter = Router();

const ORDER_SELECT_SQL = `
  SELECT
    o.*,
    i.title AS item_title,
    i.product_number AS item_product_number,
    i.unit_of_issue AS item_unit_of_issue,
    i.bin_location AS item_bin_location,
    i.on_hand_quantity AS item_current_on_hand,
    i.reorder_limit AS item_current_par,
    i.maximum_quantity AS item_current_max,
    i.qr_code AS item_qr_code,
    s.code AS site_code,
    s.name AS site_name
  FROM orders o
  JOIN inventory_items i ON i.id = o.item_id
  JOIN sites s ON s.id = o.site_id
`;

// List all orders (filtered by status, siteId, search)
ordersRouter.get('/', requireAuth, (req, res) => {
  const db = getDb();
  const clauses: string[] = ['1=1'];
  const params: (string | number)[] = [];

  if (typeof req.query.status === 'string' && req.query.status !== 'all') {
    clauses.push('o.status = ?');
    params.push(req.query.status);
  }
  if (req.query.siteId && !Number.isNaN(Number(req.query.siteId))) {
    clauses.push('o.site_id = ?');
    params.push(Number(req.query.siteId));
  }
  if (typeof req.query.search === 'string' && req.query.search.trim()) {
    const q = `%${req.query.search.trim()}%`;
    clauses.push('(o.order_number LIKE ? OR i.title LIKE ? OR i.product_number LIKE ? OR o.vendor LIKE ?)');
    params.push(q, q, q, q);
  }

  const orders = db
    .prepare(
      `${ORDER_SELECT_SQL}
       WHERE ${clauses.join(' AND ')}
       ORDER BY
         CASE o.status
           WHEN 'pending' THEN 1
           WHEN 'approved' THEN 2
           WHEN 'ordered' THEN 3
           WHEN 'received' THEN 4
           WHEN 'disapproved' THEN 5
           ELSE 6
         END,
         o.id DESC`
    )
    .all(...params);

  const countsRaw = db
    .prepare('SELECT status, COUNT(*) as count FROM orders GROUP BY status')
    .all() as { status: string; count: number }[];

  const counts: Record<string, number> = {
    all: 0,
    pending: 0,
    approved: 0,
    disapproved: 0,
    ordered: 0,
    received: 0,
  };
  for (const r of countsRaw) {
    counts[r.status] = r.count;
    counts.all += r.count;
  }

  res.json({ orders, counts });
});

// Manually submit a new reorder request
ordersRouter.post('/', requireAuth, (req, res) => {
  const schema = z.object({
    item_id: z.coerce.number().int().positive(),
    requested_quantity: z.coerce.number().int().positive(),
    decision_notes: z.string().max(500).optional().default(''),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please specify a valid item and quantity.' });
    return;
  }

  const item = getItemById(parsed.data.item_id);
  if (!item) {
    res.status(404).json({ error: 'Inventory item not found.' });
    return;
  }

  const db = getDb();
  const orderNumber = generateNextOrderNumber();
  const estTotal = Number((parsed.data.requested_quantity * item.unit_cost).toFixed(2));

  const ins = db
    .prepare(
      `INSERT INTO orders (
         order_number, item_id, site_id, trigger_source, status,
         requested_quantity, quantity_at_request, par_limit_at_request,
         vendor, unit_cost, estimated_total, requested_by_user_id,
         requested_by_name, decision_notes
       ) VALUES (?, ?, ?, 'manual', 'pending', ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      orderNumber,
      item.id,
      item.site_id,
      parsed.data.requested_quantity,
      item.on_hand_quantity,
      item.reorder_limit,
      item.vendor,
      item.unit_cost,
      estTotal,
      req.user!.id,
      req.user!.name,
      parsed.data.decision_notes.trim()
    );

  const created = db
    .prepare(`${ORDER_SELECT_SQL} WHERE o.id = ?`)
    .get(Number(ins.lastInsertRowid));
  res.status(201).json({ order: created });
});

// Approve a pending order
ordersRouter.post('/:id/approve', requireRole('admin', 'approver'), (req, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    approved_quantity: z.coerce.number().int().positive().optional(),
    decision_notes: z.string().max(500).optional().default(''),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid approval payload.' });
    return;
  }

  const db = getDb();
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as
    | { id: number; status: string; requested_quantity: number; unit_cost: number }
    | undefined;
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  if (order.status !== 'pending' && order.status !== 'disapproved') {
    res.status(400).json({ error: `Cannot approve an order in "${order.status}" status.` });
    return;
  }

  const approvedQty = parsed.data.approved_quantity ?? order.requested_quantity;
  const estTotal = Number((approvedQty * order.unit_cost).toFixed(2));

  db.prepare(
    `UPDATE orders SET
       status = 'approved',
       approved_quantity = ?,
       estimated_total = ?,
       reviewed_by_user_id = ?,
       reviewed_by_name = ?,
       reviewed_at = datetime('now'),
       decision_notes = ?,
       updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    approvedQty,
    estTotal,
    req.user!.id,
    req.user!.name,
    parsed.data.decision_notes.trim(),
    id
  );

  const updated = db.prepare(`${ORDER_SELECT_SQL} WHERE o.id = ?`).get(id);
  res.json({ order: updated });
});

// Disapprove a pending order
ordersRouter.post('/:id/disapprove', requireRole('admin', 'approver'), (req, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    decision_notes: z.string().max(500).optional().default(''),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid disapproval payload.' });
    return;
  }

  const db = getDb();
  const order = db.prepare('SELECT id, status FROM orders WHERE id = ?').get(id) as
    | { id: number; status: string }
    | undefined;
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  if (order.status !== 'pending' && order.status !== 'approved') {
    res.status(400).json({ error: `Cannot disapprove an order in "${order.status}" status.` });
    return;
  }

  db.prepare(
    `UPDATE orders SET
       status = 'disapproved',
       reviewed_by_user_id = ?,
       reviewed_by_name = ?,
       reviewed_at = datetime('now'),
       decision_notes = ?,
       updated_at = datetime('now')
     WHERE id = ?`
  ).run(req.user!.id, req.user!.name, parsed.data.decision_notes.trim(), id);

  const updated = db.prepare(`${ORDER_SELECT_SQL} WHERE o.id = ?`).get(id);
  res.json({ order: updated });
});

// Mark an approved order as placed with the vendor
ordersRouter.post('/:id/mark-ordered', requireRole('admin', 'approver'), (req, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    po_reference: z.string().max(100).optional().default(''),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid payload.' });
    return;
  }

  const db = getDb();
  const order = db.prepare('SELECT id, item_id, status FROM orders WHERE id = ?').get(id) as
    | { id: number; item_id: number; status: string }
    | undefined;
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  if (order.status !== 'approved') {
    res.status(400).json({ error: 'Only approved orders can be marked as ordered.' });
    return;
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  db.prepare(
    `UPDATE orders SET
       status = 'ordered',
       po_reference = ?,
       ordered_at = datetime('now'),
       updated_at = datetime('now')
     WHERE id = ?`
  ).run(parsed.data.po_reference.trim(), id);

  db.prepare(
    `UPDATE inventory_items SET reorder_date = ?, updated_at = datetime('now') WHERE id = ?`
  ).run(todayIso, order.item_id);

  const updated = db.prepare(`${ORDER_SELECT_SQL} WHERE o.id = ?`).get(id);
  res.json({ order: updated });
});

// Receive shipment & automatically restock inventory (resets par alert flag if replenished above par)
ordersRouter.post('/:id/receive', requireAuth, async (req, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    received_quantity: z.coerce.number().int().positive().optional(),
    notes: z.string().max(500).optional().default(''),
  });
  const parsed = schema.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid receive payload.' });
    return;
  }

  const db = getDb();
  const order = db.prepare('SELECT * FROM orders WHERE id = ?').get(id) as
    | {
        id: number;
        order_number: string;
        item_id: number;
        status: string;
        requested_quantity: number;
        approved_quantity: number | null;
      }
    | undefined;
  if (!order) {
    res.status(404).json({ error: 'Order not found.' });
    return;
  }
  if (order.status !== 'approved' && order.status !== 'ordered') {
    res.status(400).json({ error: 'Only approved or ordered items can be received.' });
    return;
  }

  const item = getItemById(order.item_id);
  if (!item) {
    res.status(404).json({ error: 'Linked inventory item not found.' });
    return;
  }

  const qtyReceived =
    parsed.data.received_quantity ?? order.approved_quantity ?? order.requested_quantity;

  db.prepare(
    `UPDATE orders SET
       status = 'received',
       received_quantity = ?,
       received_at = datetime('now'),
       updated_at = datetime('now')
     WHERE id = ?`
  ).run(qtyReceived, id);

  const stockUpdate = await updateItemQuantity({
    itemId: item.id,
    newQuantity: item.on_hand_quantity + qtyReceived,
    actionType: 'restock',
    userId: req.user!.id,
    actorName: req.user!.name,
    notes: parsed.data.notes.trim() || `Received order ${order.order_number} (+${qtyReceived})`,
  });

  const updated = db.prepare(`${ORDER_SELECT_SQL} WHERE o.id = ?`).get(id);
  res.json({ order: updated, stockUpdate });
});
