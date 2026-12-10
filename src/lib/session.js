import { createHash, randomBytes } from 'node:crypto';
import { config } from '../config.js';
import { q } from '../db.js';

export const COOKIE = 'gs_session';

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

function cookieOptions() {
  return {
    httpOnly: true, // JavaScript ise padh nahi sakta
    secure: config.isProd,
    sameSite: 'lax',
    path: '/',
    maxAge: config.sessionDays * 24 * 60 * 60 * 1000,
  };
}

/** Naya session: browser ko random token, database mein sirf uska hash. */
export async function createSession(req, res, userId) {
  const token = randomBytes(32).toString('base64url');
  await q(
    'INSERT INTO sessions (token_hash, user_id, user_agent, expires_at) VALUES (?, ?, ?, DATE_ADD(NOW(), INTERVAL ? DAY))',
    [sha256(token), userId, (req.get('user-agent') || '').slice(0, 255), config.sessionDays]
  );
  res.cookie(COOKIE, token, cookieOptions());
}

export async function destroySession(req, res) {
  const token = req.cookies?.[COOKIE];
  if (token) await q('DELETE FROM sessions WHERE token_hash = ?', [sha256(token)]);
  res.clearCookie(COOKIE, { ...cookieOptions(), maxAge: undefined });
}

export async function userFromRequest(req) {
  const token = req.cookies?.[COOKIE];
  if (!token) return null;
  const rows = await q(
    `SELECT u.id, u.name, u.email, u.phone, u.role
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.expires_at > NOW() AND u.is_blocked = 0`,
    [sha256(token)]
  );
  return rows[0] || null;
}
