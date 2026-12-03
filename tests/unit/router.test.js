import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { Router } from '../../server/lib/router.js';
import { likePattern, buildUpdate } from '../../server/repositories/base.js';

describe('Router', () => {
  const r = new Router();
  const a = () => 'a', b = () => 'b';
  r.get('/api/tours/meta', a).get('/api/tours/:id', b).put('/api/tours/:id', a);

  test('статический маршрут приоритетнее параметрического', () => assert.equal(r.match('GET', '/api/tours/meta').handlers[0], a));
  test('параметры извлекаются и декодируются', () => assert.deepEqual(r.match('GET', '/api/tours/%31%32').params, { id: '12' }));
  test('завершающий слэш допускается', () => assert.ok(r.match('GET', '/api/tours/5/').handlers));
  test('неизвестный путь → null', () => assert.equal(r.match('GET', '/api/nothing'), null));
  test('известный путь с другим методом → 405', () => assert.deepEqual(r.match('DELETE', '/api/tours/5'), { methodNotAllowed: true }));
});

describe('Помощники SQL', () => {
  test('likePattern экранирует спецсимволы LIKE', () => {
    assert.equal(likePattern('50%_OFF\\'), '%50\\%\\_off\\\\%');
  });
  test('buildUpdate пропускает колонки не из белого списка', () => {
    const u = buildUpdate({ title: 'x', 'id = 1; DROP TABLE users; --': 1, price: 5 }, ['title', 'price']);
    assert.equal(u.sql, 'title = ?, price = ?');
    assert.deepEqual(u.values, ['x', 5]);
  });
});
