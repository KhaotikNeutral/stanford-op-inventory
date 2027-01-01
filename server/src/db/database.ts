import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { config } from '../config.js';

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;

  const dbDir = path.dirname(config.dbPath);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }
  if (!fs.existsSync(config.uploadsDir)) {
    fs.mkdirSync(config.uploadsDir, { recursive: true });
  }

  const db = new DatabaseSync(config.dbPath);
  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

  initSchema(db);
  dbInstance = db;
  return db;
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS sites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      address TEXT DEFAULT '',
      default_alert_email TEXT NOT NULL,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'approver', 'staff')),
      site_id INTEGER REFERENCES sites(id) ON DELETE SET NULL,
      pin_hash TEXT,
      has_pin INTEGER NOT NULL DEFAULT 0,
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS inventory_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      site_id INTEGER NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      product_number TEXT NOT NULL,
      manufacturer TEXT DEFAULT '',
      vendor TEXT DEFAULT 'Direct',
      unit_of_issue TEXT DEFAULT 'EA',
      type_of_brace TEXT DEFAULT 'General O&P',
      bin_location TEXT DEFAULT 'O&P Lab',
      on_hand_quantity INTEGER NOT NULL DEFAULT 0,
      maximum_quantity INTEGER NOT NULL DEFAULT 10,
      reorder_limit INTEGER NOT NULL DEFAULT 3,
      unit_cost REAL NOT NULL DEFAULT 0,
      qr_code TEXT UNIQUE NOT NULL,
      barcode_value TEXT DEFAULT '',
      alert_email TEXT DEFAULT '',
      alert_email_sent INTEGER NOT NULL DEFAULT 0,
      reorder_date TEXT,
      last_restock_date TEXT,
      product_image TEXT DEFAULT '',
      notes TEXT DEFAULT '',
      is_active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_items_site ON inventory_items(site_id);
    CREATE INDEX IF NOT EXISTS idx_items_qr ON inventory_items(qr_code);
    CREATE INDEX IF NOT EXISTS idx_items_barcode ON inventory_items(barcode_value);

    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      order_number TEXT UNIQUE NOT NULL,
      item_id INTEGER NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
      site_id INTEGER NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
      trigger_source TEXT NOT NULL CHECK(trigger_source IN ('auto_par', 'manual')) DEFAULT 'auto_par',
      status TEXT NOT NULL CHECK(status IN ('pending', 'approved', 'disapproved', 'ordered', 'received')) DEFAULT 'pending',
      requested_quantity INTEGER NOT NULL,
      approved_quantity INTEGER,
      received_quantity INTEGER,
      quantity_at_request INTEGER NOT NULL,
      par_limit_at_request INTEGER NOT NULL,
      vendor TEXT DEFAULT '',
      unit_cost REAL NOT NULL DEFAULT 0,
      estimated_total REAL NOT NULL DEFAULT 0,
      requested_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      requested_by_name TEXT NOT NULL DEFAULT 'System (Par Alert)',
      reviewed_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      reviewed_by_name TEXT,
      reviewed_at TEXT,
      decision_notes TEXT DEFAULT '',
      po_reference TEXT DEFAULT '',
      ordered_at TEXT,
      received_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
    CREATE INDEX IF NOT EXISTS idx_orders_item ON orders(item_id);
    CREATE INDEX IF NOT EXISTS idx_orders_site ON orders(site_id);

    CREATE TABLE IF NOT EXISTS stock_transactions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
      site_id INTEGER NOT NULL REFERENCES sites(id) ON DELETE CASCADE,
      user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      actor_name TEXT NOT NULL,
      action_type TEXT NOT NULL CHECK(action_type IN ('qr_update', 'manual_adjust', 'restock', 'initial', 'import')),
      previous_quantity INTEGER NOT NULL,
      new_quantity INTEGER NOT NULL,
      delta INTEGER NOT NULL,
      notes TEXT DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_tx_item ON stock_transactions(item_id);

    CREATE TABLE IF NOT EXISTS email_alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      item_id INTEGER REFERENCES inventory_items(id) ON DELETE SET NULL,
      order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
      site_id INTEGER REFERENCES sites(id) ON DELETE SET NULL,
      recipient_email TEXT NOT NULL,
      subject TEXT NOT NULL,
      body_text TEXT NOT NULL,
      body_html TEXT NOT NULL,
      delivery_status TEXT NOT NULL CHECK(delivery_status IN ('sent', 'logged_preview', 'failed')) DEFAULT 'logged_preview',
      error_message TEXT DEFAULT '',
      sent_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS pending_par_alerts (
      item_id INTEGER PRIMARY KEY REFERENCES inventory_items(id) ON DELETE CASCADE,
      scheduled_send_at TEXT NOT NULL,
      triggered_by_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      triggered_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_pending_par_send_at ON pending_par_alerts(scheduled_send_at);
  `);

  // Idempotent migration for existing databases: add last_alert_sent_at column to inventory_items
  const cols = db.prepare(`PRAGMA table_info(inventory_items)`).all() as { name: string }[];
  if (!cols.some((c) => c.name === 'last_alert_sent_at')) {
    db.exec(`ALTER TABLE inventory_items ADD COLUMN last_alert_sent_at TEXT`);
  }
}

export function getSetting(key: string, fallback = ''): string {
  const db = getDb();
  const row = db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined;
  return row ? row.value : fallback;
}

export function setSetting(key: string, value: string): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO app_settings (key, value, updated_at)
     VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  ).run(key, value);
}

export function getAllSettings(): Record<string, string> {
  const db = getDb();
  const rows = db.prepare('SELECT key, value FROM app_settings').all() as {
    key: string;
    value: string;
  }[];
  const map: Record<string, string> = {};
  for (const r of rows) {
    map[r.key] = r.value;
  }
  return map;
}
