<p align="center">
  <a href="https://nyaisaathi.vercel.app"><img src="public/logo.png" alt="NyAiSaathi" width="360"></a>
</p>

<h3 align="center">
  🌐 <a href="https://nyaisaathi.vercel.app">Open the live website: nyaisaathi.vercel.app</a>
</h3>

<p align="center">
  <a href="https://nyaisaathi.vercel.app"><strong>Live website</strong></a> ·
  <a href="#what-it-does">Features</a> ·
  <a href="#run-it-locally">Run it locally</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="SECURITY.md">Security</a>
</p>

# NyAiSaathi

> **Try it now:** open **https://nyaisaathi.vercel.app** on a phone or computer. No sign-up is needed. Pick a language, then take a photo of a court paper (or paste its text) to get a plain-language explanation you can listen to, or ask a question by voice.

A web app that explains bail orders, bail bonds, charge sheets and other English court papers to prisoners in India and their families, **in their own language, with audio**.

Built for legal-aid lawyers, paralegal volunteers, jail staff and family members to use on a phone, a tablet or a jail kiosk. It runs on **Google Gemini's free tier**, so it costs nothing to operate at small scale.

## What it does

| Feature | How |
|---|---|
| **Read the paper (OCR)** | Take a photo of each page (or upload a PDF, or paste text). Photos are compressed in the browser so they upload over weak networks. The text read from the paper is shown and can be corrected, then explained again. |
| **Document classification** | Each paper is classified (bail order, bail rejection, bail bond, remand order, charge sheet, FIR, summons, warrant, judgment, court notice, prison document…) and the explanation is tailored to the type. |
| **Plain-language explanation** | Not a word-for-word translation: the 3 most important points, what the paper means for the person, bail status, amounts, every condition, dates, charges, legal terms and next steps. |
| **Missing information detector** | Flags what a paper of that type should contain but doesn't: hearing date, bond amount, number of sureties, vague conditions, missing pages, unreadable parts. |
| **Lawyer question generator** | 4–7 specific questions to ask the legal aid lawyer, in the person's language with English underneath; one tap copies them. |
| **Voice explanation** | A separate explanation written to be heard, for people who cannot read, behind one big Play button. |
| **23 languages, whole page** | All 22 languages of the Eighth Schedule (Assamese, Bengali, Bodo, Dogri, Gujarati, Hindi, Kannada, Kashmiri, Konkani, Maithili, Malayalam, Manipuri, Marathi, Nepali, Odia, Punjabi, Sanskrit, Santali, Sindhi, Tamil, Telugu, Urdu) plus simple English. Choosing a language switches every screen, button and the rights cards to it; Urdu, Kashmiri and Sindhi switch the page to right-to-left. |
| **Voice everywhere** | Choosing a language greets the person by voice. A big floating **Listen** button reads the current screen aloud (the explanation, the rights cards or the help). Every section also has its own Listen button. Fixed texts are read through `/api/speak`, which Vercel caches, so each is generated once per language. |
| **Ask questions by voice** | Speak or type a question; the answer comes back in the same language and is read aloud automatically. |
| **Know your rights** | 11 cards on free legal aid, default bail, Section 479 BNSS (undertrial release), bailable offences, sureties and more, translated on demand with audio. |
| **Check the translation** | "Show English" shows the English version next to each item and the original wording of every bail condition, so a lawyer can verify it. |
| **Print** | A clean printout to leave with the person or their family. |
| **Access code** | Optional shared code so only your volunteers can use the service. |

Nothing is stored by this app: documents go to the AI service to produce the explanation and are then discarded.

## Get a free Gemini API key

1. Go to https://aistudio.google.com/apikey and sign in with a Google account.
2. Click **Create API key** and copy it.

The free tier has per-minute and per-day request limits, and Google's newest model is sometimes overloaded. The app handles this automatically: it retries, then switches to a lighter free model. Read-aloud has the smallest free quota (a few requests a minute); when it runs out, the app reads the rest with the phone's own voice. If many people use the app at once, some may still see "please try again in a minute". To remove the limits, enable billing on the Google project (paid usage is cheap), or switch to Claude (below).

## Run it locally

Requires Node.js 20 or newer.

```bash
git clone https://github.com/sanjukta0902/NyAi-Saathi-.git
cd NyAi-Saathi-
npm install
cp .env.example .env.local   # then paste your GEMINI_API_KEY into .env.local
npm run dev
```

Open http://localhost:3000.

## Deploy to Vercel

