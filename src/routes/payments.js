import { Router } from 'express';
import { z } from 'zod';
import { config } from '../config.js';
import { q } from '../db.js';
import { HttpError, parse } from '../lib/http.js';
import { markOrderPaid } from '../lib/orders.js';
import { verifyPaymentSignature, verifyWebhookSignature } from '../lib/razorpay.js';
import { requireUser } from '../middleware/auth.js';

const router = Router();

const verifySchema = z.object({
  orderId: z.number().int().positive(),
  razorpayOrderId: z.string().min(5).max(64),
  razorpayPaymentId: z.string().min(5).max(64),
  signature: z.string().min(10).max(200),
});

/** Razorpay checkout safal hone par browser yahan aata hai. */
router.post('/verify', requireUser, async (req, res) => {
  const input = parse(verifySchema, req.body);
  const [order] = await q('SELECT id, razorpay_order_id FROM orders WHERE id = ? AND user_id = ?', [
    input.orderId,
    req.user.id,
  ]);
  if (!order || order.razorpay_order_id !== input.razorpayOrderId) throw new HttpError(404, 'not_found');
  if (!verifyPaymentSignature(input)) throw new HttpError(400, 'payment_not_verified');
  await markOrderPaid(order.id, input.razorpayPaymentId);
  res.json({ ok: true });
});

/** Sirf local testing ke liye: Razorpay keys ke bina order "paid" karna. */
router.post('/mock-confirm', requireUser, async (req, res) => {
  if (config.paymentsMode !== 'mock') throw new HttpError(404, 'not_found');
  const { orderId } = parse(z.object({ orderId: z.number().int().positive() }), req.body);
  const [order] = await q('SELECT id FROM orders WHERE id = ? AND user_id = ?', [orderId, req.user.id]);
  if (!order) throw new HttpError(404, 'not_found');
  await markOrderPaid(order.id, `mock_${Date.now()}`);
  res.json({ ok: true });
});

/**
 * Razorpay webhook: customer browser band kar de tab bhi payment darj ho jaati hai.
 * server.js ise express.raw ke saath lagata hai, isliye req.body yahan Buffer hai.
 */
export async function razorpayWebhook(req, res) {
  if (!verifyWebhookSignature(req.body, req.get('x-razorpay-signature'))) {
    return res.status(400).json({ error: { code: 'bad_signature' } });
  }
  const event = JSON.parse(req.body.toString('utf8'));
  const payment = event?.payload?.payment?.entity;
  if (['payment.captured', 'order.paid'].includes(event.event) && payment?.order_id) {
    const [order] = await q('SELECT id FROM orders WHERE razorpay_order_id = ?', [payment.order_id]);
    if (order) await markOrderPaid(order.id, payment.id);
  }
  res.json({ ok: true });
}

export default router;
