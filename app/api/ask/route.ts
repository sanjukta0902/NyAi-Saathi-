import { generateStructured, type AiInput } from "@/lib/ai";
import { UserFacingError } from "@/lib/errors";
import { getLanguage } from "@/lib/languages";
import { askSystemPrompt } from "@/lib/prompts";
import { AnswerSchema } from "@/lib/schemas";
import { checkAccess, errorResponse, readJson } from "@/lib/server";

export const runtime = "nodejs";
export const maxDuration = 120;

type Body = {
  language?: string;
  question?: string;
  context?: string;
  history?: { role?: string; text?: string }[];
};

export async function POST(req: Request) {
  try {
    checkAccess(req);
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

    const answer = await generateStructured({
      schema: AnswerSchema,
      system: askSystemPrompt(lang.aiName, context),
      input: { history, parts: [{ kind: "text", text: question }] },
      effort: "low",
      maxTokens: 8000,
      signal: req.signal,
    });
    return Response.json(answer, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
