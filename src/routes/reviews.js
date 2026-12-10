import { Router } from 'express';
import { z } from 'zod';
import { q, tx } from '../db.js';
import { HttpError, parse } from '../lib/http.js';
import { requireUser } from '../middleware/auth.js';

const router = Router();

const reviewSchema = z.object({
  orderId: z.number().int().positive(),
  productId: z.number().int().positive(),
  rating: z.number().int().min(1).max(5),
  comment: z.string().trim().max(1000).optional().default(''),
});

/** Rating sirf wahi de sakta hai jiska order pahunch chuka hai. */
router.post('/', requireUser, async (req, res) => {
  const input = parse(reviewSchema, req.body);
  const [item] = await q(
    `SELECT o.status FROM orders o JOIN order_items i ON i.order_id = o.id
      WHERE o.id = ? AND o.user_id = ? AND i.product_id = ?`,
    [input.orderId, req.user.id, input.productId]
  );
  if (!item) throw new HttpError(404, 'not_found');
  if (item.status !== 'delivered') throw new HttpError(409, 'not_delivered_yet');

  try {
    await tx(async (conn) => {
      await conn.query('INSERT INTO reviews (product_id, user_id, order_id, rating, comment) VALUES (?, ?, ?, ?, ?)', [
        input.productId,
        req.user.id,
        input.orderId,
        input.rating,
        input.comment || null,
      ]);
      await conn.query('UPDATE products SET rating_sum = rating_sum + ?, rating_count = rating_count + 1 WHERE id = ?', [
        input.rating,
        input.productId,
      ]);
    });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'already_reviewed');
    throw err;
  }
  res.status(201).json({ ok: true });
});

export default router;
