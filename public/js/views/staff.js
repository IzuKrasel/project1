import { api, qs } from '../api.js';
import { auth } from '../auth.js';
import { h, mount, fmtMoney, fmtDateShort, fmtDateTime, nightsText, statusBadge, STATUS, MEALS, pagination, loader, empty,
  field, select, onSubmit, toast, confirmDialog, debounce } from '../ui.js';
import { navigate, setQuery } from '../router.js';

// общий макет с боковым меню
export function staffLayout(app, active, ...content) {
  const link = (href, text) => h('a', { href, class: active === href ? 'active' : null }, text);
  const nav = h('nav', { class: 'sidenav', 'aria-label': 'Разделы' },
    h('span', { class: 'sidenav__title' }, 'Работа'),
    link('/staff', 'Сводка'), link('/staff/bookings', 'Заявки'), link('/staff/tours', 'Туры'), link('/staff/clients', 'Клиенты'),
    h('span', { class: 'sidenav__title' }, 'Администрирование'),
    link('/admin/dictionaries', 'Справочники'),
    auth.isAdmin ? link('/admin/users', 'Пользователи') : null,
    auth.isAdmin ? link('/admin/audit', 'Журнал действий') : null);
  const main = h('div', {}, ...content);
  mount(app, h('div', { class: 'staff-layout' }, nav, main));
  return main;
}

// сводка
export async function dashboardView(app) {
  const main = staffLayout(app, '/staff', loader());
  const s = await api.get('/api/stats/summary');
  const kpi = (label, value) => h('div', { class: 'kpi' }, h('span', {}, label), h('b', {}, value));
  const canvas = h('canvas', { class: 'chart', role: 'img', 'aria-label': 'Выручка по месяцам' });
  const maxCountry = Math.max(1, ...s.topCountries.map((c) => c.amount));
  const statusCount = Object.fromEntries(s.byStatus.map((r) => [r.status, r.count]));

  mount(main,
    h('div', { class: 'page-head' }, h('h1', {}, 'Сводка'), h('a', { class: 'btn btn--accent', href: '/staff/tours/new' }, '+ Новый тур')),
    h('div', { class: 'kpis' },
      kpi('Новые заявки', String(s.totals.new_bookings)),
      kpi('Без ответственного', String(s.totals.unassigned)),
      kpi('Выручка за месяц', fmtMoney(s.totals.revenue_month)),
      kpi('Активные туры', String(s.totals.active_tours))),
    h('div', { class: 'dash-grid' },
      h('div', { class: 'card' }, h('h2', {}, 'Поступления по месяцам'), canvas),
      h('div', { class: 'card' }, h('h2', {}, 'Заявки по статусам'),
        h('ul', { class: 'list-plain' }, Object.entries(STATUS).map(([k, t]) =>
          h('li', {}, h('a', { href: `/staff/bookings?status=${k}` }, statusBadge(k)), h('b', {}, String(statusCount[k] || 0))))),
        h('p', { class: 'small muted' }, `Всего клиентов: ${s.totals.clients}. Общая выручка: ${fmtMoney(s.totals.revenue)}`)),
      h('div', { class: 'card' }, h('h2', {}, 'Популярные направления'),
        h('ul', { class: 'list-plain' }, s.topCountries.map((c) => h('li', { style: 'display:block' },
          h('div', { style: 'display:flex;justify-content:space-between' }, h('span', {}, `${c.country} · ${c.tourists} тур.`), h('b', {}, fmtMoney(c.amount))),
          h('div', { class: 'bar' }, h('i', { style: `width:${Math.round(c.amount / maxCountry * 100)}%` })))))),
      h('div', { class: 'card' }, h('h2', {}, 'Ближайшие вылеты (14 дней)'),
        s.upcoming.length ? h('ul', { class: 'list-plain' }, s.upcoming.map((t) => h('li', {},
          h('span', {}, h('a', { href: `/tours/${t.id}` }, t.title), h('div', { class: 'small muted' }, fmtDateShort(t.start_date))),
          h('span', { class: 'nowrap small' }, `занято ${t.seats_total - t.seats_available}/${t.seats_total}`))))
          : h('p', { class: 'muted' }, 'Вылетов нет')),
      h('div', { class: 'card', style: 'grid-column: 1 / -1' }, h('h2', {}, 'Эффективность менеджеров'),
        h('div', { class: 'table-wrap', style: 'box-shadow:none' }, h('table', { class: 'table responsive' },
          h('thead', {}, h('tr', {}, ['Сотрудник', 'Заявок в работе', 'Оплачено', 'Сумма оплаченных'].map((c) => h('th', {}, c)))),
          h('tbody', {}, s.managers.map((m) => h('tr', {},
            h('td', { 'data-label': 'Сотрудник' }, m.full_name), h('td', { 'data-label': 'Заявок' }, String(m.bookings)),
            h('td', { 'data-label': 'Оплачено' }, String(m.paid)), h('td', { 'data-label': 'Сумма' }, fmtMoney(m.amount))))))))));
  drawBarChart(canvas, s.revenueByMonth);
}

