// хелперы для интерфейса
// данные выводим через textContent, не innerHTML (XSS)

// создаёт элемент: h('div', { class: 'x', onclick: fn }, 'текст', ...дочерние)
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else if (k === 'style') el.style.cssText = v; // атрибут style блокирует CSP, а так можно
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function mount(container, ...children) {
  container.replaceChildren();
  append(container, children);
}

// форматирование
const money = new Intl.NumberFormat('ru-RU', { style: 'currency', currency: 'RUB', maximumFractionDigits: 0 });
export const fmtMoney = (n) => money.format(n || 0);
export const fmtDate = (s) => (s ? new Date(`${s.slice(0, 10)}T00:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' }) : '-');
export const fmtDateShort = (s) => (s ? new Date(`${s.slice(0, 10)}T00:00:00`).toLocaleDateString('ru-RU') : '-');
export const fmtDateTime = (s) => (s ? new Date(s.replace(' ', 'T') + 'Z').toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' }) : '-');
export const plural = (n, one, few, many) => {
  const m10 = n % 10, m100 = n % 100;
  if (m10 === 1 && m100 !== 11) return one;
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few;
  return many;
};
export const nightsText = (n) => `${n} ${plural(n, 'ночь', 'ночи', 'ночей')}`;

export const MEALS = { RO: 'Без питания', BB: 'Завтраки', HB: 'Полупансион', FB: 'Полный пансион', AI: 'Всё включено' };
export const STATUS = { new: 'Новая', confirmed: 'Подтверждена', paid: 'Оплачена', completed: 'Завершена', cancelled: 'Отменена' };
export const ROLES = { client: 'Клиент', manager: 'Менеджер', admin: 'Администратор' };
export const PAY_METHODS = { card: 'Банковская карта', cash: 'Наличные', transfer: 'Перевод' };

export const statusBadge = (s) => h('span', { class: `badge badge--${s}` }, STATUS[s] || s);
export const roleBadge = (r) => h('span', { class: `badge badge--${r}` }, ROLES[r] || r);
export const stars = (n) => (n ? h('span', { class: 'stars', 'aria-label': `${n} звёзд` }, '★'.repeat(n)) : null);

// цвет обложки зависит от названия страны
export function coverStyle(seed) {
  let hash = 0;
  for (const ch of String(seed)) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
  return `background: linear-gradient(135deg, hsl(${hash} 55% 42%), hsl(${(hash + 40) % 360} 65% 58%))`;
}

// уведомления
export function toast(message, type = 'info') {
  const el = h('div', { class: `toast toast--${type}`, role: type === 'error' ? 'alert' : 'status' }, message);
  document.getElementById('toasts').append(el);
  setTimeout(() => el.remove(), 4000);
}

// модалка
export function modal(title, content, { onClose } = {}) {
  const prevFocus = document.activeElement;
  const close = () => {
    backdrop.remove();
    document.removeEventListener('keydown', onKey);
    prevFocus?.focus?.();
    onClose?.();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const box = h('div', { class: 'modal', role: 'dialog', 'aria-modal': 'true', 'aria-label': title }, h('h2', {}, title), content);
  const backdrop = h('div', { class: 'modal-backdrop', onclick: (e) => { if (e.target === backdrop) close(); } }, box);
  document.body.append(backdrop);
  document.addEventListener('keydown', onKey);
  setTimeout(() => box.querySelector('input, select, textarea, button')?.focus(), 0);
  return { close };
}

export function confirmDialog(text, { okText = 'Подтвердить', danger = false } = {}) {
  return new Promise((resolve) => {
    let result = false;
    const m = modal('Подтверждение', h('div', {},
      h('p', {}, text),
      h('div', { class: 'btn-row' },
        h('button', { class: `btn ${danger ? 'btn--danger' : ''}`, onclick: () => { result = true; m.close(); } }, okText),
        h('button', { class: 'btn btn--ghost', onclick: () => m.close() }, 'Отмена'))), { onClose: () => resolve(result) });
  });
}

// формы
export function field(label, input, { hint, span2 } = {}) {
  const id = input.id || `f-${input.name}-${Math.random().toString(36).slice(2, 7)}`;
  input.id = id;
  return h('div', { class: `field${span2 ? ' span-2' : ''}`, dataset: { field: input.name } },
    h('label', { for: id }, label), input,
    hint ? h('span', { class: 'small muted' }, hint) : null,
    h('span', { class: 'error', 'aria-live': 'polite' }));
}

export function select(name, options, value, attrs = {}) {
  return h('select', { name, ...attrs },
    options.map(([v, text]) => h('option', { value: v, selected: String(v) === String(value ?? '') }, text)));
}

// ошибки с сервера показываем под полями
export function showErrors(form, err) {
  form.querySelectorAll('.field').forEach((f) => { f.classList.remove('invalid'); f.querySelector('.error').textContent = ''; });
  form.querySelector('.form-error')?.remove();
  const details = err?.details || {};
  let shown = false;
  for (const [name, msg] of Object.entries(details)) {
    const f = form.querySelector(`.field[data-field="${CSS.escape(name)}"]`);
    if (f) { f.classList.add('invalid'); f.querySelector('.error').textContent = msg; shown = true; }
  }
  if (!shown || !Object.keys(details).length) form.prepend(h('div', { class: 'form-error', role: 'alert' }, err.message));
  form.querySelector('.invalid input, .invalid select, .invalid textarea')?.focus();
}

export function formData(form) {
  const data = {};
  for (const el of form.elements) {
    if (!el.name) continue;
    if (el.type === 'checkbox') data[el.name] = el.checked;
    else if (el.type === 'number' || el.dataset.type === 'int') data[el.name] = el.value === '' ? undefined : Number(el.value);
    else data[el.name] = el.value;
  }
  return data;
}

// блокируем кнопку на время запроса
export function onSubmit(form, handler) {
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const btn = form.querySelector('[type=submit]');
    if (btn) btn.disabled = true;
    try {
      await handler(formData(form));
    } catch (err) {
      showErrors(form, err);
    } finally {
      if (btn && btn.isConnected) btn.disabled = false;
    }
  });
  return form;
}

// пагинация
export function pagination({ page, pages }, onPage) {
  if (pages <= 1) return null;
  const nums = new Set([1, pages, page - 1, page, page + 1].filter((p) => p >= 1 && p <= pages));
  const list = [...nums].sort((a, b) => a - b);
  const items = [];
  let prev = 0;
  for (const p of list) {
    if (p - prev > 1) items.push(h('button', { disabled: true }, '…'));
    items.push(h('button', { 'aria-current': p === page ? 'page' : null, onclick: () => onPage(p) }, String(p)));
    prev = p;
  }
  return h('nav', { class: 'pagination', 'aria-label': 'Страницы' },
    h('button', { disabled: page <= 1, onclick: () => onPage(page - 1), 'aria-label': 'Предыдущая' }, '‹'),
    items,
    h('button', { disabled: page >= pages, onclick: () => onPage(page + 1), 'aria-label': 'Следующая' }, '›'));
}

export const loader = () => h('div', { class: 'loader' }, 'Загрузка…');
export const empty = (title, text) => h('div', { class: 'empty' }, h('b', {}, title), text);

// чтобы не слать запрос на каждую букву
export function debounce(fn, ms = 350) {
  let t;
  return (...args) => { clearTimeout(t); t = setTimeout(() => fn(...args), ms); };
}
