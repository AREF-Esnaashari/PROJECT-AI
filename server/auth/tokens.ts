import { createHash, randomBytes } from 'node:crypto';

/** توکن نشست: ۳۲ بایت تصادفی امن، به شکل base64url (۴۳ کاراکتر). */
export function createSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

/** فقط همین هش هگز SHA-256 در دیتابیس ذخیره می‌شود؛ توکن خام هرگز ذخیره نمی‌شود. */
export function hashSessionToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}
