// выгрузка тестовых данных в seed.sql
import fs from 'node:fs';
import path from 'node:path';
import { openDatabase, migrate } from '../server/db/database.js';
import { seed } from '../server/db/seed.js';
import { ROOT_DIR } from '../server/config.js';

const db = openDatabase(':memory:');
migrate(db);
seed(db);
const lit = (v) => (v === null ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''")}'`);
let out = '-- Seed-данные «ТурДеск» (сгенерировано скриптом scripts/export-seed-sql.js; даты относительно дня генерации)\n-- Пароли демо-учёток: Admin123, Manager123, Client123 (хранятся только хеши scrypt)\n\n';
for (const t of ['users', 'countries', 'hotels', 'tours', 'bookings', 'payments']) {
  const rows = db.prepare(`SELECT * FROM ${t}`).all();
  out += `-- ${t}: ${rows.length} записей\n`;
  for (const r of rows) out += `INSERT INTO ${t} (${Object.keys(r).join(', ')}) VALUES (${Object.values(r).map(lit).join(', ')});\n`;
  out += '\n';
}
fs.writeFileSync(path.join(ROOT_DIR, 'docs', 'sql', 'seed.sql'), out);
console.log('docs/sql/seed.sql создан');
