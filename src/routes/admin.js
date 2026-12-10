import { Router } from 'express';
import { z } from 'zod';
import { q } from '../db.js';
import { HttpError, parse } from '../lib/http.js';
import { toItem, toOrder, toProduct } from '../lib/mappers.js';
import { audit, requireAdmin } from '../middleware/auth.js';

const router = Router();
router.use(requireAdmin);

const id = (req) => Number(req.params.id) || 0;
const PAID_STATUSES = ['paid', 'packed', 'shipped', 'delivered'];

/** Sirf wahi columns badalte hain jo is map mein hain. */
function buildUpdate(input, columns) {
  const sets = [];
  const values = [];
  for (const [key, column] of Object.entries(columns)) {
    if (input[key] !== undefined) {
      sets.push(`${column} = ?`);
      values.push(input[key] === '' ? null : input[key]);
    }
  }
  return { sets, values };
}

router.get('/summary', async (_req, res) => {
  const [revenue] = await q('SELECT COALESCE(SUM(total_paise), 0) AS paise, COUNT(*) AS orders FROM orders WHERE status IN (?)', [
    PAID_STATUSES,
  ]);
  const [toShip] = await q("SELECT COUNT(*) AS n FROM orders WHERE status IN ('paid', 'packed')");
  const [customers] = await q("SELECT COUNT(*) AS n FROM users WHERE role = 'customer'");
  const [lowStock] = await q('SELECT COUNT(*) AS n FROM products WHERE is_active = 1 AND stock < 5');
  res.json({
    revenuePaise: Number(revenue.paise),
    paidOrders: revenue.orders,
    toShip: toShip.n,
    customers: customers.n,
    lowStock: lowStock.n,
  });
});

// ---------- Orders ----------

router.get('/orders', async (req, res) => {
  const status = typeof req.query.status === 'string' && req.query.status ? req.query.status : null;
  const base = `SELECT o.*, u.name AS customer_name, u.email AS customer_email
                  FROM orders o JOIN users u ON u.id = o.user_id`;
  const rows = status
    ? await q(`${base} WHERE o.status = ? ORDER BY o.id DESC LIMIT 200`, [status])
    : await q(`${base} WHERE o.status <> 'pending_payment' ORDER BY o.id DESC LIMIT 200`);
  res.json({ orders: rows.map(toOrder) });
});

router.get('/orders/:id', async (req, res) => {
  const [row] = await q(
    `SELECT o.*, u.name AS customer_name, u.email AS customer_email
       FROM orders o JOIN users u ON u.id = o.user_id WHERE o.id = ?`,
    [id(req)]
  );
  if (!row) throw new HttpError(404, 'not_found');
  const items = await q('SELECT * FROM order_items WHERE order_id = ?', [row.id]);
  res.json({ order: toOrder(row), items: items.map(toItem) });
});

const orderPatch = z.object({
  status: z.enum(['packed', 'shipped', 'delivered', 'cancelled']).optional(),
  courier: z.string().trim().max(80).optional(),
  awb: z.string().trim().max(80).optional(),
  trackingUrl: z.union([z.literal(''), z.string().trim().url().max(500)]).optional(),
});

router.patch('/orders/:id', async (req, res) => {
  const input = parse(orderPatch, req.body);
  const [order] = await q('SELECT id, status FROM orders WHERE id = ?', [id(req)]);
  if (!order) throw new HttpError(404, 'not_found');
  if (input.status && order.status === 'pending_payment') throw new HttpError(409, 'order_not_paid');

  const { sets, values } = buildUpdate(input, {
    status: 'status',
    courier: 'courier',
    awb: 'awb',
    trackingUrl: 'tracking_url',
  });
  if (input.status === 'shipped') sets.push('shipped_at = COALESCE(shipped_at, NOW())');
  if (input.status === 'delivered') sets.push('delivered_at = COALESCE(delivered_at, NOW())');
  if (!sets.length) throw new HttpError(400, 'invalid_input');

  await q(`UPDATE orders SET ${sets.join(', ')} WHERE id = ?`, [...values, order.id]);
  await audit(req, 'order.update', 'order', order.id, input);
  res.json({ ok: true });
});

// ---------- Products ----------

