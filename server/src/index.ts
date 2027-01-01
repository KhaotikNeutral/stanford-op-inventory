import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import morgan from 'morgan';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import { getDb } from './db/database.js';
import { seedDatabaseIfEmpty } from './db/seed.js';
import { authRouter } from './routes/auth.js';
import { itemsRouter } from './routes/items.js';
import { ordersRouter } from './routes/orders.js';
import { adminRouter } from './routes/admin.js';
import { processDuePendingParAlerts } from './services/inventoryService.js';

// Initialize SQLite database & seed default O&P data if fresh
getDb();
seedDatabaseIfEmpty();

const app = express();

app.use(
  helmet({
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);
app.use(
  cors({
    origin: true,
    credentials: true,
  })
);
app.use(morgan('dev'));
app.use(express.json({ limit: '5mb' }));
app.use(cookieParser());

// Serve uploaded product images
app.use('/uploads', express.static(config.uploadsDir));

// Health check for Docker / load balancers
app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'op-inventory-server', timestamp: new Date().toISOString() });
});

// REST API routes
app.use('/api/auth', authRouter);
app.use('/api/items', itemsRouter);
app.use('/api/orders', ordersRouter);
app.use('/api', adminRouter);

// Serve built React frontend in production / standalone single-server mode
if (fs.existsSync(config.clientDistDir)) {
  app.use(express.static(config.clientDistDir));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api/') || req.path.startsWith('/uploads/')) {
      return next();
    }
    res.sendFile(path.join(config.clientDistDir, 'index.html'));
  });
}

// Global error handler
app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error('[Server Error]', err);
  res.status(500).json({ error: err.message || 'Internal server error' });
});

app.listen(config.port, '0.0.0.0', () => {
  console.log(`O&P Central Inventory Server listening on http://0.0.0.0:${config.port}`);

  // Process any overdue grace-period par alerts after startup and every 15 seconds
  processDuePendingParAlerts().catch((err) => {
    console.error('[ParAlertSweep] Startup sweep error:', err);
  });
  const sweepTimer = setInterval(() => {
    processDuePendingParAlerts().catch((err) => {
      console.error('[ParAlertSweep] Interval sweep error:', err);
    });
  }, 15_000);
  sweepTimer.unref();
});
