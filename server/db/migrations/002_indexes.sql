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
