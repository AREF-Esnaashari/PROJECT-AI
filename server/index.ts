import { resolve } from 'node:path';
import { buildApp } from './app.js';
import { loadConfig, loadEnvFile } from './config.js';
import { openDatabase } from './db/database.js';
import { runMigrations } from './db/migrations.js';

async function main(): Promise<void> {
  loadEnvFile();
  const config = loadConfig();
  const db = openDatabase(config.databasePath);

  try {
    const migrations = runMigrations(db);
    const webRoot = resolve(process.cwd(), 'dist/web');
    const app = buildApp({
      db,
      logger: true,
      webRoot,
      allowedOrigins: config.allowedOrigins,
      secureCookies: config.nodeEnv === 'production',
    });

    app.log.info(
      { appliedMigrations: migrations.applied, databasePath: config.databasePath },
      'database ready',
    );

    await app.listen({ host: config.host, port: config.port });

    const shutdown = async (signal: NodeJS.Signals): Promise<void> => {
      app.log.info({ signal }, 'shutting down');
      await app.close();
      db.close();
      process.exit(0);
    };

    process.once('SIGINT', () => void shutdown('SIGINT'));
    process.once('SIGTERM', () => void shutdown('SIGTERM'));
  } catch (error) {
    db.close();
    throw error;
  }
}

main().catch((error: unknown) => {
  console.error('راه‌اندازی برگ ناموفق بود:', error);
  process.exitCode = 1;
});
