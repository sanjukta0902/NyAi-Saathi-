export type Language = {
  /** Short id used in the app, the API and translation file names. */
  id: string;
  /** English name. */
  name: string;
  /** Name in its own script, shown in the picker. */
  native: string;
  /** How the language and script are described to the AI. */
  aiName: string;
  /** BCP-47 tag for the browser's speech APIs and the HTML lang attribute. */
  bcp47: string;
  /** Sarvam text-to-speech code, or null if Sarvam does not support it. */
  sarvamTts: string | null;
  /** Sarvam speech-to-text code, or null if unsupported. */
  sarvamStt: string | null;
  /** Right-to-left script. */
  rtl?: boolean;
};

/** The 22 languages of the Eighth Schedule of the Constitution, plus simple English. */
export const LANGUAGES: Language[] = [
  { id: "as", name: "Assamese", native: "অসমীয়া", aiName: "Assamese (Assamese script)", bcp47: "as-IN", sarvamTts: null, sarvamStt: "as-IN" },
  { id: "bn", name: "Bengali", native: "বাংলা", aiName: "Bengali (Bangla script)", bcp47: "bn-IN", sarvamTts: "bn-IN", sarvamStt: "bn-IN" },
  { id: "brx", name: "Bodo", native: "बड़ो", aiName: "Bodo (Devanagari script)", bcp47: "brx-IN", sarvamTts: null, sarvamStt: "brx-IN" },
  { id: "doi", name: "Dogri", native: "डोगरी", aiName: "Dogri (Devanagari script)", bcp47: "doi-IN", sarvamTts: null, sarvamStt: "doi-IN" },
  { id: "gu", name: "Gujarati", native: "ગુજરાતી", aiName: "Gujarati (Gujarati script)", bcp47: "gu-IN", sarvamTts: "gu-IN", sarvamStt: "gu-IN" },
  { id: "hi", name: "Hindi", native: "हिन्दी", aiName: "Hindi (Devanagari script)", bcp47: "hi-IN", sarvamTts: "hi-IN", sarvamStt: "hi-IN" },
  { id: "kn", name: "Kannada", native: "ಕನ್ನಡ", aiName: "Kannada (Kannada script)", bcp47: "kn-IN", sarvamTts: "kn-IN", sarvamStt: "kn-IN" },
  { id: "ks", name: "Kashmiri", native: "کٲشُر", aiName: "Kashmiri (Perso-Arabic script)", bcp47: "ks-IN", sarvamTts: null, sarvamStt: "ks-IN", rtl: true },
  { id: "kok", name: "Konkani", native: "कोंकणी", aiName: "Konkani (Devanagari script)", bcp47: "kok-IN", sarvamTts: null, sarvamStt: "kok-IN" },
  { id: "mai", name: "Maithili", native: "मैथिली", aiName: "Maithili (Devanagari script)", bcp47: "mai-IN", sarvamTts: null, sarvamStt: "mai-IN" },
  { id: "ml", name: "Malayalam", native: "മലയാളം", aiName: "Malayalam (Malayalam script)", bcp47: "ml-IN", sarvamTts: "ml-IN", sarvamStt: "ml-IN" },
  { id: "mni", name: "Manipuri", native: "ꯃꯤꯇꯩꯂꯣꯟ", aiName: "Manipuri / Meiteilon (Meitei Mayek script)", bcp47: "mni-IN", sarvamTts: null, sarvamStt: "mni-IN" },
  { id: "mr", name: "Marathi", native: "मराठी", aiName: "Marathi (Devanagari script)", bcp47: "mr-IN", sarvamTts: "mr-IN", sarvamStt: "mr-IN" },
  { id: "ne", name: "Nepali", native: "नेपाली", aiName: "Nepali (Devanagari script)", bcp47: "ne-IN", sarvamTts: null, sarvamStt: "ne-IN" },
  { id: "or", name: "Odia", native: "ଓଡ଼ିଆ", aiName: "Odia (Odia script)", bcp47: "or-IN", sarvamTts: "od-IN", sarvamStt: "od-IN" },
  { id: "pa", name: "Punjabi", native: "ਪੰਜਾਬੀ", aiName: "Punjabi (Gurmukhi script)", bcp47: "pa-IN", sarvamTts: "pa-IN", sarvamStt: "pa-IN" },
  { id: "sa", name: "Sanskrit", native: "संस्कृतम्", aiName: "Sanskrit (Devanagari script), in simple modern Sanskrit", bcp47: "sa-IN", sarvamTts: null, sarvamStt: "sa-IN" },
  { id: "sat", name: "Santali", native: "ᱥᱟᱱᱛᱟᱲᱤ", aiName: "Santali (Ol Chiki script)", bcp47: "sat-IN", sarvamTts: null, sarvamStt: "sat-IN" },
  { id: "sd", name: "Sindhi", native: "سنڌي", aiName: "Sindhi (Perso-Arabic script)", bcp47: "sd-IN", sarvamTts: null, sarvamStt: "sd-IN", rtl: true },
  { id: "ta", name: "Tamil", native: "தமிழ்", aiName: "Tamil (Tamil script)", bcp47: "ta-IN", sarvamTts: "ta-IN", sarvamStt: "ta-IN" },
  { id: "te", name: "Telugu", native: "తెలుగు", aiName: "Telugu (Telugu script)", bcp47: "te-IN", sarvamTts: "te-IN", sarvamStt: "te-IN" },
  { id: "ur", name: "Urdu", native: "اردو", aiName: "Urdu (Nastaliq / Perso-Arabic script)", bcp47: "ur-IN", sarvamTts: null, sarvamStt: "ur-IN", rtl: true },
  { id: "en", name: "English", native: "English", aiName: "simple English", bcp47: "en-IN", sarvamTts: "en-IN", sarvamStt: "en-IN" },
];

export const DEFAULT_LANGUAGE_ID = "hi";

export function getLanguage(id: string | null | undefined): Language | undefined {
  return LANGUAGES.find((l) => l.id === id);
}
