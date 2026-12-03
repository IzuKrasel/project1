// сервер для тестов: случайный порт, БД в памяти
import http from 'node:http';
import { openDatabase, migrate } from '../server/db/database.js';
import { seed } from '../server/db/seed.js';
import { createApp } from '../server/app.js';
import { config as baseConfig } from '../server/config.js';

export async function startTestServer(overrides = {}) {
  const db = openDatabase(':memory:');
  migrate(db);
  seed(db);
  const config = { ...baseConfig, env: 'test', jwtSecret: 'test-secret', loginRateLimit: 1000, logRequests: false, ...overrides };
  const app = createApp({ db, config, logger: { log() {}, warn() {}, error: console.error } });
  const server = http.createServer((req, res) => app.handle(req, res));
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;

  async function request(method, path, { body, token, headers = {} } = {}) {
    const res = await fetch(base + path, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(token ? { Authorization: `Bearer ${token}` } : {}), ...headers },
      body: body !== undefined ? (typeof body === 'string' ? body : JSON.stringify(body)) : undefined,
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return { status: res.status, data, headers: res.headers };
  }

  async function login(email, password) {
    const r = await request('POST', '/api/auth/login', { body: { email, password } });
    if (r.status !== 200) throw new Error(`login failed ${email}: ${r.status}`);
    return r.data.token;
  }

  return {
    db, base, request, login,
    get: (p, o) => request('GET', p, o),
    post: (p, body, o = {}) => request('POST', p, { ...o, body }),
    put: (p, body, o = {}) => request('PUT', p, { ...o, body }),
    patch: (p, body, o = {}) => request('PATCH', p, { ...o, body }),
    del: (p, o) => request('DELETE', p, o),
    close: () => new Promise((r) => { server.close(() => { db.close(); r(); }); }),
  };
}

export const futureDate = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
