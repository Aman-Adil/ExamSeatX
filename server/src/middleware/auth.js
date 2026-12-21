import { verifyAccessToken } from '../utils/crypto.js';
import { query } from '../config/db.js';
import { AppError } from './errorHandler.js';

export async function authenticate(req, _res, next) {
  try {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
      return next(new AppError(401, 'Missing or invalid authorization token.'));
    }

    const token = header.slice(7).trim();
    const payload = verifyAccessToken(token);

    const { rows } = await query(
      `SELECT u.id, u.email, u.full_name, u.role, u.department_id, u.phone, u.is_active,
              d.code AS department_code, d.name AS department_name
       FROM users u
       LEFT JOIN departments d ON d.id = u.department_id
       WHERE u.id = $1`,
      [payload.sub]
    );

    const user = rows[0];
    if (!user || !user.is_active) {
      return next(new AppError(401, 'User account is inactive or no longer exists.'));
    }

    req.user = user;
    return next();
  } catch (err) {
    if (err?.name === 'TokenExpiredError' || err?.name === 'JsonWebTokenError') {
      return next(new AppError(401, 'Session token is invalid or expired.'));
    }
    return next(err);
  }
}

export function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'Authentication required.'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError(403, 'You do not have permission to perform this action.'));
    }
    return next();
  };
}
