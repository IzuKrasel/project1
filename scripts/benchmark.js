// замер времени ответа api (npm run bench)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { openDatabase, migrate } from '../server/db/database.js';
import { seed } from '../server/db/seed.js';
import { createApp } from '../server/app.js';
import { config, ROOT_DIR } from '../server/config.js';

const REQUESTS = Number(process.env.BENCH_REQUESTS || 500);
const CONCURRENCY = Number(process.env.BENCH_CONCURRENCY || 10);

const db = openDatabase(':memory:');
migrate(db);
seed(db);
const app = createApp({ db, config: { ...config, env: 'test', loginRateLimit: 1e9, logRequests: false }, logger: console });
const server = http.createServer((req, res) => app.handle(req, res));
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const agent = new http.Agent({ keepAlive: true, maxSockets: CONCURRENCY });

function call(method, url, { token, body } = {}) {
  return new Promise((resolve, reject) => {
    const data = body ? JSON.stringify(body) : null;
    const t0 = process.hrtime.bigint();
    const req = http.request(base + url, { method, agent, headers: {
      ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {}) } }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, ms: Number(process.hrtime.bigint() - t0) / 1e6, body: Buffer.concat(chunks).toString() }));
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

const token = JSON.parse((await call('POST', '/api/auth/login', { body: { email: 'manager@tourdesk.ru', password: 'Manager123' } })).body).token;

const scenarios = [
  ['GET /api/tours (каталог, 9 шт.)', () => call('GET', '/api/tours?limit=9')],
  ['GET /api/tours (поиск + фильтры)', () => call('GET', `/api/tours?q=${encodeURIComponent('море')}&price_max=200000&sort=price_asc`)],
  ['GET /api/tours/:id', () => call('GET', '/api/tours/1')],
  ['GET /api/bookings (менеджер)', () => call('GET', '/api/bookings?limit=10', { token })],
  ['GET /api/stats/summary', () => call('GET', '/api/stats/summary', { token })],
  ['POST /api/auth/login (scrypt)', () => call('POST', '/api/auth/login', { body: { email: 'client@tourdesk.ru', password: 'Client123' } }), 100],
];

const pct = (arr, p) => arr[Math.min(arr.length - 1, Math.ceil((p / 100) * arr.length) - 1)];
const rows = [];
for (const [name, fn, n = REQUESTS] of scenarios) {
  for (let i = 0; i < 20; i++) await fn(); // прогрев
  const times = [];
  let errors = 0;
  let next = 0;
  const t0 = Date.now();
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (next < n) {
      next += 1;
      const r = await fn();
      if (r.status >= 400) errors += 1;
      times.push(r.ms);
    }
  }));
  const wall = (Date.now() - t0) / 1000;
  times.sort((a, b) => a - b);
  const avg = times.reduce((s, x) => s + x, 0) / times.length;
  rows.push({ name, requests: times.length, avg: +avg.toFixed(2), p50: +pct(times, 50).toFixed(2), p95: +pct(times, 95).toFixed(2), max: +times.at(-1).toFixed(2), rps: Math.round(times.length / wall), errors });
}

console.log(`\nЗамер: ${REQUESTS} запросов на сценарий, ${CONCURRENCY} параллельных соединений, Node ${process.version}\n`);
console.table(rows);
fs.writeFileSync(path.join(ROOT_DIR, 'docs', 'benchmark.json'), JSON.stringify({ date: new Date().toISOString(), node: process.version, requests: REQUESTS, concurrency: CONCURRENCY, rows }, null, 2));
server.close();
agent.destroy();
db.close();
