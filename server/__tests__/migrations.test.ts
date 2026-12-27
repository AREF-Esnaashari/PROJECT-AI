import { afterEach, describe, expect, it } from 'vitest';
import { openDatabase } from '../db/database.js';
import { runMigrations } from '../db/migrations.js';
import { createTempDbPath, removeDbFiles } from './helpers.js';

describe('runMigrations', () => {
  const createdDbPaths: string[] = [];

  afterEach(() => {
    for (const dbPath of createdDbPaths.splice(0)) {
      removeDbFiles(dbPath);
    }
  });

  it('از دیتابیس خالی مهاجرت‌ها را به ترتیب اعمال می‌کند و بار دوم کاری تکرار نمی‌کند', () => {
    const dbPath = createTempDbPath();
    createdDbPaths.push(dbPath);
    const db = openDatabase(dbPath);

    try {
      const firstRun = runMigrations(db);
      expect(firstRun.applied).toEqual(['001_initial.sql', '002_auth_profile.sql']);

      const meta = db
        .prepare("SELECT value FROM app_meta WHERE key = 'schema_version'")
        .get() as { value: string } | undefined;
      expect(meta?.value).toBe('2');

      const recorded = db
        .prepare('SELECT id FROM schema_migrations ORDER BY id')
        .all() as Array<{ id: string }>;
      expect(recorded).toEqual([{ id: '001_initial.sql' }, { id: '002_auth_profile.sql' }]);

      const secondRun = runMigrations(db);
      expect(secondRun.applied).toEqual([]);

      const count = db
        .prepare('SELECT COUNT(*) AS count FROM schema_migrations')
        .get() as { count: number };
      expect(count.count).toBe(2);
    } finally {
      db.close();
    }
  });

  it('جدول‌های پایه و حساب کاربری را با محدودیت STRICT و قیدهای لازم می‌سازد', () => {
    const dbPath = createTempDbPath();
    createdDbPaths.push(dbPath);
    const db = openDatabase(dbPath);

    try {
      runMigrations(db);
      const tables = db
        .prepare(
          `SELECT name, sql FROM sqlite_master
           WHERE type = 'table'
             AND name IN ('app_meta', 'schema_migrations', 'users', 'sessions', 'seller_profiles')
           ORDER BY name`,
        )
        .all() as Array<{ name: string; sql: string }>;
      expect(tables.map((table) => table.name)).toEqual([
        'app_meta',
        'schema_migrations',
        'seller_profiles',
        'sessions',
        'users',
      ]);
      for (const table of tables) {
        expect(table.sql.toUpperCase()).toContain('STRICT');
      }

      const indexes = db
        .prepare(
          "SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'sessions' AND name LIKE 'idx_%' ORDER BY name",
        )
        .all() as Array<{ name: string }>;
      expect(indexes.map((index) => index.name)).toEqual([
        'idx_sessions_expires_at',
        'idx_sessions_user_id',
      ]);

      const usersSql = tables.find((table) => table.name === 'users')?.sql ?? '';
      expect(usersSql).toMatch(/email\s+TEXT NOT NULL UNIQUE COLLATE NOCASE/i);
      expect(usersSql).toMatch(/password_hash\s+TEXT NOT NULL/i);

      // ایمیل یکتا بدون حساسیت به بزرگی و کوچکی حروف
      const now = new Date().toISOString();
      db.prepare('INSERT INTO users (email, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?)').run(
        'one@example.com',
        'hash',
        now,
        now,
      );
      expect(() =>
        db
          .prepare('INSERT INTO users (email, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?)')
          .run('one@example.com', 'hash', now, now),
      ).toThrow(/UNIQUE/);

      // حذف کاربر، نشست و نمایه‌اش را cascade پاک می‌کند.
      const userId = Number(
        (db.prepare('SELECT id FROM users WHERE email = ?').get('one@example.com') as { id: number }).id,
      );
      db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)').run(
        'a'.repeat(64),
        userId,
        now,
        now,
      );
      db.prepare('INSERT INTO seller_profiles (user_id, business_name, updated_at) VALUES (?, ?, ?)').run(
        userId,
        'فروشنده',
        now,
      );
      db.prepare('DELETE FROM users WHERE id = ?').run(userId);
      expect((db.prepare('SELECT COUNT(*) AS count FROM sessions').get() as { count: number }).count).toBe(0);
      expect(
        (db.prepare('SELECT COUNT(*) AS count FROM seller_profiles').get() as { count: number }).count,
      ).toBe(0);
    } finally {
      db.close();
    }
  });
});
