// настройки из переменных окружения / .env
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = path.resolve(__dirname, '..');

// читаем .env вручную, чтобы не тянуть dotenv
function loadDotEnv(file) {
  if (!fs.existsSync(file)) return;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || line.trim().startsWith('#')) continue;
    const [, key, raw] = m;
    const value = raw.replace(/^(['"])(.*)\1$/, '$2');
    if (process.env[key] === undefined) process.env[key] = value;
  }
}
loadDotEnv(path.join(ROOT_DIR, '.env'));

const env = process.env;

export const config = {
  env: env.NODE_ENV || 'development',
  port: Number(env.PORT || 3000),
  host: env.HOST || '0.0.0.0',
  dbPath: env.DB_PATH || path.join(ROOT_DIR, 'data', 'tourdesk.db'),
  jwtSecret: env.JWT_SECRET || 'dev-only-secret-change-me',
  jwtTtlSeconds: Number(env.JWT_TTL_SECONDS || 60 * 60 * 8), // 8 ч
  trustProxy: env.TRUST_PROXY === '1',
  loginRateLimit: Number(env.LOGIN_RATE_LIMIT || 10), // попыток в минуту
  maxBodyBytes: 100 * 1024,
  publicDir: path.join(ROOT_DIR, 'public'),
};

if (config.env === 'production' && config.jwtSecret === 'dev-only-secret-change-me') {
  throw new Error('В production необходимо задать переменную окружения JWT_SECRET');
}
