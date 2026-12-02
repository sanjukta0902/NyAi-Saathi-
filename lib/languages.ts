export type Language = {
  /** Short id used in the app and API. */
  id: string;
  /** English name, also given to Claude. */
  name: string;
  /** Name in its own script, shown in the picker. */
  native: string;
  /** BCP-47 tag for the browser's speech APIs. */
  bcp47: string;
  /** Sarvam language code, or null if Sarvam text-to-speech does not support it. */
  sarvamTts: string | null;
  /** Sarvam speech-to-text code, or null if unsupported. */
  sarvamStt: string | null;
  /** Right-to-left script. */
  rtl?: boolean;
};

export const LANGUAGES: Language[] = [
  { id: "hi", name: "Hindi", native: "हिन्दी", bcp47: "hi-IN", sarvamTts: "hi-IN", sarvamStt: "hi-IN" },
  { id: "bn", name: "Bengali", native: "বাংলা", bcp47: "bn-IN", sarvamTts: "bn-IN", sarvamStt: "bn-IN" },
  { id: "mr", name: "Marathi", native: "मराठी", bcp47: "mr-IN", sarvamTts: "mr-IN", sarvamStt: "mr-IN" },
  { id: "te", name: "Telugu", native: "తెలుగు", bcp47: "te-IN", sarvamTts: "te-IN", sarvamStt: "te-IN" },
  { id: "ta", name: "Tamil", native: "தமிழ்", bcp47: "ta-IN", sarvamTts: "ta-IN", sarvamStt: "ta-IN" },
  { id: "gu", name: "Gujarati", native: "ગુજરાતી", bcp47: "gu-IN", sarvamTts: "gu-IN", sarvamStt: "gu-IN" },
  { id: "kn", name: "Kannada", native: "ಕನ್ನಡ", bcp47: "kn-IN", sarvamTts: "kn-IN", sarvamStt: "kn-IN" },
  { id: "ml", name: "Malayalam", native: "മലയാളം", bcp47: "ml-IN", sarvamTts: "ml-IN", sarvamStt: "ml-IN" },
  { id: "or", name: "Odia", native: "ଓଡ଼ିଆ", bcp47: "or-IN", sarvamTts: "od-IN", sarvamStt: "od-IN" },
  { id: "pa", name: "Punjabi", native: "ਪੰਜਾਬੀ", bcp47: "pa-IN", sarvamTts: "pa-IN", sarvamStt: "pa-IN" },
  { id: "as", name: "Assamese", native: "অসমীয়া", bcp47: "as-IN", sarvamTts: null, sarvamStt: "as-IN" },
  { id: "ur", name: "Urdu", native: "اردو", bcp47: "ur-IN", sarvamTts: null, sarvamStt: "ur-IN", rtl: true },
  { id: "en", name: "English (simple)", native: "English", bcp47: "en-IN", sarvamTts: "en-IN", sarvamStt: "en-IN" },
];

export function getLanguage(id: string | null | undefined): Language | undefined {
  return LANGUAGES.find((l) => l.id === id);
}
