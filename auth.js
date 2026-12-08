import jwt from 'jsonwebtoken';
import { userDb } from './database.js';

const JWT_SECRET = process.env.JWT_SECRET || 'cultural-chelyabinsk-secret-key-change-in-production';
const JWT_EXPIRES_IN = '7d';

export function generateToken(userId) {
  return jwt.sign({ userId }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN });
}

export function verifyToken(token) {
  try {
    return jwt.verify(token, JWT_SECRET);
  } catch (error) {
    return null;
  }
}

export function authMiddleware(req, res, next) {
  const token = req.cookies.auth_token;

  if (!token) {
    return res.status(401).json({ error: 'Необходима авторизация' });
  }

  const decoded = verifyToken(token);
  if (!decoded) {
    return res.status(401).json({ error: 'Неверный токен' });
  }

  req.userId = decoded.userId;
  next();
}

export function optionalAuth(req, res, next) {
  const token = req.cookies.auth_token;

  if (token) {
    const decoded = verifyToken(token);
    if (decoded) {
      req.userId = decoded.userId;
    }
  }

  next();
}

export function moderatorMiddleware(req, res, next) {
  const token = req.cookies.auth_token;

  if (!token) {
    return res.status(401).json({ error: 'Необходима авторизация' });
  }

  const decoded = verifyToken(token);
  if (!decoded) {
    return res.status(401).json({ error: 'Неверный токен' });
  }

  req.userId = decoded.userId;

  if (!userDb.isModerator(req.userId)) {
    return res.status(403).json({ error: 'Недостаточно прав. Требуется роль модератора или администратора' });
  }

  next();
}

export function adminMiddleware(req, res, next) {
  const token = req.cookies.auth_token;

  if (!token) {
    return res.status(401).json({ error: 'Необходима авторизация' });
  }

  const decoded = verifyToken(token);
  if (!decoded) {
    return res.status(401).json({ error: 'Неверный токен' });
  }

  req.userId = decoded.userId;

  if (!userDb.isAdmin(req.userId)) {
    return res.status(403).json({ error: 'Недостаточно прав. Требуется роль администратора' });
  }

  next();
}
