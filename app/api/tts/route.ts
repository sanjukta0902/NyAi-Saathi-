import { UserFacingError } from "@/lib/errors";
import { getLanguage } from "@/lib/languages";
import { errorResponse, readJson } from "@/lib/server";
import { guard } from "@/lib/security";
import { TTS_MAX_CHARS } from "@/lib/text";
import { speak, ttsProvider } from "@/lib/voice";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Returns audio for ONE short piece of text. The browser splits long text into
 * pieces and plays them in order, which keeps every response well under
 * Vercel's 4.5 MB limit and starts playback sooner.
 */
export async function POST(req: Request) {
  try {
    await guard(req, "tts");
    const body = await readJson<{ text?: string; language?: string }>(req);
    const lang = getLanguage(body.language);
    if (!lang) throw new UserFacingError("Unknown language.");
    if (!ttsProvider(lang)) {
      return Response.json({ error: "Server voice not available.", fallback: true }, { status: 501 });
    }
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (!text) throw new UserFacingError("Nothing to read aloud.");
    if (text.length > TTS_MAX_CHARS) throw new UserFacingError("Text piece too long.", 413);

    const audio = await speak(text, lang);
    return Response.json({ audio, mime: "audio/wav" }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
