import { config } from '../config.js';
import { q } from '../db.js';
import { HttpError } from '../lib/http.js';
import { userFromRequest } from '../lib/session.js';

/** Har request par: cookie se user pehchano (na ho to null). */
export async function loadUser(req, _res, next) {
  req.user = await userFromRequest(req);
  next();
}

export function requireUser(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'login_required'));
  next();
}

export function requireAdmin(req, _res, next) {
  if (!req.user) return next(new HttpError(401, 'login_required'));
  if (req.user.role !== 'admin') return next(new HttpError(403, 'forbidden'));
  next();
}

/**
 * CSRF se bachav: data badalne wali request sirf hamari website se aa sakti hai.
 * (Razorpay webhook is jaanch se pehle hi alag se handle hota hai.)
 */
export function originGuard(req, _res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (origin && !config.webOrigins.includes(origin.replace(/\/$/, ''))) {
    return next(new HttpError(403, 'bad_origin'));
  }
  next();
}

/** Admin ka har badlav yahan darj hota hai: kisne, kya, kab. */
export async function audit(req, action, entity, entityId, detail) {
  await q('INSERT INTO audit_log (actor_id, action, entity, entity_id, detail) VALUES (?, ?, ?, ?, ?)', [
    req.user?.id ?? null,
    action,
    entity,
    entityId == null ? null : String(entityId),
    detail ? JSON.stringify(detail) : null,
  ]);
}
