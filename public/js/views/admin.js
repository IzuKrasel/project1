import { api, qs } from '../api.js';
import { auth } from '../auth.js';
import { h, mount, fmtDateShort, fmtDateTime, roleBadge, ROLES, pagination, loader, empty, field, select, onSubmit, toast,
  confirmDialog, modal, debounce } from '../ui.js';
import { staffLayout } from './staff.js';

// пользователи
export async function usersView(app) {
  const state = { q: '', role: '', page: 1 };
  const list = h('div', {}, loader());
  const filters = h('form', { class: 'filters-row', onsubmit: (e) => e.preventDefault() },
    field('Поиск', h('input', { name: 'q', type: 'search', placeholder: 'ФИО, e-mail, телефон' })),
    field('Роль', select('role', [['', 'Все роли'], ...Object.entries(ROLES)], '')));
  const apply = () => { state.q = filters.q.value.trim(); state.role = filters.role.value; state.page = 1; load(); };
  filters.addEventListener('input', debounce(apply));
  filters.addEventListener('change', (e) => { if (e.target.tagName === 'SELECT') apply(); }); // текст обрабатывается в input

  staffLayout(app, '/admin/users',
    h('div', { class: 'page-head' }, h('h1', {}, 'Пользователи'),
      h('button', { class: 'btn btn--accent', onclick: () => userDialog(null, load) }, '+ Добавить пользователя')),
    filters, list);

  async function load() {
    list.replaceChildren(loader());
    const data = await api.get('/api/users' + qs(state));
    if (!data.items.length) return mount(list, h('div', { class: 'card' }, empty('Пользователи не найдены', '')));
    mount(list,
      h('div', { class: 'table-wrap' }, h('table', { class: 'table responsive' },
        h('thead', {}, h('tr', {}, ['ID', 'ФИО', 'E-mail', 'Роль', 'Статус', 'Создан', ''].map((c) => h('th', {}, c)))),
        h('tbody', {}, data.items.map((u) => h('tr', {},
          h('td', { 'data-label': 'ID' }, String(u.id)),
          h('td', { 'data-label': 'ФИО' }, u.full_name, h('div', { class: 'small muted' }, u.phone || '')),
          h('td', { 'data-label': 'E-mail' }, u.email),
          h('td', { 'data-label': 'Роль' }, roleBadge(u.role)),
          h('td', { 'data-label': 'Статус' }, u.is_active ? h('span', { class: 'badge badge--paid' }, 'активен') : h('span', { class: 'badge badge--cancelled' }, 'заблокирован')),
          h('td', { 'data-label': 'Создан' }, fmtDateShort(u.created_at)),
          h('td', { class: 'actions' },
            h('button', { class: 'btn btn--ghost btn--sm', onclick: () => userDialog(u, load) }, 'Изменить'), ' ',
            u.id !== auth.user.id ? h('button', { class: 'btn btn--ghost btn--sm', onclick: () => toggleBlock(u) }, u.is_active ? 'Заблокировать' : 'Разблокировать') : null, ' ',
            u.id !== auth.user.id ? h('button', { class: 'btn btn--danger btn--sm', onclick: () => remove(u) }, 'Удалить') : null)))))),
      pagination(data, (p) => { state.page = p; load(); }));
  }

  async function toggleBlock(u) {
    try {
      await api.put(`/api/users/${u.id}`, { is_active: !u.is_active });
      toast(u.is_active ? 'Пользователь заблокирован' : 'Пользователь разблокирован', 'success');
      load();
    } catch (err) { toast(err.message, 'error'); }
  }
  async function remove(u) {
    if (!(await confirmDialog(`Удалить пользователя ${u.email}?`, { okText: 'Удалить', danger: true }))) return;
    try {
      await api.del(`/api/users/${u.id}`);
      toast('Пользователь удалён', 'success');
      load();
    } catch (err) { toast(err.message, 'error'); }
  }
  await load();
}

