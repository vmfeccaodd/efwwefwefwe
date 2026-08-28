import { Router } from 'express';
import bcrypt from 'bcryptjs';
import rateLimit from 'express-rate-limit';
import { supabase } from '../config/supabase.js';
import { signToken } from '../middleware/auth.js';
import { isValidActivationCodeFormat, isValidPinFormat } from '../utils/codeGenerator.js';

const router = Router();

const MAX_LOGIN_ATTEMPTS = Number(process.env.MAX_LOGIN_ATTEMPTS || 5);
const LOCK_MINUTES = Number(process.env.LOCK_MINUTES || 15);

// Доп. защита на уровне IP от перебора (в дополнение к блокировке по коду в БД)
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Слишком много попыток входа. Попробуйте позже.' },
});

// ------------------------------------------------------------
// POST /api/auth/check-code
// Шаг 1 на сайте: пользователь вводит код активации.
// Проверяем, что код существует и что PIN для него уже задан (бот завершил регистрацию).
// ------------------------------------------------------------
router.post('/check-code', async (req, res) => {
  const { activationCode } = req.body;

  if (!isValidActivationCodeFormat(activationCode)) {
    return res.status(400).json({ error: 'Код активации должен состоять из 6 цифр.' });
  }

  const { data, error } = await supabase
    .from('activation_codes')
    .select('activation_code, pin_code_hash, locked_until')
    .eq('activation_code', activationCode)
    .maybeSingle();

  if (error) {
    console.error(error);
    return res.status(500).json({ error: 'Ошибка сервера.' });
  }

  if (!data) {
    return res.status(404).json({ error: 'Код активации не найден.' });
  }

  if (!data.pin_code_hash) {
    return res.status(400).json({
      error: 'Для этого кода ещё не задан PIN. Завершите настройку в Telegram-боте.',
    });
  }

  if (data.locked_until && new Date(data.locked_until) > new Date()) {
    return res.status(423).json({
      error: 'Слишком много неверных попыток. Попробуйте позже.',
    });
  }

  return res.json({ ok: true });
});

// ------------------------------------------------------------
// POST /api/auth/login
// Шаг 2 на сайте: пользователь вводит PIN. Возвращаем JWT.
// ------------------------------------------------------------
router.post('/login', loginLimiter, async (req, res) => {
  const { activationCode, pinCode } = req.body;

  if (!isValidActivationCodeFormat(activationCode) || !isValidPinFormat(pinCode)) {
    return res.status(400).json({ error: 'Некорректный формат кода активации или PIN.' });
  }

  const { data: row, error } = await supabase
    .from('activation_codes')
    .select('id, pin_code_hash, failed_attempts, locked_until')
    .eq('activation_code', activationCode)
    .maybeSingle();

  if (error) {
    console.error(error);
    return res.status(500).json({ error: 'Ошибка сервера.' });
  }

  if (!row || !row.pin_code_hash) {
    return res.status(404).json({ error: 'Код активации не найден или не завершена настройка.' });
  }

  if (row.locked_until && new Date(row.locked_until) > new Date()) {
    return res.status(423).json({ error: 'Аккаунт временно заблокирован. Попробуйте позже.' });
  }

  const pinMatches = await bcrypt.compare(pinCode, row.pin_code_hash);

  if (!pinMatches) {
    const newFailedAttempts = (row.failed_attempts || 0) + 1;
    const shouldLock = newFailedAttempts >= MAX_LOGIN_ATTEMPTS;

    await supabase
      .from('activation_codes')
      .update({
        failed_attempts: shouldLock ? 0 : newFailedAttempts,
        locked_until: shouldLock
          ? new Date(Date.now() + LOCK_MINUTES * 60 * 1000).toISOString()
          : null,
      })
      .eq('id', row.id);

    if (shouldLock) {
      return res.status(423).json({
        error: `Превышено число попыток. Аккаунт заблокирован на ${LOCK_MINUTES} минут.`,
      });
    }

    return res.status(401).json({ error: 'Неверный PIN-код.' });
  }

  // Успешный вход — сбрасываем счётчик попыток
  await supabase
    .from('activation_codes')
    .update({ failed_attempts: 0, locked_until: null })
    .eq('id', row.id);

  const token = signToken(activationCode);
  return res.json({ token });
});

export default router;
