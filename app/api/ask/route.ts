import { generateStructured, type AiInput } from "@/lib/ai";
import { UserFacingError } from "@/lib/errors";
import { getLanguage } from "@/lib/languages";
import { askSystemPrompt } from "@/lib/prompts";
import { AnswerSchema } from "@/lib/schemas";
import { localizeAnswer, usesSarvamTranslation } from "@/lib/translate";
import { errorResponse, readJson } from "@/lib/server";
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

    const generate = (forTranslation: boolean) =>
      generateStructured({
        schema: AnswerSchema,
        system: askSystemPrompt(forTranslation ? "very plain English" : lang.aiName, context, { forTranslation }),
        input: { history, parts: [{ kind: "text", text: question }] },
        effort: "low",
        maxTokens: 8000,
        signal: req.signal,
      });

    let answer;
    if (usesSarvamTranslation(lang)) {
      // Google answers in plain English; Sarvam translates it into the person's language.
      const english = await generate(true);
      try {
        answer = await localizeAnswer(english, lang);
      } catch (err) {
        console.warn("Sarvam translation failed; falling back to Google:", (err as Error).message);
        answer = await generate(false);
      }
    } else {
      answer = await generate(false);
    }
    return Response.json(answer, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
