// проверка токена и ролей
import { verifyJwt } from './security.js';
import { unauthorized, forbidden } from './errors.js';

// юзера берём из БД на каждый запрос - так блокировка и смена роли работают сразу
export function makeAuthenticate({ users, config }) {
  return function authenticate(ctx) {
    const header = ctx.req.headers.authorization || '';
    const m = header.match(/^Bearer\s+(.+)$/i);
    if (!m) return;
    const payload = verifyJwt(m[1], config.jwtSecret);
    if (!payload) throw unauthorized('Сессия истекла или токен недействителен, войдите снова');
    const user = users.findById(payload.sub);
    if (!user || !user.is_active) throw unauthorized('Учётная запись недоступна');
    ctx.user = user;
  };
}

export const requireAuth = (ctx) => {
  if (!ctx.user) throw unauthorized();
};

export const requireRole = (...roles) => (ctx) => {
  if (!ctx.user) throw unauthorized();
  if (!roles.includes(ctx.user.role)) throw forbidden();
};

export const STAFF = ['manager', 'admin'];
