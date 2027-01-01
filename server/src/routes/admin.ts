import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { getDb, getAllSettings, setSetting } from '../db/database.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import {
  cancelPendingParAlert,
  finalizeParAlertForItem,
  listItems,
  listPendingParAlerts,
  processDuePendingParAlerts,
} from '../services/inventoryService.js';
import { dispatchEmail } from '../services/emailService.js';

export const adminRouter = Router();

// Logistics Overview Dashboard KPIs
adminRouter.get('/dashboard', requireAuth, (req, res) => {
  const db = getDb();
  const siteId = req.query.siteId ? Number(req.query.siteId) : undefined;
  const validSiteId = siteId && !Number.isNaN(siteId) ? siteId : undefined;

  const items = listItems({ siteId: validSiteId });

  const totalSkus = items.length;
  const totalUnits = items.reduce((acc, it) => acc + it.on_hand_quantity, 0);
  const totalValue = Number(
    items.reduce((acc, it) => acc + it.on_hand_quantity * it.unit_cost, 0).toFixed(2)
  );
  const lowStockItems = items.filter((it) => it.quantity_status === 'low_stock');
  const outOfStockItems = items.filter((it) => it.quantity_status === 'out_of_stock');
  const healthyItems = items.filter((it) => it.quantity_status === 'in_stock');

  const pendingOrdersCount = (
    db
      .prepare(
        validSiteId
          ? `SELECT COUNT(*) as cnt FROM orders WHERE status = 'pending' AND site_id = ?`
          : `SELECT COUNT(*) as cnt FROM orders WHERE status = 'pending'`
      )
      .get(...(validSiteId ? [validSiteId] : [])) as { cnt: number }
  ).cnt;

  const approvedOrdersCount = (
    db
      .prepare(
        validSiteId
          ? `SELECT COUNT(*) as cnt FROM orders WHERE status IN ('approved', 'ordered') AND site_id = ?`
          : `SELECT COUNT(*) as cnt FROM orders WHERE status IN ('approved', 'ordered')`
      )
      .get(...(validSiteId ? [validSiteId] : [])) as { cnt: number }
  ).cnt;

  const pendingOrders = db
    .prepare(
      `SELECT o.*, i.title AS item_title, i.product_number AS item_product_number,
              i.unit_of_issue AS item_unit_of_issue, s.name AS site_name, s.code AS site_code
       FROM orders o
       JOIN inventory_items i ON i.id = o.item_id
       JOIN sites s ON s.id = o.site_id
       WHERE o.status = 'pending' ${validSiteId ? 'AND o.site_id = ?' : ''}
       ORDER BY o.id DESC LIMIT 6`
    )
    .all(...(validSiteId ? [validSiteId] : []));

  const recentTransactions = db
    .prepare(
      `SELECT t.*, i.title AS item_title, i.unit_of_issue AS item_unit_of_issue, s.code AS site_code
       FROM stock_transactions t
       JOIN inventory_items i ON i.id = t.item_id
       JOIN sites s ON s.id = t.site_id
       ${validSiteId ? 'WHERE t.site_id = ?' : ''}
       ORDER BY t.id DESC LIMIT 10`
    )
    .all(...(validSiteId ? [validSiteId] : []));

  const recentAlerts = db
    .prepare(
      `SELECT a.*, i.title AS item_title, s.code AS site_code
       FROM email_alerts a
       LEFT JOIN inventory_items i ON i.id = a.item_id
       LEFT JOIN sites s ON s.id = a.site_id
       ${validSiteId ? 'WHERE a.site_id = ?' : ''}
       ORDER BY a.id DESC LIMIT 6`
    )
    .all(...(validSiteId ? [validSiteId] : []));

  const sites = db
    .prepare('SELECT id, code, name, default_alert_email FROM sites WHERE is_active = 1 ORDER BY name')
    .all() as { id: number; code: string; name: string; default_alert_email: string }[];

  const allItems = validSiteId ? listItems() : items;
  const siteSummary = sites.map((s) => {
    const sItems = allItems.filter((it) => it.site_id === s.id);
    const low = sItems.filter((it) => it.quantity_status === 'low_stock').length;
    const out = sItems.filter((it) => it.quantity_status === 'out_of_stock').length;
    return {
      ...s,
      totalItems: sItems.length,
      lowStock: low,
      outOfStock: out,
      healthy: sItems.length - low - out,
    };
  });

  res.json({
    kpis: {
      totalSkus,
      totalUnits,
      totalValue,
      healthyCount: healthyItems.length,
      lowStockCount: lowStockItems.length,
      outOfStockCount: outOfStockItems.length,
      pendingOrdersCount,
      approvedOrdersCount,
    },
    attentionItems: [...outOfStockItems, ...lowStockItems].slice(0, 8),
    pendingOrders,
    recentTransactions,
    recentAlerts,
    siteSummary,
  });
});

