import { generateStructured, type AiInput } from "@/lib/ai";
import { UserFacingError } from "@/lib/errors";
import { getLanguage } from "@/lib/languages";
import { askSystemPrompt } from "@/lib/prompts";
import { AnswerSchema } from "@/lib/schemas";
import { localizeAnswer, usesSarvamTranslation } from "@/lib/translate";
import { errorResponse, readJson } from "@/lib/server";
import { toUserFacing } from "@/lib/claude";
import { partialStringField } from "@/lib/partial-json";
import { guard } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 300;

type Body = {
  language?: string;
  question?: string;
  context?: string;
  history?: { role?: string; text?: string }[];
};

export async function POST(req: Request) {
  try {
    await guard(req, "ask");
    const body = await readJson<Body>(req);
    const lang = getLanguage(body.language);
    if (!lang) throw new UserFacingError("Please choose a language.");
    const question = typeof body.question === "string" ? body.question.trim() : "";
    if (!question) throw new UserFacingError("Please type or speak a question.");
    if (question.length > 2000) throw new UserFacingError("Please ask a shorter question.");
    const context = typeof body.context === "string" ? body.context.slice(0, 80_000) : "";

    // Keep the last few turns so follow-up questions make sense.
    const history: NonNullable<AiInput["history"]> = [];
    for (const turn of (Array.isArray(body.history) ? body.history : []).slice(-8)) {
      if (typeof turn.text !== "string" || !turn.text) continue;
      if (turn.role === "user") history.push({ role: "user", text: turn.text.slice(0, 2000) });
      else if (turn.role === "assistant") history.push({ role: "assistant", text: turn.text.slice(0, 4000) });
    }
    // Turns must alternate, starting with the user and ending with the assistant.
    while (history.length && history[0].role !== "user") history.shift();
    if (history.length && history[history.length - 1].role === "user") history.pop();

    const sarvam = usesSarvamTranslation(lang);

    // Stream newline-delimited JSON: the answer appears word by word while it is written
    // ({type:"partial"}), then the full answer ({type:"result"}) or an error ({type:"error"}).
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        const send = (obj: unknown) => {
          try {
            controller.enqueue(encoder.encode(JSON.stringify(obj) + "\n"));
          } catch {
            /* client went away */
          }
        };
        const heartbeat = setInterval(() => send({ type: "ping" }), 10_000);
        let lastSent = "";
        const generate = (forTranslation: boolean, live: boolean) =>
          generateStructured({
            schema: AnswerSchema,
            system: askSystemPrompt(forTranslation ? "very plain English" : lang.aiName, context, { forTranslation }),
            input: { history, parts: [{ kind: "text", text: question }] },
            effort: "low",
            maxTokens: 8000,
            speed: "fast",
            signal: req.signal,
            onProgress: live
              ? (_chars, raw) => {
                  if (raw === undefined) return;
                  const partial = partialStringField(raw, "answer");
                  // Restarted after a dropped reply: clear what was shown.
                  if (partial.length < lastSent.length || partial.length - lastSent.length >= 12) {
                    lastSent = partial;
                    send({ type: "partial", text: partial });
                  }
                }
              : undefined,
          });
        try {
          let answer;
          if (sarvam) {
            // Google answers in plain English; Sarvam translates it into the person's language.
            const english = await generate(true, false);
            try {
              answer = await localizeAnswer(english, lang);
            } catch (err) {
              console.warn("Sarvam translation failed; falling back to Google:", (err as Error).message);
              answer = await generate(false, true);
            }
          } else {
            answer = await generate(false, true);
          }
          send({ type: "result", data: answer });
        } catch (err) {
          const e = toUserFacing(err);
          send({ type: "error", error: e.message, code: e.code ?? "errAiGeneric" });
        } finally {
          clearInterval(heartbeat);
          try {
            controller.close();
          } catch {
            /* already closed */
          }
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
  } catch (err) {
    return errorResponse(err);
  }
}
