import { UserFacingError } from "./errors";
import { chunkText } from "./text";

const BASE = "https://api.sarvam.ai";

export function sarvamKey(): string | null {
  return process.env.SARVAM_API_KEY?.trim() || null;
}

/**
 * Sarvam is used for TRANSLATION whenever its key is set. Voice (read aloud / speech input)
 * stays on Google unless SARVAM_VOICE=1 is set as well.
 */
export function sarvamVoiceEnabled(): boolean {
  return Boolean(sarvamKey()) && process.env.SARVAM_VOICE?.trim() === "1";
}

/* ------------------------------------------------------------------ */
/* Translation                                                          */
/* ------------------------------------------------------------------ */

/**
 * mayura:v1 can write in everyday spoken style ("modern-colloquial"), which is easiest for
 * people who read little, but only for these languages (Sarvam codes). Every other language
 * uses sarvam-translate:v1, which covers all 22 scheduled languages in formal style.
 */
const MAYURA_LANGS = new Set(["bn-IN", "gu-IN", "hi-IN", "kn-IN", "ml-IN", "mr-IN", "od-IN", "pa-IN", "ta-IN", "te-IN"]);

function translateModel(target: string) {
  return MAYURA_LANGS.has(target)
    ? { model: "mayura:v1", mode: "modern-colloquial", maxChars: 900 }
    : { model: "sarvam-translate:v1", mode: "formal", maxChars: 1800 };
}

const translateCache = new Map<string, Promise<string>>();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function translateOnce(input: string, target: string): Promise<string> {
  const key = sarvamKey();
  if (!key) throw new UserFacingError("Translation service not configured.", 501, "errAiGeneric");
  const { model, mode } = translateModel(target);
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${BASE}/translate`, {
      method: "POST",
      headers: { "api-subscription-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        input,
        source_language_code: "en-IN",
        target_language_code: target,
        model,
        mode,
        numerals_format: "international", // always 0-9, so amounts and dates stay exact
      }),
    });
    if (res.ok) {
      const j = (await res.json()) as { translated_text?: string };
      const out = (j.translated_text ?? "").trim();
      if (!out) throw new UserFacingError("Translation returned nothing.", 502, "errAiGeneric");
      return out;
    }
    // Brief retry on rate limits and server hiccups.
    if ((res.status === 429 || res.status >= 500) && attempt < 2) {
      await res.body?.cancel();
      await sleep(800 * (attempt + 1));
      continue;
    }
    throw await sarvamError(res, "translate");
  }
}

/**
 * Translates plain English into one Indian language (Sarvam code, e.g. "ta-IN").
 * Long text is split at sentence ends to fit the model's limit. Results are cached per server instance.
 */
export function sarvamTranslate(text: string, target: string): Promise<string> {
  const clean = text.trim();
  if (!clean) return Promise.resolve("");
  const cacheKey = `${target}::${clean}`;
  let p = translateCache.get(cacheKey);
  if (!p) {
    const { maxChars } = translateModel(target);
    const pieces = chunkText(clean, maxChars);
    p = (async () => {
      const out: string[] = [];
      for (const piece of pieces) out.push(await translateOnce(piece, target));
      return out.join(" ");
    })();
    p.catch(() => translateCache.delete(cacheKey));
    translateCache.set(cacheKey, p);
  }
  return p;
}

/** Translates many strings with limited parallelism; returns them in the same order. */
export async function sarvamTranslateMany(texts: string[], target: string, concurrency = 6): Promise<string[]> {
  const out: string[] = new Array(texts.length);
  let next = 0;
  async function worker() {
    while (next < texts.length) {
      const i = next++;
      out[i] = await sarvamTranslate(texts[i], target);
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, texts.length) }, worker));
  return out;
}

async function sarvamError(res: Response, what: "voice" | "translate" = "voice"): Promise<UserFacingError> {
  let detail = "";
  try {
    const j = (await res.json()) as { error?: { message?: string } };
    detail = j.error?.message ?? "";
  } catch {
    /* ignore */
  }
  console.error(`Sarvam ${what} error`, res.status, detail);
  const busyCode = what === "voice" ? "voiceBusy" : "errAiBusy";
  if (res.status === 401 || res.status === 403) {
    return new UserFacingError("The server's Sarvam API key is invalid. Check SARVAM_API_KEY.", 500, "errAiGeneric");
  }
  if (res.status === 429) return new UserFacingError(`Sarvam ${what} quota or rate limit reached.`, 429, busyCode);
  return new UserFacingError(`The Sarvam ${what} service could not process this.`, 502, busyCode);
}

/** Returns base64 WAV audio for one chunk of text. */
export async function sarvamSpeak(text: string, languageCode: string, pace = 0.9): Promise<string> {
  const key = sarvamKey();
  if (!key) throw new UserFacingError("Voice service not configured.", 501);
  const res = await fetch(`${BASE}/text-to-speech`, {
    method: "POST",
    headers: { "api-subscription-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({
      text,
      language_code: languageCode,
      model: "bulbul:v3",
      pace,
    }),
  });
  if (!res.ok) throw await sarvamError(res);
  const j = (await res.json()) as { audios?: string[] };
  const audio = j.audios?.[0];
  if (!audio) throw new UserFacingError("The voice service returned no audio.", 502);
  return audio;
}

export async function sarvamTranscribe(audio: Blob, languageCode: string | null): Promise<string> {
  const key = sarvamKey();
  if (!key) throw new UserFacingError("Speech recognition not configured.", 501);
  const form = new FormData();
  const ext = audio.type.includes("ogg") ? "ogg" : audio.type.includes("mp4") ? "m4a" : audio.type.includes("wav") ? "wav" : "webm";
  form.append("file", audio, `question.${ext}`);
  form.append("model", "saaras:v4");
  form.append("mode", "transcribe");
  form.append("language_code", languageCode ?? "unknown");
  const res = await fetch(`${BASE}/speech-to-text`, {
    method: "POST",
    headers: { "api-subscription-key": key },
    body: form,
  });
  if (!res.ok) throw await sarvamError(res);
  const j = (await res.json()) as { transcript?: string };
  return (j.transcript ?? "").trim();
}
