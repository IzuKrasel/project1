// генерирует docs/openapi.json и коллекцию postman (npm run docs:api)
import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR } from '../server/config.js';

const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema, description = 'Успешно') => ({ description, content: { 'application/json': { schema } } });
const body = (schema, example) => ({ required: true, content: { 'application/json': { schema, ...(example ? { example } : {}) } } });
const err = (description) => json(ref('Error'), description);
const idParam = { name: 'id', in: 'path', required: true, schema: { type: 'integer', minimum: 1 } };
const q = (name, schema, description) => ({ name, in: 'query', required: false, schema, description });
const pageParams = [q('page', { type: 'integer', minimum: 1, default: 1 }, 'Номер страницы'), q('limit', { type: 'integer', minimum: 1, maximum: 100 }, 'Записей на странице')];
const paged = (item) => ({ type: 'object', properties: { items: { type: 'array', items: ref(item) }, total: { type: 'integer' }, page: { type: 'integer' }, limit: { type: 'integer' }, pages: { type: 'integer' } } });
const auth = [{ bearerAuth: [] }];
const E401 = err('Требуется авторизация'), E403 = err('Недостаточно прав'), E404 = err('Не найдено'), E400 = err('Ошибка валидации'), E409 = err('Конфликт');

const spec = {
  openapi: '3.0.3',
  info: {
    title: 'ТурДеск API',
    version: '1.0.0',
    description: 'REST API веб-приложения для оптимизации работы туристической фирмы. Аутентификация - JWT в заголовке `Authorization: Bearer <token>`. ' +
      'Роли: guest (без токена), client, manager, admin. Все ответы в JSON; ошибки - `{ "error": "...", "details": { "поле": "сообщение" } }`.',
  },
  servers: [{ url: 'http://localhost:3000', description: 'Локальный сервер' }],
  tags: [
    { name: 'Auth', description: 'Регистрация, вход, профиль' },
    { name: 'Tours', description: 'Каталог и управление турами' },
    { name: 'Bookings', description: 'Заявки (бронирования) и оплаты' },
    { name: 'Dictionaries', description: 'Справочники: страны и отели' },
    { name: 'Admin', description: 'Пользователи, статистика, журнал действий' },
    { name: 'System', description: 'Служебные' },
  ],
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: {
      Error: { type: 'object', properties: { error: { type: 'string' }, details: { type: 'object', additionalProperties: { type: 'string' } } }, example: { error: 'Ошибка валидации данных', details: { email: 'некорректный e-mail' } } },
      User: { type: 'object', properties: { id: { type: 'integer' }, email: { type: 'string', format: 'email' }, full_name: { type: 'string' }, phone: { type: 'string', nullable: true }, role: { type: 'string', enum: ['client', 'manager', 'admin'] }, is_active: { type: 'integer', enum: [0, 1] }, created_at: { type: 'string' }, updated_at: { type: 'string' } } },
      AuthResult: { type: 'object', properties: { token: { type: 'string', description: 'JWT, срок жизни 8 часов' }, user: ref('User') } },
      Tour: { type: 'object', properties: {
        id: { type: 'integer' }, title: { type: 'string' }, description: { type: 'string' }, country_id: { type: 'integer' }, country_name: { type: 'string' },
        hotel_id: { type: 'integer', nullable: true }, hotel_name: { type: 'string', nullable: true }, hotel_city: { type: 'string', nullable: true }, hotel_stars: { type: 'integer', nullable: true },
        departure_city: { type: 'string' }, start_date: { type: 'string', format: 'date' }, end_date: { type: 'string', format: 'date' }, nights: { type: 'integer' },
        meal_type: { type: 'string', enum: ['RO', 'BB', 'HB', 'FB', 'AI'] }, price: { type: 'integer', description: 'Цена за человека, руб.' },
        seats_total: { type: 'integer' }, seats_available: { type: 'integer', description: 'Вычисляется: всего мест − забронировано' },
        is_published: { type: 'integer', enum: [0, 1] }, visa_required: { type: 'integer', enum: [0, 1] }, created_at: { type: 'string' }, updated_at: { type: 'string' } } },
      TourInput: { type: 'object', required: ['title', 'country_id', 'departure_city', 'start_date', 'nights', 'meal_type', 'price', 'seats_total'], properties: {
        title: { type: 'string', minLength: 3, maxLength: 120 }, description: { type: 'string', maxLength: 5000 }, country_id: { type: 'integer' }, hotel_id: { type: 'integer', nullable: true },
        departure_city: { type: 'string' }, start_date: { type: 'string', format: 'date' }, nights: { type: 'integer', minimum: 1, maximum: 60 },
        meal_type: { type: 'string', enum: ['RO', 'BB', 'HB', 'FB', 'AI'] }, price: { type: 'integer', minimum: 0 }, seats_total: { type: 'integer', minimum: 1, maximum: 500 }, is_published: { type: 'boolean' } } },
      Booking: { type: 'object', properties: {
        id: { type: 'integer' }, tour_id: { type: 'integer' }, tour_title: { type: 'string' }, tour_start_date: { type: 'string', format: 'date' }, tour_nights: { type: 'integer' }, country_name: { type: 'string' },
        client_id: { type: 'integer' }, client_name: { type: 'string' }, client_email: { type: 'string' }, manager_id: { type: 'integer', nullable: true }, manager_name: { type: 'string', nullable: true },
        persons: { type: 'integer' }, total_price: { type: 'integer' }, paid_amount: { type: 'integer' },
        status: { type: 'string', enum: ['new', 'confirmed', 'paid', 'completed', 'cancelled'] }, next_statuses: { type: 'array', items: { type: 'string' } },
        contact_phone: { type: 'string' }, comment: { type: 'string' }, created_at: { type: 'string' }, updated_at: { type: 'string' } } },
      BookingInput: { type: 'object', required: ['tour_id', 'persons', 'contact_phone'], properties: {
        tour_id: { type: 'integer' }, persons: { type: 'integer', minimum: 1, maximum: 10 }, contact_phone: { type: 'string' }, comment: { type: 'string', maxLength: 1000 },
        client_id: { type: 'integer', description: 'Только для сотрудника: оформление заявки за клиента' } } },
      Payment: { type: 'object', properties: { id: { type: 'integer' }, booking_id: { type: 'integer' }, amount: { type: 'integer' }, method: { type: 'string', enum: ['card', 'cash', 'transfer'] }, paid_at: { type: 'string' }, created_by_name: { type: 'string' } } },
      Country: { type: 'object', properties: { id: { type: 'integer' }, name: { type: 'string' }, visa_required: { type: 'integer' }, tours_count: { type: 'integer' }, hotels_count: { type: 'integer' } } },
      Hotel: { type: 'object', properties: { id: { type: 'integer' }, name: { type: 'string' }, city: { type: 'string' }, stars: { type: 'integer', minimum: 1, maximum: 5 }, country_id: { type: 'integer' }, country_name: { type: 'string' } } },
      AuditEntry: { type: 'object', properties: { id: { type: 'integer' }, action: { type: 'string' }, entity: { type: 'string' }, entity_id: { type: 'integer', nullable: true }, details: { type: 'string' }, created_at: { type: 'string' }, user_name: { type: 'string' } } },
    },
  },
  paths: {
    '/api/health': { get: { tags: ['System'], summary: 'Проверка работоспособности', responses: { 200: json({ type: 'object', properties: { status: { type: 'string' }, time: { type: 'string' } } }) } } },
    '/api/auth/register': { post: { tags: ['Auth'], summary: 'Регистрация клиента', description: 'Пароль: 8-72 символа, буквы и цифры. Ограничение частоты: 10 запросов/мин с IP.',
      requestBody: body({ type: 'object', required: ['email', 'password', 'full_name'], properties: { email: { type: 'string' }, password: { type: 'string' }, full_name: { type: 'string' }, phone: { type: 'string' } } },
        { email: 'new.client@mail.ru', password: 'Secret123', full_name: 'Новиков Пётр', phone: '+7 900 123-45-67' }),
      responses: { 201: json(ref('AuthResult'), 'Создан'), 400: E400, 409: err('E-mail уже занят'), 429: err('Слишком много запросов') } } },
    '/api/auth/login': { post: { tags: ['Auth'], summary: 'Вход', requestBody: body({ type: 'object', required: ['email', 'password'], properties: { email: { type: 'string' }, password: { type: 'string' } } }, { email: 'manager@tourdesk.ru', password: 'Manager123' }),
      responses: { 200: json(ref('AuthResult')), 401: err('Неверный e-mail или пароль'), 403: err('Учётная запись заблокирована'), 429: err('Слишком много запросов') } } },
    '/api/auth/me': {
      get: { tags: ['Auth'], summary: 'Текущий пользователь', security: auth, responses: { 200: json({ type: 'object', properties: { user: ref('User') } }), 401: E401 } },
      put: { tags: ['Auth'], summary: 'Изменение профиля / пароля', security: auth, requestBody: body({ type: 'object', properties: { full_name: { type: 'string' }, phone: { type: 'string' }, current_password: { type: 'string' }, new_password: { type: 'string' } } }),
        responses: { 200: json({ type: 'object', properties: { user: ref('User') } }), 400: E400, 401: E401 } },
    },
    '/api/tours': {
      get: { tags: ['Tours'], summary: 'Каталог туров (поиск, фильтрация, сортировка, пагинация)', description: 'Гостям и клиентам возвращаются только опубликованные будущие туры. Сотрудник с `scope=all` видит все.',
        parameters: [q('q', { type: 'string' }, 'Поиск по названию, описанию, стране, отелю'), q('country_id', { type: 'integer' }), q('meal_type', { type: 'string', enum: ['RO', 'BB', 'HB', 'FB', 'AI'] }),
          q('price_min', { type: 'integer' }), q('price_max', { type: 'integer' }), q('date_from', { type: 'string', format: 'date' }), q('date_to', { type: 'string', format: 'date' }),
          q('departure_city', { type: 'string' }), q('only_available', { type: 'boolean' }, 'Только с местами'),
          q('sort', { type: 'string', enum: ['date_asc', 'date_desc', 'price_asc', 'price_desc', 'new'] }), q('scope', { type: 'string', enum: ['all'] }, 'Для сотрудников: включая черновики и прошедшие'), ...pageParams],
        responses: { 200: json(paged('Tour')), 400: E400 } },
      post: { tags: ['Tours'], summary: 'Создать тур', description: 'Роли: manager, admin', security: auth,
        requestBody: body(ref('TourInput'), { title: 'Турция всё включено', country_id: 1, hotel_id: 1, departure_city: 'Москва', start_date: '2027-06-01', nights: 7, meal_type: 'AI', price: 99000, seats_total: 20, is_published: true }),
        responses: { 201: json(ref('Tour'), 'Создан'), 400: E400, 401: E401, 403: E403 } },
    },
    '/api/tours/meta': { get: { tags: ['Tours'], summary: 'Значения для фильтров (города вылета, типы питания)', responses: { 200: json({ type: 'object' }) } } },
    '/api/tours/{id}': {
      parameters: [idParam],
      get: { tags: ['Tours'], summary: 'Тур по id', responses: { 200: json(ref('Tour')), 404: E404 } },
      put: { tags: ['Tours'], summary: 'Изменить тур (частично)', description: 'Роли: manager, admin. Нельзя уменьшить число мест ниже уже забронированного.', security: auth, requestBody: body(ref('TourInput')),
        responses: { 200: json(ref('Tour')), 400: E400, 401: E401, 403: E403, 404: E404 } },
      delete: { tags: ['Tours'], summary: 'Удалить тур', description: 'Роли: manager, admin. Если по туру есть заявки - 409.', security: auth,
        responses: { 204: { description: 'Удалён' }, 401: E401, 403: E403, 404: E404, 409: E409 } },
    },
    '/api/bookings': {
      get: { tags: ['Bookings'], summary: 'Список заявок', description: 'Клиент видит только свои, сотрудник - все.', security: auth,
        parameters: [q('status', { type: 'string', enum: ['new', 'confirmed', 'paid', 'completed', 'cancelled'] }), q('q', { type: 'string' }, 'Поиск: клиент, e-mail, тур, телефон'),
          q('tour_id', { type: 'integer' }), q('mine', { type: 'integer', enum: [1] }, 'Сотрудник: только назначенные на меня'), q('unassigned', { type: 'boolean' }, 'Без ответственного'), ...pageParams],
        responses: { 200: json(paged('Booking')), 401: E401 } },
      post: { tags: ['Bookings'], summary: 'Создать заявку', description: 'Свободные места проверяются в транзакции. Для групп от 4 человек скидка 5 %.', security: auth,
        requestBody: body(ref('BookingInput'), { tour_id: 1, persons: 2, contact_phone: '+7 900 000-00-00', comment: 'Номер с видом на море' }),
        responses: { 201: json(ref('Booking'), 'Создана'), 400: E400, 401: E401, 404: E404, 409: err('Недостаточно мест') } },
    },
    '/api/bookings/{id}': { parameters: [idParam], get: { tags: ['Bookings'], summary: 'Заявка с оплатами', security: auth, responses: { 200: json({ allOf: [ref('Booking'), { type: 'object', properties: { payments: { type: 'array', items: ref('Payment') } } }] }), 401: E401, 404: E404 } } },
    '/api/bookings/{id}/status': { parameters: [idParam], patch: { tags: ['Bookings'], summary: 'Смена статуса заявки',
      description: 'Переходы: new→confirmed|cancelled, confirmed→paid|cancelled, paid→completed|cancelled. Клиент может только отменить свою new/confirmed заявку до начала тура.', security: auth,
      requestBody: body({ type: 'object', required: ['status'], properties: { status: { type: 'string', enum: ['new', 'confirmed', 'paid', 'completed', 'cancelled'] } } }, { status: 'confirmed' }),
      responses: { 200: json(ref('Booking')), 400: E400, 401: E401, 403: E403, 404: E404 } } },
    '/api/bookings/{id}/assign': { parameters: [idParam], patch: { tags: ['Bookings'], summary: 'Назначить ответственного менеджера', description: 'Роли: manager, admin. Без manager_id - назначить себя.', security: auth,
      requestBody: body({ type: 'object', properties: { manager_id: { type: 'integer' } } }), responses: { 200: json(ref('Booking')), 400: E400, 401: E401, 403: E403, 404: E404 } } },
    '/api/bookings/{id}/payments': {
      parameters: [idParam],
      get: { tags: ['Bookings'], summary: 'Оплаты по заявке', security: auth, responses: { 200: json({ type: 'array', items: ref('Payment') }), 401: E401, 404: E404 } },
      post: { tags: ['Bookings'], summary: 'Внести оплату', description: 'Роли: manager, admin. При полной оплате заявка автоматически получает статус paid.', security: auth,
        requestBody: body({ type: 'object', required: ['amount', 'method'], properties: { amount: { type: 'integer', minimum: 1 }, method: { type: 'string', enum: ['card', 'cash', 'transfer'] } } }, { amount: 50000, method: 'card' }),
        responses: { 201: json({ type: 'object', properties: { payment: ref('Payment'), booking: ref('Booking') } }, 'Проведена'), 400: E400, 401: E401, 403: E403, 404: E404 } },
    },
    '/api/countries': {
      get: { tags: ['Dictionaries'], summary: 'Список стран', responses: { 200: json({ type: 'array', items: ref('Country') }) } },
      post: { tags: ['Dictionaries'], summary: 'Добавить страну', description: 'Роли: manager, admin', security: auth, requestBody: body({ type: 'object', required: ['name'], properties: { name: { type: 'string' }, visa_required: { type: 'boolean' } } }, { name: 'Индонезия', visa_required: false }),
        responses: { 201: json(ref('Country'), 'Создана'), 400: E400, 401: E401, 403: E403, 409: E409 } },
    },
    '/api/countries/{id}': { parameters: [idParam],
      put: { tags: ['Dictionaries'], summary: 'Изменить страну', security: auth, requestBody: body({ type: 'object', properties: { name: { type: 'string' }, visa_required: { type: 'boolean' } } }), responses: { 200: json(ref('Country')), 400: E400, 404: E404, 409: E409 } },
      delete: { tags: ['Dictionaries'], summary: 'Удалить страну', description: 'Роль: admin. Нельзя удалить используемую страну.', security: auth, responses: { 204: { description: 'Удалена' }, 403: E403, 404: E404, 409: E409 } } },
    '/api/hotels': {
      get: { tags: ['Dictionaries'], summary: 'Список отелей', parameters: [q('country_id', { type: 'integer' })], responses: { 200: json({ type: 'array', items: ref('Hotel') }) } },
      post: { tags: ['Dictionaries'], summary: 'Добавить отель', description: 'Роли: manager, admin', security: auth,
        requestBody: body({ type: 'object', required: ['country_id', 'name', 'city', 'stars'], properties: { country_id: { type: 'integer' }, name: { type: 'string' }, city: { type: 'string' }, stars: { type: 'integer' } } }, { country_id: 1, name: 'Delphin Palace', city: 'Анталья', stars: 5 }),
        responses: { 201: json(ref('Hotel'), 'Создан'), 400: E400, 401: E401, 403: E403, 409: E409 } },
    },
    '/api/hotels/{id}': { parameters: [idParam],
      put: { tags: ['Dictionaries'], summary: 'Изменить отель', security: auth, requestBody: body({ type: 'object', properties: { country_id: { type: 'integer' }, name: { type: 'string' }, city: { type: 'string' }, stars: { type: 'integer' } } }), responses: { 200: json(ref('Hotel')), 400: E400, 404: E404, 409: E409 } },
      delete: { tags: ['Dictionaries'], summary: 'Удалить отель', description: 'Роль: admin', security: auth, responses: { 204: { description: 'Удалён' }, 403: E403, 404: E404 } } },
    '/api/users': {
      get: { tags: ['Admin'], summary: 'Пользователи', description: 'admin - все; manager - только клиенты', security: auth, parameters: [q('q', { type: 'string' }), q('role', { type: 'string', enum: ['client', 'manager', 'admin'] }), ...pageParams],
        responses: { 200: json(paged('User')), 401: E401, 403: E403 } },
      post: { tags: ['Admin'], summary: 'Создать пользователя (например, менеджера)', description: 'Роль: admin', security: auth,
        requestBody: body({ type: 'object', required: ['email', 'password', 'full_name', 'role'], properties: { email: { type: 'string' }, password: { type: 'string' }, full_name: { type: 'string' }, phone: { type: 'string' }, role: { type: 'string', enum: ['client', 'manager', 'admin'] } } },
          { email: 'manager3@tourdesk.ru', password: 'Manager123', full_name: 'Орлов Олег', role: 'manager' }),
        responses: { 201: json(ref('User'), 'Создан'), 400: E400, 401: E401, 403: E403, 409: E409 } },
    },
    '/api/users/staff': { get: { tags: ['Admin'], summary: 'Список активных сотрудников', security: auth, responses: { 200: json({ type: 'array', items: ref('User') }) } } },
    '/api/users/{id}': { parameters: [idParam],
      put: { tags: ['Admin'], summary: 'Изменить пользователя: роль, блокировка, пароль', description: 'Роль: admin. Нельзя снять права с последнего администратора.', security: auth,
        requestBody: body({ type: 'object', properties: { email: { type: 'string' }, full_name: { type: 'string' }, phone: { type: 'string' }, role: { type: 'string' }, is_active: { type: 'boolean' }, password: { type: 'string' } } }, { is_active: false }),
        responses: { 200: json(ref('User')), 400: E400, 403: E403, 404: E404, 409: E409 } },
      delete: { tags: ['Admin'], summary: 'Удалить пользователя', description: 'Роль: admin. Пользователя с заявками удалить нельзя (409) - только заблокировать.', security: auth, responses: { 204: { description: 'Удалён' }, 400: E400, 403: E403, 404: E404, 409: E409 } } },
    '/api/stats/summary': { get: { tags: ['Admin'], summary: 'Сводная статистика (KPI, выручка по месяцам, направления, менеджеры)', description: 'Роли: manager, admin', security: auth, responses: { 200: json({ type: 'object' }), 401: E401, 403: E403 } } },
    '/api/audit': { get: { tags: ['Admin'], summary: 'Журнал действий', description: 'Роль: admin', security: auth, parameters: [q('entity', { type: 'string' }), ...pageParams], responses: { 200: json(paged('AuditEntry')), 401: E401, 403: E403 } } },
  },
};

