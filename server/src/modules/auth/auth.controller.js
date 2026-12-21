import * as authService from './auth.service.js';

export async function loginController(req, res, next) {
  try {
    const result = await authService.login(req.body);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}

export async function meController(req, res) {
  const u = req.user;
  return res.json({
    user: {
      id: u.id,
      email: u.email,
      fullName: u.full_name,
      role: u.role,
      departmentId: u.department_id,
      departmentCode: u.department_code,
      departmentName: u.department_name,
      phone: u.phone,
    },
  });
}

export async function logoutController(req, res, next) {
  try {
    const result = await authService.logout(req.user);
    return res.json(result);
  } catch (err) {
    return next(err);
  }
}
