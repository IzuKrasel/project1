// npm run migrate
import { config } from '../config.js';
import { openDatabase, migrate } from './database.js';

const db = openDatabase(config.dbPath);
console.log(`БД: ${config.dbPath}`);
const done = migrate(db, { log: console.log });
console.log(done.length ? `Готово, применено миграций: ${done.length}` : 'Схема БД актуальна');
db.close();
