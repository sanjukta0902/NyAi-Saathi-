import { geminiKey, geminiSpeak, geminiTranscribe } from "./gemini";
import { LANGUAGES, type Language } from "./languages";
import { sarvamKey, sarvamSpeak, sarvamTranscribe } from "./sarvam";

// Gemini TTS covers every app language except Urdu.
const GEMINI_TTS_UNSUPPORTED = new Set(["ur"]);

/** Which service reads a language aloud on the server, or null to use the device's voices. */
export function ttsProvider(lang: Language): "sarvam" | "gemini" | null {
  if (sarvamKey() && lang.sarvamTts) return "sarvam";
  if (geminiKey() && !GEMINI_TTS_UNSUPPORTED.has(lang.id)) return "gemini";
  return null;
}

export function serverTtsLanguages(): string[] {
  return LANGUAGES.filter((l) => ttsProvider(l)).map((l) => l.id);
}

export function sttProvider(): "sarvam" | "gemini" | null {
  if (sarvamKey()) return "sarvam";
  if (geminiKey()) return "gemini";
  return null;
}

export async function speak(text: string, lang: Language): Promise<string> {
  const p = ttsProvider(lang);
  if (p === "sarvam") return sarvamSpeak(text, lang.sarvamTts!);
  return geminiSpeak(text);
}

export async function transcribe(audio: Blob, lang: Language | undefined): Promise<string> {
  if (sttProvider() === "sarvam") return sarvamTranscribe(audio, lang?.sarvamStt ?? null);
  const b64 = Buffer.from(await audio.arrayBuffer()).toString("base64");
  return geminiTranscribe(b64, audio.type || "audio/wav", lang?.name ?? null);
}
