import { geminiKey, geminiSpeak, geminiTranscribe } from "./gemini";
import { LANGUAGES, type Language } from "./languages";
import { sarvamSpeak, sarvamTranscribe, sarvamVoiceEnabled } from "./sarvam";

/**
 * Languages Google lists for its lighter voice model. Every other language is sent to the
 * full voice model first, which covers 130+ languages.
 */
const GEMINI_LITE_TTS = new Set(["as", "bn", "gu", "hi", "kn", "ks", "mai", "ml", "mni", "mr", "ne", "or", "pa", "sat", "ta", "te", "en"]);

/** Which service reads a language aloud on the server, or null to use the device's voices. */
export function ttsProvider(lang: Language): "sarvam" | "gemini" | null {
  if (sarvamVoiceEnabled() && lang.sarvamTts) return "sarvam";
  if (geminiKey()) return "gemini";
  return null;
}

export function serverTtsLanguages(): string[] {
  return LANGUAGES.filter((l) => ttsProvider(l)).map((l) => l.id);
}

export function sttProvider(): "sarvam" | "gemini" | null {
  if (sarvamVoiceEnabled()) return "sarvam";
  if (geminiKey()) return "gemini";
  return null;
}

/** Returns base64 WAV audio. */
export async function speak(text: string, lang: Language): Promise<string> {
  const p = ttsProvider(lang);
  if (p === "sarvam") return sarvamSpeak(text, lang.sarvamTts!);
  return geminiSpeak(text, { preferFull: !GEMINI_LITE_TTS.has(lang.id) });
}

export async function transcribe(audio: Blob, lang: Language | undefined): Promise<string> {
  if (sttProvider() === "sarvam") return sarvamTranscribe(audio, lang?.sarvamStt ?? null);
  const b64 = Buffer.from(await audio.arrayBuffer()).toString("base64");
  return geminiTranscribe(b64, audio.type || "audio/wav", lang?.aiName ?? null);
}
