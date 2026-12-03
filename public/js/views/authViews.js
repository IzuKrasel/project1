import { api } from '../api.js';
import { auth } from '../auth.js';
import { h, mount, field, onSubmit, toast } from '../ui.js';
import { navigate } from '../router.js';

// next только внутренний путь (open redirect)
const safeNext = (next, fallback) => (next && next.startsWith('/') && !next.startsWith('//') ? next : fallback);
const homeFor = (u) => (u.role === 'client' ? '/cabinet' : '/staff');

export function loginView(app, { query }) {
  if (auth.user) return navigate(homeFor(auth.user), { replace: true });
  const form = onSubmit(h('form', { class: 'form', novalidate: true },
    field('E-mail', h('input', { name: 'email', type: 'email', required: true, autocomplete: 'username', maxlength: 120 })),
    field('Пароль', h('input', { name: 'password', type: 'password', required: true, autocomplete: 'current-password', maxlength: 72 })),
    h('button', { class: 'btn btn--block', type: 'submit' }, 'Войти')), async (data) => {
    const { token, user } = await api.post('/api/auth/login', data);
    auth.set(token, user);
    toast(`Добро пожаловать, ${user.full_name.split(' ')[1] || user.full_name}!`, 'success');
    navigate(safeNext(query.next, homeFor(user)));
  });

  // кнопки с демо-аккаунтами
  const fill = (email, password) => { form.email.value = email; form.password.value = password; };
  const demo = h('div', { class: 'demo-hint' }, 'Демо-доступ: ',
    h('button', { type: 'button', onclick: () => fill('client@tourdesk.ru', 'Client123') }, 'клиент'), ' · ',
    h('button', { type: 'button', onclick: () => fill('manager@tourdesk.ru', 'Manager123') }, 'менеджер'), ' · ',
    h('button', { type: 'button', onclick: () => fill('admin@tourdesk.ru', 'Admin123') }, 'администратор'));

  mount(app, h('div', { class: 'narrow' }, h('div', { class: 'card' },
    h('h1', {}, 'Вход'), form,
    h('p', { class: 'small' }, 'Нет учётной записи? ', h('a', { href: `/register${query.next ? '?next=' + encodeURIComponent(query.next) : ''}` }, 'Зарегистрируйтесь')),
    demo)));
}

export function registerView(app, { query }) {
  if (auth.user) return navigate(homeFor(auth.user), { replace: true });
  const form = onSubmit(h('form', { class: 'form', novalidate: true },
    field('ФИО', h('input', { name: 'full_name', required: true, autocomplete: 'name', maxlength: 100, placeholder: 'Иванов Иван Иванович' })),
    field('E-mail', h('input', { name: 'email', type: 'email', required: true, autocomplete: 'email', maxlength: 120 })),
    field('Телефон', h('input', { name: 'phone', type: 'tel', autocomplete: 'tel', maxlength: 20, placeholder: '+7 900 000-00-00' })),
    field('Пароль', h('input', { name: 'password', type: 'password', required: true, autocomplete: 'new-password', maxlength: 72 }),
      { hint: 'Не менее 8 символов, буквы и цифры' }),
    field('Повторите пароль', h('input', { name: 'password2', type: 'password', required: true, autocomplete: 'new-password', maxlength: 72 })),
    h('button', { class: 'btn btn--block btn--accent', type: 'submit' }, 'Зарегистрироваться')), async (data) => {
    if (data.password !== data.password2) {
      const err = new Error('Пароли не совпадают');
      err.details = { password2: 'пароли не совпадают' };
      throw err;
    }
    delete data.password2;
    const { token, user } = await api.post('/api/auth/register', data);
    auth.set(token, user);
    toast('Регистрация прошла успешно', 'success');
    navigate(safeNext(query.next, '/'));
  });
  mount(app, h('div', { class: 'narrow' }, h('div', { class: 'card' },
    h('h1', {}, 'Регистрация'), form,
    h('p', { class: 'small' }, 'Уже есть учётная запись? ', h('a', { href: '/login' }, 'Войти')))));
}
