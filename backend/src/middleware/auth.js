import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';

dotenv.config();

const { JWT_SECRET } = process.env;

if (!JWT_SECRET) {
  throw new Error('JWT_SECRET обязателен. Проверь переменные окружения.');
}

export function signToken(activationCode) {
  return jwt.sign({ activationCode }, JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });
}

/**
 * Middleware: проверяет заголовок Authorization: Bearer <token>
 * и кладёт req.activationCode.
 */
export function authenticate(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const [scheme, token] = authHeader.split(' ');

  if (scheme !== 'Bearer' || !token) {
    return res.status(401).json({ error: 'Требуется авторизация.' });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.activationCode = payload.activationCode;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Недействительный или истёкший токен.' });
  }
}
