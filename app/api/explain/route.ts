import { assertAiConfigured, generateStructured, type AiPart } from "@/lib/ai";
import { toUserFacing, UserFacingError } from "@/lib/claude";
import { getLanguage } from "@/lib/languages";
import { explainSystemPrompt } from "@/lib/prompts";
import { ExplanationSchema } from "@/lib/schemas";
import { checkAccess, errorResponse, readJson } from "@/lib/server";

export const runtime = "nodejs";
export const maxDuration = 300;

const FILE_TYPES = ["image/jpeg", "image/png", "image/webp", "application/pdf"];
const MAX_FILES = 10;
const MAX_TEXT = 60_000;

type Body = {
  language?: string;
  text?: string;
  files?: { mediaType?: string; data?: string }[];
};

export async function POST(req: Request) {
  let parts: AiPart[];
  let languageName: string;
  try {
    checkAccess(req);
    assertAiConfigured(); // fail fast if no AI key is set
    const body = await readJson<Body>(req);
    const lang = getLanguage(body.language);
    if (!lang) throw new UserFacingError("Please choose a language.");
    languageName = lang.aiName;

    const files = Array.isArray(body.files) ? body.files : [];
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (files.length === 0 && !text) throw new UserFacingError("Add a photo, a PDF, or paste the text first.", 400, "addPhotoFirst");
    if (files.length > MAX_FILES) throw new UserFacingError(`Please upload at most ${MAX_FILES} pages at a time.`);
    if (text.length > MAX_TEXT) throw new UserFacingError("The pasted text is too long. Paste one document at a time.");

    parts = files.map((f, i): AiPart => {
      if (typeof f.data !== "string" || !f.data || /[^A-Za-z0-9+/=]/.test(f.data)) {
        throw new UserFacingError(`Page ${i + 1} could not be read. Please add it again.`);
      }
      if (!f.mediaType || !FILE_TYPES.includes(f.mediaType)) {
        throw new UserFacingError(`Page ${i + 1} is not a supported file. Use JPG, PNG or PDF.`);
      }
      return { kind: "file", mediaType: f.mediaType, data: f.data };
    });
    if (text) parts.push({ kind: "text", text: `<pasted_document>\n${text}\n</pasted_document>` });
    parts.push({ kind: "text", text: `Explain this document in ${languageName}.` });
  } catch (err) {
    return errorResponse(err);
  }

  // Stream newline-delimited JSON so the page can show progress and the
  // connection stays alive while the model works.
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (obj: unknown) => controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
      send({ type: "progress", stage: "reading", chars: 0 });
      // Heartbeat while the model is reading the document (before any text arrives).
      const heartbeat = setInterval(() => send({ type: "ping" }), 10_000);
      let last = 0;
      try {
        const result = await generateStructured({
          schema: ExplanationSchema,
          system: explainSystemPrompt(languageName),
          input: { parts },
          effort: "medium",
          maxTokens: 32000,
          signal: req.signal,
          onProgress: (chars) => {
            if (chars < last) last = 0; // the model restarted after a dropped reply
            if (chars - last >= 400 || chars === 0) {
              last = chars;
              send({ type: "progress", stage: "writing", chars });
            }
          },
        });
        send({ type: "result", data: result });
      } catch (err) {
        const e = toUserFacing(err);
        send({ type: "error", error: e.message, code: e.code ?? "errAiGeneric" });
      } finally {
        clearInterval(heartbeat);
        controller.close();
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Accel-Buffering": "no",
    },
  });
}
