// свободные места не храним, а считаем по заявкам
import { buildUpdate, likePattern } from './base.js';

const SELECT_TOUR = `
  SELECT t.id, t.title, t.description, t.country_id, t.hotel_id, t.departure_city, t.start_date, t.nights,
         date(t.start_date, '+' || t.nights || ' days') AS end_date,
         t.meal_type, t.price, t.seats_total, t.is_published, t.created_at, t.updated_at,
         c.name AS country_name, c.visa_required,
         h.name AS hotel_name, h.city AS hotel_city, h.stars AS hotel_stars,
         t.seats_total - COALESCE((SELECT SUM(b.persons) FROM bookings b
                                    WHERE b.tour_id = t.id AND b.status <> 'cancelled'), 0) AS seats_available
  FROM tours t
  JOIN countries c ON c.id = t.country_id
  LEFT JOIN hotels h ON h.id = t.hotel_id`;

// сортировка только из списка, в SQL пользовательскую строку не подставляем
const SORTS = {
  date_asc: 't.start_date ASC, t.id ASC',
  date_desc: 't.start_date DESC, t.id DESC',
  price_asc: 't.price ASC, t.id ASC',
  price_desc: 't.price DESC, t.id DESC',
  new: 't.created_at DESC, t.id DESC',
};
export const TOUR_SORTS = Object.keys(SORTS);

const COLUMNS = ['title', 'description', 'country_id', 'hotel_id', 'departure_city', 'start_date', 'nights',
  'meal_type', 'price', 'seats_total', 'is_published'];

export class TourRepository {
  constructor(db) {
    this.db = db;
  }

  findById(id) {
    return this.db.prepare(`${SELECT_TOUR} WHERE t.id = ?`).get(id);
  }

  list(f) {
    const where = [];
    const params = [];
    if (f.publicOnly) {
      where.push("t.is_published = 1 AND t.start_date >= date('now')");
    }
    if (f.q) {
      const p = likePattern(f.q);
      where.push("(ulower(t.title) LIKE ? ESCAPE '\\' OR ulower(t.description) LIKE ? ESCAPE '\\' OR ulower(h.name) LIKE ? ESCAPE '\\' OR ulower(c.name) LIKE ? ESCAPE '\\' OR ulower(h.city) LIKE ? ESCAPE '\\')");
      params.push(p, p, p, p, p);
    }
    if (f.country_id) { where.push('t.country_id = ?'); params.push(f.country_id); }
    if (f.meal_type) { where.push('t.meal_type = ?'); params.push(f.meal_type); }
    if (f.price_min !== undefined) { where.push('t.price >= ?'); params.push(f.price_min); }
    if (f.price_max !== undefined) { where.push('t.price <= ?'); params.push(f.price_max); }
    if (f.date_from) { where.push('t.start_date >= ?'); params.push(f.date_from); }
    if (f.date_to) { where.push('t.start_date <= ?'); params.push(f.date_to); }
    if (f.departure_city) { where.push('t.departure_city = ?'); params.push(f.departure_city); }

    const w = where.length ? `WHERE ${where.join(' AND ')}` : '';
    const inner = `${SELECT_TOUR} ${w}`;
    const outerWhere = f.only_available ? 'WHERE seats_available > 0' : '';
    const total = this.db.prepare(`SELECT COUNT(*) AS c FROM (${inner}) ${outerWhere}`).get(...params).c;
    const order = SORTS[f.sort] || SORTS.date_asc;
    // во внешнем запросе алиаса t нет, убираем префикс
    const outerOrder = order.replace(/t\./g, '');
    const items = this.db
      .prepare(`SELECT * FROM (${inner}) ${outerWhere} ORDER BY ${outerOrder} LIMIT ? OFFSET ?`)
      .all(...params, f.limit, f.offset);
    return { items, total };
  }

  departureCities() {
    return this.db.prepare('SELECT DISTINCT departure_city FROM tours ORDER BY departure_city').all().map((r) => r.departure_city);
  }

  create(data, userId) {
    const cols = COLUMNS.filter((c) => data[c] !== undefined);
    const r = this.db
      .prepare(`INSERT INTO tours (${cols.join(', ')}, created_by) VALUES (${cols.map(() => '?').join(', ')}, ?)`)
      .run(...cols.map((c) => data[c]), userId);
    return this.findById(Number(r.lastInsertRowid));
  }

  update(id, data) {
    const u = buildUpdate(data, COLUMNS);
    if (!u.empty) this.db.prepare(`UPDATE tours SET ${u.sql} WHERE id = ?`).run(...u.values, id);
    return this.findById(id);
  }

  delete(id) {
    return this.db.prepare('DELETE FROM tours WHERE id = ?').run(id).changes > 0;
  }

  countActiveBookings(id) {
    return this.db.prepare("SELECT COUNT(*) AS c FROM bookings WHERE tour_id = ? AND status <> 'cancelled'").get(id).c;
  }

  countAllBookings(id) {
    return this.db.prepare('SELECT COUNT(*) AS c FROM bookings WHERE tour_id = ?').get(id).c;
  }

  bookedSeats(id) {
    return this.db
      .prepare("SELECT COALESCE(SUM(persons), 0) AS s FROM bookings WHERE tour_id = ? AND status <> 'cancelled'")
      .get(id).s;
  }
}
