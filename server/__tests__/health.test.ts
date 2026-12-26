import type { FastifyInstance } from 'fastify';
import type { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { openDatabase } from '../db/database.js';
import { runMigrations } from '../db/migrations.js';

type TestContext = {
  db: DatabaseSync;
  app: FastifyInstance;
};

async function createTestContext(options: { migrate?: boolean } = {}): Promise<TestContext> {
  const { migrate = true } = options;
  const db = openDatabase(':memory:');
  if (migrate) {
    runMigrations(db);
  }
  const app = buildApp({ db });
  return { db, app };
}

describe('GET /api/health', () => {
  const contexts: TestContext[] = [];

  afterEach(async () => {
    for (const context of contexts.splice(0)) {
      await context.app.close();
      try {
        context.db.close();
      } catch {
        // ممکن است تست راه‌اندازی، اتصال را عمداً بسته باشد.
      }
    }
  });

  it('در حالت سالم 200 می‌دهد و مقدار واقعی schema_version را از دیتابیس می‌خواند', async () => {
    const context = await createTestContext();
    contexts.push(context);

    const response = await context.app.inject({ method: 'GET', url: '/api/health' });

    expect(response.statusCode).toBe(200);
    expect(response.headers['content-type']).toContain('application/json');
    expect(response.json()).toEqual({
      status: 'ok',
      database: 'ok',
      schemaVersion: '1',
    });
  });

  it('اگر جدول پایه مهاجرت نکرده باشد 503 می‌دهد و جزئیات داخلی لو نمی‌رود', async () => {
    const context = await createTestContext({ migrate: false });
    contexts.push(context);

    const response = await context.app.inject({ method: 'GET', url: '/api/health' });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({
      status: 'unavailable',
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'سرویس موقتاً در دسترس نیست.',
      },
    });
    expect(response.body).not.toContain('app_meta');
    expect(response.body).not.toContain('SQLITE');
    expect(response.body).not.toContain('no such table');
  });

  it('اگر اتصال دیتابیس بسته باشد 503 می‌دهد', async () => {
    const context = await createTestContext();
    contexts.push(context);
    context.db.close();

    const response = await context.app.inject({ method: 'GET', url: '/api/health' });

    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({
      status: 'unavailable',
      error: {
        code: 'SERVICE_UNAVAILABLE',
        message: 'سرویس موقتاً در دسترس نیست.',
      },
    });
    expect(response.body).not.toContain('database is not open');
  });

  it('برای مسیر API ناشناخته پاسخ 404 با شکل خطای یکسان می‌دهد', async () => {
    const context = await createTestContext();
    contexts.push(context);

    const response = await context.app.inject({ method: 'GET', url: '/api/does-not-exist' });

    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({
      error: {
        code: 'NOT_FOUND',
        message: 'مسیر مورد نظر پیدا نشد.',
      },
    });
  });
});
