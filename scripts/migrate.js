// Chalao: npm run migrate
// sql/ folder ki har nayi .sql file ek baar chalti hai aur schema_migrations mein darj hoti hai.
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pool } from '../src/db.js';

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'sql');

await pool.query(
  'CREATE TABLE IF NOT EXISTS schema_migrations (name VARCHAR(190) PRIMARY KEY, applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP)'
);
const [done] = await pool.query('SELECT name FROM schema_migrations');
const applied = new Set(done.map((r) => r.name));

const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();
for (const file of files) {
  if (applied.has(file)) continue;
  const sql = await readFile(join(dir, file), 'utf8');
  const statements = sql
    .split(/;\s*(?:\r?\n|$)/)
    .map((s) => s.replace(/^\s*--.*$/gm, '').trim())
    .filter(Boolean);
  for (const statement of statements) await pool.query(statement);
  await pool.query('INSERT INTO schema_migrations (name) VALUES (?)', [file]);
  console.log(`Laagu hua: ${file}`);
}
console.log('Database taiyaar hai.');
await pool.end();
