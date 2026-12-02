// Translates lib/i18n/en.json (all on-screen text + rights cards) into every app language
// and writes lib/i18n/translations/<id>.json. Run after changing en.json:
//
//   node scripts/translate-ui.mjs            # only new / missing text
//   node scripts/translate-ui.mjs hi ta      # only these languages
//   node scripts/translate-ui.mjs --force    # redo everything
//   node scripts/translate-ui.mjs --gemini   # use Google instead of Sarvam
//
// Uses Sarvam Translate when SARVAM_API_KEY is set (recommended: built for Indian languages,
// covers all 22), otherwise Google Gemini. Keys are read from .env.local or the environment.

import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const EN = JSON.parse(readFileSync(join(root, "lib/i18n/en.json"), "utf8"));
const OUT = join(root, "lib/i18n/translations");
mkdirSync(OUT, { recursive: true });

// Keep in sync with lib/languages.ts (id + how to describe the language to the AI).
const LANGS = {
  as: "Assamese (Assamese script)",
  bn: "Bengali (Bangla script)",
  brx: "Bodo (Devanagari script)",
  doi: "Dogri (Devanagari script)",
  gu: "Gujarati (Gujarati script)",
  hi: "Hindi (Devanagari script)",
  kn: "Kannada (Kannada script)",
  ks: "Kashmiri (Perso-Arabic script)",
  kok: "Konkani (Devanagari script)",
  mai: "Maithili (Devanagari script)",
  ml: "Malayalam (Malayalam script)",
  mni: "Manipuri / Meiteilon (Meitei Mayek script)",
  mr: "Marathi (Devanagari script)",
  ne: "Nepali (Devanagari script)",
  or: "Odia (Odia script)",
  pa: "Punjabi (Gurmukhi script)",
  sa: "Sanskrit (Devanagari script), in simple modern Sanskrit",
  sat: "Santali (Ol Chiki script)",
  sd: "Sindhi (Perso-Arabic script)",
  ta: "Tamil (Tamil script)",
  te: "Telugu (Telugu script)",
  ur: "Urdu (Nastaliq / Perso-Arabic script)",
};

// Unicode block each language must be written in; used to catch "translations" left in English.
const SCRIPT = {
  as: /[ঀ-৿]/, bn: /[ঀ-৿]/,
  brx: /[ऀ-ॿ]/, doi: /[ऀ-ॿ]/, hi: /[ऀ-ॿ]/, kok: /[ऀ-ॿ]/,
  mai: /[ऀ-ॿ]/, mr: /[ऀ-ॿ]/, ne: /[ऀ-ॿ]/, sa: /[ऀ-ॿ]/,
  gu: /[઀-૿]/, kn: /[ಀ-೿]/, ml: /[ഀ-ൿ]/, or: /[଀-୿]/,
  pa: /[਀-੿]/, ta: /[஀-௿]/, te: /[ఀ-౿]/,
  ks: /[؀-ۿ]/, sd: /[؀-ۿ]/, ur: /[؀-ۿ]/,
  mni: /[ꯀ-꯿]/, sat: /[᱐-᱿]/,
};

// Letters from any of the other scripts used here. A translation must not mix them in
// (e.g. a Bengali word inside Tamil, or Punjabi written in Shahmukhi instead of Gurmukhi).
// The shared full stops । and ॥ (U+0964/5) are used by many Indian scripts and are allowed.
const ALL_SCRIPTS = /[؀-ۿऀ-ॣ०-ॿঀ-৿਀-੿઀-૿଀-୿஀-௿ఀ-౿ಀ-೿ഀ-ൿ᱐-᱿ꯀ-꯿]/gu;
function hasForeignScript(text, script) {
  if (!script) return false;
  for (const ch of String(text ?? "").match(ALL_SCRIPTS) ?? []) if (!script.test(ch)) return true;
  return false;
}

