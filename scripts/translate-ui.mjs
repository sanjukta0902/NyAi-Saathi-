// Translates lib/i18n/en.json (all on-screen text + rights cards) into every app language
// and writes lib/i18n/translations/<id>.json. Run after changing en.json:
//
//   node scripts/translate-ui.mjs            # only languages that are missing or out of date
//   node scripts/translate-ui.mjs hi ta      # only these languages
//   node scripts/translate-ui.mjs --force    # redo everything
//
// Needs GEMINI_API_KEY in .env.local or the environment.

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

function loadKey() {
  if (process.env.GEMINI_API_KEY) return process.env.GEMINI_API_KEY.trim();
  const env = readFileSync(join(root, ".env.local"), "utf8");
  const m = env.match(/^GEMINI_API_KEY=(.+)$/m);
  if (!m) throw new Error("GEMINI_API_KEY not found");
  return m[1].trim();
}
const KEY = loadKey();
const MODELS = ["gemini-4-hydrogen", "gemini-3.5-flash-lite"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const sourceHash = createHash("sha256").update(JSON.stringify(EN)).digest("hex").slice(0, 12);

function systemPrompt(aiName) {
  return `You translate the screens of NyAiSaathi, a free legal-aid web app that explains Indian court papers (bail orders, charge sheets) to prisoners and their families. Many users read very little, and every text may also be read aloud.

Translate everything into ${aiName}.
Rules:
- Use simple, warm, everyday spoken words, as a kind local paralegal would. Avoid heavy formal vocabulary.
- Legal words people commonly say in English (bail, FIR, surety, bond, charge sheet, PDF) may stay as commonly spoken, written in the target script, with the local word if there is one.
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
    else if (currentScript && !currentScript.test(t)) bad.push(k); // left in English / wrong script
  }
  const inScript = (s) => !currentScript || currentScript.test(s ?? "");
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
      const patch = await callGemini(aiName, {
        ui: Object.fromEntries(missing.map((k) => [k, EN.ui[k]])),
        ...(rightsCurrent ? {} : { rights: EN.rights }),
      });
      tr = { ui: { ...tr.ui, ...(patch.ui ?? {}) }, rights: rightsCurrent ? tr.rights : patch.rights };
    }
  } else {
    tr = await callGemini(aiName, EN);
  }
  for (let round = 0; round < 3; round++) {
    const { bad, rightsOk } = validate(tr, script);
    if (!bad.length && rightsOk) break;
    console.log(`  ${id}: fixing ${bad.length} keys${rightsOk ? "" : " + rights"}`);
    const patch = await callGemini(aiName, {
      ui: Object.fromEntries(bad.map((k) => [k, EN.ui[k]])),
      ...(rightsOk ? {} : { rights: EN.rights }),
    });
    tr = { ui: { ...(tr?.ui ?? {}), ...(patch.ui ?? {}) }, rights: rightsOk ? tr.rights : patch.rights };
  }
  const { bad, rightsOk } = validate(tr, script);
  // Anything still wrong falls back to English in the app.
  const ui = Object.fromEntries(Object.keys(EN.ui).filter((k) => !bad.includes(k)).map((k) => [k, tr.ui[k].trim()]));
  const rights = rightsOk ? tr.rights.map((r) => ({ id: r.id, title: r.title.trim(), body: r.body.trim() })) : null;
  writeFileSync(file, JSON.stringify({ source: sourceHash, rightsSource: rightsHash, ui, rights }, null, 1) + "\n");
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
