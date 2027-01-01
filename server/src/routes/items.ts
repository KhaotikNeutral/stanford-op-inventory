import { Router } from 'express';
import QRCode from 'qrcode';
import multer from 'multer';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { z } from 'zod';
import { getDb, getSetting } from '../db/database.js';
import { config } from '../config.js';
import {
  attachOptionalUser,
  requireAuth,
  requireRole,
  verifyStaffPin,
} from '../middleware/auth.js';
import {
  cancelPendingParAlert,
  generateQrCodeForSite,
  getItemByCode,
  getItemById,
  listItems,
  updateItemQuantity,
} from '../services/inventoryService.js';

export const itemsRouter = Router();

const ALLOWED_IMAGE_MIMES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, config.uploadsDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.png';
    const safeExt = ['.png', '.jpg', '.jpeg', '.webp', '.gif'].includes(ext) ? ext : '.png';
    cb(null, `item-${Date.now()}-${crypto.randomBytes(4).toString('hex')}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    if (!ALLOWED_IMAGE_MIMES.has(file.mimetype)) {
      cb(new Error('Only PNG, JPEG, WebP, or GIF image files are allowed.'));
      return;
    }
    cb(null, true);
  },
});

function removeOldUploadIfLocal(imagePath: string): void {
  if (!imagePath || !imagePath.startsWith('/uploads/')) return;
  const fullPath = path.join(config.uploadsDir, path.basename(imagePath));
  try {
    if (fs.existsSync(fullPath)) fs.unlinkSync(fullPath);
  } catch {
    // ignore cleanup failures
  }
}

const itemBodySchema = z.object({
  site_id: z.coerce.number().int().positive(),
  title: z.string().min(1).max(200),
  product_number: z.string().min(1).max(120),
  manufacturer: z.string().max(120).optional().default(''),
  vendor: z.string().max(120).optional().default('Direct'),
  unit_of_issue: z.string().min(1).max(24).optional().default('EA'),
  type_of_brace: z.string().max(120).optional().default('General O&P'),
  bin_location: z.string().max(160).optional().default('O&P Lab'),
  on_hand_quantity: z.coerce.number().int().min(0).default(0),
  maximum_quantity: z.coerce.number().int().min(1).default(10),
  reorder_limit: z.coerce.number().int().min(0).default(3),
  unit_cost: z.coerce.number().min(0).optional().default(0),
  qr_code: z.string().max(80).optional().default(''),
  barcode_value: z.string().max(80).optional().default(''),
  alert_email: z.string().max(200).optional().default(''),
  product_image: z.string().max(500).optional().default(''),
  notes: z.string().max(1000).optional().default(''),
});

const quantityUpdateSchema = z.object({
  new_quantity: z.coerce.number().int().min(0),
  action_type: z.enum(['qr_update', 'manual_adjust', 'restock']).optional().default('qr_update'),
  notes: z.string().max(500).optional().default(''),
  pin: z.string().optional(),
});

function getScanUrlForQr(qrCode: string): string {
  const baseUrl = getSetting('public_base_url', config.publicBaseUrl).replace(/\/+$/, '');
  if (baseUrl.endsWith('/#')) {
    return `${baseUrl}/scan/${encodeURIComponent(qrCode)}`;
  }
  return `${baseUrl}/scan/${encodeURIComponent(qrCode)}`;
}

// Metadata for filter dropdowns
itemsRouter.get('/meta', attachOptionalUser, (_req, res) => {
  const db = getDb();
  const sites = db
    .prepare('SELECT id, code, name, address, default_alert_email FROM sites WHERE is_active = 1 ORDER BY name')
    .all();
  const braceTypes = (
    db
      .prepare('SELECT DISTINCT type_of_brace FROM inventory_items WHERE is_active = 1 ORDER BY type_of_brace')
      .all() as { type_of_brace: string }[]
  ).map((r) => r.type_of_brace);
  const vendors = (
    db
      .prepare('SELECT DISTINCT vendor FROM inventory_items WHERE is_active = 1 ORDER BY vendor')
      .all() as { vendor: string }[]
  ).map((r) => r.vendor);

  res.json({
    sites,
    braceTypes,
    vendors,
    unitsOfIssue: ['EA', 'PR', 'BX', 'PK', 'RO', 'CS', 'FT', 'LB'],
  });
});

// List inventory items with filters
itemsRouter.get('/', attachOptionalUser, (req, res) => {
  const siteId = req.query.siteId ? Number(req.query.siteId) : undefined;
  const search = typeof req.query.search === 'string' ? req.query.search : undefined;
  const braceType = typeof req.query.braceType === 'string' ? req.query.braceType : undefined;
  const vendor = typeof req.query.vendor === 'string' ? req.query.vendor : undefined;
  const status = typeof req.query.status === 'string' ? req.query.status : undefined;

  const items = listItems({
    siteId: siteId && !Number.isNaN(siteId) ? siteId : undefined,
    search,
    braceType,
    vendor,
    status,
  });

  res.json({
    items,
    publicBaseUrl: getSetting('public_base_url', config.publicBaseUrl),
  });
});

// Lookup line item by QR code or legacy barcode value (mobile scan entry point)
itemsRouter.get('/by-code/:code', attachOptionalUser, (req, res) => {
  const item = getItemByCode(req.params.code);
  if (!item) {
    res.status(404).json({ error: `No inventory line item found for code "${req.params.code}".` });
    return;
  }

  const db = getDb();
  const recentTransactions = db
    .prepare(
      `SELECT id, actor_name, action_type, previous_quantity, new_quantity, delta, notes, created_at
       FROM stock_transactions WHERE item_id = ? ORDER BY id DESC LIMIT 10`
    )
    .all(item.id);

  res.json({
    item,
    scanUrl: getScanUrlForQr(item.qr_code),
    recentTransactions,
  });
});

// Get single item detail + transactions + orders
itemsRouter.get('/:id', attachOptionalUser, (req, res) => {
  const id = Number(req.params.id);
  if (Number.isNaN(id)) {
    res.status(400).json({ error: 'Invalid item ID.' });
    return;
  }

  const item = getItemById(id);
  if (!item) {
    res.status(404).json({ error: 'Inventory item not found.' });
    return;
  }

  const db = getDb();
  const transactions = db
    .prepare(
      `SELECT id, actor_name, action_type, previous_quantity, new_quantity, delta, notes, created_at
       FROM stock_transactions WHERE item_id = ? ORDER BY id DESC LIMIT 25`
    )
    .all(id);

  const orders = db
    .prepare(
      `SELECT * FROM orders WHERE item_id = ? ORDER BY id DESC LIMIT 15`
    )
    .all(id);

  res.json({
    item,
    scanUrl: getScanUrlForQr(item.qr_code),
    transactions,
    orders,
  });
});

// Server-generated QR PNG image for printing/downloading
itemsRouter.get('/:id/qr.png', async (req, res) => {
  const item = getItemById(Number(req.params.id));
  if (!item) {
    res.status(404).json({ error: 'Item not found.' });
    return;
  }
  const scanUrl = getScanUrlForQr(item.qr_code);
  const pngBuffer = await QRCode.toBuffer(scanUrl, {
    type: 'png',
    width: 360,
    margin: 4,
    errorCorrectionLevel: 'M',
    color: { dark: '#000000', light: '#FFFFFF' },
  });
  res.setHeader('Content-Type', 'image/png');
  res.setHeader('Content-Disposition', `inline; filename="${item.qr_code}.png"`);
  res.send(pngBuffer);
});

// Server-generated QR SVG
itemsRouter.get('/:id/qr.svg', async (req, res) => {
  const item = getItemById(Number(req.params.id));
  if (!item) {
    res.status(404).json({ error: 'Item not found.' });
    return;
  }
  const scanUrl = getScanUrlForQr(item.qr_code);
  const svg = await QRCode.toString(scanUrl, {
    type: 'svg',
    margin: 4,
    errorCorrectionLevel: 'M',
    color: { dark: '#000000', light: '#FFFFFF' },
  });
  res.setHeader('Content-Type', 'image/svg+xml');
  res.send(svg);
});

// Create new inventory line item
itemsRouter.post('/', requireRole('admin', 'approver'), (req, res) => {
  const parsed = itemBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
    return;
  }

  const data = parsed.data;
  const db = getDb();
  const site = db.prepare('SELECT id, code FROM sites WHERE id = ?').get(data.site_id) as
    | { id: number; code: string }
    | undefined;
  if (!site) {
    res.status(400).json({ error: 'Selected site does not exist.' });
    return;
  }

  const qrCode = data.qr_code.trim() || generateQrCodeForSite(site.code);
  const existingQr = db
    .prepare('SELECT id FROM inventory_items WHERE LOWER(qr_code) = LOWER(?)')
    .get(qrCode);
  if (existingQr) {
    res.status(409).json({ error: `QR code "${qrCode}" is already assigned to another item.` });
    return;
  }

  const todayIso = new Date().toISOString().slice(0, 10);
  const result = db
    .prepare(
      `INSERT INTO inventory_items (
         site_id, title, product_number, manufacturer, vendor, unit_of_issue,
         type_of_brace, bin_location, on_hand_quantity, maximum_quantity, reorder_limit,
         unit_cost, qr_code, barcode_value, alert_email, last_restock_date, product_image, notes
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      data.site_id,
      data.title.trim(),
      data.product_number.trim(),
      data.manufacturer.trim(),
      data.vendor.trim(),
      data.unit_of_issue.trim().toUpperCase(),
      data.type_of_brace.trim(),
      data.bin_location.trim(),
      data.on_hand_quantity,
      data.maximum_quantity,
      data.reorder_limit,
      data.unit_cost,
      qrCode,
      data.barcode_value.trim(),
      data.alert_email.trim(),
      todayIso,
      data.product_image.trim(),
      data.notes.trim()
    );

  const itemId = Number(result.lastInsertRowid);
  db.prepare(
    `INSERT INTO stock_transactions (
       item_id, site_id, user_id, actor_name, action_type,
       previous_quantity, new_quantity, delta, notes
     ) VALUES (?, ?, ?, ?, 'initial', 0, ?, ?, ?)`
  ).run(
    itemId,
    data.site_id,
    req.user!.id,
    req.user!.name,
    data.on_hand_quantity,
    data.on_hand_quantity,
    'Initial line item created'
  );

  const created = getItemById(itemId)!;
  res.status(201).json({ item: created, scanUrl: getScanUrlForQr(created.qr_code) });
});

