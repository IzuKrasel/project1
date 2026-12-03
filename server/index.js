// запуск сервера
import http from 'node:http';
import { config } from './config.js';
import { openDatabase, migrate } from './db/database.js';
import { seed } from './db/seed.js';
import { createApp } from './app.js';

const db = openDatabase(config.dbPath);
migrate(db, { log: console.log });
// если база пустая - заливаем тестовые данные
if (db.prepare('SELECT COUNT(*) AS c FROM users').get().c === 0) {
  seed(db);
  console.log('БД заполнена демонстрационными данными (см. README - учётные записи)');
}

const app = createApp({ db, config: { ...config, logRequests: config.env !== 'test' } });
const server = http.createServer((req, res) => {
  app.handle(req, res).catch((err) => {
    console.error(err);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
});

server.listen(config.port, config.host, () => {
  console.log(`ТурДеск запущен: http://localhost:${config.port}  (документация API: /api-docs)`);
});

function shutdown() {
  console.log('Остановка сервера...');
  server.close(() => {
    db.close();
    process.exit(0);
  });
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
