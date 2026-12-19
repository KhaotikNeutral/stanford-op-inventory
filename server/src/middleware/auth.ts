import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { config } from '../config.js';
import { getDb } from '../db/database.js';

export type UserRole = 'admin' | 'approver' | 'staff';

export interface AuthUser {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  site_id: number | null;
  has_pin: boolean;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthUser;
    }
  }
}

export const AUTH_COOKIE_NAME = 'op_inv_token';

export function signToken(user: AuthUser): string {
  return jwt.sign(
    {
      sub: user.id,
      email: user.email,
      role: user.role,
    },
    config.jwtSecret,
    { expiresIn: '30d' }
  );
}

export function setAuthCookie(res: Response, token: string): void {
  res.cookie(AUTH_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.nodeEnv === 'production' && config.publicBaseUrl.startsWith('https://'),
    maxAge: 30 * 24 * 60 * 60 * 1000, // 30-day persistent mobile session
    path: '/',
  });
}

export function loadUserById(id: number): AuthUser | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, name, email, role, site_id, has_pin
       FROM users WHERE id = ? AND is_active = 1`
    )
    .get(id) as
    | {
        id: number;
        name: string;
        email: string;
        role: UserRole;
        site_id: number | null;
        has_pin: number;
      }
    | undefined;
  if (!row) return null;
  return {
    ...row,
    has_pin: Boolean(row.has_pin),
  };
}

export function verifyStaffPin(pin: string): AuthUser | null {
  if (!/^\d{4,6}$/.test(pin)) return null;
  const db = getDb();
  const users = db
    .prepare(
      `SELECT id, name, email, role, site_id, pin_hash, has_pin
       FROM users WHERE is_active = 1 AND has_pin = 1 AND pin_hash IS NOT NULL`
    )
    .all() as {
    id: number;
    name: string;
    email: string;
    role: UserRole;
    site_id: number | null;
    pin_hash: string;
    has_pin: number;
  }[];

  for (const u of users) {
    if (bcrypt.compareSync(pin, u.pin_hash)) {
      return {
        id: u.id,
        name: u.name,
        email: u.email,
        role: u.role,
        site_id: u.site_id,
        has_pin: true,
      };
    }
  }
  return null;
}

export function attachOptionalUser(req: Request, _res: Response, next: NextFunction): void {
  const token =
    req.cookies?.[AUTH_COOKIE_NAME] ||
    (req.headers.authorization?.startsWith('Bearer ')
      ? req.headers.authorization.slice(7)
      : undefined);

  if (!token) {
    return next();
  }

  try {
    const payload = jwt.verify(token, config.jwtSecret) as unknown as { sub: number | string };
    const user = loadUserById(Number(payload.sub));
    if (user) {
      req.user = user;
    }
  } catch {
    // Ignore expired/invalid token on optional middleware
  }
  next();
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  attachOptionalUser(req, res, () => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required. Please sign in.' });
      return;
    }
    next();
  });
}

export function requireRole(...roles: UserRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    requireAuth(req, res, () => {
      if (!req.user || !roles.includes(req.user.role)) {
        res.status(403).json({ error: 'Insufficient permissions for this action.' });
        return;
      }
      next();
    });
  };
}
