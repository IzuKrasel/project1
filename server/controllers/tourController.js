// /api/tours
import { validate, pagination } from '../lib/validate.js';
import { requireRole, STAFF } from '../lib/auth.js';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { paged } from '../repositories/base.js';
import { TOUR_SORTS } from '../repositories/tourRepository.js';

export const MEAL_TYPES = ['RO', 'BB', 'HB', 'FB', 'AI'];

const tourSchema = {
  title: { type: 'string', required: true, min: 3, max: 120 },
  description: { type: 'string', max: 5000, default: '' },
  country_id: { type: 'int', required: true, min: 1 },
  hotel_id: { type: 'int', min: 1, nullable: true },
  departure_city: { type: 'string', required: true, min: 2, max: 60 },
  start_date: { type: 'date', required: true },
  nights: { type: 'int', required: true, min: 1, max: 60 },
  meal_type: { type: 'string', required: true, enum: MEAL_TYPES },
  price: { type: 'int', required: true, min: 0, max: 10_000_000 },
  seats_total: { type: 'int', required: true, min: 1, max: 500 },
  is_published: { type: 'bool', default: 1 },
};

const filterSchema = {
  q: { type: 'string', max: 100 },
  country_id: { type: 'int', min: 1 },
  meal_type: { type: 'string', enum: MEAL_TYPES },
  price_min: { type: 'int', min: 0 },
  price_max: { type: 'int', min: 0 },
  date_from: { type: 'date' },
  date_to: { type: 'date' },
  departure_city: { type: 'string', max: 60 },
  only_available: { type: 'bool' },
  sort: { type: 'string', enum: TOUR_SORTS },
};

export function tourRoutes(router, { tours, dicts, stats }) {
  const isStaff = (ctx) => ctx.user && STAFF.includes(ctx.user.role);

  // отель должен быть из той же страны
  function checkRefs(data, current = {}) {
    const countryId = data.country_id ?? current.country_id;
    if (data.country_id !== undefined && !dicts.findCountry(data.country_id)) {
      throw badRequest('Ошибка валидации данных', { country_id: 'страна не найдена' });
    }
    const hotelId = data.hotel_id !== undefined ? data.hotel_id : current.hotel_id;
    if (hotelId) {
      const hotel = dicts.findHotel(hotelId);
      if (!hotel) throw badRequest('Ошибка валидации данных', { hotel_id: 'отель не найден' });
      if (hotel.country_id !== countryId) throw badRequest('Ошибка валидации данных', { hotel_id: 'отель находится в другой стране' });
    }
  }

  router.get('/api/tours', (ctx) => {
    const f = validate(ctx.query, filterSchema, { partial: true });
    const { page, limit, offset } = pagination(ctx.query, { defaultLimit: 9 });
    // черновики и прошедшие туры видят только сотрудники (scope=all)
    const publicOnly = !isStaff(ctx) || ctx.query.scope !== 'all';
    const { items, total } = tours.list({ ...f, publicOnly, limit, offset });
    return paged(items, total, page, limit);
  });

  router.get('/api/tours/meta', () => ({
    departure_cities: tours.departureCities(),
    meal_types: MEAL_TYPES,
    sorts: TOUR_SORTS,
  }));

  router.get('/api/tours/:id', (ctx) => {
    const tour = tours.findById(Number(ctx.params.id));
    if (!tour || (!tour.is_published && !isStaff(ctx))) throw notFound('Тур не найден');
    return tour;
  });

  router.post('/api/tours', requireRole(...STAFF), (ctx) => {
    const data = validate(ctx.body, tourSchema);
    checkRefs(data);
    const tour = tours.create(data, ctx.user.id);
    stats.log({ userId: ctx.user.id, action: 'create', entity: 'tour', entityId: tour.id, details: tour.title });
    ctx.status = 201;
    return tour;
  });

  router.put('/api/tours/:id', requireRole(...STAFF), (ctx) => {
    const id = Number(ctx.params.id);
    const current = tours.findById(id);
    if (!current) throw notFound('Тур не найден');
    const data = validate(ctx.body, tourSchema, { partial: true });
    checkRefs(data, current);
    if (data.seats_total !== undefined) {
      const booked = tours.bookedSeats(id);
      if (data.seats_total < booked) {
        throw badRequest('Ошибка валидации данных', { seats_total: `уже забронировано ${booked} мест` });
      }
    }
    const tour = tours.update(id, data);
    stats.log({ userId: ctx.user.id, action: 'update', entity: 'tour', entityId: id, details: Object.keys(data).join(', ') });
    return tour;
  });

  router.delete('/api/tours/:id', requireRole(...STAFF), (ctx) => {
    const id = Number(ctx.params.id);
    const tour = tours.findById(id);
    if (!tour) throw notFound('Тур не найден');
    if (tours.countAllBookings(id) > 0) {
      throw conflict('По туру есть заявки - удаление невозможно. Снимите тур с публикации.');
    }
    tours.delete(id);
    stats.log({ userId: ctx.user.id, action: 'delete', entity: 'tour', entityId: id, details: tour.title });
    ctx.status = 204;
  });
}