function userDialog(u, done) {
  const isNew = !u;
  const form = onSubmit(h('form', { class: 'form', novalidate: true },
    field('ФИО', h('input', { name: 'full_name', value: u?.full_name || '', required: true, maxlength: 100 })),
    field('E-mail', h('input', { name: 'email', type: 'email', value: u?.email || '', required: true, maxlength: 120 })),
    field('Телефон', h('input', { name: 'phone', type: 'tel', value: u?.phone || '', maxlength: 20 })),
    field('Роль', select('role', Object.entries(ROLES), u?.role || 'manager')),
    field(isNew ? 'Пароль' : 'Новый пароль', h('input', { name: 'password', type: 'password', autocomplete: 'new-password' }),
      { hint: isNew ? 'Не менее 8 символов, буквы и цифры' : 'Оставьте пустым, чтобы не менять' }),
    h('div', { class: 'btn-row' }, h('button', { class: 'btn', type: 'submit' }, isNew ? 'Создать' : 'Сохранить'))), async (data) => {
    if (!isNew && !data.password) delete data.password;
    if (isNew) await api.post('/api/users', data);
    else await api.put(`/api/users/${u.id}`, data);
    m.close();
    toast(isNew ? 'Пользователь создан' : 'Изменения сохранены', 'success');
    done();
  });
  const m = modal(isNew ? 'Новый пользователь' : `Пользователь №${u.id}`, form);
}

// справочники
export async function dictionariesView(app) {
  const countriesBox = h('div', { class: 'card' }, loader());
  const hotelsBox = h('div', { class: 'card' }, loader());
  staffLayout(app, '/admin/dictionaries', h('div', { class: 'page-head' }, h('h1', {}, 'Справочники')), countriesBox, hotelsBox);

  async function load() {
    const [countries, hotels] = await Promise.all([api.get('/api/countries'), api.get('/api/hotels')]);
    const del = async (url, text) => {
      if (!(await confirmDialog(text, { okText: 'Удалить', danger: true }))) return;
      try { await api.del(url); toast('Удалено', 'success'); load(); } catch (err) { toast(err.message, 'error'); }
    };
    mount(countriesBox,
      h('div', { class: 'page-head' }, h('h2', { style: 'margin:0' }, 'Страны'),
        h('button', { class: 'btn btn--sm', onclick: () => countryDialog(null, load) }, '+ Страна')),
      h('div', { class: 'table-wrap', style: 'box-shadow:none' }, h('table', { class: 'table responsive' },
        h('thead', {}, h('tr', {}, ['Название', 'Виза', 'Отелей', 'Туров', ''].map((c) => h('th', {}, c)))),
        h('tbody', {}, countries.map((c) => h('tr', {},
          h('td', { 'data-label': 'Название' }, c.name),
          h('td', { 'data-label': 'Виза' }, c.visa_required ? 'нужна' : 'не нужна'),
          h('td', { 'data-label': 'Отелей' }, String(c.hotels_count)),
          h('td', { 'data-label': 'Туров' }, String(c.tours_count)),
          h('td', { class: 'actions' },
            h('button', { class: 'btn btn--ghost btn--sm', onclick: () => countryDialog(c, load) }, 'Изменить'), ' ',
            auth.isAdmin ? h('button', { class: 'btn btn--danger btn--sm', onclick: () => del(`/api/countries/${c.id}`, `Удалить страну «${c.name}»?`) }, 'Удалить') : null)))))));
    mount(hotelsBox,
      h('div', { class: 'page-head' }, h('h2', { style: 'margin:0' }, 'Отели'),
        h('button', { class: 'btn btn--sm', onclick: () => hotelDialog(null, countries, load) }, '+ Отель')),
      h('div', { class: 'table-wrap', style: 'box-shadow:none' }, h('table', { class: 'table responsive' },
        h('thead', {}, h('tr', {}, ['Отель', 'Страна', 'Город', 'Звёзд', ''].map((c) => h('th', {}, c)))),
        h('tbody', {}, hotels.map((x) => h('tr', {},
          h('td', { 'data-label': 'Отель' }, x.name),
          h('td', { 'data-label': 'Страна' }, x.country_name),
          h('td', { 'data-label': 'Город' }, x.city),
          h('td', { 'data-label': 'Звёзд' }, '★'.repeat(x.stars)),
          h('td', { class: 'actions' },
            h('button', { class: 'btn btn--ghost btn--sm', onclick: () => hotelDialog(x, countries, load) }, 'Изменить'), ' ',
            auth.isAdmin ? h('button', { class: 'btn btn--danger btn--sm', onclick: () => del(`/api/hotels/${x.id}`, `Удалить отель «${x.name}»?`) }, 'Удалить') : null)))))));
  }
  await load();
}

