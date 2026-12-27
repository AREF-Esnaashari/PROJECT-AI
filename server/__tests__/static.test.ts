import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { buildApp } from '../app.js';
import { openDatabase } from '../db/database.js';

describe('سرو فایل‌های buildشدهٔ فرانت', () => {
  const tempRoots: string[] = [];

  afterEach(() => {
    for (const root of tempRoots.splice(0)) {
      rmSync(root, { recursive: true, force: true });
    }
  });

  function createWebRoot(): string {
    const baseDir = resolve(process.cwd(), '.tmp');
    mkdirSync(baseDir, { recursive: true });
    const webRoot = mkdtempSync(join(baseDir, 'test-static-'));
    tempRoots.push(webRoot);
    writeFileSync(join(webRoot, 'index.html'), '<!doctype html><html lang="fa" dir="rtl"><body>berg-app</body></html>');
    mkdirSync(join(webRoot, 'assets'));
    writeFileSync(join(webRoot, 'assets', 'app.js'), 'console.log("berg");');
    return webRoot;
  }

  it('برای مسیر SPA با Accept متنی index.html برمی‌گرداند', async () => {
    const db = openDatabase(':memory:');
    const app = buildApp({ db, webRoot: createWebRoot() });

    try {
      const response = await app.inject({
        method: 'GET',
        url: '/invoices/123',
        headers: { accept: 'text/html,application/xhtml+xml' },
      });

      expect(response.statusCode).toBe(200);
      expect(response.headers['content-type']).toContain('text/html');
      expect(response.body).toContain('berg-app');
    } finally {
      await app.close();
      db.close();
    }
  });

  it('فایل استاتیک موجود را می‌دهد و فایل ناموجود را 404 می‌کند، نه index.html', async () => {
    const db = openDatabase(':memory:');
    const app = buildApp({ db, webRoot: createWebRoot() });

    try {
      const existing = await app.inject({ method: 'GET', url: '/assets/app.js' });
      expect(existing.statusCode).toBe(200);
      expect(existing.body).toContain('console.log');

      const missing = await app.inject({ method: 'GET', url: '/assets/missing.js' });
      expect(missing.statusCode).toBe(404);
      expect(missing.json()).toEqual({
        error: { code: 'NOT_FOUND', message: 'مسیر مورد نظر پیدا نشد.' },
      });
    } finally {
      await app.close();
      db.close();
    }
  });

  it('بیلد Vite هیچ assetی را درون CSS به data: تبدیل نمی‌کند تا CSP با font-src \'self\' سخت‌گیرانه بماند', async () => {
    const { default: viteConfig } = await import('../../vite.config');
    const config = typeof viteConfig === 'function' ? await viteConfig({ command: 'build', mode: 'production' }) : viteConfig;

    expect(config.build?.assetsInlineLimit).toBe(0);
    expect(config.build?.outDir).toBe('../dist/web');
  });
});
