import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { hashPassword, hashPasswordSync, verifyPassword, signJwt, verifyJwt } from '../../server/lib/security.js';

describe('Хеширование паролей (scrypt)', () => {
  test('хеш не содержит пароль и проверяется', async () => {
    const hash = await hashPassword('Secret123');
    assert.match(hash, /^scrypt\$16384\$8\$1\$/);
    assert.ok(!hash.includes('Secret123'));
    assert.equal(await verifyPassword('Secret123', hash), true);
  });

  test('неверный пароль отклоняется', async () => {
    assert.equal(await verifyPassword('secret123', await hashPassword('Secret123')), false);
  });

  test('для одинаковых паролей генерируются разные хеши (уникальная соль)', async () => {
    assert.notEqual(await hashPassword('Same1234'), await hashPassword('Same1234'));
  });

  test('повреждённый хеш не вызывает исключения', async () => {
    assert.equal(await verifyPassword('x', 'garbage'), false);
    assert.equal(await verifyPassword('x', 'md5$abc'), false);
  });

  test('синхронный вариант (для seed) совместим с асинхронной проверкой', async () => {
    assert.equal(await verifyPassword('Seed1234', hashPasswordSync('Seed1234')), true);
  });
});

describe('JWT (HS256)', () => {
  const secret = 'test-secret';

  test('подписанный токен проверяется и содержит payload', () => {
    const token = signJwt({ sub: 7, role: 'manager' }, secret, 60);
    const p = verifyJwt(token, secret);
    assert.equal(p.sub, 7);
    assert.equal(p.role, 'manager');
    assert.ok(p.exp > p.iat);
  });

  test('токен с чужим секретом отклоняется', () => {
    assert.equal(verifyJwt(signJwt({ sub: 1 }, 'other', 60), secret), null);
  });

  test('изменённый payload отклоняется (подмена роли)', () => {
    const [hdr, , sig] = signJwt({ sub: 1, role: 'client' }, secret, 60).split('.');
    const forged = Buffer.from(JSON.stringify({ sub: 1, role: 'admin', exp: 9999999999 })).toString('base64url');
    assert.equal(verifyJwt(`${hdr}.${forged}.${sig}`, secret), null);
  });

  test('просроченный токен отклоняется', () => {
    assert.equal(verifyJwt(signJwt({ sub: 1 }, secret, -10), secret), null);
  });

  test('алгоритм none не принимается', () => {
    const hdr = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
    const body = Buffer.from(JSON.stringify({ sub: 1, exp: 9999999999 })).toString('base64url');
    assert.equal(verifyJwt(`${hdr}.${body}.`, secret), null);
    // даже с правильной подписью
    const sig = crypto.createHmac('sha256', secret).update(`${hdr}.${body}`).digest('base64url');
    assert.equal(verifyJwt(`${hdr}.${body}.${sig}`, secret), null);
  });

  test('мусорные значения отклоняются', () => {
    for (const t of [undefined, '', 'a.b', 'a.b.c', 123]) assert.equal(verifyJwt(t, secret), null);
  });
});
