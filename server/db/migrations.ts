import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { DatabaseSync } from 'node:sqlite';

export type MigrationResult = {
  applied: string[];
};

const MIGRATION_FILE_PATTERN = /^\d{3}_[a-z0-9_-]+\.sql$/i;

export function defaultMigrationsDir(): string {
  return resolve(process.cwd(), 'server/migrations');
}

/**
 * مهاجرت‌های SQL را به ترتیب نام فایل اجرا می‌کند.
 * هر فایل در یک تراکنش مستقل اجرا و در schema_migrations ثبت می‌شود؛
 * فایل‌های ثبت‌شده دوباره اجرا نمی‌شوند.
 */
export function runMigrations(
  db: DatabaseSync,
  migrationsDir: string = defaultMigrationsDir(),
): MigrationResult {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id TEXT PRIMARY KEY,
      applied_at TEXT NOT NULL
    ) STRICT;
  `);

  const migrationFiles = readdirSync(migrationsDir)
    .filter((fileName) => MIGRATION_FILE_PATTERN.test(fileName))
    .sort((a, b) => a.localeCompare(b, 'en'));

  const applied: string[] = [];
  const checkStatement = db.prepare('SELECT 1 AS found FROM schema_migrations WHERE id = ?');
  const recordStatement = db.prepare('INSERT INTO schema_migrations (id, applied_at) VALUES (?, ?)');

  for (const fileName of migrationFiles) {
    const alreadyApplied = checkStatement.get(fileName) !== undefined;
    if (alreadyApplied) {
      continue;
    }

    const sql = readFileSync(join(migrationsDir, fileName), 'utf8');

    db.exec('BEGIN IMMEDIATE');
    try {
      // ممکن است پروسهٔ دیگری در همین فاصله مهاجرت را اعمال کرده باشد.
      if (checkStatement.get(fileName) === undefined) {
        db.exec(sql);
        recordStatement.run(fileName, new Date().toISOString());
        applied.push(fileName);
      }
      db.exec('COMMIT');
    } catch (error) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // اگر تراکنش خودش بسته شده باشد، rollback خطا می‌دهد؛ خطای اصلی مهم‌تر است.
      }
      throw new Error(`اجرای مهاجرت «${fileName}» ناموفق بود.`, { cause: error });
    }
  }

  return { applied };
}