// Sites CRUD
adminRouter.get('/sites', requireAuth, (_req, res) => {
  const db = getDb();
  const sites = db.prepare('SELECT * FROM sites ORDER BY is_active DESC, name ASC').all();
  res.json({ sites });
});

adminRouter.post('/sites', requireRole('admin'), (req, res) => {
  const schema = z.object({
    code: z.string().min(2).max(10),
    name: z.string().min(2).max(120),
    address: z.string().max(250).optional().default(''),
    default_alert_email: z.string().email(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please fill out site code, name, and valid alert email.' });
    return;
  }

  const db = getDb();
  const code = parsed.data.code.trim().toUpperCase();
  const clash = db.prepare('SELECT id FROM sites WHERE UPPER(code) = ?').get(code);
  if (clash) {
    res.status(409).json({ error: `Site code "${code}" already exists.` });
    return;
  }

  const ins = db
    .prepare('INSERT INTO sites (code, name, address, default_alert_email) VALUES (?, ?, ?, ?)')
    .run(code, parsed.data.name.trim(), parsed.data.address.trim(), parsed.data.default_alert_email.trim());

  const site = db.prepare('SELECT * FROM sites WHERE id = ?').get(Number(ins.lastInsertRowid));
  res.status(201).json({ site });
});

adminRouter.put('/sites/:id', requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    name: z.string().min(2).max(120).optional(),
    address: z.string().max(250).optional(),
    default_alert_email: z.string().email().optional(),
    is_active: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid site update payload.' });
    return;
  }

  const db = getDb();
  const existing = db.prepare('SELECT * FROM sites WHERE id = ?').get(id) as
    | { id: number; name: string; address: string; default_alert_email: string; is_active: number }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Site not found.' });
    return;
  }

  db.prepare(
    `UPDATE sites SET name = ?, address = ?, default_alert_email = ?, is_active = ? WHERE id = ?`
  ).run(
    parsed.data.name?.trim() ?? existing.name,
    parsed.data.address?.trim() ?? existing.address,
    parsed.data.default_alert_email?.trim() ?? existing.default_alert_email,
    parsed.data.is_active !== undefined ? (parsed.data.is_active ? 1 : 0) : existing.is_active,
    id
  );
  res.json({ site: db.prepare('SELECT * FROM sites WHERE id = ?').get(id) });
});

// Users CRUD (Admin)
adminRouter.get('/users', requireRole('admin'), (_req, res) => {
  const db = getDb();
  const users = db
    .prepare(
      `SELECT u.id, u.name, u.email, u.role, u.site_id, u.has_pin, u.is_active, u.created_at,
              s.name AS site_name, s.code AS site_code
       FROM users u
       LEFT JOIN sites s ON s.id = u.site_id
       ORDER BY u.is_active DESC, u.role ASC, u.name ASC`
    )
    .all();
  res.json({ users });
});

