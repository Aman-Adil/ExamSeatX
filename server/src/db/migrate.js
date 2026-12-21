import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../config/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const migrationsDir = path.join(__dirname, 'migrations');

async function ensureDatabaseExistsIfMissing() {
  // No-op if connection succeeds; surfaces clear hint otherwise
  const client = await pool.connect();
  client.release();
}

export async function runMigrations() {
  await ensureDatabaseExistsIfMissing();

  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename   VARCHAR(255) PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const { rows: appliedRows } = await pool.query('SELECT filename FROM schema_migrations');
  const applied = new Set(appliedRows.map((r) => r.filename));

  let count = 0;
  for (const filename of files) {
    if (applied.has(filename)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, filename), 'utf8');
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [filename]);
      await client.query('COMMIT');
      console.log(`[migrate] Applied ${filename}`);
      count += 1;
    } catch (err) {
      await client.query('ROLLBACK');
      console.error(`[migrate] Failed on ${filename}:`, err.message);
      throw err;
    } finally {
      client.release();
    }
  }

  console.log(count === 0 ? '[migrate] Database is already up to date.' : `[migrate] Done (${count} migration(s) applied).`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  runMigrations()
    .then(() => pool.end())
    .catch((err) => {
      console.error('[migrate] Error:', err.message);
      process.exit(1);
    });
}
