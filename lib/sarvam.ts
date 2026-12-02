import { UserFacingError } from "./errors";

const BASE = "https://api.sarvam.ai";

export function sarvamKey(): string | null {
  return process.env.SARVAM_API_KEY?.trim() || null;
}

async function sarvamError(res: Response): Promise<UserFacingError> {
  let detail = "";
  try {
    const j = (await res.json()) as { error?: { message?: string } };
    detail = j.error?.message ?? "";
  } catch {
    /* ignore */
  }
  console.error("Sarvam error", res.status, detail);
  if (res.status === 401 || res.status === 403) {
    return new UserFacingError("The server's Sarvam API key is invalid. Check SARVAM_API_KEY.", 500);
  }
  if (res.status === 429) return new UserFacingError("Voice service is busy. Please try again shortly.", 429);
  return new UserFacingError("The voice service could not process this. Please try again.", 502);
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