// график на canvas
export function drawBarChart(canvas, rows) {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth, hgt = canvas.clientHeight;
  canvas.width = w * dpr; canvas.height = hgt * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);
  ctx.font = '12px system-ui, sans-serif';
  if (!rows.length) { ctx.fillStyle = '#64727a'; ctx.fillText('Нет данных', 10, 20); return; }
  const pad = { l: 56, r: 10, t: 16, b: 28 };
  const max = Math.max(...rows.map((r) => r.amount)) * 1.1;
  const plotW = w - pad.l - pad.r, plotH = hgt - pad.t - pad.b;
  ctx.strokeStyle = '#ece8e0'; ctx.fillStyle = '#64727a'; ctx.textAlign = 'right';
  for (let i = 0; i <= 4; i++) {
    const y = pad.t + plotH - (plotH * i) / 4;
    ctx.beginPath(); ctx.moveTo(pad.l, y); ctx.lineTo(w - pad.r, y); ctx.stroke();
    ctx.fillText(`${Math.round((max * i) / 4 / 1000)} т.`, pad.l - 6, y + 4);
  }
  const slot = plotW / rows.length;
  const barW = Math.min(42, slot * 0.6);
  const months = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];
  ctx.textAlign = 'center';
  rows.forEach((r, i) => {
    const x = pad.l + slot * i + (slot - barW) / 2;
    const bh = (r.amount / max) * plotH;
    ctx.fillStyle = i === rows.length - 1 ? '#f08a3e' : '#0e5e63';
    ctx.beginPath();
    ctx.roundRect ? ctx.roundRect(x, pad.t + plotH - bh, barW, bh, [4, 4, 0, 0]) : ctx.rect(x, pad.t + plotH - bh, barW, bh);
    ctx.fill();
    ctx.fillStyle = '#64727a';
    ctx.fillText(months[Number(r.month.slice(5)) - 1], x + barW / 2, hgt - 8);
  });
}

// заявки
export async function staffBookingsView(app, { query }) {
  const state = { status: query.status || '', q: query.q || '', scope: query.scope || '', page: Number(query.page) || 1 };
  const list = h('div', {}, loader());
  const filters = h('form', { class: 'filters-row', onsubmit: (e) => e.preventDefault() },
    field('Поиск', h('input', { name: 'q', type: 'search', value: state.q, placeholder: 'Клиент, e-mail, тур, телефон' })),
    field('Статус', select('status', [['', 'Все статусы'], ...Object.entries(STATUS)], state.status)),
    field('Показать', select('scope', [['', 'Все заявки'], ['mine', 'Мои'], ['unassigned', 'Без ответственного']], state.scope)));
  const apply = () => { state.q = filters.q.value.trim(); state.status = filters.status.value; state.scope = filters.scope.value; state.page = 1; load(); };
  filters.addEventListener('input', debounce(apply));
  filters.addEventListener('change', (e) => { if (e.target.tagName === 'SELECT') apply(); }); // текст обрабатывается в input

  const main = staffLayout(app, '/staff/bookings',
    h('div', { class: 'page-head' }, h('h1', {}, 'Заявки'), h('a', { class: 'btn btn--ghost', href: '/' }, '+ Заявка по телефону')),
    filters, list);

  async function load() {
    setQuery({ ...state, page: state.page > 1 ? state.page : '' });
    list.replaceChildren(loader());
    const data = await api.get('/api/bookings' + qs({ status: state.status, q: state.q, page: state.page,
      mine: state.scope === 'mine' ? 1 : '', unassigned: state.scope === 'unassigned' ? 1 : '' }));
    if (!data.items.length) return mount(list, h('div', { class: 'card' }, empty('Заявок не найдено', 'Измените условия фильтра.')));
    mount(list,
      h('p', { class: 'small muted' }, `Найдено: ${data.total}`),
      h('div', { class: 'table-wrap' }, h('table', { class: 'table responsive' },
        h('thead', {}, h('tr', {}, ['№', 'Клиент', 'Тур', 'Вылет', 'Тур.', 'Сумма / оплачено', 'Менеджер', 'Статус'].map((c) => h('th', {}, c)))),
        h('tbody', {}, data.items.map((b) => h('tr', {},
          h('td', { 'data-label': '№' }, h('a', { href: `/bookings/${b.id}` }, `№${b.id}`), h('div', { class: 'small muted' }, fmtDateTime(b.created_at))),
          h('td', { 'data-label': 'Клиент' }, b.client_name, h('div', { class: 'small muted' }, b.contact_phone)),
          h('td', { 'data-label': 'Тур' }, b.tour_title),
          h('td', { 'data-label': 'Вылет', class: 'nowrap' }, fmtDateShort(b.tour_start_date)),
          h('td', { 'data-label': 'Туристов' }, String(b.persons)),
          h('td', { 'data-label': 'Сумма', class: 'nowrap' }, fmtMoney(b.total_price), h('div', { class: 'small muted' }, fmtMoney(b.paid_amount))),
          h('td', { 'data-label': 'Менеджер' }, b.manager_name || h('span', { class: 'badge badge--muted' }, 'нет')),
          h('td', { 'data-label': 'Статус' }, statusBadge(b.status))))))),
      pagination(data, (p) => { state.page = p; load(); }));
  }
  void main;
  await load();
}

