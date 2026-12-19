/**
 * Archivio degli abbinamenti "nome scritto a mano" → socio.
 * Ogni socio (per ID) può avere più alias; lo stesso alias su più soci = ambiguo ("bruciato").
 *
 * Il resto dell'app usa solo `AliasBackend`: oggi i dati stanno nel localStorage del browser,
 * domani si può scrivere un backend su Google Sheets condiviso senza toccare il resto.
 */
export interface AliasStore {
  version: 1;
  members: Record<string, { label: string; aliases: string[] }>;
  ignored: string[];
}

export interface AliasBackend {
  load(): Promise<AliasStore>;
  save(store: AliasStore): Promise<void>;
}

export const emptyStore = (): AliasStore => ({ version: 1, members: {}, ignored: [] });

const KEY = 'rinnovi-istruttori.alias.v1';

export const localBackend: AliasBackend = {
  async load() {
    try {
      const raw = localStorage.getItem(KEY);
      return raw ? sanitize(JSON.parse(raw)) : emptyStore();
    } catch {
      return emptyStore();
    }
  },
  async save(store) {
    try {
      localStorage.setItem(KEY, JSON.stringify(store));
    } catch {
      /* storage non disponibile: si lavora solo in memoria */
    }
  },
};

export function sanitize(x: unknown): AliasStore {
  const s = emptyStore();
  if (!x || typeof x !== 'object') return s;
  const o = x as Partial<AliasStore>;
  if (o.members && typeof o.members === 'object') {
    for (const [id, v] of Object.entries(o.members)) {
      if (!v || !Array.isArray(v.aliases)) continue;
      s.members[id] = { label: String(v.label ?? id), aliases: [...new Set(v.aliases.map(String))] };
    }
  }
  if (Array.isArray(o.ignored)) s.ignored = [...new Set(o.ignored.map(String))];
  return s;
}

export function addAlias(store: AliasStore, memberId: string, label: string, alias: string): AliasStore {
  const cur = store.members[memberId] ?? { label, aliases: [] };
  return {
    ...store,
    ignored: store.ignored.filter((a) => a !== alias),
    members: {
      ...store.members,
      [memberId]: { label, aliases: cur.aliases.includes(alias) ? cur.aliases : [...cur.aliases, alias] },
    },
  };
}

export function removeAlias(store: AliasStore, memberId: string, alias: string): AliasStore {
  const cur = store.members[memberId];
  if (!cur) return store;
  const aliases = cur.aliases.filter((a) => a !== alias);
  const members = { ...store.members };
  if (aliases.length) members[memberId] = { ...cur, aliases };
  else delete members[memberId];
  return { ...store, members };
}

export function ignoreAlias(store: AliasStore, alias: string): AliasStore {
  return store.ignored.includes(alias) ? store : { ...store, ignored: [...store.ignored, alias] };
}

export function unignoreAlias(store: AliasStore, alias: string): AliasStore {
  return { ...store, ignored: store.ignored.filter((a) => a !== alias) };
}

/** Unisce un archivio importato a quello attuale (gli alias si sommano). */
export function mergeStores(a: AliasStore, b: AliasStore): AliasStore {
  let out = a;
  for (const [id, v] of Object.entries(b.members)) for (const al of v.aliases) out = addAlias(out, id, v.label, al);
  for (const al of b.ignored) out = ignoreAlias(out, al);
  return out;
}

export function countAliases(s: AliasStore): number {
  return Object.values(s.members).reduce((n, m) => n + m.aliases.length, 0) + s.ignored.length;
}
