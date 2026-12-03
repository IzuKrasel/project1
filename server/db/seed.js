// тестовые данные (npm run seed - пересоздаёт всё)
// даты считаются от сегодняшнего дня, чтобы туры не устаревали
import { hashPasswordSync as hashPassword } from '../lib/security.js';
import { calcTotalPrice } from '../services/bookingRules.js';
import { transaction } from './database.js';

export const DEMO_ACCOUNTS = [
  { email: 'admin@tourdesk.ru', password: 'Admin123', full_name: 'Соколова Анна Викторовна', phone: '+7 900 100-00-01', role: 'admin' },
  { email: 'manager@tourdesk.ru', password: 'Manager123', full_name: 'Петров Илья Сергеевич', phone: '+7 900 100-00-02', role: 'manager' },
  { email: 'manager2@tourdesk.ru', password: 'Manager123', full_name: 'Кузнецова Мария Олеговна', phone: '+7 900 100-00-03', role: 'manager' },
  { email: 'client@tourdesk.ru', password: 'Client123', full_name: 'Иванов Дмитрий Андреевич', phone: '+7 911 222-33-44', role: 'client' },
];

const CLIENTS = [
  ['Смирнова Ольга Петровна', 'olga.smirnova@mail.ru', '+7 912 345-67-01'],
  ['Волков Артём Игоревич', 'a.volkov@yandex.ru', '+7 912 345-67-02'],
  ['Морозова Екатерина Дмитриевна', 'e.morozova@gmail.com', '+7 912 345-67-03'],
  ['Новиков Сергей Александрович', 'novikov.s@mail.ru', '+7 912 345-67-04'],
  ['Фёдорова Наталья Ивановна', 'fedorova.n@yandex.ru', '+7 912 345-67-05'],
  ['Лебедев Максим Романович', 'm.lebedev@gmail.com', '+7 912 345-67-06'],
  ['Козлова Алина Сергеевна', 'kozlova.alina@mail.ru', '+7 912 345-67-07'],
  ['Егоров Павел Викторович', 'p.egorov@yandex.ru', '+7 912 345-67-08'],
];

const COUNTRIES = [
  ['Турция', 0], ['Египет', 1], ['ОАЭ', 0], ['Таиланд', 0], ['Россия', 0], ['Вьетнам', 0], ['Мальдивы', 0], ['Грузия', 0],
];

const HOTELS = {
  'Турция': [['Rixos Premium Belek', 'Белек', 5], ['Alva Donna Beach Resort', 'Сиде', 5], ['Club Hotel Sera', 'Анталья', 4]],
  'Египет': [['Steigenberger Al Dau Beach', 'Хургада', 5], ['Sunrise Arabian Beach', 'Шарм-эль-Шейх', 5], ['Desert Rose Resort', 'Хургада', 4]],
  'ОАЭ': [['Atlantis The Palm', 'Дубай', 5], ['Rove Downtown', 'Дубай', 3]],
  'Таиланд': [['Kata Beach Resort', 'Пхукет', 4], ['Centara Grand Mirage', 'Паттайя', 5]],
  'Россия': [['Rodina Grand Hotel', 'Сочи', 5], ['Отель «Байкальская ривьера»', 'Листвянка', 4], ['Radisson Rosa Khutor', 'Роза Хутор', 5]],
  'Вьетнам': [['Vinpearl Resort Nha Trang', 'Нячанг', 5], ['Sea Links Beach Hotel', 'Фантьет', 4]],
  'Мальдивы': [['Sun Siyam Iru Fushi', 'Атолл Нунну', 5]],
  'Грузия': [['Sheraton Batumi', 'Батуми', 5], ['Rooms Hotel Kazbegi', 'Степанцминда', 4]],
};

