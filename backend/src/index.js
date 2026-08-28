import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';

import { bot } from './config/bot.js';
import authRoutes from './routes/auth.js';
import userRoutes from './routes/user.js';

dotenv.config();

const app = express();

const {
  PORT = 3000,
  FRONTEND_URL,
  TELEGRAM_WEBHOOK_URL,
  TELEGRAM_WEBHOOK_SECRET,
} = process.env;

// ------------------------------------------------------------
// CORS — разрешаем запросы только с фронтенда на Vercel
// ------------------------------------------------------------
app.use(
  cors({
    origin: FRONTEND_URL || '*',
    methods: ['GET', 'POST', 'PUT', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  })
);

app.use(express.json());

// ------------------------------------------------------------
// Telegram webhook. Секретный путь, чтобы никто посторонний
// не мог слать сюда фейковые апдейты.
// ------------------------------------------------------------
const webhookPath = `/telegram/webhook/${TELEGRAM_WEBHOOK_SECRET || 'dev'}`;
app.use(bot.webhookCallback(webhookPath));

// ------------------------------------------------------------
// API роуты
// ------------------------------------------------------------
app.use('/api/auth', authRoutes);
app.use('/api/user', userRoutes);

app.get('/health', (req, res) => res.json({ status: 'ok' }));

app.use((req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('Необработанная ошибка:', err);
  res.status(500).json({ error: 'Внутренняя ошибка сервера.' });
});

app.listen(PORT, async () => {
  console.log(`Сервер запущен на порту ${PORT}`);

  if (TELEGRAM_WEBHOOK_URL) {
    // Продакшн (Render): регистрируем вебхук у Telegram
    const fullWebhookUrl = `${TELEGRAM_WEBHOOK_URL}${webhookPath}`;
    try {
      await bot.telegram.setWebhook(fullWebhookUrl);
      console.log(`Telegram webhook установлен: ${fullWebhookUrl}`);
    } catch (err) {
      console.error('Не удалось установить Telegram webhook:', err);
    }
  } else {
    // Локальная разработка: обычный long polling
    bot.launch();
    console.log('Бот запущен в режиме polling (локальная разработка).');
  }
});

process.once('SIGINT', () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