const productFields = {
  slug: z.string().trim().toLowerCase().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(120),
  categoryId: z.number().int().positive().nullable(),
  nameHi: z.string().trim().min(2).max(190),
  nameEn: z.string().trim().min(2).max(190),
  descHi: z.string().trim().max(5000),
  descEn: z.string().trim().max(5000),
  pricePaise: z.number().int().min(100).max(100000000),
  mrpPaise: z.number().int().min(100).max(100000000).nullable(),
  stock: z.number().int().min(0).max(1000000),
  imageUrl: z.union([z.literal(''), z.string().trim().url().max(500)]),
  isActive: z.boolean(),
};
const productCreate = z.object({
  ...productFields,
  categoryId: productFields.categoryId.optional().default(null),
  descHi: productFields.descHi.optional().default(''),
  descEn: productFields.descEn.optional().default(''),
  mrpPaise: productFields.mrpPaise.optional().default(null),
  imageUrl: productFields.imageUrl.optional().default(''),
  isActive: productFields.isActive.optional().default(true),
});
const productPatch = z.object(productFields).partial();

const PRODUCT_COLUMNS = {
  slug: 'slug',
  categoryId: 'category_id',
  nameHi: 'name_hi',
  nameEn: 'name_en',
  descHi: 'desc_hi',
  descEn: 'desc_en',
  pricePaise: 'price_paise',
  mrpPaise: 'mrp_paise',
  stock: 'stock',
  imageUrl: 'image_url',
  isActive: 'is_active',
};

router.get('/products', async (_req, res) => {
  const rows = await q(
    `SELECT p.*, c.slug AS category_slug FROM products p
       LEFT JOIN categories c ON c.id = p.category_id ORDER BY p.id DESC`
  );
  res.json({ products: rows.map(toProduct) });
});

router.post('/products', async (req, res) => {
  const input = parse(productCreate, req.body);
  try {
    const result = await q(
      `INSERT INTO products (slug, category_id, name_hi, name_en, desc_hi, desc_en, price_paise, mrp_paise, stock, image_url, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        input.slug,
        input.categoryId,
        input.nameHi,
        input.nameEn,
        input.descHi || null,
        input.descEn || null,
        input.pricePaise,
        input.mrpPaise,
        input.stock,
        input.imageUrl || null,
        input.isActive ? 1 : 0,
      ]
    );
    await audit(req, 'product.create', 'product', result.insertId, { slug: input.slug });
    res.status(201).json({ id: result.insertId });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'slug_taken');
    throw err;
  }
});

/** Product "hatana" = isActive false. Purane orders ka record bana rehta hai. */
router.patch('/products/:id', async (req, res) => {
  const input = parse(productPatch, req.body);
  if (input.isActive !== undefined) input.isActive = input.isActive ? 1 : 0;
  const { sets, values } = buildUpdate(input, PRODUCT_COLUMNS);
  if (!sets.length) throw new HttpError(400, 'invalid_input');
  try {
    const result = await q(`UPDATE products SET ${sets.join(', ')} WHERE id = ?`, [...values, id(req)]);
    if (!result.affectedRows) throw new HttpError(404, 'not_found');
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'slug_taken');
    throw err;
  }
  await audit(req, 'product.update', 'product', id(req), input);
  res.json({ ok: true });
});

// ---------- Customers ----------

router.get('/customers', async (_req, res) => {
  const rows = await q(
    `SELECT u.id, u.name, u.email, u.is_blocked, u.created_at,
            COUNT(o.id) AS orders, COALESCE(SUM(o.total_paise), 0) AS spent
       FROM users u
       LEFT JOIN orders o ON o.user_id = u.id AND o.status IN (?)
      WHERE u.role = 'customer'
      GROUP BY u.id ORDER BY u.id DESC LIMIT 500`,
    [PAID_STATUSES]
  );
  res.json({
    customers: rows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      isBlocked: Boolean(r.is_blocked),
      createdAt: r.created_at,
      orders: r.orders,
      spentPaise: Number(r.spent),
    })),
  });
});

router.patch('/customers/:id', async (req, res) => {
  const { isBlocked } = parse(z.object({ isBlocked: z.boolean() }), req.body);
  const result = await q("UPDATE users SET is_blocked = ? WHERE id = ? AND role = 'customer'", [isBlocked ? 1 : 0, id(req)]);
  if (!result.affectedRows) throw new HttpError(404, 'not_found');
  // Block hote hi uske saare login khatam.
  if (isBlocked) await q('DELETE FROM sessions WHERE user_id = ?', [id(req)]);
  await audit(req, isBlocked ? 'customer.block' : 'customer.unblock', 'user', id(req));
  res.json({ ok: true });
});

export default router;
