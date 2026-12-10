import { createHmac, timingSafeEqual } from 'node:crypto';
import { config } from '../config.js';
import { HttpError } from './http.js';

const hmac = (secret, data) => createHmac('sha256', secret).update(data).digest('hex');

function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Razorpay par order banata hai. Amount hamesha server tay karta hai, browser nahi. */
export async function createRazorpayOrder({ amountPaise, receipt }) {
  const auth = Buffer.from(`${config.razorpay.keyId}:${config.razorpay.keySecret}`).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount: amountPaise, currency: 'INR', receipt }),
  });
  if (!res.ok) {
    console.error('Razorpay order failed', res.status, await res.text());
    throw new HttpError(502, 'payment_unavailable');
  }
  return res.json();
}

/** Checkout ke baad browser jo signature bhejta hai, uski jaanch. */
export function verifyPaymentSignature({ razorpayOrderId, razorpayPaymentId, signature }) {
  const expected = hmac(config.razorpay.keySecret, `${razorpayOrderId}|${razorpayPaymentId}`);
  return safeEqual(expected, signature);
}

/** Webhook ki jaanch: body bilkul waisi (raw) honi chahiye jaisi Razorpay ne bheji. */
export function verifyWebhookSignature(rawBody, signature) {
  if (!config.razorpay.webhookSecret || !signature) return false;
  return safeEqual(hmac(config.razorpay.webhookSecret, rawBody), signature);
}
