// каталог туров
import { api, qs } from '../api.js';
import { auth } from '../auth.js';
import { h, mount, fmtMoney, fmtDateShort, nightsText, MEALS, coverStyle, stars, pagination, loader, empty, field, select, debounce, plural } from '../ui.js';
import { setQuery } from '../router.js';

let meta = null;
let countries = null;

export async function catalogView(app, { query }) {
  const state = {
    q: query.q || '', country_id: query.country_id || '', meal_type: query.meal_type || '',
    price_min: query.price_min || '', price_max: query.price_max || '', date_from: query.date_from || '',
    date_to: query.date_to || '', departure_city: query.departure_city || '', only_available: query.only_available === '1',
    sort: query.sort || 'date_asc', page: Number(query.page) || 1,
  };
  document.querySelector('#topsearch input').value = state.q;

  const results = h('div', {}, loader());
  const counter = h('span', { class: 'muted' });

  [meta, countries] = await Promise.all([meta || api.get('/api/tours/meta'), countries || api.get('/api/countries')]);

  // фильтры
  const form = h('form', { class: 'form', 'aria-label': 'Фильтры' },
    field('Поиск', h('input', { name: 'q', type: 'search', value: state.q, placeholder: 'Например, Хургада', maxlength: 100 })),
    field('Страна', select('country_id', [['', 'Все страны'], ...countries.filter((c) => c.tours_count).map((c) => [c.id, c.name])], state.country_id)),
    field('Город вылета', select('departure_city', [['', 'Любой'], ...meta.departure_cities.map((c) => [c, c])], state.departure_city)),
    field('Питание', select('meal_type', [['', 'Любое'], ...Object.entries(MEALS)], state.meal_type)),
    h('div', { class: 'field' }, h('label', {}, 'Цена за человека, ₽'),
      h('div', { class: 'range' },
        h('input', { name: 'price_min', type: 'number', min: 0, step: 1000, placeholder: 'от', value: state.price_min, 'aria-label': 'Цена от' }),
        h('input', { name: 'price_max', type: 'number', min: 0, step: 1000, placeholder: 'до', value: state.price_max, 'aria-label': 'Цена до' }))),
    h('div', { class: 'field' }, h('label', {}, 'Дата начала'),
      h('div', { class: 'range' },
        h('input', { name: 'date_from', type: 'date', value: state.date_from, 'aria-label': 'Дата с' }),
        h('input', { name: 'date_to', type: 'date', value: state.date_to, 'aria-label': 'Дата по' }))),
    h('label', { class: 'checkbox' }, h('input', { type: 'checkbox', name: 'only_available', checked: state.only_available }), 'Только с местами'),
    h('button', { type: 'reset', class: 'btn btn--ghost btn--sm' }, 'Сбросить фильтры'));

  const readForm = () => {
    const fd = new FormData(form);
    for (const k of ['q', 'country_id', 'meal_type', 'price_min', 'price_max', 'date_from', 'date_to', 'departure_city']) state[k] = (fd.get(k) || '').trim();
    state.only_available = form.only_available.checked;
    state.page = 1;
    load();
  };
  form.addEventListener('input', debounce(readForm, 400));
  // на change только селекты и чекбокс, иначе при потере фокуса список перерисовывается и клик теряется
  form.addEventListener('change', (e) => { if (e.target.tagName === 'SELECT' || e.target.type === 'checkbox') readForm(); });
  form.addEventListener('submit', (e) => { e.preventDefault(); readForm(); });
  form.addEventListener('reset', () => setTimeout(readForm, 0));

  const filtersCard = h('div', { class: 'card filters-card' }, h('h2', {}, 'Подбор тура'), form);
  const toggle = h('button', { class: 'btn btn--ghost btn--sm filters-toggle', type: 'button', 'aria-expanded': 'false',
    onclick: (e) => { const hidden = filtersCard.classList.toggle('hidden'); e.currentTarget.setAttribute('aria-expanded', String(!hidden)); } }, 'Фильтры');
  if (window.matchMedia('(max-width: 899px)').matches) filtersCard.classList.add('hidden');

  const sortSelect = select('sort', [['date_asc', 'Сначала ближайшие'], ['price_asc', 'Сначала дешёвые'], ['price_desc', 'Сначала дорогие'], ['new', 'Новинки']], state.sort,
    { 'aria-label': 'Сортировка', onchange: (e) => { state.sort = e.target.value; state.page = 1; load(); } });

  const hero = h('section', { class: 'hero' },
    h('h1', {}, 'Найдите свой идеальный отпуск'),
    h('p', {}, 'Актуальные туры с проверенными отелями. Забронируйте онлайн - менеджер подтвердит заявку и поможет с оплатой.'),
    h('div', { class: 'hero__stats' },
      h('div', {}, h('b', {}, String(countries.length)), 'направлений'),
      h('div', {}, h('b', {}, '24/7'), 'онлайн-бронирование'),
      h('div', {}, h('b', {}, '5 %'), 'скидка для групп от 4 человек')));

  mount(app,
    !auth.isStaff ? hero : null,
    h('div', { class: 'catalog' },
      h('aside', { class: 'filters' }, filtersCard),
      h('section', { 'aria-label': 'Результаты поиска' },
        h('div', { class: 'toolbar' }, h('div', { class: 'btn-row' }, toggle, counter), sortSelect),
        results)));

  async function load() {
    setQuery({ ...state, only_available: state.only_available ? '1' : '', sort: state.sort === 'date_asc' ? '' : state.sort, page: state.page > 1 ? state.page : '' });
    results.replaceChildren(loader());
    const data = await api.get('/api/tours' + qs({ ...state, only_available: state.only_available ? 1 : '', limit: 9 }));
    counter.textContent = `Найдено: ${data.total} ${plural(data.total, 'тур', 'тура', 'туров')}`;
    if (!data.items.length) {
      mount(results, h('div', { class: 'card' }, empty('Туров не найдено', 'Попробуйте изменить параметры поиска или сбросить фильтры.')));
      return;
    }
    mount(results,
      h('div', { class: 'grid' }, data.items.map(tourCard)),
      pagination(data, (p) => { state.page = p; load(); window.scrollTo({ top: 0, behavior: 'smooth' }); }));
  }
  await load();
}

export function seatsLabel(n) {
  if (n <= 0) return h('span', { class: 'seats none' }, 'Мест нет');
  return h('span', { class: `seats${n <= 3 ? ' low' : ''}` }, n <= 3 ? `Осталось ${n} ${plural(n, 'место', 'места', 'мест')}` : `Свободно мест: ${n}`);
}

function tourCard(t) {
  return h('a', { class: 'tour-card', href: `/tours/${t.id}`, 'aria-label': t.title },
    h('div', { class: 'cover', style: coverStyle(t.country_name) },
      h('span', { class: 'cover__country' }, t.country_name),
      h('span', { class: 'cover__badge' }, MEALS[t.meal_type])),
    h('div', { class: 'tour-card__body' },
      h('div', { class: 'tour-card__title' }, t.title),
      h('div', { class: 'tour-card__meta' },
        t.hotel_name ? h('span', {}, t.hotel_name, ' ', stars(t.hotel_stars)) : null),
      h('div', { class: 'tour-card__meta' },
        h('span', {}, `📅 ${fmtDateShort(t.start_date)}, ${nightsText(t.nights)}`),
        h('span', {}, `✈ из г. ${t.departure_city}`)),
      h('div', { class: 'tour-card__foot' },
        h('div', { class: 'price' }, fmtMoney(t.price), h('small', {}, ' / чел.')),
        seatsLabel(t.seats_available))));
}