// туры
export async function staffToursView(app, { query }) {
  const state = { q: query.q || '', page: Number(query.page) || 1 };
  const list = h('div', {}, loader());
  const search = h('input', { type: 'search', value: state.q, placeholder: 'Поиск по названию, стране, отелю', 'aria-label': 'Поиск туров' });
  search.addEventListener('input', debounce(() => { state.q = search.value.trim(); state.page = 1; load(); }));

  staffLayout(app, '/staff/tours',
    h('div', { class: 'page-head' }, h('h1', {}, 'Туры'), h('a', { class: 'btn btn--accent', href: '/staff/tours/new' }, '+ Новый тур')),
    h('div', { class: 'filters-row' }, h('div', { class: 'field' }, search)), list);

  async function load() {
    setQuery({ q: state.q, page: state.page > 1 ? state.page : '' });
    list.replaceChildren(loader());
    const data = await api.get('/api/tours' + qs({ scope: 'all', q: state.q, page: state.page, limit: 12, sort: 'date_desc' }));
    if (!data.items.length) return mount(list, h('div', { class: 'card' }, empty('Туров нет', 'Создайте первый тур.')));
    const today = new Date().toISOString().slice(0, 10);
    mount(list,
      h('div', { class: 'table-wrap' }, h('table', { class: 'table responsive' },
        h('thead', {}, h('tr', {}, ['ID', 'Тур', 'Начало', 'Цена', 'Места', 'Статус', ''].map((c) => h('th', {}, c)))),
        h('tbody', {}, data.items.map((t) => h('tr', {},
          h('td', { 'data-label': 'ID' }, String(t.id)),
          h('td', { 'data-label': 'Тур' }, h('a', { href: `/tours/${t.id}` }, t.title), h('div', { class: 'small muted' }, `${t.country_name}${t.hotel_name ? ' · ' + t.hotel_name : ''}`)),
          h('td', { 'data-label': 'Начало', class: 'nowrap' }, fmtDateShort(t.start_date), h('div', { class: 'small muted' }, nightsText(t.nights))),
          h('td', { 'data-label': 'Цена', class: 'nowrap' }, fmtMoney(t.price)),
          h('td', { 'data-label': 'Места' }, `${t.seats_available} / ${t.seats_total}`),
          h('td', { 'data-label': 'Статус' }, t.start_date < today ? h('span', { class: 'badge badge--muted' }, 'Прошёл')
            : t.is_published ? h('span', { class: 'badge badge--paid' }, 'Опубликован') : h('span', { class: 'badge badge--confirmed' }, 'Черновик')),
          h('td', { class: 'actions' },
            h('a', { class: 'btn btn--ghost btn--sm', href: `/staff/tours/${t.id}/edit` }, 'Изменить'), ' ',
            h('button', { class: 'btn btn--danger btn--sm', onclick: () => remove(t) }, 'Удалить'))))))),
      pagination(data, (p) => { state.page = p; load(); }));
  }
  async function remove(t) {
    if (!(await confirmDialog(`Удалить тур «${t.title}»? Действие необратимо.`, { okText: 'Удалить', danger: true }))) return;
    try {
      await api.del(`/api/tours/${t.id}`);
      toast('Тур удалён', 'success');
      load();
    } catch (err) { toast(err.message, 'error'); }
  }
  await load();
}

