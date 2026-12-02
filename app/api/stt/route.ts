import { UserFacingError } from "@/lib/errors";
import { getLanguage } from "@/lib/languages";
import { errorResponse } from "@/lib/server";
import { guard } from "@/lib/security";
import { sttProvider, transcribe } from "@/lib/voice";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BYTES = 4 * 1024 * 1024;

export async function POST(req: Request) {
  try {
    await guard(req, "stt");
    if (!sttProvider()) {
      return Response.json({ error: "Server speech recognition not available.", fallback: true }, { status: 501 });
    }
    let form: FormData;
    try {
      form = await req.formData();
    } catch {
      throw new UserFacingError("Invalid audio upload.");
    }
    const audio = form.get("audio");
    if (!(audio instanceof Blob) || audio.size === 0) throw new UserFacingError("No audio was recorded.");
    if (audio.size > MAX_BYTES) throw new UserFacingError("Recording is too long. Please keep questions under 30 seconds.");
    const lang = getLanguage(String(form.get("language") ?? ""));
    const transcript = await transcribe(audio, lang);
    if (!transcript) throw new UserFacingError("Could not hear any words. Please try again, closer to the microphone.");
    return Response.json({ transcript }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