fs.writeFileSync(path.join(ROOT_DIR, 'docs', 'openapi.json'), JSON.stringify(spec, null, 2) + '\n');

// postman коллекция из того же описания
const folders = {};
for (const [p, ops] of Object.entries(spec.paths)) {
  for (const [method, op] of Object.entries(ops)) {
    if (method === 'parameters') continue;
    const tag = op.tags[0];
    folders[tag] ||= [];
    const example = op.requestBody?.content['application/json'].example;
    const urlPath = p.replace('{id}', '1');
    const isLogin = p === '/api/auth/login';
    folders[tag].push({
      name: `${method.toUpperCase()} ${p} - ${op.summary}`,
      ...(isLogin ? { event: [{ listen: 'test', script: { type: 'text/javascript', exec: ['const d = pm.response.json();', 'if (d.token) pm.collectionVariables.set("token", d.token);'] } }] } : {}),
      request: {
        method: method.toUpperCase(),
        header: example ? [{ key: 'Content-Type', value: 'application/json' }] : [],
        ...(op.security ? { auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{token}}', type: 'string' }] } } : { auth: { type: 'noauth' } }),
        url: { raw: `{{baseUrl}}${urlPath}`, host: ['{{baseUrl}}'], path: urlPath.split('/').filter(Boolean) },
        ...(example ? { body: { mode: 'raw', raw: JSON.stringify(example, null, 2) } } : {}),
        description: op.description || op.summary,
      },
    });
  }
}
const collection = {
  info: { name: 'ТурДеск API', description: 'Сначала выполните Auth → login: токен сохранится в переменную {{token}}.', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
  variable: [{ key: 'baseUrl', value: 'http://localhost:3000' }, { key: 'token', value: '' }],
  item: Object.entries(folders).map(([name, item]) => ({ name, item })),
};
fs.writeFileSync(path.join(ROOT_DIR, 'docs', 'postman_collection.json'), JSON.stringify(collection, null, 2) + '\n');
const ops = Object.values(spec.paths).reduce((n, o) => n + Object.keys(o).filter((k) => k !== 'parameters').length, 0);
console.log(`docs/openapi.json и docs/postman_collection.json созданы: ${Object.keys(spec.paths).length} путей, ${ops} операций`);
