
// SET col = ? только для колонок из списка allowed
export function buildUpdate(fields, allowed) {
  const cols = Object.keys(fields).filter((k) => allowed.includes(k));
  return {
    sql: cols.map((c) => `${c} = ?`).join(', '),
    values: cols.map((c) => fields[c]),
    empty: cols.length === 0,
  };
}

// шаблон для LIKE: экранируем % и _, в нижний регистр (сравниваем с ulower(колонка))
export function likePattern(s) {
  return `%${String(s).toLowerCase().replace(/[\\%_]/g, (ch) => '\\' + ch)}%`;
}

export function paged(items, total, page, limit) {
  return { items, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) };
}
