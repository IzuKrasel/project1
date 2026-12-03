import { test, describe, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer, futureDate } from '../helpers.js';

describe('API: туры (каталог и CRUD)', () => {
  let s, manager, client;
  before(async () => {
    s = await startTestServer();
    manager = await s.login('manager@tourdesk.ru', 'Manager123');
    client = await s.login('client@tourdesk.ru', 'Client123');
  });
  after(() => s.close());

  const newTour = (extra = {}) => ({ title: 'Тестовый тур', country_id: 1, hotel_id: 1, departure_city: 'Москва',
    start_date: futureDate(30), nights: 7, meal_type: 'AI', price: 100000, seats_total: 10, ...extra });

  test('гость видит только опубликованные будущие туры с пагинацией', async () => {
    const r = await s.get('/api/tours?limit=5');
    assert.equal(r.status, 200);
    assert.equal(r.data.items.length, 5);
    assert.ok(r.data.total > 5);
    assert.equal(r.data.pages, Math.ceil(r.data.total / 5));
    const all = await s.get('/api/tours?limit=100');
    const today = new Date().toISOString().slice(0, 10);
    assert.ok(all.data.items.every((t) => t.is_published === 1 && t.start_date >= today));
  });

  test('сотрудник с scope=all видит черновики и прошедшие туры', async () => {
    const pub = await s.get('/api/tours?limit=100');
    const all = await s.get('/api/tours?limit=100&scope=all', { token: manager });
    assert.ok(all.data.total > pub.data.total);
    const asClient = await s.get('/api/tours?limit=100&scope=all', { token: client });
    assert.equal(asClient.data.total, pub.data.total, 'клиенту scope=all не даёт доступа к черновикам');
  });

  test('фильтры: страна, цена, питание, поиск; сортировка по цене', async () => {
    const r = await s.get('/api/tours?country_id=1&price_max=150000&meal_type=AI&sort=price_asc');
    assert.ok(r.data.items.length > 0);
    assert.ok(r.data.items.every((t) => t.country_id === 1 && t.price <= 150000 && t.meal_type === 'AI'));
    const prices = r.data.items.map((t) => t.price);
    assert.deepEqual(prices, [...prices].sort((a, b) => a - b));
    const search = await s.get(`/api/tours?q=${encodeURIComponent('хургада')}`);
    assert.ok(search.data.items.length >= 1);
  });

  test('некорректный фильтр → 400', async () => {
    assert.equal((await s.get('/api/tours?sort=DROP')).status, 400);
    assert.equal((await s.get('/api/tours?date_from=2027-13-45')).status, 400);
  });

  test('SQL-инъекция в поиске безопасна', async () => {
    const r = await s.get(`/api/tours?q=${encodeURIComponent("' OR 1=1; DROP TABLE tours; --")}`);
    assert.equal(r.status, 200);
    assert.equal(r.data.total, 0);
    assert.ok(s.db.prepare('SELECT COUNT(*) AS c FROM tours').get().c > 0, 'таблица на месте');
  });

  test('права: гость 401, клиент 403 при создании тура', async () => {
    assert.equal((await s.post('/api/tours', newTour())).status, 401);
    assert.equal((await s.post('/api/tours', newTour(), { token: client })).status, 403);
  });

  test('CRUD тура менеджером', async () => {
    const created = await s.post('/api/tours', newTour(), { token: manager });
    assert.equal(created.status, 201);
    assert.equal(created.data.seats_available, 10);
    assert.equal(created.data.end_date, futureDate(37));
    const id = created.data.id;

    const read = await s.get(`/api/tours/${id}`);
    assert.equal(read.data.title, 'Тестовый тур');

    const upd = await s.put(`/api/tours/${id}`, { price: 90000, is_published: false }, { token: manager });
    assert.equal(upd.status, 200);
    assert.equal(upd.data.price, 90000);
    assert.equal((await s.get(`/api/tours/${id}`)).status, 404, 'неопубликованный тур скрыт от гостя');
    assert.equal((await s.get(`/api/tours/${id}`, { token: manager })).status, 200);

    assert.equal((await s.del(`/api/tours/${id}`, { token: manager })).status, 204);
    assert.equal((await s.get(`/api/tours/${id}`, { token: manager })).status, 404);
  });

  test('валидация тура: отель из другой страны, отрицательная цена', async () => {
    const r = await s.post('/api/tours', newTour({ country_id: 2, hotel_id: 1, price: -5 }), { token: manager });
    assert.equal(r.status, 400);
    assert.ok(r.data.details.price);
    const r2 = await s.post('/api/tours', newTour({ country_id: 2, hotel_id: 1 }), { token: manager });
    assert.equal(r2.data.details.hotel_id, 'отель находится в другой стране');
  });

  test('нельзя удалить тур с заявками и уменьшить места ниже забронированных', async () => {
    const tourId = s.db.prepare('SELECT tour_id FROM bookings LIMIT 1').get().tour_id;
    assert.equal((await s.del(`/api/tours/${tourId}`, { token: manager })).status, 409);
    const booked = s.db.prepare("SELECT SUM(persons) AS p FROM bookings WHERE tour_id = ? AND status <> 'cancelled'").get(tourId).p;
    if (booked > 1) {
      const r = await s.put(`/api/tours/${tourId}`, { seats_total: booked - 1 }, { token: manager });
      assert.equal(r.status, 400);
    }
  });

  test('XSS-строка сохраняется как текст (экранирование на клиенте)', async () => {
    const r = await s.post('/api/tours', newTour({ title: '<img src=x onerror=alert(1)>' }), { token: manager });
    assert.equal(r.status, 201);
    assert.equal(r.data.title, '<img src=x onerror=alert(1)>');
    assert.match(r.headers.get('content-type'), /application\/json/);
  });
});
