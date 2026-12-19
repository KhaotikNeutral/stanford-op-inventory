import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const SERVER_ROOT = path.resolve(__dirname, '..');

export const config = {
  port: Number(process.env.PORT || 4000),
  nodeEnv: process.env.NODE_ENV || 'development',
  publicBaseUrl: (process.env.PUBLIC_BASE_URL || 'http://localhost:5173').replace(/\/+$/, ''),
  dbPath: process.env.DB_PATH
    ? path.resolve(SERVER_ROOT, process.env.DB_PATH)
    : path.resolve(SERVER_ROOT, 'data', 'op-inventory.db'),
  uploadsDir: path.resolve(SERVER_ROOT, 'uploads'),
  clientDistDir: path.resolve(SERVER_ROOT, '..', 'client', 'dist'),
  jwtSecret: process.env.JWT_SECRET || 'op-inventory-dev-secret-change-in-production',
  defaultAlertEmail: process.env.DEFAULT_ALERT_EMAIL || 'op-purchasing@stanfordhealthcare.org',
  smtp: {
    host: process.env.SMTP_HOST || '',
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    user: process.env.SMTP_USER || '',
    pass: process.env.SMTP_PASS || '',
    from: process.env.SMTP_FROM || 'Stanford Health Care O&P Alerts <op-inventory@stanfordhealthcare.org>',
  },
};
