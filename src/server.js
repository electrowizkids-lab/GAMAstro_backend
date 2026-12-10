import cookieParser from 'cookie-parser';
import express from 'express';
import helmet from 'helmet';
import { config } from './config.js';
import { pool } from './db.js';
import { HttpError } from './lib/http.js';
import { loadUser, originGuard } from './middleware/auth.js';
import adminRoutes from './routes/admin.js';
import authRoutes from './routes/auth.js';
import catalogRoutes from './routes/catalog.js';
import orderRoutes from './routes/orders.js';
import paymentRoutes, { razorpayWebhook } from './routes/payments.js';
import reviewRoutes from './routes/reviews.js';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(helmet());

app.get('/health', async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ ok: true });
});

// Webhook ko raw body chahiye, isliye yeh express.json se pehle hai.
app.post('/payments/webhook', express.raw({ type: 'application/json', limit: '1mb' }), razorpayWebhook);

app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
app.use(originGuard);
app.use(loadUser);

app.use('/auth', authRoutes);
app.use('/', catalogRoutes);
app.use('/orders', orderRoutes);
app.use('/payments', paymentRoutes);
app.use('/reviews', reviewRoutes);
app.use('/admin', adminRoutes);

app.use((_req, _res, next) => next(new HttpError(404, 'not_found')));

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err instanceof HttpError) {
    return res.status(err.status).json({ error: { code: err.code } });
  }
  if (err?.type === 'entity.parse.failed' || err?.type === 'entity.too.large') {
    return res.status(400).json({ error: { code: 'invalid_input' } });
  }
  // Andar ki galti ka byora log mein jaata hai, customer ko nahi.
  console.error(err);
  res.status(500).json({ error: { code: 'server' } });
});

app.listen(config.port, () => {
  console.log(`Grahsetu API port ${config.port} par chal raha hai (payments: ${config.paymentsMode})`);
});
