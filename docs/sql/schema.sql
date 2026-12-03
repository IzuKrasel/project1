-- 001: основные таблицы
-- свободные места не храним, считаем по bookings

CREATE TABLE users (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT    NOT NULL,
  full_name     TEXT    NOT NULL CHECK (length(full_name) BETWEEN 2 AND 100),
  phone         TEXT,
  role          TEXT    NOT NULL DEFAULT 'client' CHECK (role IN ('client', 'manager', 'admin')),
  is_active     INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
  created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE countries (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  name          TEXT    NOT NULL UNIQUE COLLATE NOCASE CHECK (length(name) BETWEEN 2 AND 60),
  visa_required INTEGER NOT NULL DEFAULT 0 CHECK (visa_required IN (0, 1))
);

CREATE TABLE hotels (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  country_id INTEGER NOT NULL REFERENCES countries(id) ON DELETE RESTRICT,
  name       TEXT    NOT NULL CHECK (length(name) BETWEEN 2 AND 100),
  city       TEXT    NOT NULL CHECK (length(city) BETWEEN 2 AND 60),
  stars      INTEGER NOT NULL CHECK (stars BETWEEN 1 AND 5),
  UNIQUE (country_id, name)
);

CREATE TABLE tours (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  title          TEXT    NOT NULL CHECK (length(title) BETWEEN 3 AND 120),
  description    TEXT    NOT NULL DEFAULT '',
  country_id     INTEGER NOT NULL REFERENCES countries(id) ON DELETE RESTRICT,
  hotel_id       INTEGER REFERENCES hotels(id) ON DELETE SET NULL,
  departure_city TEXT    NOT NULL,
  start_date     TEXT    NOT NULL CHECK (date(start_date) IS NOT NULL),
  nights         INTEGER NOT NULL CHECK (nights BETWEEN 1 AND 60),
  meal_type      TEXT    NOT NULL CHECK (meal_type IN ('RO', 'BB', 'HB', 'FB', 'AI')),
  price          INTEGER NOT NULL CHECK (price >= 0),           -- цена за 1 человека, руб.
  seats_total    INTEGER NOT NULL CHECK (seats_total BETWEEN 1 AND 500),
  is_published   INTEGER NOT NULL DEFAULT 1 CHECK (is_published IN (0, 1)),
  created_by     INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at     TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at     TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE bookings (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  tour_id       INTEGER NOT NULL REFERENCES tours(id) ON DELETE RESTRICT,
  client_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE RESTRICT,
  manager_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  persons       INTEGER NOT NULL CHECK (persons BETWEEN 1 AND 10),
  total_price   INTEGER NOT NULL CHECK (total_price >= 0),
  status        TEXT    NOT NULL DEFAULT 'new'
                CHECK (status IN ('new', 'confirmed', 'paid', 'completed', 'cancelled')),
  contact_phone TEXT    NOT NULL,
  comment       TEXT    NOT NULL DEFAULT '',
  created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE payments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  amount     INTEGER NOT NULL CHECK (amount > 0),
  method     TEXT    NOT NULL CHECK (method IN ('card', 'cash', 'transfer')),
  paid_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL
);

CREATE TABLE audit_log (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id    INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action     TEXT    NOT NULL,
  entity     TEXT    NOT NULL,
  entity_id  INTEGER,
  details    TEXT    NOT NULL DEFAULT '',
  created_at TEXT    NOT NULL DEFAULT (datetime('now'))
);
-- 002: индексы (email уже есть из-за UNIQUE)

-- каталог
CREATE INDEX idx_tours_country    ON tours(country_id);
CREATE INDEX idx_tours_start_date ON tours(start_date);
CREATE INDEX idx_tours_price      ON tours(price);
CREATE INDEX idx_tours_title      ON tours(title COLLATE NOCASE);
CREATE INDEX idx_tours_published  ON tours(is_published, start_date);

CREATE INDEX idx_hotels_country   ON hotels(country_id);

-- заявки
CREATE INDEX idx_bookings_client  ON bookings(client_id);
CREATE INDEX idx_bookings_tour    ON bookings(tour_id, status);
CREATE INDEX idx_bookings_status  ON bookings(status, created_at);
CREATE INDEX idx_bookings_manager ON bookings(manager_id);

CREATE INDEX idx_payments_booking ON payments(booking_id);
CREATE INDEX idx_audit_created    ON audit_log(created_at);
-- 003: updated_at обновляется сам
CREATE TRIGGER trg_users_updated AFTER UPDATE ON users
FOR EACH ROW WHEN NEW.updated_at = OLD.updated_at
BEGIN
  UPDATE users SET updated_at = datetime('now') WHERE id = NEW.id;
END;

CREATE TRIGGER trg_tours_updated AFTER UPDATE ON tours
FOR EACH ROW WHEN NEW.updated_at = OLD.updated_at
BEGIN
  UPDATE tours SET updated_at = datetime('now') WHERE id = NEW.id;
END;

CREATE TRIGGER trg_bookings_updated AFTER UPDATE ON bookings
FOR EACH ROW WHEN NEW.updated_at = OLD.updated_at
BEGIN
  UPDATE bookings SET updated_at = datetime('now') WHERE id = NEW.id;
END;
