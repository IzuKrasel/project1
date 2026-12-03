// справочники: страны и отели
import { validate } from '../lib/validate.js';
import { requireRole, STAFF } from '../lib/auth.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';

const countrySchema = {
  name: { type: 'string', required: true, min: 2, max: 60 },
  visa_required: { type: 'bool', default: 0 },
};
const hotelSchema = {
  country_id: { type: 'int', required: true, min: 1 },
  name: { type: 'string', required: true, min: 2, max: 100 },
  city: { type: 'string', required: true, min: 2, max: 60 },
  stars: { type: 'int', required: true, min: 1, max: 5 },
};

export function dictionaryRoutes(router, { dicts, stats }) {
  const log = (ctx, action, entity, id, details) => stats.log({ userId: ctx.user.id, action, entity, entityId: id, details });

  // страны
  router.get('/api/countries', () => dicts.listCountries());

  router.post('/api/countries', requireRole(...STAFF), (ctx) => {
    const data = validate(ctx.body, countrySchema);
    if (dicts.countryNameTaken(data.name)) throw conflict('Такая страна уже есть в справочнике');
    const c = dicts.createCountry(data);
    log(ctx, 'create', 'country', c.id, c.name);
    ctx.status = 201;
    return c;
  });

  router.put('/api/countries/:id', requireRole(...STAFF), (ctx) => {
    const id = Number(ctx.params.id);
    if (!dicts.findCountry(id)) throw notFound('Страна не найдена');
    const data = validate(ctx.body, countrySchema, { partial: true });
    if (data.name && dicts.countryNameTaken(data.name, id)) throw conflict('Такая страна уже есть в справочнике');
    const c = dicts.updateCountry(id, data);
    log(ctx, 'update', 'country', id, c.name);
    return c;
  });

  router.delete('/api/countries/:id', requireRole('admin'), (ctx) => {
    const id = Number(ctx.params.id);
    const c = dicts.findCountry(id);
    if (!c) throw notFound('Страна не найдена');
    if (dicts.countryInUse(id)) throw conflict('Страна используется в турах или отелях - удаление невозможно');
    dicts.deleteCountry(id);
    log(ctx, 'delete', 'country', id, c.name);
    ctx.status = 204;
  });

  // отели
  router.get('/api/hotels', (ctx) => {
    const { country_id } = validate(ctx.query, { country_id: { type: 'int', min: 1 } }, { partial: true });
    return dicts.listHotels(country_id);
  });

  router.post('/api/hotels', requireRole(...STAFF), (ctx) => {
    const data = validate(ctx.body, hotelSchema);
    if (!dicts.findCountry(data.country_id)) throw badRequest('Ошибка валидации данных', { country_id: 'страна не найдена' });
    if (dicts.hotelNameTaken(data.country_id, data.name)) throw conflict('Отель с таким названием в этой стране уже есть');
    const h = dicts.createHotel(data);
    log(ctx, 'create', 'hotel', h.id, h.name);
    ctx.status = 201;
    return h;
  });

  router.put('/api/hotels/:id', requireRole(...STAFF), (ctx) => {
    const id = Number(ctx.params.id);
    const cur = dicts.findHotel(id);
    if (!cur) throw notFound('Отель не найден');
    const data = validate(ctx.body, hotelSchema, { partial: true });
    const countryId = data.country_id ?? cur.country_id;
    if (data.country_id && !dicts.findCountry(data.country_id)) throw badRequest('Ошибка валидации данных', { country_id: 'страна не найдена' });
    if (dicts.hotelNameTaken(countryId, data.name ?? cur.name, id)) throw conflict('Отель с таким названием в этой стране уже есть');
    const h = dicts.updateHotel(id, data);
    log(ctx, 'update', 'hotel', id, h.name);
    return h;
  });

  router.delete('/api/hotels/:id', requireRole('admin'), (ctx) => {
    const id = Number(ctx.params.id);
    const h = dicts.findHotel(id);
    if (!h) throw notFound('Отель не найден');
    dicts.deleteHotel(id); // в турах hotel_id -> NULL
    log(ctx, 'delete', 'hotel', id, h.name);
    ctx.status = 204;
  });
}
