// токен и текущий пользователь (localStorage может быть недоступен, поэтому try)
const KEY = 'tourdesk.token';
const listeners = new Set();

function readToken() {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

export const auth = {
  token: readToken(),
  user: null,

  get isStaff() { return !!this.user && ['manager', 'admin'].includes(this.user.role); },
  get isAdmin() { return this.user?.role === 'admin'; },

  set(token, user) {
    this.token = token;
    this.user = user;
    try { localStorage.setItem(KEY, token); } catch { /* приватный режим браузера */ }
    this.emit();
  },

  setUser(user) {
    this.user = user;
    this.emit();
  },

  logout({ expired = false } = {}) {
    this.token = null;
    this.user = null;
    try { localStorage.removeItem(KEY); } catch { /* ignore */ }
    this.emit({ expired });
  },

  onChange(fn) { listeners.add(fn); },
  emit(info = {}) { listeners.forEach((fn) => fn(info)); },
};
