// Reports, per language, how many screen texts and rights cards are actually in that language's script.
//   node scripts/check-translations.mjs
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const EN = JSON.parse(readFileSync(join(root, "lib/i18n/en.json"), "utf8"));
const dir = join(root, "lib/i18n/translations");
const SCRIPT = {
  as: /[ঀ-৿]/, bn: /[ঀ-৿]/,
  brx: /[ऀ-ॿ]/, doi: /[ऀ-ॿ]/, hi: /[ऀ-ॿ]/, kok: /[ऀ-ॿ]/,
  mai: /[ऀ-ॿ]/, mr: /[ऀ-ॿ]/, ne: /[ऀ-ॿ]/, sa: /[ऀ-ॿ]/,
  gu: /[઀-૿]/, kn: /[ಀ-೿]/, ml: /[ഀ-ൿ]/, or: /[଀-୿]/,
  pa: /[਀-੿]/, ta: /[஀-௿]/, te: /[ఀ-౿]/,
  ks: /[؀-ۿ]/, sd: /[؀-ۿ]/, ur: /[؀-ۿ]/,
  mni: /[ꯀ-꯿]/, sat: /[᱐-᱿]/,
};
const total = Object.keys(EN.ui).length;
const bad = [];
for (const id of Object.keys(SCRIPT)) {
  let f;
  try {
    f = JSON.parse(readFileSync(join(dir, `${id}.json`), "utf8"));
  } catch {
    console.log(`${id.padEnd(4)} MISSING FILE`);
    bad.push(id);
    continue;
  }
  const ui = Object.keys(EN.ui).filter((k) => f.ui?.[k] && SCRIPT[id].test(f.ui[k])).length;
  const rights = (f.rights ?? []).filter((r) => SCRIPT[id].test(r.title) && SCRIPT[id].test(r.body)).length;
  const ok = ui === total && rights === EN.rights.length;
  if (!ok) bad.push(id);
  console.log(`${id.padEnd(4)} screen ${ui}/${total}  rights ${rights}/${EN.rights.length}  ${ok ? "OK" : "NEEDS WORK"}`);
}
console.log(bad.length ? `REDO: ${bad.join(" ")}` : "ALL OK");
