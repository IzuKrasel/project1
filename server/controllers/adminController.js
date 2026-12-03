// пользователи, статистика, журнал
import { validate, pagination } from '../lib/validate.js';
import { requireRole, STAFF } from '../lib/auth.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { hashPassword } from '../lib/security.js';
import { paged } from '../repositories/base.js';
import { PASSWORD_RULE } from './authController.js';

const ROLES = ['client', 'manager', 'admin'];

const createUserSchema = {
  email: { type: 'email', required: true, max: 120 },
  password: PASSWORD_RULE,
  full_name: { type: 'string', required: true, min: 2, max: 100 },
  phone: { type: 'phone', max: 20 },
  role: { type: 'string', required: true, enum: ROLES },
};
const updateUserSchema = {
  email: { type: 'email', max: 120 },
  full_name: { type: 'string', min: 2, max: 100 },
  phone: { type: 'phone', max: 20 },
  role: { type: 'string', enum: ROLES },
  is_active: { type: 'bool' },
  password: { ...PASSWORD_RULE, required: false },
};

export function adminRoutes(router, { users, stats }) {
  // менеджеру отдаём только клиентов
  router.get('/api/users', requireRole(...STAFF), (ctx) => {
    const f = validate(ctx.query, { q: { type: 'string', max: 100 }, role: { type: 'string', enum: ROLES } }, { partial: true });
    if (ctx.user.role === 'manager') f.role = 'client';
    const { page, limit, offset } = pagination(ctx.query, { defaultLimit: 15 });
    const { items, total } = users.list({ ...f, limit, offset });
    return paged(items, total, page, limit);
  });

  router.get('/api/users/staff', requireRole(...STAFF), () => users.listStaff());

  router.post('/api/users', requireRole('admin'), async (ctx) => {
    const data = validate(ctx.body, createUserSchema);
    if (users.existsEmail(data.email)) throw conflict('Пользователь с таким e-mail уже существует');
    const passwordHash = await hashPassword(data.password);
    if (users.existsEmail(data.email)) throw conflict('Пользователь с таким e-mail уже существует');
    const u = users.create({ ...data, passwordHash });
    stats.log({ userId: ctx.user.id, action: 'create', entity: 'user', entityId: u.id, details: `${u.email} (${u.role})` });
    ctx.status = 201;
    return u;
  });

  router.put('/api/users/:id', requireRole('admin'), async (ctx) => {
    const id = Number(ctx.params.id);
    const current = users.findById(id);
    if (!current) throw notFound('Пользователь не найден');
    const data = validate(ctx.body, updateUserSchema, { partial: true });
    if (data.email && users.existsEmail(data.email, id)) throw conflict('Пользователь с таким e-mail уже существует');
    // чтобы не остаться без админа
    const losesAdmin = current.role === 'admin' && ((data.role && data.role !== 'admin') || data.is_active === 0);
    if (losesAdmin && id === ctx.user.id) throw badRequest('Нельзя снять права администратора или заблокировать самого себя');
    if (losesAdmin && users.countActiveAdmins() <= 1) throw badRequest('В системе должен остаться хотя бы один администратор');
    const fields = { ...data };
    if (data.password) {
      fields.password_hash = await hashPassword(data.password);
      delete fields.password;
    }
    if (fields.phone === '') fields.phone = null;
    const u = users.update(id, fields);
    stats.log({ userId: ctx.user.id, action: 'update', entity: 'user', entityId: id,
      details: Object.keys(data).map((k) => (k === 'password' ? 'password' : `${k}=${data[k]}`)).join(', ') });
    return u;
  });

  router.delete('/api/users/:id', requireRole('admin'), (ctx) => {
    const id = Number(ctx.params.id);
    const u = users.findById(id);
    if (!u) throw notFound('Пользователь не найден');
    if (id === ctx.user.id) throw badRequest('Нельзя удалить собственную учётную запись');
    if (u.role === 'admin' && users.countActiveAdmins() <= 1) throw badRequest('Нельзя удалить последнего администратора');
    if (users.hasBookings(id)) throw conflict('У пользователя есть заявки - вместо удаления заблокируйте учётную запись');
    users.delete(id);
    stats.log({ userId: ctx.user.id, action: 'delete', entity: 'user', entityId: id, details: u.email });
    ctx.status = 204;
  });

  router.get('/api/stats/summary', requireRole(...STAFF), () => stats.summary());

  router.get('/api/audit', requireRole('admin'), (ctx) => {
    const { entity } = validate(ctx.query, { entity: { type: 'string', max: 30 } }, { partial: true });
    const { page, limit, offset } = pagination(ctx.query, { defaultLimit: 20 });
    const { items, total } = stats.listAudit({ limit, offset, entity });
    return paged(items, total, page, limit);
  });
}
