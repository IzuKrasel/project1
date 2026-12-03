import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, futureDate } from '../helpers.js';

describe('API: заявки, статусы, оплаты', () => {
  let s, manager, client, other, tourId;
  before(async () => {
    s = await startTestServer();
    manager = await s.login('manager@tourdesk.ru', 'Manager123');
    client = await s.login('client@tourdesk.ru', 'Client123');
    other = await s.login('olga.smirnova@mail.ru', 'Client123');
    const t = await s.post('/api/tours', { title: 'Тур для заявок', country_id: 1, departure_city: 'Москва', start_date: futureDate(20),
      nights: 7, meal_type: 'BB', price: 50000, seats_total: 5 }, { token: manager });
    tourId = t.data.id;
  });
  after(() => s.close());

  test('гость не может создать заявку', async () => {
    assert.equal((await s.post('/api/bookings', { tour_id: tourId, persons: 1, contact_phone: '+79000000000' })).status, 401);
  });

  let bookingId;
  test('клиент создаёт заявку: цена рассчитывается на сервере, места уменьшаются', async () => {
    const r = await s.post('/api/bookings', { tour_id: tourId, persons: 2, contact_phone: '+7 900 000-00-00', total_price: 1 }, { token: client });
    assert.equal(r.status, 201);
    assert.equal(r.data.total_price, 100000, 'клиент не может подменить цену');
    assert.equal(r.data.status, 'new');
    assert.deepEqual(r.data.next_statuses, ['confirmed', 'cancelled']);
    bookingId = r.data.id;
    assert.equal((await s.get(`/api/tours/${tourId}`)).data.seats_available, 3);
  });

  test('групповая скидка 5 % от 4 человек', async () => {
    const t = await s.post('/api/tours', { title: 'Групповой', country_id: 1, departure_city: 'Москва', start_date: futureDate(25),
      nights: 5, meal_type: 'BB', price: 10000, seats_total: 10 }, { token: manager });
    const r = await s.post('/api/bookings', { tour_id: t.data.id, persons: 4, contact_phone: '+79000000000' }, { token: client });
    assert.equal(r.data.total_price, 38000);
  });

  test('овербукинг невозможен: заявка больше свободных мест → 409', async () => {
    const r = await s.post('/api/bookings', { tour_id: tourId, persons: 4, contact_phone: '+79000000000' }, { token: other });
    assert.equal(r.status, 409);
    assert.match(r.data.error, /осталось 3/);
  });

  test('параллельные заявки на последние места: проходит только допустимое количество', async () => {
    const t = await s.post('/api/tours', { title: 'Горящий', country_id: 1, departure_city: 'Москва', start_date: futureDate(10),
      nights: 3, meal_type: 'RO', price: 1000, seats_total: 3 }, { token: manager });
    const results = await Promise.all(Array.from({ length: 6 }, () =>
      s.post('/api/bookings', { tour_id: t.data.id, persons: 1, contact_phone: '+79000000000' }, { token: other })));
    assert.equal(results.filter((r) => r.status === 201).length, 3);
    assert.equal(results.filter((r) => r.status === 409).length, 3);
    assert.equal((await s.get(`/api/tours/${t.data.id}`)).data.seats_available, 0);
  });

  test('клиент видит только свои заявки; чужая → 404', async () => {
    const mine = await s.get('/api/bookings?limit=100', { token: client });
    const meId = (await s.get('/api/auth/me', { token: client })).data.user.id;
    assert.ok(mine.data.items.every((b) => b.client_id === meId));
    assert.equal((await s.get(`/api/bookings/${bookingId}`, { token: other })).status, 404);
    assert.equal((await s.get(`/api/bookings/${bookingId}`, { token: manager })).status, 200);
  });

  test('клиент не может подтвердить заявку, менеджер - может', async () => {
    assert.equal((await s.patch(`/api/bookings/${bookingId}/status`, { status: 'confirmed' }, { token: client })).status, 403);
    const r = await s.patch(`/api/bookings/${bookingId}/status`, { status: 'confirmed' }, { token: manager });
    assert.equal(r.status, 200);
    assert.equal(r.data.status, 'confirmed');
  });

  test('недопустимый переход статуса → 400; ручной перевод в paid без оплаты → 400', async () => {
    assert.equal((await s.patch(`/api/bookings/${bookingId}/status`, { status: 'completed' }, { token: manager })).status, 400);
    assert.equal((await s.patch(`/api/bookings/${bookingId}/status`, { status: 'paid' }, { token: manager })).status, 400);
  });

  test('оплаты: частичная, переплата запрещена, полная → статус paid', async () => {
    assert.equal((await s.post(`/api/bookings/${bookingId}/payments`, { amount: 1000, method: 'card' }, { token: client })).status, 403);
    const p1 = await s.post(`/api/bookings/${bookingId}/payments`, { amount: 30000, method: 'card' }, { token: manager });
    assert.equal(p1.status, 201);
    assert.equal(p1.data.booking.status, 'confirmed');
    assert.equal(p1.data.booking.paid_amount, 30000);
    const over = await s.post(`/api/bookings/${bookingId}/payments`, { amount: 80000, method: 'cash' }, { token: manager });
    assert.equal(over.status, 400);
    const p2 = await s.post(`/api/bookings/${bookingId}/payments`, { amount: 70000, method: 'transfer' }, { token: manager });
    assert.equal(p2.data.booking.status, 'paid');
    const detail = await s.get(`/api/bookings/${bookingId}`, { token: client });
    assert.equal(detail.data.payments.length, 2);
  });

  test('клиент не может отменить оплаченную заявку', async () => {
    assert.equal((await s.patch(`/api/bookings/${bookingId}/status`, { status: 'cancelled' }, { token: client })).status, 403);
  });

  test('клиент отменяет свою новую заявку - места возвращаются', async () => {
    const t = await s.get(`/api/tours/${tourId}`);
    const b = await s.post('/api/bookings', { tour_id: tourId, persons: 1, contact_phone: '+79000000000' }, { token: client });
    assert.equal((await s.get(`/api/tours/${tourId}`)).data.seats_available, t.data.seats_available - 1);
    const r = await s.patch(`/api/bookings/${b.data.id}/status`, { status: 'cancelled' }, { token: client });
    assert.equal(r.status, 200);
    assert.equal((await s.get(`/api/tours/${tourId}`)).data.seats_available, t.data.seats_available);
  });

  test('менеджер оформляет заявку за клиента и назначается ответственным', async () => {
    const meId = (await s.get('/api/auth/me', { token: manager })).data.user.id;
    const clientId = (await s.get('/api/auth/me', { token: other })).data.user.id;
    const r = await s.post('/api/bookings', { tour_id: tourId, persons: 1, contact_phone: '+79000000000', client_id: clientId }, { token: manager });
    assert.equal(r.status, 201);
    assert.equal(r.data.client_id, clientId);
    assert.equal(r.data.manager_id, meId);
  });

  test('фильтрация и поиск заявок для менеджера', async () => {
    const r = await s.get('/api/bookings?status=paid&limit=100', { token: manager });
    assert.ok(r.data.items.every((b) => b.status === 'paid'));
    const un = await s.get('/api/bookings?unassigned=1&limit=100', { token: manager });
    assert.ok(un.data.items.every((b) => b.manager_id === null));
    const q = await s.get(`/api/bookings?q=${encodeURIComponent('Смирнова')}`, { token: manager });
    assert.ok(q.data.items.length > 0 && q.data.items.every((b) => b.client_name.includes('Смирнова')));
  });

  test('назначение ответственного: только активный сотрудник', async () => {
    const clientId = (await s.get('/api/auth/me', { token: client })).data.user.id;
    assert.equal((await s.patch(`/api/bookings/${bookingId}/assign`, { manager_id: clientId }, { token: manager })).status, 400);
    assert.equal((await s.patch(`/api/bookings/${bookingId}/assign`, {}, { token: manager })).status, 200);
  });

  test('каждое действие фиксируется в журнале аудита', async () => {
    const n = s.db.prepare("SELECT COUNT(*) AS c FROM audit_log WHERE entity = 'booking' AND entity_id = ?").get(bookingId).c;
    assert.ok(n >= 4);
  });
});
