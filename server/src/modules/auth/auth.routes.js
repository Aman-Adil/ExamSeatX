import { Router } from 'express';
import { z } from 'zod';
import { validate } from '../../middleware/validate.js';
import { authenticate } from '../../middleware/auth.js';
import { authLimiter } from '../../middleware/rateLimit.js';
import { loginController, meController, logoutController } from './auth.controller.js';

const router = Router();

const loginSchema = z.object({
  email: z.string().email('Enter a valid email address.'),
  password: z.string().min(1, 'Password is required.'),
});

router.post('/login', authLimiter, validate(loginSchema), loginController);
router.get('/me', authenticate, meController);
router.post('/logout', authenticate, logoutController);

export default router;