// форма тура (создание и редактирование)
export async function tourFormView(app, { params }) {
  const editing = !!params.id;
  const main = staffLayout(app, '/staff/tours', loader());
  const [countries, tour] = await Promise.all([api.get('/api/countries'), editing ? api.get(`/api/tours/${params.id}`) : null]);
  const t = tour || { meal_type: 'AI', nights: 7, seats_total: 20, is_published: 1, departure_city: 'Москва' };

  const hotelSelect = select('hotel_id', [['', '- не выбран -']], '', { 'data-type': 'int' });
  const loadHotels = async (countryId, selected) => {
    const hotels = countryId ? await api.get(`/api/hotels?country_id=${countryId}`) : [];
    mount(hotelSelect, [['', '- не выбран -'], ...hotels.map((x) => [x.id, `${x.name} (${x.city}, ${x.stars}★)`])]
      .map(([v, text]) => h('option', { value: v, selected: String(v) === String(selected ?? '') }, text)));
  };
  const countrySelect = select('country_id', [['', 'Выберите страну'], ...countries.map((c) => [c.id, c.name])], t.country_id,
    { required: true, 'data-type': 'int', onchange: (e) => loadHotels(e.target.value) });
  await loadHotels(t.country_id, t.hotel_id);

  const form = onSubmit(h('form', { class: 'form', novalidate: true },
    h('div', { class: 'form-grid' },
      field('Название', h('input', { name: 'title', value: t.title || '', required: true, maxlength: 120 }), { span2: true }),
      field('Страна', countrySelect),
      field('Отель', hotelSelect),
      field('Город вылета', h('input', { name: 'departure_city', value: t.departure_city, required: true, maxlength: 60 })),
      field('Дата начала', h('input', { name: 'start_date', type: 'date', value: t.start_date || '', required: true })),
      field('Ночей', h('input', { name: 'nights', type: 'number', min: 1, max: 60, value: t.nights, required: true })),
      field('Питание', select('meal_type', Object.entries(MEALS), t.meal_type)),
      field('Цена за человека, ₽', h('input', { name: 'price', type: 'number', min: 0, step: 100, value: t.price ?? '', required: true })),
      field('Всего мест', h('input', { name: 'seats_total', type: 'number', min: 1, max: 500, value: t.seats_total, required: true })),
      field('Описание', h('textarea', { name: 'description', maxlength: 5000 }, t.description || ''), { span2: true }),
      h('label', { class: 'checkbox span-2' }, h('input', { type: 'checkbox', name: 'is_published', checked: !!t.is_published }), 'Опубликовать в каталоге')),
    h('div', { class: 'btn-row' },
      h('button', { class: 'btn', type: 'submit' }, editing ? 'Сохранить изменения' : 'Создать тур'),
      h('a', { class: 'btn btn--ghost', href: '/staff/tours' }, 'Отмена'))), async (data) => {
    data.hotel_id = data.hotel_id || null;
    const saved = editing ? await api.put(`/api/tours/${params.id}`, data) : await api.post('/api/tours', data);
    toast(editing ? 'Изменения сохранены' : `Тур «${saved.title}» создан`, 'success');
    navigate('/staff/tours');
  });

  mount(main,
    h('div', { class: 'page-head' }, h('h1', {}, editing ? `Редактирование тура №${params.id}` : 'Новый тур')),
    h('div', { class: 'card' }, form));
}

// клиенты
export async function clientsView(app, { query }) {
  const state = { q: query.q || '', page: 1 };
  const list = h('div', {}, loader());
  const search = h('input', { type: 'search', value: state.q, placeholder: 'ФИО, e-mail или телефон', 'aria-label': 'Поиск клиентов' });
  search.addEventListener('input', debounce(() => { state.q = search.value.trim(); state.page = 1; load(); }));
  staffLayout(app, '/staff/clients', h('div', { class: 'page-head' }, h('h1', {}, 'Клиенты')),
    h('div', { class: 'filters-row' }, h('div', { class: 'field' }, search)), list);

  async function load() {
    list.replaceChildren(loader());
    const data = await api.get('/api/users' + qs({ role: 'client', q: state.q, page: state.page }));
    if (!data.items.length) return mount(list, h('div', { class: 'card' }, empty('Клиенты не найдены', '')));
    mount(list,
      h('div', { class: 'table-wrap' }, h('table', { class: 'table responsive' },
        h('thead', {}, h('tr', {}, ['ID', 'ФИО', 'E-mail', 'Телефон', 'Зарегистрирован', ''].map((c) => h('th', {}, c)))),
        h('tbody', {}, data.items.map((u) => h('tr', {},
          h('td', { 'data-label': 'ID' }, String(u.id)),
          h('td', { 'data-label': 'ФИО' }, u.full_name, !u.is_active ? h('span', { class: 'badge badge--cancelled', style: 'margin-left:6px' }, 'заблокирован') : null),
          h('td', { 'data-label': 'E-mail' }, u.email),
          h('td', { 'data-label': 'Телефон', class: 'nowrap' }, u.phone || '-'),
          h('td', { 'data-label': 'Регистрация' }, fmtDateShort(u.created_at)),
          h('td', { class: 'actions' }, h('a', { class: 'btn btn--ghost btn--sm', href: `/staff/bookings?q=${encodeURIComponent(u.email)}` }, 'Заявки'))))))),
      pagination(data, (p) => { state.page = p; load(); }));
  }
  await load();
}
