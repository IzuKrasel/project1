// кабинет: мои заявки, заявка, профиль
import { api, qs } from '../api.js';
import { auth } from '../auth.js';
import { h, mount, fmtMoney, fmtDateShort, fmtDateTime, nightsText, statusBadge, STATUS, PAY_METHODS, pagination, loader, empty,
  field, onSubmit, toast, confirmDialog, select, modal } from '../ui.js';
import { navigate } from '../router.js';

export async function cabinetView(app, { query }) {
  if (auth.isStaff) return navigate('/staff/bookings', { replace: true });
  const state = { status: query.status || '', page: 1 };
  const list = h('div', {}, loader());
  const tabs = h('div', { class: 'tabs', role: 'tablist' });

  const renderTabs = () => mount(tabs, [['', 'Все'], ...Object.entries(STATUS)].map(([v, t]) =>
    h('button', { role: 'tab', 'aria-selected': String(state.status === v), onclick: () => { state.status = v; state.page = 1; renderTabs(); load(); } }, t)));

  mount(app,
    h('div', { class: 'page-head' }, h('h1', {}, 'Мои заявки'), h('a', { class: 'btn btn--accent', href: '/' }, 'Подобрать тур')),
    tabs, list);
  renderTabs();

  async function load() {
    list.replaceChildren(loader());
    const data = await api.get('/api/bookings' + qs({ status: state.status, page: state.page }));
    if (!data.items.length) {
      mount(list, h('div', { class: 'card' }, empty('Заявок пока нет', 'Выберите тур в каталоге и отправьте заявку - она появится здесь.')));
      return;
    }
    mount(list,
      h('div', { class: 'table-wrap' }, h('table', { class: 'table responsive' },
        h('thead', {}, h('tr', {}, ['№', 'Тур', 'Даты', 'Туристов', 'Сумма', 'Оплачено', 'Статус'].map((c) => h('th', {}, c)))),
        h('tbody', {}, data.items.map((b) => h('tr', {},
          h('td', { 'data-label': '№' }, h('a', { href: `/bookings/${b.id}` }, `№${b.id}`)),
          h('td', { 'data-label': 'Тур' }, h('a', { href: `/bookings/${b.id}` }, b.tour_title), h('div', { class: 'small muted' }, b.country_name)),
          h('td', { 'data-label': 'Даты', class: 'nowrap' }, `${fmtDateShort(b.tour_start_date)}, ${nightsText(b.tour_nights)}`),
          h('td', { 'data-label': 'Туристов' }, String(b.persons)),
          h('td', { 'data-label': 'Сумма', class: 'nowrap' }, fmtMoney(b.total_price)),
          h('td', { 'data-label': 'Оплачено', class: 'nowrap' }, fmtMoney(b.paid_amount)),
          h('td', { 'data-label': 'Статус' }, statusBadge(b.status))))))),
      pagination(data, (p) => { state.page = p; load(); }));
  }
  await load();
}

