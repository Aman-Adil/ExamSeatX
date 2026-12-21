import { query } from '../../config/db.js';
import { verifySecret, signAccessToken } from '../../utils/crypto.js';
import { AppError } from '../../middleware/errorHandler.js';
import { logAudit } from '../../services/auditLogger.js';

export async function login({ email, password }) {
  const normalizedEmail = email.trim().toLowerCase();

  const { rows } = await query(
    `SELECT u.id, u.email, u.password_hash, u.full_name, u.role, u.department_id, u.phone, u.is_active,
            d.code AS department_code, d.name AS department_name
     FROM users u
     LEFT JOIN departments d ON d.id = u.department_id
     WHERE LOWER(u.email) = $1`,
    [normalizedEmail]
  );

  const user = rows[0];
  if (!user || !user.is_active) {
    throw new AppError(401, 'Invalid email or password.');
  }

  const valid = await verifySecret(password, user.password_hash);
  if (!valid) {
    throw new AppError(401, 'Invalid email or password.');
  }

  const token = signAccessToken(user);

  await logAudit({
    actorId: user.id,
    actorRole: user.role,
    action: 'USER_LOGIN',
    entityType: 'users',
    entityId: user.id,
    metadata: { email: user.email },
  });

  return {
    token,
    user: {
      id: user.id,
      email: user.email,
      fullName: user.full_name,
      role: user.role,
      departmentId: user.department_id,
      departmentCode: user.department_code,
      departmentName: user.department_name,
      phone: user.phone,
    },
  };
}

export async function logout(user) {
  await logAudit({
    actorId: user.id,
    actorRole: user.role,
    action: 'USER_LOGOUT',
    entityType: 'users',
    entityId: user.id,
  });
  return { ok: true };
}