function loadEnv(name) {
  if (process.env[name]?.trim()) return process.env[name].trim();
  try {
    const env = readFileSync(join(root, ".env.local"), "utf8");
    const m = env.match(new RegExp(`^${name}=(.+)$`, "m"));
    return m ? m[1].trim() : null;
  } catch {
    return null;
  }
}
const SARVAM_KEY = loadEnv("SARVAM_API_KEY");
const USE_GEMINI = process.argv.includes("--gemini") || !SARVAM_KEY;
const KEY = USE_GEMINI ? loadEnv("GEMINI_API_KEY") : null;
if (USE_GEMINI && !KEY) throw new Error("Set SARVAM_API_KEY (recommended) or GEMINI_API_KEY in .env.local");
console.log(`Translator: ${USE_GEMINI ? "Google Gemini" : "Sarvam Translate"}`);
const MODELS = ["gemini-4-hydrogen", "gemini-3.5-flash-lite"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------------- Sarvam Translate ---------------- */

// mayura:v1 writes in everyday spoken style for these languages; the rest use sarvam-translate:v1 (formal only).
const MAYURA = new Set(["bn", "gu", "hi", "kn", "ml", "mr", "or", "pa", "ta", "te"]);
const sarvamCode = (id) => (id === "or" ? "od-IN" : `${id}-IN`);
// Placeholders and the app name are swapped for numbers (which Sarvam keeps as 0-9) and restored after.
const MARKS = [
  ["{n}", "70011"],
  ["{name}", "70022"],
  ["{code}", "70033"],
  ["NyAiSaathi", "70044"],
];
const protect = (s) => MARKS.reduce((o, [k, v]) => o.split(k).join(v), s);
const unprotect = (s) => MARKS.reduce((o, [k, v]) => o.split(v).join(k), s);

function splitSentences(text, max) {
  if (text.length <= max) return [text];
  const sentences = text.match(/[^.!?]+[.!?]*\s*/g) ?? [text];
  const out = [];
  let cur = "";
  for (const s of sentences) {
    if ((cur + s).length > max && cur) {
      out.push(cur.trim());
      cur = "";
    }
    cur += s;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

async function sarvamOne(input, id) {
  const mayura = MAYURA.has(id);
  for (let attempt = 0; ; attempt++) {
    const res = await fetch("https://api.sarvam.ai/translate", {
      method: "POST",
      headers: { "api-subscription-key": SARVAM_KEY, "Content-Type": "application/json" },
      body: JSON.stringify({
        input,
        source_language_code: "en-IN",
        target_language_code: sarvamCode(id),
        model: mayura ? "mayura:v1" : "sarvam-translate:v1",
        mode: mayura ? "modern-colloquial" : "formal",
        numerals_format: "international",
      }),
    });
    if (res.ok) return ((await res.json()).translated_text ?? "").trim();
    const body = (await res.text()).slice(0, 200);
    if ((res.status === 429 || res.status >= 500) && attempt < 4) {
      await sleep(1500 * (attempt + 1));
      continue;
    }
    throw new Error(`Sarvam ${res.status}: ${body}`);
  }
}

async function sarvamText(text, id) {
  const max = MAYURA.has(id) ? 900 : 1800;
  const out = [];
  for (const piece of splitSentences(protect(text), max)) out.push(await sarvamOne(piece, id));
  return unprotect(out.join(" "));
}

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    }),
  );
  return out;
}

/** Translates the given screen keys (and the rights cards if asked) with Sarvam. */
async function sarvamPayload(id, keys, withRights) {
  const values = await pool(keys, 4, (k) => sarvamText(EN.ui[k], id).catch(() => ""));
  const ui = Object.fromEntries(keys.map((k, i) => [k, values[i]]));
  let rights = null;
  if (withRights) {
    rights = await pool(EN.rights, 3, async (r) => ({
      id: r.id,
      title: await sarvamText(r.title, id).catch(() => ""),
      body: await sarvamText(r.body, id).catch(() => ""),
    }));
  }
  return { ui, rights };
}
const sourceHash = createHash("sha256").update(JSON.stringify(EN)).digest("hex").slice(0, 12);

