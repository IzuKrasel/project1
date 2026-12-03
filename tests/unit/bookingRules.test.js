import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { calcTotalPrice, canTransition, allowedTransitions, statusAfterPayment } from '../../server/services/bookingRules.js';

describe('calcTotalPrice()', () => {
  test('без скидки до 3 человек', () => {
    assert.equal(calcTotalPrice(100000, 1), 100000);
    assert.equal(calcTotalPrice(100000, 3), 300000);
  });
  test('скидка 5 % для групп от 4 человек', () => {
    assert.equal(calcTotalPrice(100000, 4), 380000);
    assert.equal(calcTotalPrice(96300, 4), 365940);
  });
  test('округление до рубля', () => assert.equal(calcTotalPrice(33333, 5), Math.round(166665 * 0.95)));
  test('некорректные аргументы', () => {
    assert.throws(() => calcTotalPrice(-1, 1), RangeError);
    assert.throws(() => calcTotalPrice(100, 0), RangeError);
    assert.throws(() => calcTotalPrice(100.5, 1), RangeError);
  });
});

describe('canTransition() - жизненный цикл заявки', () => {
  test('менеджер проходит весь цикл', () => {
    const steps = [['new', 'confirmed'], ['confirmed', 'paid'], ['paid', 'completed']];
    for (const [from, to] of steps) assert.equal(canTransition({ from, to, role: 'manager' }), true, `${from}→${to}`);
  });
  test('недопустимые переходы запрещены всем', () => {
    for (const role of ['client', 'manager', 'admin']) {
      assert.equal(canTransition({ from: 'new', to: 'completed', role, isOwner: true }), false);
      assert.equal(canTransition({ from: 'cancelled', to: 'new', role, isOwner: true }), false);
      assert.equal(canTransition({ from: 'completed', to: 'cancelled', role, isOwner: true }), false);
    }
  });
  test('клиент может отменить только свою неоплаченную заявку до начала тура', () => {
    assert.equal(canTransition({ from: 'new', to: 'cancelled', role: 'client', isOwner: true }), true);
    assert.equal(canTransition({ from: 'confirmed', to: 'cancelled', role: 'client', isOwner: true }), true);
    assert.equal(canTransition({ from: 'new', to: 'cancelled', role: 'client', isOwner: false }), false);
    assert.equal(canTransition({ from: 'paid', to: 'cancelled', role: 'client', isOwner: true }), false);
    assert.equal(canTransition({ from: 'new', to: 'cancelled', role: 'client', isOwner: true, tourStarted: true }), false);
    assert.equal(canTransition({ from: 'new', to: 'confirmed', role: 'client', isOwner: true }), false);
  });
  test('гость не может менять статусы', () => assert.equal(canTransition({ from: 'new', to: 'cancelled', role: undefined }), false));
  test('allowedTransitions возвращает копию', () => {
    const a = allowedTransitions('new');
    a.push('hack');
    assert.deepEqual(allowedTransitions('new'), ['confirmed', 'cancelled']);
    assert.deepEqual(allowedTransitions('unknown'), []);
  });
});

describe('statusAfterPayment()', () => {
  test('полная оплата → paid', () => assert.equal(statusAfterPayment('confirmed', 1000, 1000), 'paid'));
  test('частичная оплата не меняет статус', () => assert.equal(statusAfterPayment('confirmed', 300, 1000), 'confirmed'));
  test('отменённая заявка не становится оплаченной', () => assert.equal(statusAfterPayment('cancelled', 1000, 1000), 'cancelled'));
});