// Edit line item details
itemsRouter.put('/:id', requireRole('admin', 'approver'), (req, res) => {
  const id = Number(req.params.id);
  const existing = getItemById(id);
  if (!existing) {
    res.status(404).json({ error: 'Inventory item not found.' });
    return;
  }

  const parsed = itemBodySchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Validation failed', details: parsed.error.flatten() });
    return;
  }

  const d = parsed.data;
  const db = getDb();

  if (d.qr_code && d.qr_code.trim() !== existing.qr_code) {
    const clash = db
      .prepare('SELECT id FROM inventory_items WHERE LOWER(qr_code) = LOWER(?) AND id != ?')
      .get(d.qr_code.trim(), id);
    if (clash) {
      res.status(409).json({ error: `QR code "${d.qr_code}" is already in use.` });
      return;
    }
  }

  const nextOnHand = d.on_hand_quantity ?? existing.on_hand_quantity;
  const nextReorderLimit = d.reorder_limit ?? existing.reorder_limit;
  const nextAlertSent = nextOnHand > nextReorderLimit ? 0 : existing.alert_email_sent;

  db.prepare(
    `UPDATE inventory_items SET
       site_id = ?,
       title = ?,
       product_number = ?,
       manufacturer = ?,
       vendor = ?,
       unit_of_issue = ?,
       type_of_brace = ?,
       bin_location = ?,
       on_hand_quantity = ?,
       maximum_quantity = ?,
       reorder_limit = ?,
       unit_cost = ?,
       qr_code = ?,
       barcode_value = ?,
       alert_email = ?,
       alert_email_sent = ?,
       product_image = ?,
       notes = ?,
       updated_at = datetime('now')
     WHERE id = ?`
  ).run(
    d.site_id ?? existing.site_id,
    (d.title ?? existing.title).trim(),
    (d.product_number ?? existing.product_number).trim(),
    (d.manufacturer ?? existing.manufacturer).trim(),
    (d.vendor ?? existing.vendor).trim(),
    (d.unit_of_issue ?? existing.unit_of_issue).trim().toUpperCase(),
    (d.type_of_brace ?? existing.type_of_brace).trim(),
    (d.bin_location ?? existing.bin_location).trim(),
    nextOnHand,
    d.maximum_quantity ?? existing.maximum_quantity,
    nextReorderLimit,
    d.unit_cost ?? existing.unit_cost,
    (d.qr_code ?? existing.qr_code).trim(),
    (d.barcode_value ?? existing.barcode_value).trim(),
    (d.alert_email ?? existing.alert_email).trim(),
    nextAlertSent,
    (d.product_image ?? existing.product_image).trim(),
    (d.notes ?? existing.notes).trim(),
    id
  );

  const updated = getItemById(id)!;
  if (nextOnHand > nextReorderLimit) {
    cancelPendingParAlert(id);
  }
  res.json({ item: getItemById(id) ?? updated, scanUrl: getScanUrlForQr(updated.qr_code) });
});

