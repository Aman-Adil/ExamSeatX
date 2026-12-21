import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../config/db.js';
import { runMigrations } from './migrate.js';
import { runSeed } from './seeds/seed.js';

const __filename = fileURLToPath(import.meta.url);

async function reset() {
  console.log('[reset] Dropping and recreating public schema...');
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await runMigrations();
  await runSeed();
  console.log('[reset] Complete.');
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  reset()
    .then(() => pool.end())
    .catch((err) => {
      console.error('[reset] Failed:', err);
      process.exit(1);
    });
}
