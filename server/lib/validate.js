// валидация по схеме { поле: { type, required, min, max, enum } }
// лишние поля выкидываем, чтобы нельзя было передать, например, role
import { badRequest } from './errors.js';

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export const PHONE_RE = /^\+?[0-9\s\-()]{7,20}$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function isValidDate(s) {
  if (!DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function checkField(value, rule) {
  switch (rule.type) {
    case 'string':
    case 'email':
    case 'phone': {
      if (typeof value !== 'string') return [null, 'должно быть строкой'];
      const v = value.trim();
      if (rule.required && v === '') return [null, 'обязательное поле'];
      if (rule.min !== undefined && v.length < rule.min) return [null, `минимум ${rule.min} символов`];
      if (rule.max !== undefined && v.length > rule.max) return [null, `максимум ${rule.max} символов`];
      if (rule.type === 'email' && !EMAIL_RE.test(v)) return [null, 'некорректный e-mail'];
      if (rule.type === 'phone' && v !== '' && !PHONE_RE.test(v)) return [null, 'некорректный телефон'];
      if (rule.pattern && !rule.pattern.test(v)) return [null, 'неверный формат'];
      if (rule.enum && !rule.enum.includes(v)) return [null, `допустимые значения: ${rule.enum.join(', ')}`];
      return [rule.type === 'email' ? v.toLowerCase() : v, null];
    }
    case 'int': {
      const n = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
      if (!Number.isInteger(n)) return [null, 'должно быть целым числом'];
      if (rule.min !== undefined && n < rule.min) return [null, `не меньше ${rule.min}`];
      if (rule.max !== undefined && n > rule.max) return [null, `не больше ${rule.max}`];
      return [n, null];
    }
    case 'bool': {
      if (value === true || value === 1 || value === '1' || value === 'true') return [1, null];
      if (value === false || value === 0 || value === '0' || value === 'false') return [0, null];
      return [null, 'должно быть логическим значением'];
    }
    case 'date': {
      if (typeof value !== 'string' || !isValidDate(value)) return [null, 'дата в формате ГГГГ-ММ-ДД'];
      return [value, null];
    }
    default:
      throw new Error(`Неизвестный тип правила: ${rule.type}`);
  }
}

// partial - для PUT, обязательные поля не проверяем
export function validate(data, schema, { partial = false } = {}) {
  if (data === null || typeof data !== 'object' || Array.isArray(data)) {
    throw badRequest('Ожидается JSON-объект');
  }
  const out = {};
  const errors = {};
  for (const [field, rule] of Object.entries(schema)) {
    const value = data[field];
    const empty = value === undefined || value === null || (typeof value === 'string' && value.trim() === '' && rule.type !== 'string');
    if (empty) {
      if (rule.required && !partial) errors[field] = 'обязательное поле';
      else if (rule.default !== undefined && !partial) out[field] = rule.default;
      else if (value === null && rule.nullable) out[field] = null;
      continue;
    }
    const [clean, error] = checkField(value, rule);
    if (error) errors[field] = error;
    else out[field] = clean;
  }
  if (Object.keys(errors).length) throw badRequest('Ошибка валидации данных', errors);
  return out;
}

// page/limit из query, limit не больше 100
export function pagination(query, { defaultLimit = 10, maxLimit = 100 } = {}) {
  const page = Math.max(1, Number.parseInt(query.page, 10) || 1);
  const limit = Math.min(maxLimit, Math.max(1, Number.parseInt(query.limit, 10) || defaultLimit));
  return { page, limit, offset: (page - 1) * limit };
}
