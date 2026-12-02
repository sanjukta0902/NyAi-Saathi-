# Translation change: Sarvam Translate for all Indian languages

## Why

Translations made by Google Gemini's free tier had wrong letters and phrases in several languages,
mostly when Google's main model was busy and its lighter backup models answered instead.
Translation needs to be exact and easy to understand for people who read very little.

## What was considered

| Option | Indian languages covered (of 22) | Notes | Decision |
|---|---|---|---|
| LibreTranslate (libretranslate.com) | **3** (Hindi, Bengali, Urdu) | Public API needs a paid key. Literal machine translation; cannot simplify. | Not used: cannot cover the app's languages |
| Google Gemini (previous setup) | 22 | Quality varies with load; free-tier fallbacks produced wrong glyphs | Kept for everything except translation |
| **Sarvam Translate** | **22** | Built for Indian languages; spoken-style mode for 10 languages; keeps digits 0-9 | **Chosen** |

## How it works now

```
Photo / PDF ──► Google Gemini ──► explanation in VERY PLAIN ENGLISH ──► Sarvam Translate ──► person's language
                (reads the paper,     (short sentences, everyday words,      (mayura:v1 spoken style,
                 classifies it,        legal words explained in place)         or sarvam-translate:v1)
                 explains it)
```

1. **Simplify first, then translate.** Google writes the explanation in very plain English: one idea per sentence, everyday words, every legal word explained in the same sentence, no idioms. This is the step that makes it "not word to word". Simple English produces simple translations.
2. **Sarvam translates** that plain English into the chosen language:
   - **`mayura:v1` with `modern-colloquial` mode** (everyday spoken style, the easiest to understand) for the 10 languages it supports: Hindi, Bengali, Marathi, Tamil, Telugu, Gujarati, Kannada, Malayalam, Odia, Punjabi.
   - **`sarvam-translate:v1`** (formal style; the only one covering all 22) for Assamese, Bodo, Dogri, Kashmiri, Konkani, Maithili, Manipuri, Nepali, Sanskrit, Santali, Sindhi and Urdu.
   - `numerals_format: "international"` everywhere, so amounts, dates and section numbers stay in 0-9 exactly as on the paper.
3. **The English stays available.** Every item keeps its English version for the lawyer or paralegal check ("Show English").
4. **Fallback.** If Sarvam is unavailable (quota, outage), the app automatically falls back to Google writing directly in the language, so the person still gets an explanation.

### What uses Sarvam and what uses Google

| Part of the app | Before | Now |
|---|---|---|
| Reading the photo (OCR), classifying, explaining | Google | Google (in plain English) |
| Explanation text in the person's language | Google | **Sarvam** |
| Answers to questions | Google | Google (plain English) → **Sarvam** |
| All screen text (buttons, headings, help) and the rights cards | Google, at build time | **Sarvam**, at build time |
| Read aloud (voice) and speech input | Google | Google (unchanged). Set `SARVAM_VOICE=1` to use Sarvam's voices instead. |

## Files changed

| File | Change |
|---|---|
| `lib/sarvam.ts` | New `sarvamTranslate` / `sarvamTranslateMany`: model choice per language, sentence-safe splitting to the model's length limit, retries on rate limits, per-instance cache. Voice now uses Sarvam only when `SARVAM_VOICE=1`. |
| `lib/translate.ts` | New. `usesSarvamTranslation`, `localizeExplanation` (fills every `local` field and the spoken script from the plain English), `localizeAnswer`. |
| `lib/prompts.ts` | New "plain English for translation" instructions used when Sarvam translates. |
| `app/api/explain/route.ts` | Google → plain English → Sarvam, with automatic fallback. New progress stage "translating". |
| `app/api/ask/route.ts` | Same flow for answers. |
| `lib/voice.ts` | Voice stays on Google unless `SARVAM_VOICE=1`. |
| `scripts/translate-ui.mjs` | Uses Sarvam when `SARVAM_API_KEY` is set (`--gemini` to force Google). Placeholders (`{n}`, `{name}`, `{code}`) and the app name are protected during translation and checked afterwards. Every line must be in the language's own script, or it falls back to English. |
| `components/ExplainPanel.tsx` | Shows the translating stage in the progress bar. |

## Setup

1. Get an API key at https://dashboard.sarvam.ai.
2. Add it:
   - locally in `.env.local`: `SARVAM_API_KEY=...`
   - on Vercel: Project → Settings → Environment Variables → `SARVAM_API_KEY` (Production), then redeploy.
3. Re-translate all screen text and rights cards with Sarvam (replaces the old Google translations):

   ```bash
   node scripts/translate-ui.mjs --force
   node scripts/check-translations.mjs
   ```

4. Commit `lib/i18n/translations/*.json` and deploy.

## Cost and limits

- Sarvam bills per character translated. Each explanation translates roughly 3,000-6,000 characters, and an answer a few hundred. Check current pricing and your credits in the Sarvam dashboard.
- Re-translating all screen text for 22 languages is a one-time job of roughly 400,000 characters.
- Translations are cached per server instance, so repeated identical text is not paid for twice while the instance is warm.

## Known limits

- `sarvam-translate:v1` has only a formal style, so the 12 languages it covers will read more formally than the 10 handled by `mayura:v1`. The plain-English step keeps the sentences short and simple to compensate.
- Machine translation is still not a human. Have native speakers review the screen text and the rights cards in each language before wide use, especially the less widely used ones (Bodo, Dogri, Santali, Manipuri, Sanskrit, Kashmiri, Sindhi).
- Explanations now take a few seconds longer because of the extra translation step.