adminRouter.post('/users', requireRole('admin'), (req, res) => {
  const schema = z.object({
    name: z.string().min(2).max(120),
    email: z.string().email(),
    password: z.string().min(6),
    role: z.enum(['admin', 'approver', 'staff']),
    site_id: z.coerce.number().int().positive().nullable().optional(),
    pin: z
      .string()
      .regex(/^\d{4,6}$/)
      .optional()
      .or(z.literal('')),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid user details. Password min 6 chars, PIN 4-6 digits.' });
    return;
  }

  const db = getDb();
  const email = parsed.data.email.trim().toLowerCase();
  if (db.prepare('SELECT id FROM users WHERE LOWER(email) = ?').get(email)) {
    res.status(409).json({ error: 'A user with that email already exists.' });
    return;
  }

  const passHash = bcrypt.hashSync(parsed.data.password, 10);
  const hasPin = Boolean(parsed.data.pin && parsed.data.pin.length >= 4);
  const pinHash = hasPin ? bcrypt.hashSync(parsed.data.pin!, 10) : null;

  const ins = db
    .prepare(
      `INSERT INTO users (name, email, password_hash, role, site_id, pin_hash, has_pin)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      parsed.data.name.trim(),
      email,
      passHash,
      parsed.data.role,
      parsed.data.site_id ?? null,
      pinHash,
      hasPin ? 1 : 0
    );

  const user = db
    .prepare(
      `SELECT id, name, email, role, site_id, has_pin, is_active, created_at FROM users WHERE id = ?`
    )
    .get(Number(ins.lastInsertRowid));
  res.status(201).json({ user });
});

adminRouter.put('/users/:id', requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const schema = z.object({
    name: z.string().min(2).max(120).optional(),
    role: z.enum(['admin', 'approver', 'staff']).optional(),
    site_id: z.coerce.number().int().positive().nullable().optional(),
    password: z.string().min(6).optional().or(z.literal('')),
    pin: z
      .string()
      .regex(/^\d{4,6}$/)
      .optional()
      .or(z.literal('')),
    is_active: z.boolean().optional(),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid user update payload.' });
    return;
  }

  const db = getDb();
  const existing = db.prepare('SELECT * FROM users WHERE id = ?').get(id) as
    | {
        id: number;
        name: string;
        role: string;
        site_id: number | null;
        password_hash: string;
        pin_hash: string | null;
        has_pin: number;
        is_active: number;
      }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  const nextPass =
    parsed.data.password && parsed.data.password.length >= 6
      ? bcrypt.hashSync(parsed.data.password, 10)
      : existing.password_hash;

  let nextPinHash = existing.pin_hash;
  let nextHasPin = existing.has_pin;
  if (parsed.data.pin !== undefined && parsed.data.pin !== '') {
    nextPinHash = bcrypt.hashSync(parsed.data.pin, 10);
    nextHasPin = 1;
  }

  db.prepare(
    `UPDATE users SET name = ?, role = ?, site_id = ?, password_hash = ?, pin_hash = ?, has_pin = ?, is_active = ? WHERE id = ?`
  ).run(
    parsed.data.name?.trim() ?? existing.name,
    parsed.data.role ?? existing.role,
    parsed.data.site_id !== undefined ? parsed.data.site_id : existing.site_id,
    nextPass,
    nextPinHash,
    nextHasPin,
    parsed.data.is_active !== undefined ? (parsed.data.is_active ? 1 : 0) : existing.is_active,
    id
  );

  const updated = db
    .prepare(
      `SELECT id, name, email, role, site_id, has_pin, is_active, created_at FROM users WHERE id = ?`
    )
    .get(id);
  res.json({ user: updated });
});

adminRouter.delete('/users/:id', requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  if (Number.isNaN(id) || id <= 0) {
    res.status(400).json({ error: 'Invalid user ID.' });
    return;
  }

  const schema = z.object({
    confirm_name: z.string().min(1, 'Employee full name confirmation is required.'),
  });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please type the employee\'s full name to confirm removal.' });
    return;
  }

  const db = getDb();
  const existing = db
    .prepare('SELECT id, name, email, role, is_active FROM users WHERE id = ?')
    .get(id) as
    | { id: number; name: string; email: string; role: string; is_active: number }
    | undefined;

  if (!existing) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  if (req.user && req.user.id === id) {
    res.status(400).json({ error: 'You cannot remove your own administrator account.' });
    return;
  }

  if (existing.role === 'admin' && existing.is_active === 1) {
    const otherAdmins = db
      .prepare(`SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin' AND is_active = 1 AND id != ?`)
      .get(id) as { cnt: number };
    if (otherAdmins.cnt === 0) {
      res.status(400).json({ error: 'Cannot remove the last active administrator account.' });
      return;
    }
  }

  if (parsed.data.confirm_name.trim() !== existing.name.trim()) {
    res.status(400).json({ error: 'Confirmation name does not match the employee\'s full name.' });
    return;
  }

  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  res.json({
    ok: true,
    removedUser: { id: existing.id, name: existing.name, email: existing.email },
  });
});

// Alert Logs & SMTP Test
adminRouter.get('/alerts', requireAuth, async (req, res) => {
  await processDuePendingParAlerts();
  const db = getDb();
  const limit = Math.min(200, Math.max(10, Number(req.query.limit || 60)));
  const alerts = db
    .prepare(
      `SELECT a.*, i.title AS item_title, i.product_number AS item_product_number,
              o.order_number, s.name AS site_name, s.code AS site_code
       FROM email_alerts a
       LEFT JOIN inventory_items i ON i.id = a.item_id
       LEFT JOIN orders o ON o.id = a.order_id
       LEFT JOIN sites s ON s.id = a.site_id
       ORDER BY a.id DESC LIMIT ?`
    )
    .all(limit);
  const pendingAlerts = listPendingParAlerts();
  res.json({ alerts, pendingAlerts });
});

adminRouter.post('/alerts/pending/:itemId/send-now', requireRole('admin', 'approver'), async (req, res) => {
  const itemId = Number(req.params.itemId);
  if (Number.isNaN(itemId) || itemId <= 0) {
    res.status(400).json({ error: 'Invalid item ID.' });
    return;
  }
  const result = await finalizeParAlertForItem({
    itemId,
    userId: req.user?.id ?? null,
    actorName: req.user?.name ?? 'Admin Override',
  });
  if (!result.item) {
    res.status(404).json({ error: 'Inventory item not found.' });
    return;
  }
  res.json({ ok: true, ...result });
});

adminRouter.delete('/alerts/pending/:itemId', requireRole('admin', 'approver'), (req, res) => {
  const itemId = Number(req.params.itemId);
  if (Number.isNaN(itemId) || itemId <= 0) {
    res.status(400).json({ error: 'Invalid item ID.' });
    return;
  }
  const cancelled = cancelPendingParAlert(itemId);
  res.json({ ok: true, cancelled });
});

adminRouter.post('/alerts/test', requireRole('admin', 'approver'), async (req, res) => {
  const schema = z.object({ recipient_email: z.string().email() });
  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid recipient email address.' });
    return;
  }

  const result = await dispatchEmail({
    recipientEmail: parsed.data.recipient_email,
    subject: '[TEST] O&P Central Inventory — SMTP Alert Verification',
    bodyText:
      'This is a test notification from your standalone O&P Central Inventory server confirming email alert delivery.',
    bodyHtml:
      '<div style="font-family:sans-serif;max-width:540px"><h2>SMTP Verification Successful</h2><p>Your standalone <strong>O&amp;P Central Inventory</strong> server is ready to dispatch automated low-stock par alerts.</p></div>',
  });
  res.json({ result });
});

