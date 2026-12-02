import type { Language } from "./languages";
import type { Answer, Explanation } from "./schemas";
import { sarvamKey, sarvamTranslateMany } from "./sarvam";

/**
 * Translation pipeline (when SARVAM_API_KEY is set):
 *   1. Google writes the explanation in very plain English (the "simplify" step).
 *   2. Sarvam translates that plain English into the person's language.
 * Without a Sarvam key, Google writes directly in the person's language (the old behaviour).
 */
export function usesSarvamTranslation(lang: Language): boolean {
  return Boolean(sarvamKey()) && lang.id !== "en" && Boolean(sarvamCode(lang));
}

/** Sarvam's language code for this language (same codes as its speech-to-text, e.g. Odia = "od-IN"). */
export function sarvamCode(lang: Language): string | null {
  return lang.sarvamStt;
}

type Bi = { local: string; english: string };

function isBi(v: unknown): v is Bi {
  return !!v && typeof v === "object" && typeof (v as Bi).english === "string" && typeof (v as Bi).local === "string";
}

/** Every {local, english} pair anywhere in the object, in order. */
function collectBi(node: unknown, out: Bi[] = []): Bi[] {
  if (isBi(node)) {
    out.push(node);
    return out;
  }
  if (Array.isArray(node)) node.forEach((n) => collectBi(n, out));
  else if (node && typeof node === "object") Object.values(node).forEach((n) => collectBi(n, out));
  return out;
}

/**
 * Fills every `local` field (and the spoken script) of a plain-English explanation with
 * Sarvam's translation. The `english` fields are kept for the lawyer / paralegal check.
 */
export async function localizeExplanation(data: Explanation, lang: Language): Promise<Explanation> {
  const target = sarvamCode(lang)!;
  const copy = structuredClone(data);
  const pairs = collectBi(copy);
  const sources = pairs.map((p) => (p.english || p.local).trim());
  const unique = [...new Set([...sources, copy.spoken_script.trim()].filter(Boolean))];
  const translated = await sarvamTranslateMany(unique, target);
  const map = new Map(unique.map((s, i) => [s, translated[i]]));
  pairs.forEach((p, i) => {
    const src = sources[i];
    p.english = src;
    p.local = map.get(src) ?? src;
  });
  copy.spoken_script = map.get(copy.spoken_script.trim()) ?? copy.spoken_script;
  return copy;
}

export async function localizeAnswer(a: Answer, lang: Language): Promise<Answer> {
  const english = (a.answer_english || a.answer).trim();
  const [local] = await sarvamTranslateMany([english], sarvamCode(lang)!);
  return { answer: local, answer_english: english };
}
