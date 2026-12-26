import { loadConfig, loadEnvFile } from './config.js';
import { openDatabase } from './db/database.js';
import { runMigrations } from './db/migrations.js';

loadEnvFile();

const config = loadConfig();
const db = openDatabase(config.databasePath);

try {
  const result = runMigrations(db);
  console.log(`دیتابیس: ${config.databasePath}`);
  if (result.applied.length === 0) {
    console.log('همهٔ مهاجرت‌ها از قبل اعمال شده‌اند.');
  } else {
    console.log(`مهاجرت‌های اعمال‌شده: ${result.applied.join('، ')}`);
  }
} finally {
  db.close();
}