function systemPrompt(aiName) {
  return `You translate the screens of NyAiSaathi, a free legal-aid web app that explains Indian court papers (bail orders, charge sheets) to prisoners and their families. Many users read very little, and every text may also be read aloud.

Translate everything into ${aiName}.
Rules:
- Use simple, warm, everyday spoken words, as a kind local paralegal would. Avoid heavy formal vocabulary.
- Legal words people commonly say in English (bail, FIR, surety, bond, charge sheet, PDF) may stay as commonly spoken, written in the target script, with the local word if there is one.
- Write every word in the script named above ONLY. Never mix in letters from any other Indian script (for example no Bengali or Devanagari letters inside Tamil, and Punjabi only in Gurmukhi, never Shahmukhi). Names like NyAiSaathi, PDF, FIR, DLSA may stay in English letters.
- Keep placeholders such as {n}, {name} and {code} exactly as they are.
- Keep numbers, section numbers, "15100", "NyAiSaathi", "DLSA", "NALSA", "BNSS", "BSA", "CrPC", "NDPS", "UAPA" and symbols such as ■, ⚠ and ✓ unchanged. Write digits as 0-9.
- Keep the exact legal meaning of the rights cards; do not add or remove any claim.
- Return ONLY a JSON object with exactly the same structure and keys as the input. Translate the values only.`;
}

async function callGemini(aiName, payload) {
  let lastErr;
  for (const model of MODELS) {
    for (let attempt = 0; attempt < 3; attempt++) {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "x-goog-api-key": KEY, "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt(aiName) }] },
          contents: [{ role: "user", parts: [{ text: JSON.stringify(payload) }] }],
          generationConfig: { responseMimeType: "application/json", maxOutputTokens: 60000 },
        }),
      });
      if (res.ok) {
        const j = await res.json();
        const cand = j.candidates?.[0];
        const text = (cand?.content?.parts ?? []).filter((p) => p.text && !p.thought).map((p) => p.text).join("");
        try {
          return JSON.parse(text);
        } catch {
          lastErr = new Error(`${model}: bad JSON (finish=${cand?.finishReason}, len=${text.length})`);
          await sleep(3000);
          continue;
        }
      }
      lastErr = new Error(`${model}: HTTP ${res.status} ${(await res.text()).slice(0, 160)}`);
      if (res.status === 429 || res.status >= 500) {
        await sleep(res.status === 429 ? 20000 : 5000);
        if (res.status === 429) break; // quota: move to the next model
        continue;
      }
      throw lastErr;
    }
  }
  throw lastErr;
}

const placeholders = (s) => (String(s).match(/\{[a-z]+\}/g) ?? []).sort().join(",");

function validate(tr, currentScript) {
  const bad = [];
  for (const [k, v] of Object.entries(EN.ui)) {
    const t = tr?.ui?.[k];
    if (typeof t !== "string" || !t.trim() || placeholders(t) !== placeholders(v)) bad.push(k);
    else if (currentScript && (!currentScript.test(t) || hasForeignScript(t, currentScript))) bad.push(k); // left in English / mixed scripts
  }
  const inScript = (s) => !currentScript || (currentScript.test(s ?? "") && !hasForeignScript(s, currentScript));
  const rightsOk =
    Array.isArray(tr?.rights) &&
    tr.rights.length === EN.rights.length &&
    EN.rights.every(
      (r, i) =>
        tr.rights[i]?.id === r.id &&
        tr.rights[i]?.title?.trim() &&
        tr.rights[i]?.body?.trim() &&
        inScript(tr.rights[i].title) &&
        inScript(tr.rights[i].body),
    );
  return { bad, rightsOk };
}

const rightsHash = createHash("sha256").update(JSON.stringify(EN.rights)).digest("hex").slice(0, 12);

/** Translates a payload { ui: {key: english}, rights?: [...] } with the chosen translator. */
async function provide(id, payload) {
  if (USE_GEMINI) return callGemini(LANGS[id], payload);
  return sarvamPayload(id, Object.keys(payload.ui ?? {}), Boolean(payload.rights));
}

