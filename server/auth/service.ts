import type { DatabaseSync } from 'node:sqlite';
import { readSessionToken } from './cookies.js';
import { createSessionToken, hashSessionToken } from './tokens.js';
import { SESSION_MAX_AGE_SECONDS, type SellerProfile } from '../../shared/account.js';

export type SessionAuth = {
  userId: number;
  email: string;
  tokenHash: string;
};

type ProfileRow = {
  business_name: string;
  phone: string | null;
  business_email: string | null;
  address: string | null;
};

type SessionRow = {
  user_id: number;
  expires_at: string;
  email: string;
};

/** نمایهٔ تجاری فروشنده را برمی‌گرداند؛ هیچ شناسه یا ایمیل حسابی در خروجی نیست. */
export function findProfile(db: DatabaseSync, userId: number): SellerProfile | null {
  const row = db
    .prepare('SELECT business_name, phone, business_email, address FROM seller_profiles WHERE user_id = ?')
    .get(userId) as ProfileRow | undefined;

  if (!row) {
    return null;
  }

  return {
    businessName: row.business_name,
    phone: row.phone,
    businessEmail: row.business_email,
    address: row.address,
  };
}

/**
 * نشست فعلی را از روی کوکی پیدا می‌کند.
 * نشست منقضی نامعتبر است و همان لحظه از دیتابیس پاک می‌شود.
 */
export function authenticateRequest(
  db: DatabaseSync,
  cookieHeader: string | undefined,
  nowIso: string,
): SessionAuth | null {
  const token = readSessionToken(cookieHeader);
  if (!token) {
    return null;
  }

  const tokenHash = hashSessionToken(token);
  const row = db
    .prepare(
      `SELECT s.user_id AS user_id, s.expires_at AS expires_at, u.email AS email
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`,
    )
    .get(tokenHash) as SessionRow | undefined;

  if (!row) {
    return null;
  }

  if (row.expires_at <= nowIso) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }

  return { userId: row.user_id, email: row.email, tokenHash };
}

/**
 * نشست تازه می‌سازد و فقط هش توکن را ذخیره می‌کند.
 * اگر مرورگر نشست قبلی داشته باشد همان حذف می‌شود و نشست‌های منقضی پاک می‌شوند.
 * این تابع همگام است تا بتواند داخل تراکنش ثبت‌نام اجرا شود.
 */
export function createSessionRecord(
  db: DatabaseSync,
  userId: number,
  now: Date,
  previousCookieHeader: string | undefined,
): string {
  const nowIso = now.toISOString();
  const previousToken = readSessionToken(previousCookieHeader);
  if (previousToken) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashSessionToken(previousToken));
  }
  db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(nowIso);

  const token = createSessionToken();
  const expiresAt = new Date(now.getTime() + SESSION_MAX_AGE_SECONDS * 1000).toISOString();
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)',
  ).run(hashSessionToken(token), userId, nowIso, expiresAt);

  return token;
}

export function deleteSessionByToken(db: DatabaseSync, token: string): void {
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hashSessionToken(token));
}

/** خطای قید یکتایی SQLite (مثلاً ایمیل تکراری در مسابقهٔ هم‌زمان). */
export function isUniqueConstraintError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }
  const errcode = (error as { errcode?: unknown }).errcode;
  return errcode === 2067 || errcode === 1555 || /UNIQUE constraint failed/i.test(error.message);
}
