/** Database ki rows ko website ke liye saaf JSON mein badalta hai. */

export function toProduct(row) {
  return {
    id: row.id,
    slug: row.slug,
    categoryId: row.category_id,
    categorySlug: row.category_slug ?? null,
    nameHi: row.name_hi,
    nameEn: row.name_en,
    descHi: row.desc_hi || '',
    descEn: row.desc_en || '',
    pricePaise: row.price_paise,
    mrpPaise: row.mrp_paise,
    stock: row.stock,
    imageUrl: row.image_url || '',
    isActive: Boolean(row.is_active),
    ratingAvg: row.rating_count ? Math.round((row.rating_sum / row.rating_count) * 10) / 10 : null,
    ratingCount: row.rating_count,
  };
}

export function toOrder(row) {
  return {
    id: row.id,
    status: row.status,
    subtotalPaise: row.subtotal_paise,
    shippingPaise: row.shipping_paise,
    totalPaise: row.total_paise,
    address: {
      name: row.ship_name,
      phone: row.ship_phone,
      line1: row.ship_line1,
      line2: row.ship_line2 || '',
      city: row.ship_city,
      state: row.ship_state,
      pincode: row.ship_pincode,
    },
    courier: row.courier || '',
    awb: row.awb || '',
    trackingUrl: row.tracking_url || '',
    createdAt: row.created_at,
    paidAt: row.paid_at,
    shippedAt: row.shipped_at,
    deliveredAt: row.delivered_at,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
  };
}

export function toItem(row) {
  return {
    productId: row.product_id,
    nameHi: row.name_hi,
    nameEn: row.name_en,
    pricePaise: row.price_paise,
    qty: row.qty,
    reviewed: row.reviewed === undefined ? undefined : Boolean(row.reviewed),
  };
}
