import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import { buildApp } from '../app.js';
import type { RateLimitOptions } from '../auth/rate-limit.js';
import { openDatabase } from '../db/database.js';
import { runMigrations } from '../db/migrations.js';

export const TEST_ORIGIN = 'http://localhost:5173';
export const TEST_PASSWORD = 'correct-horse-battery';

export type AccountContextOptions = {
  secureCookies?: boolean;
  now?: () => Date;
  rateLimit?: Partial<RateLimitOptions>;
  allowedOrigins?: string[];
};

export type AccountContext = {
  db: DatabaseSync;
  app: FastifyInstance;
  inject: (options: InjectOptions) => Promise<LightMyRequestResponse>;
  close: () => Promise<void>;
};

export function createAccountContext(options: AccountContextOptions = {}): AccountContext {
  const db = openDatabase(':memory:');
  runMigrations(db);
  const app = buildApp({
    db,
    allowedOrigins: options.allowedOrigins ?? [TEST_ORIGIN, 'http://127.0.0.1:5173'],
    secureCookies: options.secureCookies,
    now: options.now,
    rateLimit: options.rateLimit,
  });

  // مثل مرورگر محلی، Origin پیش‌فرض معتبر می‌فرستیم؛ تست‌های CSRF از app.inject مستقیم استفاده می‌کنند.
  const inject = (injectOptions: InjectOptions): Promise<LightMyRequestResponse> =>
    app.inject({
      ...injectOptions,
      headers: { origin: TEST_ORIGIN, ...(injectOptions.headers ?? {}) },
    });

  return {
    db,
    app,
    inject,
    close: async () => {
      await app.close();
      try {
        db.close();
      } catch {
        // ممکن است تست اتصال را عمداً بسته باشد.
      }
    },
  };
}

export async function registerUser(
  context: AccountContext,
  overrides: Partial<{ email: string; password: string; businessName: string }> = {},
  headers: Record<string, string> = {},
): Promise<LightMyRequestResponse> {
  return context.inject({
    method: 'POST',
    url: '/api/auth/register',
    headers,
    payload: {
      email: 'seller@example.com',
      password: TEST_PASSWORD,
      businessName: 'استودیو برگ',
      ...overrides,
    },
  });
}

/** مقدار کوکی نشست را از Set-Cookie پاسخ برمی‌دارد. */
export function getSetCookie(response: LightMyRequestResponse): string {
  const header = response.headers['set-cookie'];
  if (Array.isArray(header)) {
    return header[0] ?? '';
  }
  return typeof header === 'string' ? header : '';
}

/** جفت name=value برای فرستادن در سرآیند Cookie درخواست بعدی. */
export function getSessionCookie(response: LightMyRequestResponse): string {
  const setCookie = getSetCookie(response);
  const pair = setCookie.split(';')[0] ?? '';
  if (!pair.startsWith('berg_session=')) {
    throw new Error(`کوکی نشست در پاسخ نبود: ${setCookie}`);
  }
  return pair;
}

export function getSessionToken(response: LightMyRequestResponse): string {
  return getSessionCookie(response).slice('berg_session='.length);
}
