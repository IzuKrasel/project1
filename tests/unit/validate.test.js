import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { validate, pagination } from '../../server/lib/validate.js';
import { HttpError } from '../../server/lib/errors.js';

const schema = {
  email: { type: 'email', required: true },
  name: { type: 'string', required: true, min: 2, max: 10 },
  age: { type: 'int', min: 18, max: 99 },
  meal: { type: 'string', enum: ['AI', 'BB'] },
  date: { type: 'date' },
  active: { type: 'bool', default: 1 },
  phone: { type: 'phone' },
};

const errorsOf = (fn) => {
  try { fn(); } catch (e) { assert.ok(e instanceof HttpError); assert.equal(e.status, 400); return e.details; }
  assert.fail('ожидалась ошибка валидации');
};

describe('validate()', () => {
  test('корректные данные очищаются и нормализуются', () => {
    const out = validate({ email: '  User@Mail.RU ', name: ' Анна ', age: '25', meal: 'AI', date: '2027-02-28', phone: '+7 (900) 123-45-67' }, schema);
    assert.deepEqual(out, { email: 'user@mail.ru', name: 'Анна', age: 25, meal: 'AI', date: '2027-02-28', active: 1, phone: '+7 (900) 123-45-67' });
  });

  test('обязательные поля и сообщения по каждому полю', () => {
    const d = errorsOf(() => validate({}, schema));
    assert.equal(d.email, 'обязательное поле');
    assert.equal(d.name, 'обязательное поле');
  });

  test('проверка формата, диапазонов и перечислений', () => {
    const d = errorsOf(() => validate({ email: 'bad', name: 'A', age: 17, meal: 'XX', date: '2027-02-30', phone: 'abc' }, schema));
    assert.deepEqual(Object.keys(d).sort(), ['age', 'date', 'email', 'meal', 'name', 'phone']);
  });

  test('дробные и нечисловые значения для int отклоняются', () => {
    assert.ok(errorsOf(() => validate({ email: 'a@b.ru', name: 'Ок', age: 20.5 }, schema)).age);
    assert.ok(errorsOf(() => validate({ email: 'a@b.ru', name: 'Ок', age: '1e9x' }, schema)).age);
  });

  test('лишние поля отбрасываются (защита от mass assignment)', () => {
    const out = validate({ email: 'a@b.ru', name: 'Ок', role: 'admin', is_admin: true }, schema);
    assert.equal(out.role, undefined);
    assert.equal(out.is_admin, undefined);
  });

  test('partial: обязательность не проверяется, значения по умолчанию не подставляются', () => {
    assert.deepEqual(validate({ age: 30 }, schema, { partial: true }), { age: 30 });
  });

  test('не-объект отклоняется', () => {
    for (const v of [null, [], 'str', 5]) assert.throws(() => validate(v, schema), HttpError);
  });

  test('строка не может быть подменена объектом/массивом', () => {
    assert.ok(errorsOf(() => validate({ email: 'a@b.ru', name: { $gt: '' } }, schema)).name);
  });
});

describe('pagination()', () => {
  test('значения по умолчанию', () => assert.deepEqual(pagination({}), { page: 1, limit: 10, offset: 0 }));
  test('вычисление смещения', () => assert.deepEqual(pagination({ page: '3', limit: '20' }), { page: 3, limit: 20, offset: 40 }));
  test('ограничение limit и некорректные значения', () => {
    assert.equal(pagination({ limit: '100000' }).limit, 100);
    assert.equal(pagination({ page: '-5' }).page, 1);
    assert.equal(pagination({ page: 'abc' }).page, 1);
  });
});
