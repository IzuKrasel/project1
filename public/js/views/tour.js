import { api } from '../api.js';
import { auth } from '../auth.js';
import { h, mount, fmtMoney, fmtDate, nightsText, MEALS, coverStyle, stars, field, onSubmit, toast, select } from '../ui.js';
import { navigate } from '../router.js';
import { seatsLabel } from './catalog.js';

const GROUP_MIN = 4;
const GROUP_DISCOUNT = 5;
export const calcTotal = (price, persons) => (persons >= GROUP_MIN ? Math.round(price * persons * (100 - GROUP_DISCOUNT) / 100) : price * persons);

export async function tourView(app, { params }) {
  const t = await api.get(`/api/tours/${encodeURIComponent(params.id)}`);
  document.title = `${t.title} - ТурДеск`;

  const fact = (label, value) => h('div', { class: 'fact' }, h('span', {}, label), h('b', {}, value));

  const info = h('article', {},
    h('div', { class: 'cover cover--lg', style: coverStyle(t.country_name) },
      h('span', { class: 'cover__country' }, `${t.country_name}${t.hotel_city ? ', ' + t.hotel_city : ''}`),
      !t.is_published ? h('span', { class: 'cover__badge' }, 'Не опубликован') : null),
    h('div', { class: 'card', style: 'margin-top:16px' },
      h('h1', {}, t.title),
      t.hotel_name ? h('p', { class: 'muted' }, `Отель ${t.hotel_name} `, stars(t.hotel_stars)) : null,
      h('div', { class: 'facts' },
        fact('Даты', `${fmtDate(t.start_date)} - ${fmtDate(t.end_date)}`),
        fact('Продолжительность', nightsText(t.nights)),
        fact('Вылет', `из г. ${t.departure_city}`),
        fact('Питание', MEALS[t.meal_type]),
        fact('Виза', t.visa_required ? 'Требуется' : 'Не нужна'),
        fact('Места', `${t.seats_available} из ${t.seats_total}`)),
      h('h2', {}, 'Описание'),
      h('p', { style: 'white-space:pre-line' }, t.description || 'Описание появится позже.'),
      h('h2', {}, 'В стоимость входит'),
      h('ul', {}, h('li', {}, 'Авиаперелёт туда и обратно'), h('li', {}, 'Групповой трансфер аэропорт - отель - аэропорт'),
        h('li', {}, `Проживание, питание: ${MEALS[t.meal_type].toLowerCase()}`), h('li', {}, 'Медицинская страховка'))));

  mount(app, h('div', { class: 'tour-page' }, info, h('aside', { class: 'booking-box' }, bookingBox(t))));
}

function bookingBox(t) {
  const box = h('div', { class: 'card' });
  const header = [h('div', { class: 'price' }, fmtMoney(t.price), h('small', {}, ' за человека')), h('p', {}, seatsLabel(t.seats_available))];

  if (t.seats_available <= 0 || !t.is_published) {
    mount(box, header, h('p', { class: 'muted' }, 'Бронирование недоступно. Подберите другой тур или позвоните нам.'));
    return box;
  }
  if (!auth.user) {
    mount(box, header,
      h('p', {}, 'Чтобы забронировать тур, войдите или зарегистрируйтесь - это займёт минуту.'),
      h('div', { class: 'btn-row' },
        h('a', { class: 'btn btn--accent', href: `/login?next=/tours/${t.id}` }, 'Войти и забронировать'),
        h('a', { class: 'btn btn--ghost', href: `/register?next=/tours/${t.id}` }, 'Регистрация')));
    return box;
  }

  const maxPersons = Math.min(10, t.seats_available);
  const totalEl = h('b', { class: 'price' }, fmtMoney(t.price));
  const discountEl = h('div', { class: 'small muted' });
  const persons = select('persons', Array.from({ length: maxPersons }, (_, i) => [i + 1, String(i + 1)]), 1, { 'data-type': 'int' });
  const update = () => {
    const n = Number(persons.value);
    totalEl.textContent = fmtMoney(calcTotal(t.price, n));
    discountEl.textContent = n >= GROUP_MIN ? `Групповая скидка ${GROUP_DISCOUNT} % применена` : `Скидка ${GROUP_DISCOUNT} % для групп от ${GROUP_MIN} человек`;
  };
  persons.addEventListener('change', update);
  update();

  const staffClient = auth.isStaff
    ? field('Клиент (для заявки по телефону)', h('input', { name: 'client_id', type: 'number', min: 1, placeholder: 'ID клиента - пусто, если для себя' }),
      { hint: 'ID можно найти в разделе «Клиенты»' })
    : null;

  const form = onSubmit(h('form', { class: 'form', novalidate: true },
    field('Количество туристов', persons),
    field('Контактный телефон', h('input', { name: 'contact_phone', type: 'tel', required: true, value: auth.user.phone || '', placeholder: '+7 900 000-00-00', maxlength: 20 })),
    field('Пожелания', h('textarea', { name: 'comment', maxlength: 1000, placeholder: 'Например: номер с видом на море' })),
    staffClient,
    h('div', { class: 'total-line' }, h('span', {}, 'Итого:'), totalEl),
    discountEl,
    h('button', { class: 'btn btn--accent btn--block', type: 'submit' }, 'Отправить заявку')), async (data) => {
    if (!data.client_id) delete data.client_id;
    const b = await api.post('/api/bookings', { ...data, tour_id: t.id });
    toast(`Заявка №${b.id} принята! Менеджер свяжется с вами.`, 'success');
    navigate(`/bookings/${b.id}`);
  });
  mount(box, header, form);
  return box;
}
