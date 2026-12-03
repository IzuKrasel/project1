// заявки и оплаты
import { likePattern } from './base.js';

const SELECT_BOOKING = `
  SELECT b.id, b.tour_id, b.client_id, b.manager_id, b.persons, b.total_price, b.status,
         b.contact_phone, b.comment, b.created_at, b.updated_at,
         t.title AS tour_title, t.start_date AS tour_start_date, t.nights AS tour_nights,
         c.name AS country_name,
         cu.full_name AS client_name, cu.email AS client_email,
         mu.full_name AS manager_name,
         COALESCE((SELECT SUM(p.amount) FROM payments p WHERE p.booking_id = b.id), 0) AS paid_amount
  FROM bookings b
  JOIN tours t ON t.id = b.tour_id
  JOIN countries c ON c.id = t.country_id
  JOIN users cu ON cu.id = b.client_id
  LEFT JOIN users mu ON mu.id = b.manager_id`;

export class BookingRepository {
  constructor(db) {
    this.db = db;
  }

  findById(id) {
    return this.db.prepare(`${SELECT_BOOKING} WHERE b.id = ?`).get(id);
  }

  list(f) {
    const where = [];
    const params = [];
    if (f.client_id) { where.push('b.client_id = ?'); params.push(f.client_id); }
    if (f.manager_id) { where.push('b.manager_id = ?'); params.push(f.manager_id); }
    if (f.unassigned) where.push('b.manager_id IS NULL');
    if (f.status) { where.push('b.status = ?'); params.push(f.status); }
    if (f.tour_id) { where.push('b.tour_id = ?'); params.push(f.tour_id); }
    if (f.q) {
      const p = likePattern(f.q);
      where.push("(ulower(cu.full_name) LIKE ? ESCAPE '\\' OR ulower(cu.email) LIKE ? ESCAPE '\\' OR ulower(t.title) LIKE ? ESCAPE '\\' OR ulower(b.contact_phone) LIKE ? ESCAPE '\\')");
      params.push(p, p, p, p);
    }
    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const total = this.db
      .prepare(`SELECT COUNT(*) AS c FROM bookings b JOIN tours t ON t.id = b.tour_id JOIN users cu ON cu.id = b.client_id ${w}`)
      .get(...params).c;
    const items = this.db
      .prepare(`${SELECT_BOOKING} ${w} ORDER BY b.created_at DESC, b.id DESC LIMIT ? OFFSET ?`)
      .all(...params, f.limit, f.offset);
    return { items, total };
  }

  create({ tour_id, client_id, persons, total_price, contact_phone, comment = '' }) {
    const r = this.db
      .prepare('INSERT INTO bookings (tour_id, client_id, persons, total_price, contact_phone, comment) VALUES (?, ?, ?, ?, ?, ?)')
      .run(tour_id, client_id, persons, total_price, contact_phone, comment);
    return this.findById(Number(r.lastInsertRowid));
  }

  setStatus(id, status) {
    this.db.prepare('UPDATE bookings SET status = ? WHERE id = ?').run(status, id);
    return this.findById(id);
  }

  assign(id, managerId) {
    this.db.prepare('UPDATE bookings SET manager_id = ? WHERE id = ?').run(managerId, id);
    return this.findById(id);
  }

  listPayments(bookingId) {
    return this.db.prepare(`SELECT p.id, p.booking_id, p.amount, p.method, p.paid_at, u.full_name AS created_by_name
                            FROM payments p LEFT JOIN users u ON u.id = p.created_by
                            WHERE p.booking_id = ? ORDER BY p.paid_at, p.id`).all(bookingId);
  }

  addPayment({ booking_id, amount, method, created_by }) {
    const r = this.db.prepare('INSERT INTO payments (booking_id, amount, method, created_by) VALUES (?, ?, ?, ?)')
      .run(booking_id, amount, method, created_by);
    return this.db.prepare('SELECT * FROM payments WHERE id = ?').get(Number(r.lastInsertRowid));
  }
}
