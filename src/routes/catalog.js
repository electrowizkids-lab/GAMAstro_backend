import { Router } from 'express';
import { config } from '../config.js';
import { q } from '../db.js';
import { HttpError } from '../lib/http.js';
import { toProduct } from '../lib/mappers.js';

const router = Router();

const PRODUCT_SELECT = `SELECT p.*, c.slug AS category_slug
  FROM products p LEFT JOIN categories c ON c.id = p.category_id`;

router.get('/store-config', (_req, res) => {
  res.json({
    shippingFlatPaise: config.shippingFlatPaise,
    freeShippingAbovePaise: config.freeShippingAbovePaise,
    paymentsMode: config.paymentsMode,
  });
});

router.get('/categories', async (_req, res) => {
  const rows = await q('SELECT id, slug, name_hi, name_en FROM categories ORDER BY sort_order, id');
  res.json({ categories: rows.map((r) => ({ id: r.id, slug: r.slug, nameHi: r.name_hi, nameEn: r.name_en })) });
});

router.get('/products', async (req, res) => {
  const category = typeof req.query.category === 'string' ? req.query.category : '';
  const rows = category
    ? await q(`${PRODUCT_SELECT} WHERE p.is_active = 1 AND c.slug = ? ORDER BY p.created_at DESC, p.id DESC`, [category])
    : await q(`${PRODUCT_SELECT} WHERE p.is_active = 1 ORDER BY p.created_at DESC, p.id DESC`);
  res.json({ products: rows.map(toProduct) });
});

router.get('/products/:slug', async (req, res) => {
  const [row] = await q(`${PRODUCT_SELECT} WHERE p.slug = ? AND p.is_active = 1`, [req.params.slug]);
  if (!row) throw new HttpError(404, 'not_found');
  const reviews = await q(
    `SELECT r.rating, r.comment, r.created_at, u.name
       FROM reviews r JOIN users u ON u.id = r.user_id
      WHERE r.product_id = ? AND r.is_hidden = 0
      ORDER BY r.created_at DESC LIMIT 20`,
    [row.id]
  );
  res.json({
    product: toProduct(row),
    reviews: reviews.map((r) => ({
      rating: r.rating,
      comment: r.comment || '',
      createdAt: r.created_at,
      // Privacy: sirf pehla naam dikhta hai.
      name: String(r.name).trim().split(/\s+/)[0],
    })),
  });
});

export default router;
