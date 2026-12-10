import { tx } from '../db.js';

/**
 * Order ko "paid" karta hai aur stock ghataata hai.
 * Verify endpoint aur webhook dono ise bula sakte hain; doosri baar kuch nahi badalta.
 */
export async function markOrderPaid(orderId, paymentId) {
  return tx(async (conn) => {
    const [result] = await conn.query(
      "UPDATE orders SET status = 'paid', paid_at = NOW(), razorpay_payment_id = ? WHERE id = ? AND status = 'pending_payment'",
      [paymentId, orderId]
    );
    if (result.affectedRows !== 1) return false;
    const [items] = await conn.query('SELECT product_id, qty FROM order_items WHERE order_id = ?', [orderId]);
    for (const item of items) {
      await conn.query('UPDATE products SET stock = GREATEST(stock - ?, 0) WHERE id = ?', [item.qty, item.product_id]);
    }
    return true;
  });
}