// Upload / replace product image (Admin & Approver only)
itemsRouter.post('/:id/image', requireRole('admin', 'approver'), (req, res) => {
  const id = Number(req.params.id);
  const existing = getItemById(id);
  if (!existing) {
    res.status(404).json({ error: 'Inventory item not found.' });
    return;
  }

  upload.single('image')(req, res, (err: unknown) => {
    if (err) {
      const msg = err instanceof Error ? err.message : 'Invalid image upload.';
      res.status(400).json({ error: msg });
      return;
    }
    if (!req.file) {
      res.status(400).json({ error: 'No image file provided.' });
      return;
    }

    const imageUrl = `/uploads/${req.file.filename}`;
    const db = getDb();
    db.prepare(`UPDATE inventory_items SET product_image = ?, updated_at = datetime('now') WHERE id = ?`).run(
      imageUrl,
      id
    );
    removeOldUploadIfLocal(existing.product_image);
    res.json({ product_image: imageUrl, item: getItemById(id) });
  });
});

// Remove product image (Admin & Approver only)
itemsRouter.delete('/:id/image', requireRole('admin', 'approver'), (req, res) => {
  const id = Number(req.params.id);
  const existing = getItemById(id);
  if (!existing) {
    res.status(404).json({ error: 'Inventory item not found.' });
    return;
  }

  const db = getDb();
  db.prepare(`UPDATE inventory_items SET product_image = '', updated_at = datetime('now') WHERE id = ?`).run(id);
  removeOldUploadIfLocal(existing.product_image);
  res.json({ product_image: '', item: getItemById(id) });
});

