import mysql from 'mysql2/promise';
import { config } from './config.js';

export const pool = mysql.createPool({
  host: config.db.host,
  port: config.db.port,
  user: config.db.user,
  password: config.db.password,
  database: config.db.database,
  ssl: config.db.ssl ? { rejectUnauthorized: true } : undefined,
  charset: 'utf8mb4',
  timezone: 'Z',
  waitForConnections: true,
  // Hostinger ki connection limits ke andar rehne ke liye chhota pool.
  connectionLimit: 8,
  enableKeepAlive: true,
});

/** Ek query chalao. Values hamesha "?" se do, string jodkar kabhi nahi. */
export async function q(sql, params = []) {
  const [rows] = await pool.query(sql, params);
  return rows;
}

/** Kai queries ek transaction mein: sab hongi ya koi nahi. */
export async function tx(fn) {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}
