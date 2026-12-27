import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

export type NodeEnv = 'development' | 'production';

export type AppConfig = {
  host: string;
  port: number;
  databasePath: string;
  nodeEnv: NodeEnv;
  allowedOrigins: string[];
};

export const DEFAULT_ALLOWED_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173'];

/** فایل .env محلی را در صورت وجود بارگذاری می‌کند؛ در نبودش خطا نمی‌دهد. */
export function loadEnvFile(envPath = resolve(process.cwd(), '.env')): void {
  if (existsSync(envPath)) {
    process.loadEnvFile(envPath);
  }
}

function parsePort(rawValue: string | undefined): number {
  const value = rawValue?.trim() || '3000';
  if (!/^\d+$/.test(value)) {
    throw new Error('PORT باید عدد صحیح بین 1 تا 65535 باشد.');
  }
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT باید عدد صحیح بین 1 تا 65535 باشد.');
  }
  return port;
}

function parseOrigins(rawValue: string | undefined): string[] {
  const candidates = (rawValue?.trim() ? rawValue.split(',') : DEFAULT_ALLOWED_ORIGINS)
    .map((value) => value.trim())
    .filter(Boolean);
  const origins = new Set<string>();

  for (const candidate of candidates) {
    try {
      const url = new URL(candidate);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') {
        throw new Error('unsupported protocol');
      }
      origins.add(url.origin);
    } catch {
      throw new Error(`APP_ORIGIN نامعتبر است: ${candidate}`);
    }
  }

  return [...origins];
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const rawDatabasePath = env.DATABASE_PATH?.trim() || './data/berg.sqlite';
  const nodeEnv: NodeEnv = env.NODE_ENV?.trim().toLowerCase() === 'production' ? 'production' : 'development';
  const host = env.HOST?.trim() || '127.0.0.1';
  const port = parsePort(env.PORT);

  return {
    host,
    port,
    databasePath: rawDatabasePath === ':memory:' ? rawDatabasePath : resolve(process.cwd(), rawDatabasePath),
    nodeEnv,
    allowedOrigins: parseOrigins(env.APP_ORIGIN),
  };
}