// Archive line item
itemsRouter.delete('/:id', requireRole('admin'), (req, res) => {
  const id = Number(req.params.id);
  const db = getDb();
  const resInfo = db
    .prepare(`UPDATE inventory_items SET is_active = 0, updated_at = datetime('now') WHERE id = ?`)
    .run(id);
  if (resInfo.changes === 0) {
    res.status(404).json({ error: 'Item not found.' });
    return;
  }
  res.json({ ok: true });
});

// Update quantity by Item ID (accepts logged-in session OR 4-digit staff PIN)
itemsRouter.post('/:id/quantity', attachOptionalUser, async (req, res) => {
  const id = Number(req.params.id);
  const parsed = quantityUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid quantity payload.', details: parsed.error.flatten() });
    return;
  }

  let actor = req.user ?? null;
  if (!actor && parsed.data.pin) {
    actor = verifyStaffPin(parsed.data.pin);
    if (!actor) {
      res.status(401).json({ error: 'Invalid 4-digit staff PIN.' });
      return;
    }
  }
  if (!actor) {
    res.status(401).json({ error: 'Please sign in or enter your 4-digit staff PIN to update stock.' });
    return;
  }

  try {
    const result = await updateItemQuantity({
      itemId: id,
      newQuantity: parsed.data.new_quantity,
      actionType: parsed.data.action_type,
      userId: actor.id,
      actorName: actor.name,
      notes: parsed.data.notes,
    });
    res.json(result);
  } catch (err) {
    res.status(404).json({ error: err instanceof Error ? err.message : 'Failed to update stock.' });
  }
});

