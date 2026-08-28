import { supabase } from '../config/supabase.js';

/**
 * Генерирует уникальный 6-значный код активации,
 * проверяя отсутствие коллизии в таблице activation_codes.
 */
export async function generateUniqueActivationCode() {
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = String(Math.floor(100000 + Math.random() * 900000)); // 100000-999999

    const { data, error } = await supabase
      .from('activation_codes')
      .select('id')
      .eq('activation_code', code)
      .maybeSingle();

    if (error) throw error;
    if (!data) return code; // код свободен
  }

  throw new Error('Не удалось сгенерировать уникальный код активации, попробуйте ещё раз.');
}

export function isValidPinFormat(pin) {
  return typeof pin === 'string' && /^\d{4}$/.test(pin);
}

export function isValidActivationCodeFormat(code) {
  return typeof code === 'string' && /^\d{6}$/.test(code);
}
