import { Router } from 'express';
import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';
import { config } from '../config.js';
import { q } from '../db.js';
import { HttpError, limiter, parse } from '../lib/http.js';
import { hashPassword, verifyPassword } from '../lib/password.js';
import { createSession, destroySession } from '../lib/session.js';

const router = Router();
const google = new OAuth2Client();

const email = z.string().trim().toLowerCase().email().max(190);
const registerSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email,
  password: z.string().min(8).max(200),
});
const loginSchema = z.object({ email, password: z.string().min(1).max(200) });
const googleSchema = z.object({ credential: z.string().min(20).max(5000) });

// Ek email par 15 minute mein 10 se zyada koshish nahi.
const authLimiter = limiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  key: (req) => (typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : null),
});

const publicUser = (u) => ({ id: u.id, name: u.name, email: u.email, role: u.role });

router.post('/register', authLimiter, async (req, res) => {
  const input = parse(registerSchema, req.body);
  const existing = await q('SELECT id FROM users WHERE email = ?', [input.email]);
  if (existing.length) throw new HttpError(409, 'email_taken');
  const result = await q('INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)', [
    input.name,
    input.email,
    await hashPassword(input.password),
  ]);
  await createSession(req, res, result.insertId);
  res.status(201).json({ user: { id: result.insertId, name: input.name, email: input.email, role: 'customer' } });
});

router.post('/login', authLimiter, async (req, res) => {
  const input = parse(loginSchema, req.body);
  const [user] = await q('SELECT * FROM users WHERE email = ?', [input.email]);
  const ok = user && (await verifyPassword(input.password, user.password_hash));
  if (!ok) throw new HttpError(401, 'invalid_credentials');
  if (user.is_blocked) throw new HttpError(403, 'account_blocked');
  await createSession(req, res, user.id);
  res.json({ user: publicUser(user) });
});

router.post('/google', async (req, res) => {
  if (!config.googleClientId) throw new HttpError(503, 'google_not_configured');
  const { credential } = parse(googleSchema, req.body);

  let payload;
  try {
    const ticket = await google.verifyIdToken({ idToken: credential, audience: config.googleClientId });
    payload = ticket.getPayload();
  } catch {
    throw new HttpError(401, 'invalid_credentials');
  }
  if (!payload?.email || !payload.email_verified) throw new HttpError(401, 'invalid_credentials');

  const mail = payload.email.toLowerCase();
  let [user] = await q('SELECT * FROM users WHERE google_sub = ? OR email = ? ORDER BY google_sub = ? DESC LIMIT 1', [
    payload.sub,
    mail,
    payload.sub,
  ]);
  if (!user) {
    const result = await q('INSERT INTO users (name, email, google_sub) VALUES (?, ?, ?)', [
      (payload.name || mail.split('@')[0]).slice(0, 120),
      mail,
      payload.sub,
    ]);
    user = { id: result.insertId, name: payload.name || mail, email: mail, role: 'customer', is_blocked: 0 };
  } else if (!user.google_sub) {
    await q('UPDATE users SET google_sub = ? WHERE id = ?', [payload.sub, user.id]);
  }
  if (user.is_blocked) throw new HttpError(403, 'account_blocked');
  await createSession(req, res, user.id);
  res.json({ user: publicUser(user) });
});

router.post('/logout', async (req, res) => {
  await destroySession(req, res);
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  res.json({ user: req.user ? publicUser(req.user) : null });
});

export default router;