// Update quantity directly by QR code or barcode (mobile scan convenience)
itemsRouter.post('/by-code/:code/quantity', attachOptionalUser, async (req, res) => {
  const item = getItemByCode(req.params.code);
  if (!item) {
    res.status(404).json({ error: `Line item not found for code "${req.params.code}".` });
    return;
  }

  const parsed = quantityUpdateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid quantity payload.' });
    return;
  }

  let actor = req.user ?? null;
  if (!actor && parsed.data.pin) {
    actor = verifyStaffPin(parsed.data.pin);
    if (!actor) {
      res.status(401).json({ error: 'Invalid 4-digit staff PIN.' });
      return;
    }
  }
  const result = await updateItemQuantity({
    itemId: item.id,
    newQuantity: parsed.data.new_quantity,
    actionType: 'qr_update',
    userId: actor ? actor.id : null,
    actorName: actor ? actor.name : 'QR Floor Scan',
    notes: parsed.data.notes,
  });
  res.json(result);
});

// Bulk CSV Import (for migrating directly from SharePoint / Excel exports)
itemsRouter.post('/import-csv', requireRole('admin', 'approver'), (req, res) => {
  const schema = z.object({
    site_id: z.coerce.number().int().positive(),
    rows: z.array(
      z.object({
        title: z.string().min(1),
        product_number: z.string().optional().default(''),
        manufacturer: z.string().optional().default(''),
        vendor: z.string().optional().default('Direct'),
        unit_of_issue: z.string().optional().default('EA'),
        type_of_brace: z.string().optional().default('General O&P'),
        bin_location: z.string().optional().default('O&P Lab'),
        on_hand_quantity: z.coerce.number().int().min(0).default(0),
        maximum_quantity: z.coerce.number().int().min(1).default(10),
        reorder_limit: z.coerce.number().int().min(0).default(3),
        unit_cost: z.coerce.number().min(0).default(0),
        barcode_value: z.string().optional().default(''),
        alert_email: z.string().optional().default(''),
      })
    ),
  });

  const parsed = schema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid CSV import payload.', details: parsed.error.flatten() });
    return;
  }

  const db = getDb();
  const site = db.prepare('SELECT id, code FROM sites WHERE id = ?').get(parsed.data.site_id) as
    | { id: number; code: string }
    | undefined;
  if (!site) {
    res.status(400).json({ error: 'Site not found.' });
    return;
  }

  const insertItem = db.prepare(`
    INSERT INTO inventory_items (
      site_id, title, product_number, manufacturer, vendor, unit_of_issue,
      type_of_brace, bin_location, on_hand_quantity, maximum_quantity, reorder_limit,
      unit_cost, qr_code, barcode_value, alert_email, last_restock_date
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const todayIso = new Date().toISOString().slice(0, 10);
  let createdCount = 0;

  for (const row of parsed.data.rows) {
    const qrCode = generateQrCodeForSite(site.code);
    const prodNum = row.product_number.trim() || qrCode;
    const resIns = insertItem.run(
      site.id,
      row.title.trim(),
      prodNum,
      row.manufacturer.trim(),
      row.vendor.trim() || 'Direct',
      (row.unit_of_issue.trim() || 'EA').toUpperCase(),
      row.type_of_brace.trim() || 'General O&P',
      row.bin_location.trim() || 'O&P Lab',
      row.on_hand_quantity,
      row.maximum_quantity,
      row.reorder_limit,
      row.unit_cost,
      qrCode,
      row.barcode_value.trim(),
      row.alert_email.trim(),
      todayIso
    );
    db.prepare(
      `INSERT INTO stock_transactions (
         item_id, site_id, user_id, actor_name, action_type,
         previous_quantity, new_quantity, delta, notes
       ) VALUES (?, ?, ?, ?, 'import', 0, ?, ?, 'Imported from CSV')`
    ).run(
      Number(resIns.lastInsertRowid),
      site.id,
      req.user!.id,
      req.user!.name,
      row.on_hand_quantity,
      row.on_hand_quantity
    );
    createdCount++;
  }

  res.status(201).json({ imported: createdCount });
});
