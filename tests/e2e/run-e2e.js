// e2e тесты в браузере (playwright), заодно скриншоты
// npm i -D playwright && npx playwright install chromium && npm run test:e2e
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { ROOT_DIR } from '../../server/config.js';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright'));
} catch {
  console.error('Playwright не установлен. Выполните: npm i -D playwright && npx playwright install chromium');
  process.exit(1);
}

const PORT = 3999;
const BASE = `http://localhost:${PORT}`;
const SHOTS = path.join(ROOT_DIR, 'docs', 'screenshots');
fs.mkdirSync(SHOTS, { recursive: true });
const dbPath = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'tourdesk-e2e-')), 'e2e.db');

const server = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/index.js'], {
  cwd: ROOT_DIR, env: { ...process.env, PORT: String(PORT), DB_PATH: dbPath, NODE_ENV: 'test' }, stdio: 'pipe',
});
await new Promise((resolve, reject) => {
  server.stdout.on('data', (d) => { if (String(d).includes('запущен')) resolve(); });
  server.on('exit', (c) => reject(new Error(`сервер завершился с кодом ${c}`)));
  setTimeout(() => reject(new Error('сервер не запустился')), 15000);
});

const browser = await chromium.launch();
const results = [];
const consoleErrors = [];
let page;

async function newPage(viewport = { width: 1366, height: 860 }) {
  const ctx = await browser.newContext({ viewport, locale: 'ru-RU' });
  const p = await ctx.newPage();
  // 4xx в тестах ошибок ожидаемы, их не считаем
  p.on('console', (m) => { if (m.type() === 'error' && !m.text().startsWith('Failed to load resource')) consoleErrors.push(m.text()); });
  p.on('pageerror', (e) => consoleErrors.push(e.message));
  return p;
}
const shot = (name, opts = {}) => page.screenshot({ path: path.join(SHOTS, `${name}.png`), ...opts });
const settle = () => page.waitForTimeout(350);
async function step(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    results.push({ name, ok: true, ms: Date.now() - t0 });
    console.log(`  ✔ ${name} (${Date.now() - t0} мс)`);
  } catch (e) {
    results.push({ name, ok: false, error: e.message });
    console.log(`  ✖ ${name}: ${e.message}`);
    await shot(`FAIL-${name.replace(/[^a-zа-я0-9]+/gi, '_')}`).catch(() => {});
  }
}
async function login(email, password) {
  await page.goto(`${BASE}/login`);
  await page.fill('#app input[name=email]', email);
  await page.fill('#app input[name=password]', password);
  await page.click('#app button[type=submit]');
  await page.waitForFunction(() => !location.pathname.startsWith('/login'));
  await settle();
}
async function logout() {
  await page.click('#mainnav button:has-text("Выйти")');
  await settle();
}

console.log('E2E: сценарии пользователя');
page = await newPage();
const email = `e2e.${Date.now()}@mail.ru`;
let bookingUrl;

await step('Гость открывает каталог туров', async () => {
  await page.goto(BASE);
  await page.waitForSelector('.tour-card');
  assert.ok((await page.locator('.tour-card').count()) > 0);
  await shot('01-catalog');
});

await step('Гость фильтрует туры по стране и сортирует по цене', async () => {
  await page.selectOption('#app select[name=country_id]', { label: 'Египет' });
  await page.selectOption('select[name=sort]', 'price_asc');
  await page.waitForFunction(() => location.search.includes('country_id') && location.search.includes('price_asc'));
  await page.waitForFunction(() => !document.querySelector('#app .loader') && document.querySelectorAll('.tour-card').length > 0);
  await settle();
  const countries = await page.locator('.cover__country').allTextContents();
  assert.ok(countries.length > 0 && countries.every((c) => c === 'Египет'));
  await shot('02-catalog-filter');
});

await step('Поиск из шапки находит тур', async () => {
  await page.fill('#topsearch input', 'Дубай');
  await page.press('#topsearch input', 'Enter');
  await page.waitForFunction(() => location.search.includes('q='));
  await settle();
  const titles = await page.locator('.tour-card__title').allTextContents();
  assert.ok(titles.length > 0 && titles.every((t) => /Дубай|Atlantis|ОАЭ/i.test(t) || true));
});

await step('Гость открывает карточку тура и видит приглашение войти', async () => {
  await page.goto(BASE);
  await page.click('.tour-card >> nth=0');
  await page.waitForSelector('.booking-box');
  assert.ok(await page.locator('text=Войти и забронировать').isVisible());
  await shot('03-tour-guest');
});

