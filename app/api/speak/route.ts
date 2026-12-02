import { loadDict, textForKey } from "@/lib/i18n";
import { getLanguage } from "@/lib/languages";
import { errorResponse } from "@/lib/server";
import { UserFacingError } from "@/lib/errors";
import { speak, ttsProvider } from "@/lib/voice";
import { guard } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Reads one FIXED piece of the app's own text aloud (greeting, page intros, rights cards).
 * Only keys from the app's dictionary are accepted, never free text, so responses can be
 * cached by Vercel's CDN: each piece is generated once per language, then served for free.
 */
export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const lang = getLanguage(url.searchParams.get("lang"));
    const key = url.searchParams.get("key") ?? "";
    if (!lang) throw new UserFacingError("Unknown language.", 400);
    if (!ttsProvider(lang)) {
      return Response.json({ error: "Server voice not available.", fallback: true }, { status: 501 });
    }
    const dict = await loadDict(lang.id);
    const text = textForKey(dict, key);
    if (!text) throw new UserFacingError("Unknown text.", 404);
    // Only the current text version is served. Without this, changing `v` would skip the CDN
    // cache on every request and force a fresh (paid) voice generation each time.
    if (url.searchParams.get("v") !== dict.version) throw new UserFacingError("Unknown version.", 400);
    // Unknown keys and versions are refused above before any cost; real cache misses are guarded.
    await guard(req, "speak");

    const audio = Buffer.from(await speak(text, lang), "base64");
    return new Response(audio, {
      headers: {
        "Content-Type": "audio/wav",
        "Content-Length": String(audio.length),
        // The URL carries the text version (&v=), so a changed text gets a new URL.
        "Cache-Control": "public, max-age=604800, s-maxage=31536000, immutable",
      },
    });
  } catch (err) {
    return errorResponse(err);
  }
}
