/** API ki har galti isi shape mein jaati hai: { error: { code } } */
export class HttpError extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
  }
}

/** zod schema se input jaancho; galat ho to 400. */
export function parse(schema, data) {
  const result = schema.safeParse(data);
  if (!result.success) throw new HttpError(400, 'invalid_input');
  return result.data;
}

/** Chhota in-memory rate limiter (ek Render instance ke liye kaafi). */
export function limiter({ windowMs, max, key }) {
  const hits = new Map();
  setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
  }, windowMs).unref();

  return (req, _res, next) => {
    const k = key(req);
    if (!k) return next();
    const now = Date.now();
    let entry = hits.get(k);
    if (!entry || entry.reset < now) {
      entry = { count: 0, reset: now + windowMs };
      hits.set(k, entry);
    }
    entry.count += 1;
    if (entry.count > max) return next(new HttpError(429, 'too_many_attempts'));
    next();
  };
}