// название, страна, отель, вылет, через сколько дней, ночей, питание, цена, мест, описание
const TOURS = [
  ['Турция всё включено: Белек', 'Турция', 'Rixos Premium Belek', 'Москва', 12, 7, 'AI', 142000, 20, 'Премиальный отдых на первой линии: собственный пляж, аквапарк, детский клуб и программа ультра всё включено.'],
  ['Семейный отдых в Сиде', 'Турция', 'Alva Donna Beach Resort', 'Санкт-Петербург', 20, 10, 'AI', 118500, 24, 'Отель для семей с детьми: мелкий песчаный вход в море, анимация, мини-клуб.'],
  ['Анталья: город и море', 'Турция', 'Club Hotel Sera', 'Москва', 35, 7, 'HB', 74900, 16, 'Отель в черте Антальи - удобно совмещать пляжный отдых и экскурсии по старому городу Калеичи.'],
  ['Красное море: Хургада', 'Египет', 'Steigenberger Al Dau Beach', 'Москва', 8, 9, 'AI', 96300, 30, 'Коралловый риф рядом с отелем, дайвинг-центр, большой бассейн с подогревом.'],
  ['Шарм-эль-Шейх, дайвинг', 'Египет', 'Sunrise Arabian Beach', 'Казань', 26, 7, 'AI', 88700, 18, 'Тур для любителей снорклинга и дайвинга: включены 2 морские прогулки на рифы Рас-Мохаммед.'],
  ['Хургада эконом', 'Египет', 'Desert Rose Resort', 'Екатеринбург', 45, 7, 'AI', 61200, 25, 'Бюджетный вариант отдыха на Красном море с проверенным отелем 4*.'],
  ['Дубай: Atlantis The Palm', 'ОАЭ', 'Atlantis The Palm', 'Москва', 18, 5, 'BB', 215000, 12, 'Легендарный отель на Пальме Джумейра, безлимитный вход в аквапарк Aquaventure.'],
  ['Дубай за 4 ночи', 'ОАЭ', 'Rove Downtown', 'Санкт-Петербург', 9, 4, 'RO', 58900, 20, 'Короткий городской тур: вид на Бурдж-Халифу, шопинг, пустынное сафари за доплату.'],
  ['Пхукет: пляж Ката', 'Таиланд', 'Kata Beach Resort', 'Москва', 40, 11, 'BB', 134000, 16, 'Один из лучших пляжей Пхукета, рядом рестораны и ночной рынок.'],
  ['Паттайя с экскурсиями', 'Таиланд', 'Centara Grand Mirage', 'Новосибирск', 55, 10, 'BB', 112000, 22, 'Включены экскурсии на остров Ко Лан и в сад Нонг Нуч.'],
  ['Сочи: море и горы', 'Россия', 'Rodina Grand Hotel', 'Москва', 15, 6, 'BB', 89000, 14, 'Отель в субтропическом парке, собственный пляж и спа-комплекс.'],
  ['Байкал зимний', 'Россия', 'Отель «Байкальская ривьера»', 'Москва', 60, 5, 'FB', 67500, 15, 'Ледовые экскурсии, катание на хивусе, баня на берегу Байкала.'],
  ['Горнолыжный Роза Хутор', 'Россия', 'Radisson Rosa Khutor', 'Санкт-Петербург', 25, 7, 'BB', 124000, 18, 'Отель у подъёмников, ски-пасс на 6 дней включён в стоимость.'],
  ['Нячанг: острова и спа', 'Вьетнам', 'Vinpearl Resort Nha Trang', 'Москва', 30, 12, 'AI', 128000, 20, 'Курорт на острове, канатная дорога над морем, парк развлечений VinWonders.'],
  ['Фантьет: кайтсёрфинг', 'Вьетнам', 'Sea Links Beach Hotel', 'Владивосток', 70, 10, 'BB', 79800, 12, 'Сезон ветров - идеальное время для кайтсёрфинга, школа для новичков рядом с отелем.'],
  ['Мальдивы: вилла на воде', 'Мальдивы', 'Sun Siyam Iru Fushi', 'Москва', 50, 9, 'HB', 398000, 8, 'Вилла над лагуной, гидросамолёт от Мале, снорклинг с мантами.'],
  ['Батуми у моря', 'Грузия', 'Sheraton Batumi', 'Москва', 22, 5, 'BB', 54300, 20, 'Набережная, ботанический сад, грузинская кухня и вина.'],
  ['Казбеги: горы Грузии', 'Грузия', 'Rooms Hotel Kazbegi', 'Минеральные Воды', 33, 4, 'BB', 47900, 10, 'Виды на Казбек из номера, треккинг к церкви Гергети.'],
  ['Новый год в Дубае', 'ОАЭ', 'Rove Downtown', 'Москва', 28, 6, 'BB', 129000, 20, 'Встреча Нового года с видом на салют у Бурдж-Халифы.'],
  ['Новогодний Сочи', 'Россия', 'Rodina Grand Hotel', 'Казань', 27, 5, 'HB', 98000, 12, 'Праздничный ужин и программа для всей семьи.'],
  ['Турция ранняя весна', 'Турция', 'Club Hotel Sera', 'Екатеринбург', 110, 7, 'AI', 69900, 20, 'Раннее бронирование со скидкой на весенний сезон.'],
  ['Египет на майские', 'Египет', 'Steigenberger Al Dau Beach', 'Санкт-Петербург', 150, 8, 'AI', 104000, 26, 'Майские праздники на Красном море, вылет прямым рейсом.'],
  ['Тайланд: тур черновик', 'Таиланд', 'Kata Beach Resort', 'Москва', 120, 9, 'BB', 99000, 10, 'Тур готовится к публикации - цены уточняются у туроператора.'],
  // прошедшие (для статистики)
  ['Осенняя Анталья', 'Турция', 'Club Hotel Sera', 'Москва', -40, 7, 'HB', 71000, 16, 'Бархатный сезон в Анталье.'],
  ['Хургада в октябре', 'Египет', 'Desert Rose Resort', 'Москва', -55, 7, 'AI', 64500, 20, 'Тёплое море в разгар осени.'],
  ['Сочи бархатный сезон', 'Россия', 'Rodina Grand Hotel', 'Санкт-Петербург', -80, 6, 'BB', 82000, 14, 'Сентябрь в Сочи.'],
  ['Пхукет летом', 'Таиланд', 'Kata Beach Resort', 'Москва', -120, 10, 'BB', 98000, 16, 'Сезон дождей - низкие цены.'],
  ['Батуми летний', 'Грузия', 'Sheraton Batumi', 'Москва', -150, 7, 'BB', 61000, 20, 'Летний Батуми.'],
];

