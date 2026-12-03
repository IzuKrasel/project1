import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers.js';

describe('API: администрирование, справочники, безопасность', () => {
  let s, admin, manager, client;
  before(async () => {
    s = await startTestServer();
    admin = await s.login('admin@tourdesk.ru', 'Admin123');
    manager = await s.login('manager@tourdesk.ru', 'Manager123');
    client = await s.login('client@tourdesk.ru', 'Client123');
  });
  after(() => s.close());

  test('список пользователей: admin - все, manager - только клиенты, client - 403', async () => {
    const a = await s.get('/api/users?limit=100', { token: admin });
    assert.ok(a.data.items.some((u) => u.role === 'admin'));
    assert.ok(a.data.items.every((u) => u.password_hash === undefined));
    const m = await s.get('/api/users?limit=100&role=admin', { token: manager });
    assert.ok(m.data.items.every((u) => u.role === 'client'));
    assert.equal((await s.get('/api/users', { token: client })).status, 403);
  });

  test('администратор создаёт менеджера; менеджер не может создавать пользователей', async () => {
    const body = { email: 'manager3@tourdesk.ru', password: 'Manager123', full_name: 'Орлов Олег', role: 'manager' };
    assert.equal((await s.post('/api/users', body, { token: manager })).status, 403);
    const r = await s.post('/api/users', body, { token: admin });
    assert.equal(r.status, 201);
    assert.equal(r.data.role, 'manager');
    await s.login('manager3@tourdesk.ru', 'Manager123');
  });

  test('блокировка пользователя действует сразу: вход 403, старый токен 401', async () => {
    const token = await s.login('a.volkov@yandex.ru', 'Client123');
    const id = (await s.get('/api/auth/me', { token })).data.user.id;
    assert.equal((await s.put(`/api/users/${id}`, { is_active: false }, { token: admin })).status, 200);
    assert.equal((await s.get('/api/auth/me', { token })).status, 401);
    assert.equal((await s.post('/api/auth/login', { email: 'a.volkov@yandex.ru', password: 'Client123' })).status, 403);
    await s.put(`/api/users/${id}`, { is_active: true }, { token: admin });
    await s.login('a.volkov@yandex.ru', 'Client123');
  });

  test('смена роли применяется без перевыпуска токена', async () => {
    const token = await s.login('e.morozova@gmail.com', 'Client123');
    const id = (await s.get('/api/auth/me', { token })).data.user.id;
    assert.equal((await s.get('/api/stats/summary', { token })).status, 403);
    await s.put(`/api/users/${id}`, { role: 'manager' }, { token: admin });
    assert.equal((await s.get('/api/stats/summary', { token })).status, 200);
  });

  test('защита администратора: нельзя понизить/заблокировать/удалить себя', async () => {
    const meId = (await s.get('/api/auth/me', { token: admin })).data.user.id;
    assert.equal((await s.put(`/api/users/${meId}`, { role: 'client' }, { token: admin })).status, 400);
    assert.equal((await s.put(`/api/users/${meId}`, { is_active: false }, { token: admin })).status, 400);
    assert.equal((await s.del(`/api/users/${meId}`, { token: admin })).status, 400);
  });

  test('пользователя с заявками нельзя удалить (409), без заявок - можно (204)', async () => {
    const withBookings = s.db.prepare('SELECT client_id FROM bookings LIMIT 1').get().client_id;
    assert.equal((await s.del(`/api/users/${withBookings}`, { token: admin })).status, 409);
    const u = await s.post('/api/users', { email: 'temp@tourdesk.ru', password: 'Temp12345', full_name: 'Временный', role: 'client' }, { token: admin });
    assert.equal((await s.del(`/api/users/${u.data.id}`, { token: admin })).status, 204);
  });

  test('справочники: CRUD стран и отелей, защита от удаления используемых', async () => {
    const c = await s.post('/api/countries', { name: 'Индонезия', visa_required: false }, { token: manager });
    assert.equal(c.status, 201);
    assert.equal((await s.post('/api/countries', { name: 'индонезия' }, { token: manager })).status, 409, 'уникальность без учёта регистра');
    const h = await s.post('/api/hotels', { country_id: c.data.id, name: 'Ayana Resort', city: 'Бали', stars: 5 }, { token: manager });
    assert.equal(h.status, 201);
    assert.equal((await s.post('/api/hotels', { country_id: c.data.id, name: 'X', city: 'Бали', stars: 7 }, { token: manager })).status, 400);
    assert.equal((await s.del(`/api/countries/${c.data.id}`, { token: manager })).status, 403, 'удалять может только admin');
    assert.equal((await s.del(`/api/countries/${c.data.id}`, { token: admin })).status, 409, 'страна используется отелем');
    assert.equal((await s.del(`/api/hotels/${h.data.id}`, { token: admin })).status, 204);
    assert.equal((await s.del(`/api/countries/${c.data.id}`, { token: admin })).status, 204);
  });

  test('статистика и журнал аудита', async () => {
    const st = await s.get('/api/stats/summary', { token: manager });
    assert.equal(st.status, 200);
    assert.ok(st.data.totals.revenue > 0);
    assert.ok(Array.isArray(st.data.revenueByMonth));
    assert.equal((await s.get('/api/audit', { token: manager })).status, 403);
    const audit = await s.get('/api/audit?limit=5', { token: admin });
    assert.equal(audit.data.items.length, 5);
  });

  test('целостность на уровне БД: CHECK и внешние ключи', () => {
    assert.throws(() => s.db.prepare("INSERT INTO tours (title, country_id, departure_city, start_date, nights, meal_type, price, seats_total) VALUES ('ТТТ', 999, 'М', '2027-01-01', 5, 'AI', 1, 1)").run(), /FOREIGN KEY/);
    assert.throws(() => s.db.prepare("UPDATE bookings SET status = 'hacked' WHERE id = 1").run(), /CHECK/);
    assert.throws(() => s.db.prepare("UPDATE users SET role = 'root' WHERE id = 1").run(), /CHECK/);
  });

  test('заголовки безопасности (CSP, nosniff, frame) присутствуют', async () => {
    const r = await s.get('/');
    assert.match(r.headers.get('content-security-policy'), /default-src 'self'/);
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('x-frame-options'), 'DENY');
  });

  test('SPA: неизвестный путь отдаёт index.html; path traversal не проходит', async () => {
    const r = await s.get('/staff/bookings');
    assert.equal(r.status, 200);
    assert.match(r.data, /<div|<main/);
    const t = await fetch(`${s.base}/..%2f..%2fpackage.json`).then((x) => x.text());
    assert.ok(!t.includes('"scripts"'));
    const t2 = await fetch(`${s.base}/%2e%2e/server/config.js`).then((x) => x.text());
    assert.ok(!t2.includes('jwtSecret'));
  });

  test('неизвестный API-маршрут → 404, неверный метод → 405', async () => {
    assert.equal((await s.get('/api/unknown')).status, 404);
    assert.equal((await s.request('DELETE', '/api/tours')).status, 405);
  });
});
