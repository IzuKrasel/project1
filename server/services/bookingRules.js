// правила для заявок (без БД, чтобы удобно тестировать)

export const STATUSES = ['new', 'confirmed', 'paid', 'completed', 'cancelled'];

export const STATUS_LABELS = {
  new: 'Новая',
  confirmed: 'Подтверждена',
  paid: 'Оплачена',
  completed: 'Завершена',
  cancelled: 'Отменена',
};

// какие переходы статусов разрешены
const TRANSITIONS = {
  new: ['confirmed', 'cancelled'],
  confirmed: ['paid', 'cancelled'],
  paid: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

export const GROUP_DISCOUNT_MIN_PERSONS = 4;
export const GROUP_DISCOUNT_PERCENT = 5;

// цена * кол-во человек, от 4 человек скидка 5%
export function calcTotalPrice(pricePerPerson, persons) {
  if (!Number.isInteger(pricePerPerson) || pricePerPerson < 0) throw new RangeError('Некорректная цена');
  if (!Number.isInteger(persons) || persons < 1) throw new RangeError('Некорректное число туристов');
  const base = pricePerPerson * persons;
  if (persons >= GROUP_DISCOUNT_MIN_PERSONS) {
    return Math.round(base * (100 - GROUP_DISCOUNT_PERCENT) / 100);
  }
  return base;
}

// клиент может только отменить свою неоплаченную заявку до начала тура
export function canTransition({ from, to, role, isOwner = false, tourStarted = false }) {
  if (!TRANSITIONS[from] || !TRANSITIONS[from].includes(to)) return false;
  if (role === 'manager' || role === 'admin') return true;
  if (role === 'client') {
    return isOwner && to === 'cancelled' && ['new', 'confirmed'].includes(from) && !tourStarted;
  }
  return false;
}

export function allowedTransitions(from) {
  return TRANSITIONS[from] ? [...TRANSITIONS[from]] : [];
}

// после полной оплаты -> paid
export function statusAfterPayment(currentStatus, paidTotal, totalPrice) {
  if (['new', 'confirmed'].includes(currentStatus) && paidTotal >= totalPrice) return 'paid';
  return currentStatus;
}
