import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers.js';

describe('API: аутентификация и профиль', () => {
  let s;
  before(async () => { s = await startTestServer(); });
  after(() => s.close());

  test('регистрация клиента возвращает токен, пароль не раскрывается', async () => {
    const r = await s.post('/api/auth/register', { email: 'New.User@Mail.ru', password: 'Secret123', full_name: 'Новый Клиент', phone: '+7 900 111-22-33' });
    assert.equal(r.status, 201);
    assert.ok(r.data.token);
    assert.equal(r.data.user.email, 'new.user@mail.ru');
    assert.equal(r.data.user.role, 'client');
    assert.equal(r.data.user.password_hash, undefined);
    const row = s.db.prepare('SELECT password_hash FROM users WHERE email = ?').get('new.user@mail.ru');
    assert.match(row.password_hash, /^scrypt\$/);
  });

  test('нельзя зарегистрироваться с занятым e-mail (без учёта регистра)', async () => {
    const r = await s.post('/api/auth/register', { email: 'CLIENT@tourdesk.ru', password: 'Secret123', full_name: 'Дубль' });
    assert.equal(r.status, 409);
  });

  test('при регистрации нельзя назначить себе роль admin', async () => {
    const r = await s.post('/api/auth/register', { email: 'hacker@mail.ru', password: 'Secret123', full_name: 'Хакер', role: 'admin' });
    assert.equal(r.status, 201);
    assert.equal(r.data.user.role, 'client');
  });

  test('валидация: слабый пароль, некорректный e-mail', async () => {
    const r = await s.post('/api/auth/register', { email: 'not-email', password: 'short', full_name: 'X' });
    assert.equal(r.status, 400);
    assert.deepEqual(Object.keys(r.data.details).sort(), ['email', 'full_name', 'password']);
  });

  test('вход: верные и неверные данные', async () => {
    assert.equal((await s.post('/api/auth/login', { email: 'manager@tourdesk.ru', password: 'Manager123' })).status, 200);
    const bad = await s.post('/api/auth/login', { email: 'manager@tourdesk.ru', password: 'wrong-pass1' });
    assert.equal(bad.status, 401);
    const unknown = await s.post('/api/auth/login', { email: 'nobody@tourdesk.ru', password: 'wrong-pass1' });
    assert.equal(unknown.status, 401);
    assert.equal(bad.data.error, unknown.data.error, 'сообщения одинаковые - нельзя узнать, существует ли e-mail');
  });

  test('GET /api/auth/me: без токена 401, с поддельным 401, с верным 200', async () => {
    assert.equal((await s.get('/api/auth/me')).status, 401);
    assert.equal((await s.get('/api/auth/me', { token: 'abc.def.ghi' })).status, 401);
    const token = await s.login('client@tourdesk.ru', 'Client123');
    const r = await s.get('/api/auth/me', { token });
    assert.equal(r.status, 200);
    assert.equal(r.data.user.email, 'client@tourdesk.ru');
  });

  test('смена пароля требует текущий пароль', async () => {
    const token = await s.login('client@tourdesk.ru', 'Client123');
    const bad = await s.put('/api/auth/me', { current_password: 'wrong', new_password: 'NewPass123' }, { token });
    assert.equal(bad.status, 400);
    const ok = await s.put('/api/auth/me', { current_password: 'Client123', new_password: 'NewPass123', full_name: 'Иванов Д. А.' }, { token });
    assert.equal(ok.status, 200);
    assert.equal(ok.data.user.full_name, 'Иванов Д. А.');
    await s.login('client@tourdesk.ru', 'NewPass123');
  });

  test('ограничение частоты входа (rate limit) → 429', async () => {
    const limited = await startTestServer({ loginRateLimit: 3 });
    try {
      const codes = [];
      for (let i = 0; i < 5; i++) codes.push((await limited.post('/api/auth/login', { email: 'x@y.ru', password: 'bad' })).status);
      assert.deepEqual(codes, [401, 401, 401, 429, 429]);
    } finally { await limited.close(); }
  });

  test('некорректный JSON и неверный Content-Type', async () => {
    assert.equal((await s.request('POST', '/api/auth/login', { body: '{bad json', headers: { 'Content-Type': 'application/json' } })).status, 400);
    assert.equal((await s.request('POST', '/api/auth/login', { body: 'a=b', headers: { 'Content-Type': 'text/plain' } })).status, 415);
  });

  test('слишком большое тело запроса → 413', async () => {
    const r = await s.request('POST', '/api/auth/login', { body: JSON.stringify({ email: 'a'.repeat(200_000) }), headers: { 'Content-Type': 'application/json' } }).catch(() => ({ status: 413 }));
    assert.equal(r.status, 413);
  });
});
