// статистика для сводки и журнал действий
export class StatsRepository {
  constructor(db) {
    this.db = db;
  }

  summary() {
    const db = this.db;
    const byStatus = db.prepare('SELECT status, COUNT(*) AS count FROM bookings GROUP BY status').all();
    const totals = db.prepare(`
      SELECT
        (SELECT COUNT(*) FROM tours WHERE is_published = 1 AND start_date >= date('now')) AS active_tours,
        (SELECT COUNT(*) FROM users WHERE role = 'client') AS clients,
        (SELECT COUNT(*) FROM bookings WHERE status = 'new') AS new_bookings,
        (SELECT COUNT(*) FROM bookings WHERE manager_id IS NULL AND status NOT IN ('cancelled','completed')) AS unassigned,
        (SELECT COALESCE(SUM(amount), 0) FROM payments) AS revenue,
        (SELECT COALESCE(SUM(amount), 0) FROM payments WHERE paid_at >= date('now', 'start of month')) AS revenue_month`).get();
    const revenueByMonth = db.prepare(`
      SELECT strftime('%Y-%m', paid_at) AS month, SUM(amount) AS amount, COUNT(*) AS payments
      FROM payments WHERE paid_at >= date('now', 'start of month', '-11 months')
      GROUP BY month ORDER BY month`).all();
    const topCountries = db.prepare(`
      SELECT c.name AS country, COUNT(b.id) AS bookings, COALESCE(SUM(b.persons), 0) AS tourists,
             COALESCE(SUM(b.total_price), 0) AS amount
      FROM bookings b JOIN tours t ON t.id = b.tour_id JOIN countries c ON c.id = t.country_id
      WHERE b.status <> 'cancelled'
      GROUP BY c.id ORDER BY amount DESC LIMIT 5`).all();
    const managers = db.prepare(`
      SELECT u.id, u.full_name, COUNT(b.id) AS bookings,
             SUM(CASE WHEN b.status IN ('paid','completed') THEN 1 ELSE 0 END) AS paid,
             COALESCE(SUM(CASE WHEN b.status IN ('paid','completed') THEN b.total_price END), 0) AS amount
      FROM users u LEFT JOIN bookings b ON b.manager_id = u.id
      WHERE u.role IN ('manager', 'admin')
      GROUP BY u.id ORDER BY amount DESC`).all();
    const upcoming = db.prepare(`
      SELECT t.id, t.title, t.start_date, t.seats_total,
             t.seats_total - COALESCE((SELECT SUM(persons) FROM bookings b WHERE b.tour_id = t.id AND b.status <> 'cancelled'), 0) AS seats_available
      FROM tours t WHERE t.start_date BETWEEN date('now') AND date('now', '+14 days')
      ORDER BY t.start_date LIMIT 10`).all();
    return { totals, byStatus, revenueByMonth, topCountries, managers, upcoming };
  }

  log({ userId, action, entity, entityId = null, details = '' }) {
    this.db.prepare('INSERT INTO audit_log (user_id, action, entity, entity_id, details) VALUES (?, ?, ?, ?, ?)')
      .run(userId ?? null, action, entity, entityId, typeof details === 'string' ? details : JSON.stringify(details));
  }

  listAudit({ limit, offset, entity }) {
    const w = entity ? 'WHERE a.entity = ?' : '';
    const params = entity ? [entity] : [];
    const total = this.db.prepare(`SELECT COUNT(*) AS c FROM audit_log a ${w}`).get(...params).c;
    const items = this.db.prepare(`
      SELECT a.id, a.action, a.entity, a.entity_id, a.details, a.created_at, u.full_name AS user_name, u.email AS user_email
      FROM audit_log a LEFT JOIN users u ON u.id = a.user_id ${w}
      ORDER BY a.id DESC LIMIT ? OFFSET ?`).all(...params, limit, offset);
    return { items, total };
  }
}
