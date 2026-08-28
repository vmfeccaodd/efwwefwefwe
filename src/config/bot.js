import { Telegraf } from 'telegraf';
import dotenv from 'dotenv';
import { supabase } from './supabase.js';
import { generateUniqueActivationCode, isValidPinFormat } from '../utils/codeGenerator.js';
import bcrypt from 'bcryptjs';

dotenv.config();

const { TELEGRAM_BOT_TOKEN } = process.env;

if (!TELEGRAM_BOT_TOKEN) {
  throw new Error('TELEGRAM_BOT_TOKEN обязателен. Проверь переменные окружения.');
}

export const bot = new Telegraf(TELEGRAM_BOT_TOKEN);

// ------------------------------------------------------------
// /start — создаём новый код активации для этого telegram-пользователя
// ------------------------------------------------------------
bot.start(async (ctx) => {
  try {
    const telegramId = ctx.from.id;

    // Убираем "висящие" незавершённые коды (без пина) этого юзера,
    // чтобы не плодить мусор и не путать логику поиска "последнего кода без пина".
    await supabase
      .from('activation_codes')
      .delete()
      .eq('telegram_id', telegramId)
      .is('pin_code_hash', null);

    const activationCode = await generateUniqueActivationCode();

    const { error: insertError } = await supabase.from('activation_codes').insert({
      activation_code: activationCode,
      telegram_id: telegramId,
      pin_code_hash: null,
    });

    if (insertError) throw insertError;

    // Сразу создаём пустую строку профиля — заполнится позже на сайте
    const { error: profileError } = await supabase.from('user_profiles').insert({
      activation_code: activationCode,
    });

    if (profileError) throw profileError;

    await ctx.reply(
      `Добро пожаловать! 👋\n\n` +
        `Ваш код активации: *${activationCode}*\n\n` +
        `Теперь придумайте и отправьте сюда PIN-код из 4 цифр (например: 4821). ` +
        `Он понадобится вместе с кодом активации для входа на сайт.`,
      { parse_mode: 'Markdown' }
    );
  } catch (err) {
    console.error('Ошибка /start:', err);
    await ctx.reply('Произошла ошибка при создании кода активации. Попробуйте ещё раз позже.');
  }
});

// ------------------------------------------------------------
// Обработка текстовых сообщений — ждём 4-значный PIN
// ------------------------------------------------------------
bot.on('text', async (ctx) => {
  try {
    const text = ctx.message.text.trim();

    // Игнорируем команды (кроме /start, который уже обработан выше)
    if (text.startsWith('/')) {
      await ctx.reply('Отправьте /start, чтобы получить код активации.');
      return;
    }

    if (!isValidPinFormat(text)) {
      await ctx.reply('PIN-код должен состоять ровно из 4 цифр. Попробуйте снова.');
      return;
    }

    const telegramId = ctx.from.id;

    // Ищем последний код активации этого пользователя, для которого ещё не задан пин
    const { data: pending, error: findError } = await supabase
      .from('activation_codes')
      .select('id, activation_code, created_at')
      .eq('telegram_id', telegramId)
      .is('pin_code_hash', null)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (findError) throw findError;

    if (!pending) {
      await ctx.reply(
        'Не найден код активации, ожидающий PIN. Отправьте /start, чтобы получить новый код.'
      );
      return;
    }

    const pinHash = await bcrypt.hash(text, 10);

    const { error: updateError } = await supabase
      .from('activation_codes')
      .update({ pin_code_hash: pinHash, pin_set_at: new Date().toISOString() })
      .eq('id', pending.id);

    if (updateError) throw updateError;

    await ctx.reply(
      `✅ PIN-код сохранён!\n\n` +
        `Теперь вы можете войти на сайте, используя:\n` +
        `Код активации: *${pending.activation_code}*\n` +
        `PIN-код: который вы только что придумали\n\n` +
        `Никому не сообщайте эти данные.`,
      { parse_mode: 'Markdown' }
    );
  } catch (err) {
    console.error('Ошибка обработки PIN:', err);
    await ctx.reply('Произошла ошибка при сохранении PIN-кода. Попробуйте ещё раз позже.');
  }
});

export default bot;