1. Push this folder to a GitHub repository.
2. On https://vercel.com/new, import the repository. Vercel detects Next.js automatically; no build settings need changing.
3. Under **Environment Variables**, add:

   | Name | Required | What it is |
   |---|---|---|
   | `GEMINI_API_KEY` | **Yes** (or `ANTHROPIC_API_KEY`) | Free key from https://aistudio.google.com/apikey. Explanations, questions, voices, voice questions. |
   | `ACCESS_CODE` | Recommended | Any code you choose. Users must enter it first. Without it, anyone with the link can use up your free quota. |
   | `SARVAM_API_KEY` | Recommended | Sarvam Translate for all 22 Indian languages: Google writes plain English, Sarvam translates it. See [SARVAM_TRANSLATION.md](SARVAM_TRANSLATION.md). https://dashboard.sarvam.ai |
   | `SARVAM_VOICE` | No | `1` to also use Sarvam's voices instead of Google's. |
   | `ANTHROPIC_API_KEY` | No | Paid alternative to Gemini (Claude). Used when `GEMINI_API_KEY` is not set, or when `AI_PROVIDER=anthropic`. |
   | `AI_PROVIDER` | No | `gemini` or `anthropic` to force one. |
   | `GEMINI_MODEL` | No | Defaults to `gemini-4-hydrogen`. Use `gemini-3.5-flash-lite` for higher free limits and faster answers, at some loss of accuracy. |
   | `GEMINI_FALLBACK_MODELS` | No | Comma-separated models tried when the main one is overloaded or out of free quota. Defaults to `gemini-3.5-flash-lite`. |
   | `GEMINI_TTS_MODEL` | No | Defaults to `gemini-3.8-flash-lite-tts`; `gemini-3.8-flash-tts` is used automatically when it is busy. |
   | `ANTHROPIC_MODEL` | No | Defaults to `claude-opus-5-5`. `claude-haiku-5-5` is far cheaper. |

4. Click **Deploy**.

Or from the command line: `npx vercel` and then `npx vercel --prod`, adding the variables with `npx vercel env add`.

**Function time limits:** explaining a long multi-page document can take one to two minutes. The routes ask for up to 300 seconds (`maxDuration`), which Vercel allows on all plans with Fluid Compute (the default for new projects). If you see timeouts on an older project, enable Fluid Compute in the project settings.

**Upload size:** Vercel limits request bodies to 4.5 MB. The app compresses photos and keeps each request under that limit; PDFs must be under 3 MB. For larger documents, explain them in batches of pages.

## How it works

```
Browser                                   Server (Vercel functions)              External APIs
───────                                   ─────────────────────────              ─────────────
photo → compress (canvas, JPEG) ─────────► /api/explain ── stream ─────────────► Gemini (or Claude): vision + JSON schema
          progress bar ◄──── NDJSON ◄────┘
Listen button ───────────────────────────► /api/tts ───────────────────────────► Gemini TTS (or Sarvam)
                 (falls back to the browser's speechSynthesis)
Mic → record → convert to 16 kHz WAV ────► /api/stt ───────────────────────────► Gemini transcription (or Sarvam)
                 (falls back to the browser's SpeechRecognition)
Question ────────────────────────────────► /api/ask ───────────────────────────► Gemini (or Claude)
Floating Listen / greeting ───────────────► /api/speak (fixed texts, CDN-cached) ► Gemini TTS (or Sarvam)
Screen text & rights cards: pre-translated files in lib/i18n/translations (no AI call at runtime)
```

- `lib/ai.ts`: picks the AI provider. `lib/gemini.ts` and `lib/claude.ts` implement each one.
- `lib/voice.ts`: picks the voice provider per language.
- `lib/prompts.ts`: the instructions given to the AI: plain spoken language, exact numbers and dates, never guessing, current Indian law (BNS / BNSS / BSA), free legal aid.
- `lib/schemas.ts`: the structured output each explanation must follow (every item in the local language and in English).
- `lib/i18n/en.json`: **every on-screen text and the "Know your rights" cards**, in English. Have a lawyer review the rights cards before wide use.
- `lib/i18n/translations/<id>.json`: the translations, made with Sarvam Translate (or Google if no Sarvam key). After editing `en.json`, run `node scripts/translate-ui.mjs` to translate only what changed (`--force` redoes all), then `node scripts/check-translations.mjs`. Native speakers should review them.
- `lib/translate.ts` + `lib/sarvam.ts`: the plain-English-then-Sarvam translation of explanations and answers. Details in [SARVAM_TRANSLATION.md](SARVAM_TRANSLATION.md).
- `lib/languages.ts`: the language list (keep `scripts/translate-ui.mjs` in sync when adding one).

## Before you use this with real people

- **Privacy on the free tier.** Google's free tier states that submitted content may be used to improve Google's products. Court papers contain names, FIR numbers and charges. The app shows users a notice and suggests covering names and addresses before photographing. For real deployments with prisoners' data, enable billing on the Gemini project (paid-tier content is not used to improve products) or use Claude. Check the providers' current terms and India's Digital Personal Data Protection Act, 2023.
- **Legal review.** Have a criminal lawyer check the rights cards and a sample of explanations in each language you deploy.
- **Human in the loop.** The app is designed to be used *with* a paralegal or lawyer, who can turn on "Show English" to verify. AI can misread a blurry photo or mistranslate a term.
- **Partners.** Work with your State or District Legal Services Authority (NALSA / SLSA / DLSA) for access to prisons and real-world testing.

## Project scripts

| Command | What it does |
|---|---|
| `npm run dev` | Development server at http://localhost:3000 |
| `npm run build` | Production build (what Vercel runs) |
| `npm run typecheck` | TypeScript check |
