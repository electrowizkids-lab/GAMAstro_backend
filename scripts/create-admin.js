// Chalao: npm run create-admin -- aapka@email.com "MazbootPassword" "Aapka Naam"
import { pool } from '../src/db.js';
import { hashPassword } from '../src/lib/password.js';

const [email, password, name = 'Admin'] = process.argv.slice(2);
if (!email || !password || password.length < 12) {
  console.error('Email aur kam se kam 12 akshar ka password do.');
  process.exit(1);
}
await pool.query(
  `INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')
   ON DUPLICATE KEY UPDATE password_hash = VALUES(password_hash), role = 'admin', is_blocked = 0`,
  [name, email.trim().toLowerCase(), await hashPassword(password)]
);
console.log(`Admin taiyaar: ${email}`);
await pool.end();
