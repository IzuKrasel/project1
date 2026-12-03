import { buildUpdate, likePattern } from './base.js';

const PUBLIC_COLS = 'id, email, full_name, phone, role, is_active, created_at, updated_at';

export class UserRepository {
  constructor(db) {
    this.db = db;
  }

  findById(id) {
    return this.db.prepare(`SELECT ${PUBLIC_COLS} FROM users WHERE id = ?`).get(id);
  }

  // только для логина, в остальных запросах хеш не выбираем
  findByEmailWithHash(email) {
    return this.db.prepare(`SELECT ${PUBLIC_COLS}, password_hash FROM users WHERE email = ?`).get(email);
  }

  existsEmail(email, exceptId = 0) {
    return !!this.db.prepare('SELECT 1 FROM users WHERE email = ? AND id <> ?').get(email, exceptId);
  }

  create({ email, passwordHash, full_name, phone = null, role = 'client' }) {
    const r = this.db
      .prepare('INSERT INTO users (email, password_hash, full_name, phone, role) VALUES (?, ?, ?, ?, ?)')
      .run(email, passwordHash, full_name, phone, role);
    return this.findById(Number(r.lastInsertRowid));
  }

  update(id, fields) {
    const u = buildUpdate(fields, ['email', 'full_name', 'phone', 'role', 'is_active', 'password_hash']);
    if (!u.empty) this.db.prepare(`UPDATE users SET ${u.sql} WHERE id = ?`).run(...u.values, id);
    return this.findById(id);
  }

  delete(id) {
    return this.db.prepare('DELETE FROM users WHERE id = ?').run(id).changes > 0;
  }

  countActiveAdmins() {
    return this.db.prepare("SELECT COUNT(*) AS c FROM users WHERE role = 'admin' AND is_active = 1").get().c;
  }

  hasBookings(id) {
    return !!this.db.prepare('SELECT 1 FROM bookings WHERE client_id = ? LIMIT 1').get(id);
  }

  list({ q, role, limit, offset }) {
    const where = [];
    const params = [];
    if (q) {
      where.push("(ulower(email) LIKE ? ESCAPE '\\' OR ulower(full_name) LIKE ? ESCAPE '\\' OR ulower(phone) LIKE ? ESCAPE '\\')");
      const p = likePattern(q);
      params.push(p, p, p);
    }
    if (role) {
      where.push('role = ?');
      params.push(role);
    }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = this.db.prepare(`SELECT COUNT(*) AS c FROM users ${w}`).get(...params).c;
    const items = this.db
      .prepare(`SELECT ${PUBLIC_COLS} FROM users ${w} ORDER BY id DESC LIMIT ? OFFSET ?`)
      .all(...params, limit, offset);
    return { items, total };
  }

  listStaff() {
    return this.db
      .prepare("SELECT id, full_name, role FROM users WHERE role IN ('manager','admin') AND is_active = 1 ORDER BY full_name")
      .all();
  }
}
