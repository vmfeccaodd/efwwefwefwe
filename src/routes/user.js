import { Router } from 'express';
import { supabase } from '../config/supabase.js';
import { authenticate } from '../middleware/auth.js';

const router = Router();

// Все роуты требуют валидный JWT
router.use(authenticate);

// Все поля профиля (кроме служебных id, activation_code, created_at)
const ALL_FIELDS = [
  'full_name', 'birth', 'rnokpp',
  'phone', 'email', 'address',
  'status', 'role', 'vlk', 'vlk_date', 'tck',
  'rank', 'vos', 'category', 'category_note', 'oberig',
  'defer', 'defer_type', 'reason',
  'police_date', 'invalid_until',
  'photo', 'marquee', 'qr_date',
  'updated_at',
].join(', ');

// ------------------------------------------------------------
// GET /api/user/me
// ------------------------------------------------------------
router.get('/me', async (req, res) => {
  const { data, error } = await supabase
    .from('user_profiles')
    .select(ALL_FIELDS)
    .eq('activation_code', req.activationCode)
    .maybeSingle();

  if (error) {
    console.error(error);
    return res.status(500).json({ error: 'Ошибка сервера.' });
  }
  if (!data) {
    return res.status(404).json({ error: 'Профиль не найден.' });
  }

  return res.json({ profile: data });
});

// ------------------------------------------------------------
// PUT /api/user/me
// Принимает все поля профиля; каждое — опциональное.
// ------------------------------------------------------------
router.put('/me', async (req, res) => {
  const {
    fullName, birth, rnokpp,
    phone, email, address,
    status, role, vlk, vlkDate, tck,
    rank, vos, category, categoryNote, oberig,
    defer, deferType, reason,
    policeDate, invalidUntil,
    photo, marquee, qrDate,
  } = req.body;

  const update = {};

  // — Особисті —
  if (fullName !== undefined) {
    if (typeof fullName !== 'string' || fullName.length > 300)
      return res.status(400).json({ error: 'Некорректное ФИО.' });
    update.full_name = fullName.trim();
  }
  if (birth !== undefined) {
    if (typeof birth !== 'string' || !/^\d{2}\.\d{2}\.\d{4}$/.test(birth.trim()))
      return res.status(400).json({ error: 'Дата народження: формат DD.MM.YYYY.' });
    update.birth = birth.trim();
  }
  if (rnokpp !== undefined) {
    if (typeof rnokpp !== 'string' || !/^\d{8,10}$/.test(rnokpp.trim()))
      return res.status(400).json({ error: 'РНОКПП має містити 8–10 цифр.' });
    update.rnokpp = rnokpp.trim();
  }

  // — Контакти —
  if (phone !== undefined) {
    const normalizedPhone = typeof phone === 'string'
      ? phone.replace(/[\s\-().]/g, '')
      : '';
    if (!normalizedPhone || !/^\+?\d{7,15}$/.test(normalizedPhone))
      return res.status(400).json({ error: 'Некорректный номер телефона.' });
    update.phone = normalizedPhone;
  }
  if (email !== undefined) {
    if (typeof email !== 'string' || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()))
      return res.status(400).json({ error: 'Некорректный email.' });
    update.email = email.trim().toLowerCase();
  }
  if (address !== undefined) {
    update.address = typeof address === 'string' ? address.trim() : null;
  }

  // — Військовий облік —

  const textMap = {
    status: 'status', role: 'role', vlk: 'vlk', tck: 'tck',
    rank: 'rank', category: 'category', categoryNote: 'category_note',
    oberig: 'oberig', reason: 'reason', marquee: 'marquee', qrDate: 'qr_date',
  };
  for (const [jsKey, dbKey] of Object.entries(textMap)) {
    const val = req.body[jsKey];
    if (val !== undefined) {
      update[dbKey] = typeof val === 'string' ? val.trim() : null;
    }
  }

  if (vlkDate !== undefined) update.vlk_date = typeof vlkDate === 'string' ? vlkDate.trim() : null;
  if (vos    !== undefined) update.vos      = typeof vos    === 'string' ? vos.trim()    : null;
  if (defer  !== undefined) update.defer    = typeof defer  === 'string' ? defer.trim()  : null;
  if (deferType !== undefined) update.defer_type   = typeof deferType  === 'string' ? deferType.trim()  : null;
  if (policeDate !== undefined) update.police_date  = typeof policeDate === 'string' ? policeDate.trim() : null;
  if (invalidUntil !== undefined) update.invalid_until = typeof invalidUntil === 'string' ? invalidUntil.trim() : null;

  // — Фото (base64, до ~1 МБ после сжатия на фронте) —
  if (photo !== undefined) {
    if (photo !== '' && typeof photo === 'string' && photo.length > 1_500_000)
      return res.status(400).json({ error: 'Фото слишком большое (макс. ~1 МБ base64).' });
    update.photo = photo || null;
  }

  if (Object.keys(update).length === 0)
    return res.status(400).json({ error: 'Нет данных для обновления.' });

  update.updated_at = new Date().toISOString();

  const { data, error } = await supabase
    .from('user_profiles')
    .update(update)
    .eq('activation_code', req.activationCode)
    .select(ALL_FIELDS)
    .maybeSingle();

  if (error) {
    console.error(error);
    return res.status(500).json({ error: 'Ошибка сервера.' });
  }
  if (!data) {
    return res.status(404).json({ error: 'Профиль не найден.' });
  }

  return res.json({ profile: data });
});

export default router;
