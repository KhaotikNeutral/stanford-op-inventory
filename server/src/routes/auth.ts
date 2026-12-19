import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { getDb } from '../db/database.js';
import {
  AUTH_COOKIE_NAME,
  attachOptionalUser,
  setAuthCookie,
  signToken,
  UserRole,
  verifyStaffPin,
} from '../middleware/auth.js';

export const authRouter = Router();

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const pinLoginSchema = z.object({
  pin: z.string().regex(/^\d{4,6}$/, 'PIN must be 4 to 6 digits'),
});

authRouter.get('/me', attachOptionalUser, (req, res) => {
  res.json({ user: req.user ?? null });
});

authRouter.post('/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please provide a valid email and password.' });
    return;
  }

  const db = getDb();
  const email = parsed.data.email.trim().toLowerCase();
  const row = db
    .prepare(
      `SELECT id, name, email, password_hash, role, site_id, has_pin, is_active
       FROM users WHERE LOWER(email) = ?`
    )
    .get(email) as
    | {
        id: number;
        name: string;
        email: string;
        password_hash: string;
        role: UserRole;
        site_id: number | null;
        has_pin: number;
        is_active: number;
      }
    | undefined;

  if (!row || !row.is_active || !bcrypt.compareSync(parsed.data.password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  const user = {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    site_id: row.site_id,
    has_pin: Boolean(row.has_pin),
  };

  const token = signToken(user);
  setAuthCookie(res, token);
  res.json({ user });
});

authRouter.post('/pin-login', (req, res) => {
  const parsed = pinLoginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid 4-digit staff PIN.' });
    return;
  }

  const user = verifyStaffPin(parsed.data.pin);
  if (!user) {
    res.status(401).json({ error: 'Unrecognized staff PIN.' });
    return;
  }

  const token = signToken(user);
  setAuthCookie(res, token);
  res.json({ user });
});

authRouter.post('/logout', (_req, res) => {
  res.clearCookie(AUTH_COOKIE_NAME, { path: '/' });
  res.json({ ok: true });
});
