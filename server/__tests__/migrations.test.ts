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

  it('از دیتابیس خالی مهاجرت‌ها را اعمال می‌کند و بار دوم کاری تکرار نمی‌کند', () => {
    const dbPath = createTempDbPath();
    createdDbPaths.push(dbPath);
    const db = openDatabase(dbPath);

    try {
      const firstRun = runMigrations(db);
      expect(firstRun.applied).toEqual(['001_initial.sql']);

      const meta = db
        .prepare("SELECT value FROM app_meta WHERE key = 'schema_version'")
        .get() as { value: string } | undefined;
      expect(meta?.value).toBe('1');

      const recorded = db
        .prepare('SELECT id FROM schema_migrations ORDER BY id')
        .all() as Array<{ id: string }>;
      expect(recorded).toEqual([{ id: '001_initial.sql' }]);

      const secondRun = runMigrations(db);
      expect(secondRun.applied).toEqual([]);

      const count = db
        .prepare('SELECT COUNT(*) AS count FROM schema_migrations')
        .get() as { count: number };
      expect(count.count).toBe(1);
    } finally {
      db.close();
    }
  });

  it('جدول‌های پایه را با محدودیت STRICT می‌سازد', () => {
    const dbPath = createTempDbPath();
    createdDbPaths.push(dbPath);
    const db = openDatabase(dbPath);

    try {
      runMigrations(db);
      const tables = db
        .prepare("SELECT name, sql FROM sqlite_master WHERE type = 'table' AND name IN ('app_meta', 'schema_migrations') ORDER BY name")
        .all() as Array<{ name: string; sql: string }>;
      expect(tables.map((table) => table.name)).toEqual(['app_meta', 'schema_migrations']);
      for (const table of tables) {
        expect(table.sql.toUpperCase()).toContain('STRICT');
      }
    } finally {
      db.close();
    }
  });
});
