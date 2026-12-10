import 'dotenv/config';

const env = process.env;
const isProd = env.NODE_ENV === 'production';

const razorpay = {
  keyId: env.RAZORPAY_KEY_ID || '',
  keySecret: env.RAZORPAY_KEY_SECRET || '',
  webhookSecret: env.RAZORPAY_WEBHOOK_SECRET || '',
};

export const config = {
  isProd,
  port: Number(env.PORT || 4000),
  webOrigins: (env.WEB_ORIGIN || 'http://localhost:3000')
    .split(',')
    .map((s) => s.trim().replace(/\/$/, ''))
    .filter(Boolean),
  db: {
    host: env.DB_HOST || '127.0.0.1',
    port: Number(env.DB_PORT || 3306),
    user: env.DB_USER || 'root',
    password: env.DB_PASSWORD || '',
    database: env.DB_NAME || 'grahsetu',
    ssl: env.DB_SSL === 'true',
  },
  sessionDays: 30,
  googleClientId: env.GOOGLE_CLIENT_ID || '',
  razorpay,
  // Keys na hon to sirf local par nakli (mock) payment chalta hai.
  paymentsMode: razorpay.keyId && razorpay.keySecret ? 'razorpay' : 'mock',
  shippingFlatPaise: Number(env.SHIPPING_FLAT_PAISE ?? 6000),
  freeShippingAbovePaise: Number(env.FREE_SHIPPING_ABOVE_PAISE ?? 49900),
};

if (isProd && config.paymentsMode === 'mock') {
  throw new Error('Production mein RAZORPAY_KEY_ID aur RAZORPAY_KEY_SECRET zaroori hain.');
}
