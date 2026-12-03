// /api/bookings
import { validate, pagination } from '../lib/validate.js';
import { requireAuth, requireRole, STAFF } from '../lib/auth.js';
import { paged } from '../repositories/base.js';
import { STATUSES, allowedTransitions } from '../services/bookingRules.js';

const createSchema = {
  tour_id: { type: 'int', required: true, min: 1 },
  persons: { type: 'int', required: true, min: 1, max: 10 },
  contact_phone: { type: 'phone', required: true, max: 20 },
  comment: { type: 'string', max: 1000, default: '' },
  client_id: { type: 'int', min: 1 }, // если менеджер оформляет за клиента
};
const filterSchema = {
  status: { type: 'string', enum: STATUSES },
  q: { type: 'string', max: 100 },
  tour_id: { type: 'int', min: 1 },
  manager_id: { type: 'int', min: 1 },
  unassigned: { type: 'bool' },
};

export function bookingRoutes(router, { bookings, bookingService }) {
  const isStaff = (u) => STAFF.includes(u.role);
  const withActions = (b) => ({ ...b, next_statuses: allowedTransitions(b.status) });

  router.get('/api/bookings', requireAuth, (ctx) => {
    const f = validate(ctx.query, filterSchema, { partial: true });
    const { page, limit, offset } = pagination(ctx.query, { defaultLimit: 10 });
    if (!isStaff(ctx.user)) {
      f.client_id = ctx.user.id; // клиенту только свои
      delete f.manager_id;
      delete f.unassigned;
    }
    if (ctx.query.mine === '1' && isStaff(ctx.user)) f.manager_id = ctx.user.id;
    const { items, total } = bookings.list({ ...f, limit, offset });
    return paged(items.map(withActions), total, page, limit);
  });

  router.get('/api/bookings/:id', requireAuth, (ctx) => {
    const b = bookingService.getForUser(Number(ctx.params.id), ctx.user);
    return { ...withActions(b), payments: bookings.listPayments(b.id) };
  });

  router.post('/api/bookings', requireAuth, (ctx) => {
    const data = validate(ctx.body, createSchema);
    ctx.status = 201;
    return withActions(bookingService.create(ctx.user, data));
  });

  router.patch('/api/bookings/:id/status', requireAuth, (ctx) => {
    const { status } = validate(ctx.body, { status: { type: 'string', required: true, enum: STATUSES } });
    return withActions(bookingService.changeStatus(ctx.user, Number(ctx.params.id), status));
  });

  router.patch('/api/bookings/:id/assign', requireRole(...STAFF), (ctx) => {
    const { manager_id } = validate(ctx.body, { manager_id: { type: 'int', min: 1 } });
    return withActions(bookingService.assign(ctx.user, Number(ctx.params.id), manager_id));
  });

  router.get('/api/bookings/:id/payments', requireAuth, (ctx) => {
    const b = bookingService.getForUser(Number(ctx.params.id), ctx.user);
    return bookings.listPayments(b.id);
  });

  router.post('/api/bookings/:id/payments', requireRole(...STAFF), (ctx) => {
    const data = validate(ctx.body, {
      amount: { type: 'int', required: true, min: 1, max: 100_000_000 },
      method: { type: 'string', required: true, enum: ['card', 'cash', 'transfer'] },
    });
    ctx.status = 201;
    const result = bookingService.addPayment(ctx.user, Number(ctx.params.id), data);
    return { payment: result.payment, booking: withActions(result.booking) };
  });
}
