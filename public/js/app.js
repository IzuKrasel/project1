import { api } from './api.js';
import { auth } from './auth.js';
import { h, mount, toast } from './ui.js';
import { route, render, navigate, onNavigate } from './router.js';
import { catalogView } from './views/catalog.js';
import { tourView } from './views/tour.js';
import { loginView, registerView } from './views/authViews.js';
import { cabinetView, profileView, bookingView } from './views/cabinet.js';
import { dashboardView, staffBookingsView, staffToursView, tourFormView, clientsView } from './views/staff.js';
import { usersView, dictionariesView, auditView } from './views/admin.js';

const STAFF = ['manager', 'admin'];

// маршруты
route('/', catalogView);
route('/tours/:id', tourView);
route('/login', loginView);
route('/register', registerView);
route('/cabinet', cabinetView, { roles: ['client', 'manager', 'admin'] });
route('/profile', profileView, { roles: ['client', 'manager', 'admin'] });
route('/bookings/:id', bookingView, { roles: ['client', 'manager', 'admin'] });
route('/staff', dashboardView, { roles: STAFF });
route('/staff/bookings', staffBookingsView, { roles: STAFF });
route('/staff/tours', staffToursView, { roles: STAFF });
route('/staff/tours/new', tourFormView, { roles: STAFF });
route('/staff/tours/:id/edit', tourFormView, { roles: STAFF });
route('/staff/clients', clientsView, { roles: STAFF });
route('/admin/users', usersView, { roles: ['admin'] });
route('/admin/dictionaries', dictionariesView, { roles: STAFF });
route('/admin/audit', auditView, { roles: ['admin'] });
route('/forbidden', (app) => mount(app, h('div', { class: 'card empty' }, h('b', {}, 'Доступ запрещён'), 'У вашей роли нет прав на этот раздел.')));
route('.*', (app) => mount(app, h('div', { class: 'card empty' }, h('b', {}, 'Страница не найдена'), h('a', { href: '/' }, 'Перейти в каталог туров'))));

// меню в шапке зависит от роли
const nav = document.getElementById('mainnav');
function renderNav() {
  const u = auth.user;
  const link = (href, text) => h('a', { href, class: location.pathname === href ? 'active' : null }, text);
  const items = [link('/', 'Туры')];
  if (!u) {
    items.push(link('/login', 'Вход'), link('/register', 'Регистрация'));
  } else {
    if (u.role === 'client') items.push(link('/cabinet', 'Мои заявки'));
    if (STAFF.includes(u.role)) items.push(link('/staff', 'Рабочее место'));
    if (u.role === 'admin') items.push(link('/admin/users', 'Администрирование'));
    items.push(
      h('a', { href: '/profile', class: 'nav-user', title: u.email }, u.full_name.split(' ').slice(0, 2).join(' '),
        h('span', { class: 'role-chip' }, { client: 'клиент', manager: 'менеджер', admin: 'админ' }[u.role])),
      h('button', { type: 'button', onclick: () => { auth.logout(); toast('Вы вышли из системы'); navigate('/'); } }, 'Выйти'));
  }
  mount(nav, items);
}
onNavigate(() => {
  renderNav();
  nav.classList.remove('open');
  document.getElementById('menu-toggle').setAttribute('aria-expanded', 'false');
});
auth.onChange(({ expired }) => {
  renderNav();
  if (expired) {
    toast('Сессия истекла, войдите снова', 'error');
    navigate(`/login?next=${encodeURIComponent(location.pathname)}`, { replace: true });
  }
});

document.getElementById('menu-toggle').addEventListener('click', (e) => {
  const open = nav.classList.toggle('open');
  e.currentTarget.setAttribute('aria-expanded', String(open));
});

document.getElementById('topsearch').addEventListener('submit', (e) => {
  e.preventDefault();
  const q = e.currentTarget.q.value.trim();
  navigate(q ? `/?q=${encodeURIComponent(q)}` : '/');
});

// если токен сохранён - подтягиваем пользователя
(async function start() {
  if (auth.token) {
    try {
      const { user } = await api.get('/api/auth/me');
      auth.user = user;
    } catch {
      auth.logout();
    }
  }
  renderNav();
  render();
})();