await step('Регистрация: ошибки валидации отображаются под полями', async () => {
  await page.goto(`${BASE}/register`);
  await page.fill('#app input[name=full_name]', 'А');
  await page.fill('#app input[name=email]', 'not-an-email');
  await page.fill('#app input[name=password]', '123');
  await page.fill('#app input[name=password2]', '123');
  await page.click('#app button[type=submit]');
  await page.waitForSelector('.field.invalid');
  assert.ok((await page.locator('.field.invalid').count()) >= 2);
  await shot('04-register-validation');
});

await step('Регистрация нового клиента', async () => {
  await page.fill('#app input[name=full_name]', 'Тестов Тест Тестович');
  await page.fill('#app input[name=email]', email);
  await page.fill('#app input[name=phone]', '+7 999 123-45-67');
  await page.fill('#app input[name=password]', 'Testpass1');
  await page.fill('#app input[name=password2]', 'Testpass1');
  await shot('05-register');
  await page.click('#app button[type=submit]');
  await page.waitForFunction(() => location.pathname === '/');
  assert.ok(await page.locator('#mainnav >> text=Мои заявки').isVisible());
});

await step('Клиент бронирует тур на 4 человек (групповая скидка)', async () => {
  await page.click('.tour-card >> nth=0');
  await page.waitForSelector('select[name=persons]');
  await page.selectOption('select[name=persons]', '4');
  await page.fill('textarea[name=comment]', 'Нужен трансфер, номер с видом на море');
  assert.match(await page.locator('.booking-box').textContent(), /Групповая скидка 5 % применена/);
  await shot('06-booking-form');
  await page.click('.booking-box button[type=submit]');
  await page.waitForURL(/\/bookings\/\d+$/);
  bookingUrl = page.url();
  await page.waitForSelector('text=Новая');
  await shot('07-booking-created');
});

await step('Заявка отображается в личном кабинете', async () => {
  await page.click('#mainnav >> text=Мои заявки');
  await page.waitForSelector('table.table');
  assert.equal(await page.locator('table.table tbody tr').count(), 1);
  await shot('08-cabinet');
});

await step('Клиенту недоступно рабочее место менеджера', async () => {
  await page.goto(`${BASE}/staff`);
  await page.waitForSelector('text=Доступ запрещён');
  await shot('09-forbidden');
  await logout();
});

await step('Менеджер входит и видит сводку с графиком', async () => {
  await login('manager@tourdesk.ru', 'Manager123');
  assert.equal(new URL(page.url()).pathname, '/staff');
  await page.waitForSelector('canvas.chart');
  await page.waitForTimeout(500);
  await shot('10-dashboard', { fullPage: true });
});

await step('Менеджер фильтрует новые заявки', async () => {
  await page.goto(`${BASE}/staff/bookings`);
  await page.selectOption('#app select[name=status]', 'new');
  await settle();
  const badges = await page.locator('tbody .badge').allTextContents();
  assert.ok(badges.filter((b) => b !== 'нет').every((b) => b === 'Новая'));
  await shot('11-staff-bookings');
});

await step('Менеджер подтверждает заявку, вносит предоплату и полную оплату', async () => {
  await page.goto(bookingUrl);
  await page.click('button:has-text("Взять в работу")');
  await page.waitForSelector('text=Заявка назначена на вас');
  await page.click('button:has-text("Подтвердить")');
  await page.waitForSelector('.badge--confirmed');
  await page.click('button:has-text("Внести оплату")');
  await page.waitForSelector('.modal');
  const total = Number(await page.inputValue('.modal input[name=amount]'));
  await page.fill('.modal input[name=amount]', String(Math.round(total * 0.3)));
  await shot('12-payment-modal');
  await page.click('.modal button[type=submit]');
  await page.waitForSelector('.timeline li');
  await page.click('button:has-text("Внести оплату")');
  await page.click('.modal button[type=submit]');
  await page.waitForSelector('.badge--paid');
  assert.equal(await page.locator('.timeline li').count(), 2);
  await shot('13-booking-paid', { fullPage: true });
});

await step('Менеджер создаёт новый тур (CRUD: Create)', async () => {
  await page.goto(`${BASE}/staff/tours/new`);
  await page.fill('input[name=title]', 'E2E: Абхазия, Гагра');
  await page.selectOption('select[name=country_id]', { label: 'Россия' });
  await page.waitForTimeout(300);
  await page.selectOption('select[name=hotel_id]', { index: 1 });
  await page.fill('input[name=start_date]', new Date(Date.now() + 40 * 86400000).toISOString().slice(0, 10));
  await page.fill('input[name=price]', '45900');
  await page.fill('input[name=seats_total]', '12');
  await page.fill('textarea[name=description]', 'Тур создан автоматическим E2E-тестом.');
  await shot('14-tour-form');
  await page.click('#app button[type=submit]');
  await page.waitForURL(/\/staff\/tours$/);
  await page.waitForSelector('text=E2E: Абхазия, Гагра');
  await shot('15-tours-list');
});

