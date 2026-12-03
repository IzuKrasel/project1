import { transaction } from '../db/database.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { calcTotalPrice, canTransition, statusAfterPayment, STATUS_LABELS } from './bookingRules.js';

const today = () => new Date().toISOString().slice(0, 10);
const isStaff = (u) => u.role === 'manager' || u.role === 'admin';

export class BookingService {
  constructor({ db, bookings, tours, users, stats }) {
    Object.assign(this, { db, bookings, tours, users, stats });
  }

  // чужую заявку клиенту не показываем (404, а не 403)
  getForUser(id, user) {
    const b = this.bookings.findById(id);
    if (!b) throw notFound('Заявка не найдена');
    if (!isStaff(user) && b.client_id !== user.id) throw notFound('Заявка не найдена');
    return b;
  }

  // проверка мест и insert в одной транзакции, иначе два запроса могут занять одно место
  create(user, data) {
    return transaction(this.db, () => {
      const tour = this.tours.findById(data.tour_id);
      if (!tour || (!tour.is_published && !isStaff(user))) throw notFound('Тур не найден');
      if (!tour.is_published) throw badRequest('Тур снят с публикации');
      if (tour.start_date < today()) throw badRequest('Тур уже начался, бронирование невозможно');
      if (tour.seats_available < data.persons) {
        throw conflict(`Недостаточно свободных мест: осталось ${tour.seats_available}`);
      }

      let clientId = user.id;
      if (isStaff(user) && data.client_id) {
        const client = this.users.findById(data.client_id);
        if (!client || client.role !== 'client') throw badRequest('Клиент не найден');
        clientId = client.id;
      }

      const booking = this.bookings.create({
        tour_id: tour.id,
        client_id: clientId,
        persons: data.persons,
        total_price: calcTotalPrice(tour.price, data.persons),
        contact_phone: data.contact_phone,
        comment: data.comment || '',
      });
      let result = booking;
      if (isStaff(user)) result = this.bookings.assign(booking.id, user.id);
      this.stats.log({ userId: user.id, action: 'create', entity: 'booking', entityId: booking.id,
        details: `тур #${tour.id}, туристов: ${data.persons}` });
      return result;
    });
  }

  changeStatus(user, id, status) {
    return transaction(this.db, () => {
      const b = this.getForUser(id, user);
      const tourStarted = b.tour_start_date <= today();
      if (!canTransition({ from: b.status, to: status, role: user.role, isOwner: b.client_id === user.id, tourStarted })) {
        throw (isStaff(user) ? badRequest : forbidden)(
          `Нельзя перевести заявку из статуса «${STATUS_LABELS[b.status]}» в «${STATUS_LABELS[status]}»`,
        );
      }
      if (status === 'completed' && !tourStarted) throw badRequest('Завершить заявку можно только после начала тура');
      if (status === 'paid' && b.paid_amount < b.total_price) {
        throw badRequest('Сначала внесите оплату в полном объёме');
      }
      const updated = this.bookings.setStatus(id, status);
      this.stats.log({ userId: user.id, action: 'status', entity: 'booking', entityId: id, details: `${b.status} → ${status}` });
      return updated;
    });
  }

  assign(user, id, managerId) {
    const b = this.bookings.findById(id);
    if (!b) throw notFound('Заявка не найдена');
    const target = managerId ?? user.id;
    const m = this.users.findById(target);
    if (!m || !isStaff(m) || !m.is_active) throw badRequest('Ответственным можно назначить только активного сотрудника');
    const updated = this.bookings.assign(id, target);
    this.stats.log({ userId: user.id, action: 'assign', entity: 'booking', entityId: id, details: `менеджер #${target}` });
    return updated;
  }

  addPayment(user, id, { amount, method }) {
    return transaction(this.db, () => {
      const b = this.bookings.findById(id);
      if (!b) throw notFound('Заявка не найдена');
      if (!['new', 'confirmed'].includes(b.status)) throw badRequest('Оплату можно внести только по новой или подтверждённой заявке');
      const rest = b.total_price - b.paid_amount;
      if (amount > rest) throw badRequest(`Сумма превышает остаток к оплате (${rest} руб.)`);
      const payment = this.bookings.addPayment({ booking_id: id, amount, method, created_by: user.id });
      const newStatus = statusAfterPayment(b.status, b.paid_amount + amount, b.total_price);
      if (newStatus !== b.status) this.bookings.setStatus(id, newStatus);
      if (!b.manager_id) this.bookings.assign(id, user.id);
      this.stats.log({ userId: user.id, action: 'payment', entity: 'booking', entityId: id, details: `${amount} руб. (${method})` });
      return { payment, booking: this.bookings.findById(id) };
    });
  }
}