// Stock Transactions Audit Log
adminRouter.get('/transactions', requireAuth, (req, res) => {
  const db = getDb();
  const limit = Math.min(200, Math.max(10, Number(req.query.limit || 80)));
  const siteId = req.query.siteId ? Number(req.query.siteId) : undefined;
  const hasSite = siteId && !Number.isNaN(siteId);

  const transactions = db
    .prepare(
      `SELECT t.*, i.title AS item_title, i.product_number AS item_product_number,
              i.unit_of_issue AS item_unit_of_issue, s.name AS site_name, s.code AS site_code
       FROM stock_transactions t
       JOIN inventory_items i ON i.id = t.item_id
       JOIN sites s ON s.id = t.site_id
       ${hasSite ? 'WHERE t.site_id = ?' : ''}
       ORDER BY t.id DESC LIMIT ?`
    )
    .all(...(hasSite ? [siteId, limit] : [limit]));

  res.json({ transactions });
});

// Server Settings (Admin)
adminRouter.get('/settings', requireRole('admin', 'approver'), (_req, res) => {
  const all = getAllSettings();
  res.json({
    settings: {
      organization_name: all.organization_name || 'O&P Central Logistics',
      public_base_url: all.public_base_url || '',
      default_alert_email: all.default_alert_email || '',
      smtp_host: all.smtp_host || '',
      smtp_port: all.smtp_port || '587',
      smtp_secure: all.smtp_secure || 'false',
      smtp_user: all.smtp_user || '',
      smtp_pass_configured: Boolean(all.smtp_pass && all.smtp_pass.length > 0),
      smtp_from: all.smtp_from || '',
      alert_grace_minutes: all.alert_grace_minutes ?? '10',
      alert_cooldown_hours: all.alert_cooldown_hours ?? '24',
      suppress_alerts_with_open_order: all.suppress_alerts_with_open_order ?? 'true',
    },
  });
});

adminRouter.put('/settings', requireRole('admin'), (req, res) => {
  const allowedKeys = [
    'organization_name',
    'public_base_url',
    'default_alert_email',
    'smtp_host',
    'smtp_port',
    'smtp_secure',
    'smtp_user',
    'smtp_pass',
    'smtp_from',
    'alert_grace_minutes',
    'alert_cooldown_hours',
    'suppress_alerts_with_open_order',
  ];

  const body = req.body as Record<string, unknown>;
  for (const key of allowedKeys) {
    if (body[key] !== undefined) {
      if (key === 'smtp_pass' && body[key] === '') {
        // Leave existing password unchanged unless explicitly replaced
        continue;
      }
      if (key === 'alert_grace_minutes') {
        const n = Number(body[key]);
        const clamped = Number.isFinite(n) ? Math.min(120, Math.max(0, Math.round(n))) : 10;
        setSetting(key, String(clamped));
        continue;
      }
      if (key === 'alert_cooldown_hours') {
        const n = Number(body[key]);
        const clamped = Number.isFinite(n) ? Math.min(168, Math.max(0, Math.round(n))) : 24;
        setSetting(key, String(clamped));
        continue;
      }
      if (key === 'suppress_alerts_with_open_order') {
        const boolVal = body[key] === false || String(body[key]).trim().toLowerCase() === 'false' ? 'false' : 'true';
        setSetting(key, boolVal);
        continue;
      }
      setSetting(key, String(body[key]).trim());
    }
  }

  res.json({ ok: true });
});