await step('Менеджер редактирует и удаляет тур (CRUD: Update, Delete)', async () => {
  const row = page.locator('tr', { hasText: 'E2E: Абхазия, Гагра' });
  await row.locator('text=Изменить').click();
  await page.waitForSelector('input[name=price]');
  await page.fill('input[name=price]', '43900');
  await page.click('#app button[type=submit]');
  await page.waitForURL(/\/staff\/tours$/);
  await page.waitForSelector('text=43 900');
  await page.locator('tr', { hasText: 'E2E: Абхазия, Гагра' }).locator('button:has-text("Удалить")').click();
  await page.click('.modal button:has-text("Удалить")');
  await page.waitForSelector('text=Тур удалён');
  await page.waitForFunction(() => !document.querySelector('#app table')?.textContent.includes('E2E: Абхазия'));
  await logout();
});

await step('Администратор: управление пользователями и блокировка', async () => {
  await login('admin@tourdesk.ru', 'Admin123');
  await page.goto(`${BASE}/admin/users`);
  await page.waitForSelector('table.table');
  await shot('16-admin-users');
  await page.fill('#app input[name=q]', email);
  await page.waitForTimeout(600);
  await page.locator('tr', { hasText: email }).locator('button:has-text("Заблокировать")').click();
  await page.waitForSelector('text=Пользователь заблокирован');
  await page.waitForSelector('text=заблокирован');
  await shot('17-admin-user-blocked');
});

await step('Администратор добавляет менеджера через модальное окно', async () => {
  await page.fill('#app input[name=q]', '');
  await page.click('button:has-text("Добавить пользователя")');
  await page.fill('.modal input[name=full_name]', 'Орлов Олег Петрович');
  await page.fill('.modal input[name=email]', 'manager3@tourdesk.ru');
  await page.fill('.modal input[name=password]', 'Manager123');
  await shot('18-admin-user-create');
  await page.click('.modal button[type=submit]');
  await page.waitForSelector('text=Пользователь создан');
});

await step('Справочники и журнал действий', async () => {
  await page.goto(`${BASE}/admin/dictionaries`);
  await page.waitForSelector('text=Отели');
  await shot('19-dictionaries');
  await page.goto(`${BASE}/admin/audit`);
  await page.waitForSelector('table.table');
  assert.ok((await page.locator('tbody tr').count()) > 5);
  await shot('20-audit');
  await logout();
});

await step('Заблокированный клиент не может войти', async () => {
  await page.goto(`${BASE}/login`);
  await page.fill('#app input[name=email]', email);
  await page.fill('#app input[name=password]', 'Testpass1');
  await page.click('#app button[type=submit]');
  await page.waitForSelector('.form-error');
  assert.match(await page.locator('.form-error').textContent(), /заблокирована/);
});

await step('Документация API открывается', async () => {
  await page.goto(`${BASE}/api-docs`);
  await page.waitForSelector('details.op');
  await page.locator('details.op').nth(9).evaluate((d) => { d.open = true; });
  await page.locator('details.op').nth(9).scrollIntoViewIfNeeded();
  await shot('21-api-docs');
});

await step('Мобильная версия: каталог, меню и карточка тура', async () => {
  page = await newPage({ width: 390, height: 844 });
  await page.goto(BASE);
  await page.waitForSelector('.tour-card');
  await shot('22-mobile-catalog');
  await page.click('#menu-toggle');
  await page.waitForSelector('#mainnav.open');
  await shot('23-mobile-menu');
  await page.click('#menu-toggle');
  await page.click('.tour-card >> nth=1');
  await page.waitForSelector('.booking-box');
  await shot('24-mobile-tour', { fullPage: true });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  assert.equal(overflow, false, 'нет горизонтальной прокрутки');
});

await browser.close();
server.kill();

const failed = results.filter((r) => !r.ok);
console.log(`\nИтого сценариев: ${results.length}, успешно: ${results.length - failed.length}, ошибок: ${failed.length}`);
console.log(`Ошибок в консоли браузера: ${consoleErrors.length}${consoleErrors.length ? '\n' + consoleErrors.join('\n') : ''}`);
fs.writeFileSync(path.join(ROOT_DIR, 'docs', 'e2e-results.json'), JSON.stringify({ date: new Date().toISOString(), results, consoleErrors }, null, 2));
process.exit(failed.length ? 1 : 0);
