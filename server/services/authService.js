import { hashPassword, hashPasswordSync, verifyPassword, signJwt } from '../lib/security.js';
import { conflict, unauthorized, forbidden } from '../lib/errors.js';

// для несуществующего email тоже считаем хеш, чтобы по времени ответа нельзя было понять, есть ли такой юзер
const DUMMY_HASH = hashPasswordSync('dummy-password-for-timing');

export class AuthService {
  constructor({ users, stats, config }) {
    this.users = users;
    this.stats = stats;
    this.config = config;
  }

  issueToken(user) {
    return signJwt({ sub: user.id, role: user.role }, this.config.jwtSecret, this.config.jwtTtlSeconds);
  }

  async register({ email, password, full_name, phone }) {
    if (this.users.existsEmail(email)) throw conflict('Пользователь с таким e-mail уже зарегистрирован');
    const passwordHash = await hashPassword(password);
    // пока считался хеш, email мог занять другой запрос
    if (this.users.existsEmail(email)) throw conflict('Пользователь с таким e-mail уже зарегистрирован');
    const user = this.users.create({ email, passwordHash, full_name, phone, role: 'client' });
    this.stats.log({ userId: user.id, action: 'register', entity: 'user', entityId: user.id });
    return { user, token: this.issueToken(user) };
  }

  async login({ email, password }) {
    const row = this.users.findByEmailWithHash(email);
    const ok = await verifyPassword(password, row ? row.password_hash : DUMMY_HASH);
    if (!row || !ok) throw unauthorized('Неверный e-mail или пароль');
    if (!row.is_active) throw forbidden('Учётная запись заблокирована администратором');
    const { password_hash, ...user } = row; // eslint-disable-line no-unused-vars
    this.stats.log({ userId: user.id, action: 'login', entity: 'user', entityId: user.id });
    return { user, token: this.issueToken(user) };
  }
}
