// 来源没有截止日期时的兜底：日期存进正文的隐藏标记，对外仍是普通的 due 字段。
import { joinBody, splitBody } from './repeat.js';

function unpack(item) {
  const { body, meta } = splitBody(item.body);
  if (!meta?.due) return { ...item, due: null };
  const { due, ...rest } = meta;
  return { ...item, body: joinBody(body, rest), due };
}

function pack(raw, due) {
  const { body, meta } = splitBody(raw);
  const { due: _, ...rest } = meta ?? {};
  return joinBody(body, due ? { ...rest, due } : rest);
}

export function withDueMarker(provider) {
  return {
    ...provider,
    list: async (repo) => {
      const data = await provider.list(repo);
      return { ...data, items: data.items.map(unpack) };
    },
    items: async (repo) => (await provider.items(repo)).map(unpack),
    get: async (repo, number) => unpack(await provider.get(repo, number)),
    create: (repo, { due, ...fields }, labels) => provider.create(repo, { ...fields, body: pack(fields.body, due) }, labels),
    save(repo, item, { due, ...changes }, labels) {
      const touched = due !== undefined || changes.body !== undefined;
      const body = touched ? { body: pack(changes.body ?? item.body, due === undefined ? item.due : due) } : {};
      return provider.save(repo, item, { ...changes, ...body }, labels);
    },
  };
}
