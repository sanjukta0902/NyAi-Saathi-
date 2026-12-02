import en from "./en.json";

export type UiKey = keyof typeof en.ui;
export type RightsCard = { id: string; title: string; body: string };
export type Dict = {
  /** Changes whenever the source text changes; used to bust cached audio. */
  version: string;
  ui: Record<UiKey, string>;
  rights: RightsCard[];
};

export const EN_DICT: Dict = { version: "en2", ui: en.ui, rights: en.rights };

type TranslationFile = { source?: string; ui?: Partial<Record<UiKey, string>>; rights?: RightsCard[] | null };

const cache = new Map<string, Promise<Dict>>();

/** Loads one language's screen text. Missing keys fall back to English. Works on server and browser. */
export function loadDict(langId: string): Promise<Dict> {
  if (langId === "en") return Promise.resolve(EN_DICT);
  let p = cache.get(langId);
  if (!p) {
    p = import(`./translations/${langId}.json`)
      .then((m: { default: TranslationFile }) => {
        const tr = m.default;
        return {
          // Hash of this language's own text, so cached audio is refreshed whenever a translation changes.
          version: hash(JSON.stringify([tr.ui, tr.rights])),
          ui: { ...EN_DICT.ui, ...(tr.ui ?? {}) },
          rights: tr.rights && tr.rights.length === EN_DICT.rights.length ? tr.rights : EN_DICT.rights,
        };
      })
      .catch(() => EN_DICT);
    cache.set(langId, p);
  }
  return p;
}

/** Small fast string hash (djb2), as base-36. */
function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/** Replaces {name}-style placeholders. */
export function format(s: string, vars?: Record<string, string | number>): string {
  if (!vars) return s;
  return s.replace(/\{([a-z]+)\}/gi, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/**
 * Text that can be read aloud from a fixed key, so the audio can be cached once per language.
 * Keys: "ui.<key>" or "rights.<id>".
 */
export function textForKey(dict: Dict, key: string): string | null {
  if (key.startsWith("ui.")) {
    const k = key.slice(3) as UiKey;
    return k in dict.ui ? dict.ui[k] : null;
  }
  if (key.startsWith("rights.")) {
    const card = dict.rights.find((r) => r.id === key.slice(7));
    return card ? `${card.title}. ${card.body}` : null;
  }
  return null;
}
