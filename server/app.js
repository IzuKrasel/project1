import fs from 'node:fs';
import path from 'node:path';
import { Router } from './lib/router.js';
import { HttpError } from './lib/errors.js';
import { sendJson, readJsonBody, setSecurityHeaders, serveStatic } from './lib/http.js';
import { makeAuthenticate } from './lib/auth.js';
import { UserRepository } from './repositories/userRepository.js';
import { TourRepository } from './repositories/tourRepository.js';
import { DictionaryRepository } from './repositories/dictionaryRepository.js';
import { BookingRepository } from './repositories/bookingRepository.js';
import { StatsRepository } from './repositories/statsRepository.js';
import { AuthService } from './services/authService.js';
import { BookingService } from './services/bookingService.js';
import { authRoutes } from './controllers/authController.js';
import { tourRoutes } from './controllers/tourController.js';
import { bookingRoutes } from './controllers/bookingController.js';
import { dictionaryRoutes } from './controllers/dictionaryController.js';
import { adminRoutes } from './controllers/adminController.js';
import { ROOT_DIR } from './config.js';

export function createApp({ db, config, logger = console }) {
  // репозитории
  const users = new UserRepository(db);
  const tours = new TourRepository(db);
  const dicts = new DictionaryRepository(db);
  const bookings = new BookingRepository(db);
  const stats = new StatsRepository(db);
  // сервисы
  const authService = new AuthService({ users, stats, config });
  const bookingService = new BookingService({ db, bookings, tours, users, stats });
  const deps = { db, config, users, tours, dicts, bookings, stats, authService, bookingService };

  const router = new Router();
  router.get('/api/health', () => ({ status: 'ok', time: new Date().toISOString() }));
  const openapiPath = path.join(ROOT_DIR, 'docs', 'openapi.json');
  router.get('/api/openapi.json', () => JSON.parse(fs.readFileSync(openapiPath, 'utf8')));
  authRoutes(router, deps);
  tourRoutes(router, deps);
  bookingRoutes(router, deps);
  dictionaryRoutes(router, deps);
  adminRoutes(router, deps);

  const authenticate = makeAuthenticate(deps);
  const indexHtml = path.join(config.publicDir, 'index.html');

  async function handle(req, res) {
    const started = process.hrtime.bigint();
    const url = new URL(req.url, 'http://localhost');
    const pathname = url.pathname;
    const forwardedProto = config.trustProxy ? req.headers['x-forwarded-proto'] : undefined;
    setSecurityHeaders(req, res, { hsts: forwardedProto === 'https' || config.env === 'production' });

    if (!pathname.startsWith('/api/')) {
      // статика; на остальные пути отдаём index.html (роутинг на клиенте)
      if (req.method !== 'GET' && req.method !== 'HEAD') return sendJson(res, 405, { error: 'Метод не поддерживается' });
      if (serveStatic(req, res, config.publicDir, pathname)) return;
      if (pathname === '/api-docs') { if (serveStatic(req, res, config.publicDir, '/api-docs.html')) return; }
      return serveStatic(req, res, config.publicDir, '/index.html') || sendJson(res, 404, { error: 'Не найдено' });
    }

    const ctx = {
      req, res, status: 200, user: null,
      ip: (config.trustProxy && req.headers['x-forwarded-for']?.split(',')[0].trim()) || req.socket.remoteAddress,
      query: Object.fromEntries(url.searchParams),
      params: {}, body: {},
    };
    req.ip = ctx.ip;
    try {
      const match = router.match(req.method, pathname);
      if (!match) throw new HttpError(404, 'Маршрут не найден');
      if (match.methodNotAllowed) throw new HttpError(405, 'Метод не поддерживается');
      ctx.params = match.params;
      ctx.body = await readJsonBody(req, config.maxBodyBytes);
      authenticate(ctx);
      let result;
      for (const handler of match.handlers) {
        result = await handler(ctx, res);
        if (result !== undefined) break;
      }
      if (ctx.status === 204 || result === undefined) {
        res.writeHead(ctx.status === 200 ? 204 : ctx.status);
        res.end();
      } else {
        sendJson(res, ctx.status, result);
      }
    } catch (err) {
      if (err instanceof HttpError) {
        sendJson(res, err.status, { error: err.message, ...(err.details ? { details: err.details } : {}) });
      } else if (String(err?.code).startsWith('ERR_SQLITE') && /constraint/i.test(err.message)) {
        // сработало ограничение в БД (UNIQUE, CHECK, FK)
        sendJson(res, 409, { error: 'Нарушение целостности данных' });
        logger.warn?.('Constraint:', err.message);
      } else {
        logger.error('Необработанная ошибка:', err);
        sendJson(res, 500, { error: 'Внутренняя ошибка сервера' });
      }
    } finally {
      const ms = Number(process.hrtime.bigint() - started) / 1e6;
      if (config.logRequests) logger.log(`${req.method} ${pathname} → ${res.statusCode} (${ms.toFixed(1)} мс)`);
    }
  }

  return { handle, deps };
}
