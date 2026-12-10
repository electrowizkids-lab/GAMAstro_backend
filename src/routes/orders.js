import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { q, tx } from '../db.js';
import { HttpError, parse } from '../lib/http.js';
import { toItem, toOrder } from '../lib/mappers.js';
import { createRazorpayOrder } from '../lib/razorpay.js';
import { requireUser } from '../middleware/auth.js';

const router = Router();
router.use(requireUser);

const orderSchema = z.object({
  items: z
    .array(z.object({ productId: z.number().int().positive(), qty: z.number().int().min(1).max(10) }))
    .min(1)
    .max(30),
  address: z.object({
    name: z.string().trim().min(2).max(120),
    phone: z.string().trim().regex(/^[6-9]\d{9}$/),
    line1: z.string().trim().min(5).max(190),
    line2: z.string().trim().max(190).optional().default(''),
    city: z.string().trim().min(2).max(80),
    state: z.string().trim().min(2).max(80),
    pincode: z.string().trim().regex(/^[1-9]\d{5}$/),
  }),
});

router.post('/', async (req, res) => {
  const input = parse(orderSchema, req.body);

  // Ek hi product do baar aaye to quantity jod do.
  const wanted = new Map();
  for (const item of input.items) wanted.set(item.productId, (wanted.get(item.productId) || 0) + item.qty);

  // Daam aur stock hamesha database se: browser ke bheje daam par bharosa nahi.
  const products = await q('SELECT * FROM products WHERE id IN (?) AND is_active = 1', [[...wanted.keys()]]);
  if (products.length !== wanted.size) throw new HttpError(409, 'product_unavailable');

  let subtotal = 0;
  for (const p of products) {
    const qty = wanted.get(p.id);
    if (p.stock < qty) throw new HttpError(409, 'out_of_stock');
    subtotal += p.price_paise * qty;
  }
  const shipping = subtotal >= config.freeShippingAbovePaise ? 0 : config.shippingFlatPaise;
  const total = subtotal + shipping;
  const a = input.address;

  const orderId = await tx(async (conn) => {
    const [result] = await conn.query(
      `INSERT INTO orders (user_id, subtotal_paise, shipping_paise, total_paise,
         ship_name, ship_phone, ship_line1, ship_line2, ship_city, ship_state, ship_pincode)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [req.user.id, subtotal, shipping, total, a.name, a.phone, a.line1, a.line2 || null, a.city, a.state, a.pincode]
    );
    for (const p of products) {
      await conn.query(
        'INSERT INTO order_items (order_id, product_id, name_hi, name_en, price_paise, qty) VALUES (?, ?, ?, ?, ?, ?)',
        [result.insertId, p.id, p.name_hi, p.name_en, p.price_paise, wanted.get(p.id)]
      );
    }
    return result.insertId;
  });

  if (config.paymentsMode === 'mock') {
    return res.status(201).json({ orderId, payment: { mode: 'mock' } });
  }

  try {
    const rzp = await createRazorpayOrder({ amountPaise: total, receipt: `GS-${orderId}` });
    await q('UPDATE orders SET razorpay_order_id = ? WHERE id = ?', [rzp.id, orderId]);
    res.status(201).json({
      orderId,
      payment: { mode: 'razorpay', keyId: config.razorpay.keyId, razorpayOrderId: rzp.id, amountPaise: total },
    });
  } catch (err) {
    await q("UPDATE orders SET status = 'cancelled' WHERE id = ?", [orderId]);
    throw err;
  }
});

router.get('/', async (req, res) => {
  const rows = await q(
    "SELECT * FROM orders WHERE user_id = ? AND status <> 'pending_payment' ORDER BY id DESC LIMIT 100",
    [req.user.id]
  );
  res.json({ orders: rows.map(toOrder) });
});

router.get('/:id', async (req, res) => {
  const [row] = await q('SELECT * FROM orders WHERE id = ? AND user_id = ?', [Number(req.params.id) || 0, req.user.id]);
  if (!row) throw new HttpError(404, 'not_found');
  const items = await q(
    `SELECT i.*, EXISTS(SELECT 1 FROM reviews r WHERE r.order_id = i.order_id AND r.product_id = i.product_id) AS reviewed
       FROM order_items i WHERE i.order_id = ?`,
    [row.id]
  );
  res.json({ order: toOrder(row), items: items.map(toItem) });
});

export default router;
