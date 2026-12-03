// простой роутер: /api/tours/:id + цепочка обработчиков
export class Router {
  constructor() {
    this.routes = [];
  }

  add(method, pattern, ...handlers) {
    const keys = [];
    const regex = new RegExp(
      '^' + pattern.replace(/\/:([a-zA-Z_]+)/g, (_, key) => { keys.push(key); return '/([^/]+)'; }) + '/?$',
    );
    this.routes.push({ method, regex, keys, handlers, pattern });
    return this;
  }

  get(p, ...h) { return this.add('GET', p, ...h); }
  post(p, ...h) { return this.add('POST', p, ...h); }
  put(p, ...h) { return this.add('PUT', p, ...h); }
  patch(p, ...h) { return this.add('PATCH', p, ...h); }
  delete(p, ...h) { return this.add('DELETE', p, ...h); }

  // null - нет пути, methodNotAllowed - путь есть, метод другой
  match(method, pathname) {
    let pathMatched = false;
    for (const route of this.routes) {
      const m = route.regex.exec(pathname);
      if (!m) continue;
      pathMatched = true;
      if (route.method !== method) continue;
      const params = {};
      route.keys.forEach((k, i) => { params[k] = decodeURIComponent(m[i + 1]); });
      return { handlers: route.handlers, params };
    }
    return pathMatched ? { methodNotAllowed: true } : null;
  }
}
