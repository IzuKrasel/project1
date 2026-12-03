// роутер на history api
import { auth } from './auth.js';

const routes = [];

export function route(pattern, view, { roles } = {}) {
  const keys = [];
  const regex = new RegExp('^' + pattern.replace(/:([a-z_]+)/gi, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
  routes.push({ regex, keys, view, roles, pattern });
}

export function navigate(url, { replace = false } = {}) {
  if (replace) history.replaceState({}, '', url);
  else history.pushState({}, '', url);
  render();
}

// меняем ?параметры без новой записи в истории
export function setQuery(params) {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== null && v !== '' && v !== false) sp.set(k, v);
  const s = sp.toString();
  history.replaceState({}, '', location.pathname + (s ? `?${s}` : ''));
}

let onRender = () => {};
export function onNavigate(fn) { onRender = fn; }

export async function render() {
  const path = location.pathname;
  const query = Object.fromEntries(new URLSearchParams(location.search));
  const app = document.getElementById('app');
  for (const r of routes) {
    const m = r.regex.exec(path);
    if (!m) continue;
    const params = {};
    r.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
    // проверка роли тут только для удобства, права всё равно проверяет сервер
    if (r.roles) {
      if (!auth.user) return navigate(`/login?next=${encodeURIComponent(path + location.search)}`, { replace: true });
      if (!r.roles.includes(auth.user.role)) return navigate('/forbidden', { replace: true });
    }
    onRender(path);
    window.scrollTo(0, 0);
    try {
      await r.view(app, { params, query });
    } catch (err) {
      console.error(err);
      app.replaceChildren();
      const box = document.createElement('div');
      box.className = 'card empty';
      box.textContent = err.status === 404 ? 'Страница или запись не найдена' : `Ошибка: ${err.message}`;
      app.append(box);
    }
    app.focus({ preventScroll: true });
    return;
  }
}

// внутренние ссылки открываем без перезагрузки
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  if (!a || a.target === '_blank' || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return;
  const href = a.getAttribute('href');
  if (!href.startsWith('/') || href.startsWith('/api')) return;
  e.preventDefault();
  navigate(href);
});
window.addEventListener('popstate', render);
