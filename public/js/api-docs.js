// страница /api-docs: рисуем openapi.json (swagger ui не подключить из-за CSP)
import { h, mount } from './ui.js';

const root = document.getElementById('docs');
const spec = await fetch('/api/openapi.json').then((r) => r.json());

const resolve = (schema) => {
  if (!schema) return schema;
  if (schema.$ref) return resolve(spec.components.schemas[schema.$ref.split('/').pop()]);
  return schema;
};
// пример json по схеме
function sample(schema, depth = 0) {
  const s = resolve(schema);
  if (!s || depth > 4) return null;
  if (s.example !== undefined) return s.example;
  if (s.allOf) return Object.assign({}, ...s.allOf.map((x) => sample(x, depth + 1)));
  if (s.enum) return s.enum[0];
  switch (s.type) {
    case 'object': return Object.fromEntries(Object.entries(s.properties || {}).map(([k, v]) => [k, sample(v, depth + 1)]));
    case 'array': return [sample(s.items, depth + 1)];
    case 'integer': return 1;
    case 'boolean': return true;
    case 'string': return s.format === 'date' ? '2027-01-15' : 'строка';
    default: return null;
  }
}

const byTag = {};
for (const [path, ops] of Object.entries(spec.paths)) {
  for (const [method, op] of Object.entries(ops)) {
    if (method === 'parameters') continue;
    (byTag[op.tags[0]] ||= []).push({ path, method, op, params: [...(ops.parameters || []), ...(op.parameters || [])] });
  }
}

mount(root,
  h('div', { class: 'card docs-intro' }, h('h1', {}, `${spec.info.title} v${spec.info.version}`), h('p', {}, spec.info.description)),
  spec.tags.map((tag) => [
    h('h2', { class: 'tag-title' }, `${tag.name} - ${tag.description}`),
    (byTag[tag.name] || []).map(({ path, method, op, params }) => {
      const reqExample = op.requestBody?.content['application/json'];
      const okCode = Object.keys(op.responses).find((c) => c.startsWith('2'));
      const okSchema = op.responses[okCode]?.content?.['application/json']?.schema;
      return h('details', { class: 'op' },
        h('summary', {}, h('span', { class: `method m-${method}` }, method.toUpperCase()), h('code', {}, path), h('span', {}, op.summary),
          op.security ? h('span', { class: 'lock' }, '🔒 JWT') : null),
        h('div', { class: 'op__body' },
          op.description ? h('p', {}, op.description) : null,
          params.length ? [h('h3', {}, 'Параметры'), h('ul', {}, params.map((p) => h('li', {}, h('code', {}, p.name), ` (${p.in}${p.required ? ', обязательный' : ''}) - ${p.schema.type}${p.schema.enum ? ': ' + p.schema.enum.join(' | ') : ''}${p.description ? '. ' + p.description : ''}`)))] : null,
          reqExample ? [h('h3', {}, 'Тело запроса'), h('pre', {}, JSON.stringify(reqExample.example || sample(reqExample.schema), null, 2))] : null,
          h('h3', {}, 'Ответы'),
          h('ul', {}, Object.entries(op.responses).map(([code, r]) => h('li', {}, h('b', {}, code), ` - ${r.description}`))),
          okSchema ? [h('h3', {}, `Пример ответа ${okCode}`), h('pre', {}, JSON.stringify(sample(okSchema), null, 2))] : null));
    }),
  ]));