const COMMENTS = ['', '', 'Нужен трансфер из аэропорта', 'Просим номер с видом на море', 'Путешествуем с ребёнком 5 лет',
  'Перезвонить после 18:00', 'Нужна детская кроватка', '', 'Годовщина свадьбы - если возможно, комплимент от отеля', ''];

// свой random с фиксированным seed, чтобы данные всегда были одинаковые
function rng(seedValue) {
  let s = seedValue;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

const dateShift = (days) => {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const dateTimeShift = (days, hour = 12) => `${dateShift(days)} ${String(hour).padStart(2, '0')}:${String((((days * 7) % 60) + 60) % 60).padStart(2, '0')}:00`;

export function seed(db) {
  const random = rng(17);
  const pick = (arr) => arr[Math.floor(random() * arr.length)];

  transaction(db, () => {
    for (const t of ['payments', 'bookings', 'tours', 'hotels', 'countries', 'audit_log', 'users']) db.exec(`DELETE FROM ${t}`);
    db.exec("DELETE FROM sqlite_sequence");

    const insUser = db.prepare('INSERT INTO users (email, password_hash, full_name, phone, role, created_at) VALUES (?, ?, ?, ?, ?, ?)');
    const ids = {};
    for (const a of DEMO_ACCOUNTS) {
      ids[a.email] = Number(insUser.run(a.email, hashPassword(a.password), a.full_name, a.phone, a.role, dateTimeShift(-200)).lastInsertRowid);
    }
    const clientHash = hashPassword('Client123');
    const clientIds = [ids['client@tourdesk.ru']];
    CLIENTS.forEach(([name, email, phone], i) => {
      clientIds.push(Number(insUser.run(email, clientHash, name, phone, 'client', dateTimeShift(-190 + i * 15)).lastInsertRowid));
    });
    const managers = [ids['manager@tourdesk.ru'], ids['manager2@tourdesk.ru']];

    const countryId = {};
    const insCountry = db.prepare('INSERT INTO countries (name, visa_required) VALUES (?, ?)');
    for (const [name, visa] of COUNTRIES) countryId[name] = Number(insCountry.run(name, visa).lastInsertRowid);

    const hotelId = {};
    const insHotel = db.prepare('INSERT INTO hotels (country_id, name, city, stars) VALUES (?, ?, ?, ?)');
    for (const [country, list] of Object.entries(HOTELS)) {
      for (const [name, city, stars] of list) hotelId[name] = Number(insHotel.run(countryId[country], name, city, stars).lastInsertRowid);
    }

    const insTour = db.prepare(`INSERT INTO tours (title, description, country_id, hotel_id, departure_city, start_date, nights,
      meal_type, price, seats_total, is_published, created_by, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const tours = TOURS.map(([title, country, hotel, city, shift, nights, meal, price, seats, descr]) => {
      const published = title.includes('черновик') ? 0 : 1;
      const id = Number(insTour.run(title, descr, countryId[country], hotelId[hotel], city, dateShift(shift), nights, meal,
        price, seats, published, pick(managers), dateTimeShift(Math.min(shift, 0) - 30)).lastInsertRowid);
      return { id, shift, price, seats, published, left: seats };
    });

    const insBooking = db.prepare(`INSERT INTO bookings (tour_id, client_id, manager_id, persons, total_price, status, contact_phone,
      comment, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`);
    const insPayment = db.prepare('INSERT INTO payments (booking_id, amount, method, paid_at, created_by) VALUES (?, ?, ?, ?, ?)');
    const phoneOf = db.prepare('SELECT phone FROM users WHERE id = ?');

    for (const tour of tours.filter((t) => t.published)) {
      const count = 1 + Math.floor(random() * 3);
      for (let i = 0; i < count; i++) {
        const persons = 1 + Math.floor(random() * 4);
        if (tour.left < persons) break;
        const client = pick(clientIds);
        const createdShift = tour.shift - 10 - Math.floor(random() * 50);
        let status;
        if (tour.shift < 0) status = random() < 0.85 ? 'completed' : 'cancelled';
        else status = pick(['new', 'new', 'confirmed', 'confirmed', 'paid', 'paid', 'cancelled']);
        if (createdShift > 0) continue;
        const manager = status === 'new' && random() < 0.6 ? null : pick(managers);
        const total = calcTotalPrice(tour.price, persons);
        const created = dateTimeShift(createdShift, 9 + Math.floor(random() * 9));
        const bid = Number(insBooking.run(tour.id, client, manager, persons, total, status, phoneOf.get(client).phone,
          pick(COMMENTS), created, created).lastInsertRowid);
        if (status !== 'cancelled') tour.left -= persons;
        const method = pick(['card', 'card', 'transfer', 'cash']);
        if (status === 'paid' || status === 'completed') {
          // предоплата 30% + остаток
          const prepay = Math.round(total * 0.3);
          insPayment.run(bid, prepay, method, dateTimeShift(createdShift + 1, 11), manager);
          insPayment.run(bid, total - prepay, method, dateTimeShift(Math.min(createdShift + 8, -1), 15), manager);
        } else if (status === 'confirmed' && random() < 0.5) {
          insPayment.run(bid, Math.round(total * 0.3), method, dateTimeShift(Math.min(createdShift + 1, 0), 11), manager);
        }
      }
    }
    db.prepare("INSERT INTO audit_log (user_id, action, entity, details) VALUES (?, 'seed', 'system', 'Загружены демонстрационные данные')")
      .run(ids['admin@tourdesk.ru']);
  });
}

// запуск из консоли
if (import.meta.url === `file://${process.argv[1]}`) {
  const { config } = await import('../config.js');
  const { openDatabase, migrate } = await import('./database.js');
  const db = openDatabase(config.dbPath);
  migrate(db, { log: console.log });
  seed(db);
  const c = (t) => db.prepare(`SELECT COUNT(*) AS c FROM ${t}`).get().c;
  console.log(`Seed выполнен: пользователей ${c('users')}, туров ${c('tours')}, заявок ${c('bookings')}, оплат ${c('payments')}`);
  db.close();
}