async function translate(id, { full }) {
  const aiName = LANGS[id];
  const script = SCRIPT[id] ?? null;
  const file = join(OUT, `${id}.json`);
  const existing = !full && existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : null;
  let tr;
  if (existing?.ui) {
    // Incremental: keep good existing text; translate only new keys (and the rights cards if they changed).
    tr = { ui: { ...existing.ui }, rights: existing.rights };
    const missing = Object.keys(EN.ui).filter((k) => !existing.ui[k]);
    const rightsCurrent = Array.isArray(existing.rights) && (existing.rightsSource ?? rightsHash) === rightsHash;
    if (!rightsCurrent) tr.rights = null;
    if (missing.length || !rightsCurrent) {
      console.log(`  ${id}: translating ${missing.length} new keys${rightsCurrent ? "" : " + rights"}`);
      const patch = await provide(id, {
        ui: Object.fromEntries(missing.map((k) => [k, EN.ui[k]])),
        ...(rightsCurrent ? {} : { rights: EN.rights }),
      });
      tr = { ui: { ...tr.ui, ...(patch.ui ?? {}) }, rights: rightsCurrent ? tr.rights : patch.rights };
    }
  } else {
    tr = await provide(id, EN);
  }
  for (let round = 0; round < 3; round++) {
    const { bad, rightsOk } = validate(tr, script);
    if (!bad.length && rightsOk) break;
    console.log(`  ${id}: fixing ${bad.length} keys${rightsOk ? "" : " + rights"}`);
    const patch = await provide(id, {
      ui: Object.fromEntries(bad.map((k) => [k, EN.ui[k]])),
      ...(rightsOk ? {} : { rights: EN.rights }),
    });
    tr = { ui: { ...(tr?.ui ?? {}), ...(patch.ui ?? {}) }, rights: rightsOk ? tr.rights : patch.rights };
    if (!USE_GEMINI) break; // Sarvam gives the same output each time: one retry is enough
  }
  const { bad, rightsOk } = validate(tr, script);
  // Anything still wrong falls back to English in the app.
  const ui = Object.fromEntries(Object.keys(EN.ui).filter((k) => !bad.includes(k)).map((k) => [k, tr.ui[k].trim()]));
  const rights = rightsOk ? tr.rights.map((r) => ({ id: r.id, title: r.title.trim(), body: r.body.trim() })) : null;
  writeFileSync(
    file,
    JSON.stringify(
      { source: sourceHash, rightsSource: rightsHash, translator: USE_GEMINI ? "gemini" : "sarvam", ui, rights },
      null,
      1,
    ) + "\n",
  );
  return { missing: bad.length, rightsOk };
}

const args = process.argv.slice(2);
const force = args.includes("--force");
const only = args.filter((a) => !a.startsWith("--"));
const todo = (only.length ? only : Object.keys(LANGS)).filter((id) => {
  if (!LANGS[id]) throw new Error(`Unknown language ${id}`);
  if (force || only.length) return true;
  const f = join(OUT, `${id}.json`);
  if (!existsSync(f)) return true;
  return JSON.parse(readFileSync(f, "utf8")).source !== sourceHash;
});

console.log(`Translating ${todo.length} language(s): ${todo.join(" ")}`);
const results = {};
let next = 0;
async function worker() {
  while (next < todo.length) {
    const id = todo[next++];
    const t0 = Date.now();
    try {
      const r = await translate(id, { full: force });
      results[id] = r;
      console.log(`✓ ${id} in ${((Date.now() - t0) / 1000).toFixed(0)}s (missing keys: ${r.missing}, rights: ${r.rightsOk ? "ok" : "MISSING"})`);
    } catch (e) {
      results[id] = { error: e.message };
      console.log(`✗ ${id}: ${e.message}`);
    }
    await sleep(2000);
  }
}
await Promise.all([worker(), worker()]);
console.log("DONE", JSON.stringify(results));
