// /api/auth
import { validate } from '../lib/validate.js';
import { requireAuth } from '../lib/auth.js';
import { rateLimit } from '../lib/rateLimit.js';
import { hashPassword, verifyPassword } from '../lib/security.js';
import { badRequest, conflict } from '../lib/errors.js';

export const PASSWORD_RULE = { type: 'string', required: true, min: 8, max: 72, pattern: /^(?=.*[A-Za-zА-Яа-я])(?=.*\d).+$/ };

const registerSchema = {
  email: { type: 'email', required: true, max: 120 },
  password: PASSWORD_RULE,
  full_name: { type: 'string', required: true, min: 2, max: 100 },
  phone: { type: 'phone', max: 20 },
};
const loginSchema = {
  email: { type: 'email', required: true, max: 120 },
  password: { type: 'string', required: true, max: 72 },
};
const profileSchema = {
  full_name: { type: 'string', min: 2, max: 100 },
  phone: { type: 'phone', max: 20 },
  current_password: { type: 'string', max: 72 },
  new_password: { ...PASSWORD_RULE, required: false },
};

export function authRoutes(router, { authService, users, stats, config }) {
  const limiter = rateLimit({ max: config.loginRateLimit, keyPrefix: 'auth' });

  router.post('/api/auth/register', limiter, (ctx) => {
    const data = validate(ctx.body, registerSchema);
    ctx.status = 201;
    return authService.register(data);
  });

  router.post('/api/auth/login', limiter, (ctx) => authService.login(validate(ctx.body, loginSchema)));

  router.get('/api/auth/me', requireAuth, (ctx) => ({ user: ctx.user }));

  router.put('/api/auth/me', requireAuth, async (ctx) => {
    const data = validate(ctx.body, profileSchema, { partial: true });
    const fields = {};
    if (data.full_name !== undefined) fields.full_name = data.full_name;
    if (data.phone !== undefined) fields.phone = data.phone || null;
    if (data.new_password) {
      const row = users.findByEmailWithHash(ctx.user.email);
      if (!data.current_password || !(await verifyPassword(data.current_password, row.password_hash))) {
        throw badRequest('Ошибка валидации данных', { current_password: 'неверный текущий пароль' });
      }
      fields.password_hash = await hashPassword(data.new_password);
    }
    if (!Object.keys(fields).length) throw conflict('Нет изменений');
    const user = users.update(ctx.user.id, fields);
    stats.log({ userId: user.id, action: 'update', entity: 'profile', entityId: user.id });
    return { user };
  });
}