function countryDialog(c, done) {
  const form = onSubmit(h('form', { class: 'form', novalidate: true },
    field('Название', h('input', { name: 'name', value: c?.name || '', required: true, maxlength: 60 })),
    h('label', { class: 'checkbox' }, h('input', { type: 'checkbox', name: 'visa_required', checked: !!c?.visa_required }), 'Требуется виза'),
    h('button', { class: 'btn', type: 'submit' }, 'Сохранить')), async (data) => {
    if (c) await api.put(`/api/countries/${c.id}`, data);
    else await api.post('/api/countries', data);
    m.close(); toast('Сохранено', 'success'); done();
  });
  const m = modal(c ? 'Страна' : 'Новая страна', form);
}

function hotelDialog(x, countries, done) {
  const form = onSubmit(h('form', { class: 'form', novalidate: true },
    field('Название', h('input', { name: 'name', value: x?.name || '', required: true, maxlength: 100 })),
    field('Страна', select('country_id', countries.map((c) => [c.id, c.name]), x?.country_id, { 'data-type': 'int' })),
    field('Город / курорт', h('input', { name: 'city', value: x?.city || '', required: true, maxlength: 60 })),
    field('Звёздность', select('stars', [5, 4, 3, 2, 1].map((n) => [n, '★'.repeat(n)]), x?.stars || 4, { 'data-type': 'int' })),
    h('button', { class: 'btn', type: 'submit' }, 'Сохранить')), async (data) => {
    if (x) await api.put(`/api/hotels/${x.id}`, data);
    else await api.post('/api/hotels', data);
    m.close(); toast('Сохранено', 'success'); done();
  });
  const m = modal(x ? 'Отель' : 'Новый отель', form);
}

// журнал
const ACTIONS = { create: 'создание', update: 'изменение', delete: 'удаление', status: 'смена статуса', payment: 'оплата',
  assign: 'назначение', login: 'вход', register: 'регистрация', seed: 'загрузка данных' };
const ENTITIES = { booking: 'заявка', tour: 'тур', user: 'пользователь', country: 'страна', hotel: 'отель', profile: 'профиль', system: 'система' };

export async function auditView(app) {
  const state = { entity: '', page: 1 };
  const list = h('div', {}, loader());
  const filter = select('entity', [['', 'Все объекты'], ...Object.entries(ENTITIES)], '', { 'aria-label': 'Объект' });
  filter.addEventListener('change', () => { state.entity = filter.value; state.page = 1; load(); });
  staffLayout(app, '/admin/audit', h('div', { class: 'page-head' }, h('h1', {}, 'Журнал действий'), filter), list);

  async function load() {
    list.replaceChildren(loader());
    const data = await api.get('/api/audit' + qs(state));
    if (!data.items.length) return mount(list, h('div', { class: 'card' }, empty('Записей нет', '')));
    mount(list,
      h('div', { class: 'table-wrap' }, h('table', { class: 'table responsive' },
        h('thead', {}, h('tr', {}, ['Время', 'Пользователь', 'Действие', 'Объект', 'Детали'].map((c) => h('th', {}, c)))),
        h('tbody', {}, data.items.map((a) => h('tr', {},
          h('td', { 'data-label': 'Время', class: 'nowrap' }, fmtDateTime(a.created_at)),
          h('td', { 'data-label': 'Пользователь' }, a.user_name || '-'),
          h('td', { 'data-label': 'Действие' }, ACTIONS[a.action] || a.action),
          h('td', { 'data-label': 'Объект' }, `${ENTITIES[a.entity] || a.entity}${a.entity_id ? ' #' + a.entity_id : ''}`),
          h('td', { 'data-label': 'Детали', class: 'small' }, a.details)))))),
      pagination(data, (p) => { state.page = p; load(); }));
  }
  await load();
}
