import { buildUpdate } from './base.js';

export class DictionaryRepository {
  constructor(db) {
    this.db = db;
  }

  // страны
  listCountries() {
    return this.db.prepare(`
      SELECT c.id, c.name, c.visa_required,
             (SELECT COUNT(*) FROM tours t WHERE t.country_id = c.id) AS tours_count,
             (SELECT COUNT(*) FROM hotels h WHERE h.country_id = c.id) AS hotels_count
      FROM countries c ORDER BY c.name`).all();
  }

  findCountry(id) {
    return this.db.prepare('SELECT id, name, visa_required FROM countries WHERE id = ?').get(id);
  }

  countryNameTaken(name, exceptId = 0) {
    return !!this.db.prepare('SELECT 1 FROM countries WHERE ulower(name) = ulower(?) AND id <> ?').get(name, exceptId);
  }

  createCountry({ name, visa_required = 0 }) {
    const r = this.db.prepare('INSERT INTO countries (name, visa_required) VALUES (?, ?)').run(name, visa_required);
    return this.findCountry(Number(r.lastInsertRowid));
  }

  updateCountry(id, data) {
    const u = buildUpdate(data, ['name', 'visa_required']);
    if (!u.empty) this.db.prepare(`UPDATE countries SET ${u.sql} WHERE id = ?`).run(...u.values, id);
    return this.findCountry(id);
  }

  countryInUse(id) {
    return !!this.db.prepare(
      'SELECT 1 FROM tours WHERE country_id = ? UNION ALL SELECT 1 FROM hotels WHERE country_id = ? LIMIT 1',
    ).get(id, id);
  }

  deleteCountry(id) {
    return this.db.prepare('DELETE FROM countries WHERE id = ?').run(id).changes > 0;
  }

  // отели
  listHotels(countryId) {
    const base = `SELECT h.id, h.name, h.city, h.stars, h.country_id, c.name AS country_name
                  FROM hotels h JOIN countries c ON c.id = h.country_id`;
    return countryId
      ? this.db.prepare(`${base} WHERE h.country_id = ? ORDER BY h.name`).all(countryId)
      : this.db.prepare(`${base} ORDER BY c.name, h.name`).all();
  }

  findHotel(id) {
    return this.db.prepare(`SELECT h.id, h.name, h.city, h.stars, h.country_id, c.name AS country_name
                            FROM hotels h JOIN countries c ON c.id = h.country_id WHERE h.id = ?`).get(id);
  }

  hotelNameTaken(countryId, name, exceptId = 0) {
    return !!this.db.prepare('SELECT 1 FROM hotels WHERE country_id = ? AND ulower(name) = ulower(?) AND id <> ?').get(countryId, name, exceptId);
  }

  createHotel({ country_id, name, city, stars }) {
    const r = this.db.prepare('INSERT INTO hotels (country_id, name, city, stars) VALUES (?, ?, ?, ?)').run(country_id, name, city, stars);
    return this.findHotel(Number(r.lastInsertRowid));
  }

  updateHotel(id, data) {
    const u = buildUpdate(data, ['country_id', 'name', 'city', 'stars']);
    if (!u.empty) this.db.prepare(`UPDATE hotels SET ${u.sql} WHERE id = ?`).run(...u.values, id);
    return this.findHotel(id);
  }

  deleteHotel(id) {
    return this.db.prepare('DELETE FROM hotels WHERE id = ?').run(id).changes > 0;
  }
}
