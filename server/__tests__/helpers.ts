import { mkdirSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { join, resolve } from 'node:path';

/** مسیر یک دیتابیس موقت داخل .tmp پروژه می‌سازد تا تست‌ها به بیرون از پروژه دست نزنند. */
export function createTempDbPath(): string {
  const directory = resolve(process.cwd(), '.tmp', 'test-db');
  mkdirSync(directory, { recursive: true });
  return join(directory, `${randomUUID()}.sqlite`);
}

export function removeDbFiles(dbPath: string): void {
  for (const suffix of ['', '-wal', '-shm']) {
    rmSync(`${dbPath}${suffix}`, { force: true });
  }
}