export async function bookingView(app, { params }) {
  const b = await api.get(`/api/bookings/${encodeURIComponent(params.id)}`);
  const staff = auth.isStaff;
  const rest = b.total_price - b.paid_amount;
  const reload = () => bookingView(app, { params });

  const row = (label, value) => h('tr', {}, h('th', { style: 'width:40%' }, label), h('td', {}, value));
  const details = h('div', { class: 'table-wrap' }, h('table', { class: 'table' }, h('tbody', {},
    row('Тур', h('a', { href: `/tours/${b.tour_id}` }, b.tour_title)),
    row('Страна', b.country_name),
    row('Даты', `${fmtDateShort(b.tour_start_date)}, ${nightsText(b.tour_nights)}`),
    row('Туристов', String(b.persons)),
    row('Стоимость', fmtMoney(b.total_price)),
    row('Оплачено', `${fmtMoney(b.paid_amount)}${rest > 0 && b.status !== 'cancelled' ? ` (остаток ${fmtMoney(rest)})` : ''}`),
    row('Статус', statusBadge(b.status)),
    staff ? row('Клиент', `${b.client_name} · ${b.client_email}`) : null,
    row('Телефон', b.contact_phone),
    row('Ответственный менеджер', b.manager_name || 'не назначен'),
    row('Пожелания', b.comment || '-'),
    row('Создана', fmtDateTime(b.created_at)))));

  // кнопки действий
  const actions = h('div', { class: 'btn-row' });
  const labels = { confirmed: 'Подтвердить', paid: 'Отметить оплаченной', completed: 'Завершить', cancelled: 'Отменить заявку' };
  const changeStatus = async (status) => {
    if (status === 'cancelled' && !(await confirmDialog(`Отменить заявку №${b.id}? Места вернутся в продажу.`, { okText: 'Отменить заявку', danger: true }))) return;
    try {
      await api.patch(`/api/bookings/${b.id}/status`, { status });
      toast(`Статус изменён: ${STATUS[status]}`, 'success');
      reload();
    } catch (err) { toast(err.message, 'error'); }
  };
  if (staff) {
    for (const s of b.next_statuses) {
      if (s === 'paid' && rest > 0) continue; // paid ставится сам после оплаты
      if (s === 'completed' && b.tour_start_date > new Date().toISOString().slice(0, 10)) continue;
      actions.append(h('button', { class: `btn btn--sm ${s === 'cancelled' ? 'btn--danger' : ''}`, onclick: () => changeStatus(s) }, labels[s]));
    }
    if (['new', 'confirmed'].includes(b.status) && rest > 0) {
      actions.append(h('button', { class: 'btn btn--sm btn--accent', onclick: () => paymentDialog(b, reload) }, 'Внести оплату'));
    }
    if (b.manager_id !== auth.user.id && !['cancelled', 'completed'].includes(b.status)) {
      actions.append(h('button', { class: 'btn btn--sm btn--ghost', onclick: async () => {
        await api.patch(`/api/bookings/${b.id}/assign`, {});
        toast('Заявка назначена на вас', 'success');
        reload();
      } }, 'Взять в работу'));
    }
  } else if (['new', 'confirmed'].includes(b.status) && b.tour_start_date > new Date().toISOString().slice(0, 10)) {
    actions.append(h('button', { class: 'btn btn--sm btn--danger', onclick: () => changeStatus('cancelled') }, 'Отменить заявку'));
  }

  const payments = h('div', { class: 'card' }, h('h2', {}, 'Оплаты'),
    b.payments.length
      ? h('ul', { class: 'timeline' }, b.payments.map((p) => h('li', {},
        h('b', {}, fmtMoney(p.amount)), ` - ${PAY_METHODS[p.method]}, ${fmtDateTime(p.paid_at)}`,
        p.created_by_name ? h('div', { class: 'small muted' }, `принял: ${p.created_by_name}`) : null)))
      : h('p', { class: 'muted' }, 'Оплат пока не было. После подтверждения заявки менеджер выставит счёт.'));

  mount(app,
    h('div', { class: 'page-head' },
      h('h1', {}, `Заявка №${b.id}`),
      h('a', { class: 'btn btn--ghost btn--sm', href: staff ? '/staff/bookings' : '/cabinet' }, '← К списку заявок')),
    actions.childElementCount ? h('div', { class: 'card', style: 'margin-bottom:16px' }, actions) : null,
    details, payments);
}

function paymentDialog(b, done) {
  const rest = b.total_price - b.paid_amount;
  const form = onSubmit(h('form', { class: 'form', novalidate: true },
    h('p', { class: 'muted' }, `Остаток к оплате: ${fmtMoney(rest)}`),
    field('Сумма, ₽', h('input', { name: 'amount', type: 'number', min: 1, max: rest, value: rest, required: true })),
    field('Способ оплаты', select('method', Object.entries(PAY_METHODS), 'card')),
    h('div', { class: 'btn-row' }, h('button', { class: 'btn', type: 'submit' }, 'Провести оплату'))), async (data) => {
    const r = await api.post(`/api/bookings/${b.id}/payments`, data);
    m.close();
    toast(r.booking.status === 'paid' ? 'Оплата внесена полностью - заявка оплачена' : 'Оплата внесена', 'success');
    done();
  });
  const m = modal(`Оплата по заявке №${b.id}`, form);
}

export function profileView(app) {
  const u = auth.user;
  const form = onSubmit(h('form', { class: 'form', novalidate: true },
    field('E-mail', h('input', { value: u.email, disabled: true })),
    field('ФИО', h('input', { name: 'full_name', value: u.full_name, maxlength: 100 })),
    field('Телефон', h('input', { name: 'phone', type: 'tel', value: u.phone || '', maxlength: 20 })),
    h('h2', { style: 'margin-top:8px' }, 'Смена пароля'),
    field('Текущий пароль', h('input', { name: 'current_password', type: 'password', autocomplete: 'current-password' })),
    field('Новый пароль', h('input', { name: 'new_password', type: 'password', autocomplete: 'new-password' }), { hint: 'Оставьте пустым, если не меняете' }),
    h('button', { class: 'btn', type: 'submit' }, 'Сохранить')), async (data) => {
    if (!data.new_password) { delete data.new_password; delete data.current_password; }
    const { user } = await api.put('/api/auth/me', data);
    auth.setUser(user);
    toast('Профиль сохранён', 'success');
    form.current_password.value = '';
    form.new_password.value = '';
  });
  mount(app, h('div', { class: 'narrow' }, h('div', { class: 'card' }, h('h1', {}, 'Профиль'),
    h('p', { class: 'muted small' }, `Роль: ${{ client: 'клиент', manager: 'менеджер', admin: 'администратор' }[u.role]}`), form)));
}
