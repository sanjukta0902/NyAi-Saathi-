import * as z from "zod/v4";
import { generateStructured } from "@/lib/ai";
import { UserFacingError } from "@/lib/errors";
import { getLanguage } from "@/lib/languages";
import { errorResponse, readJson } from "@/lib/server";
import { guard } from "@/lib/security";

export const runtime = "nodejs";
export const maxDuration = 60;

const PolishSchema = z.strictObject({
  text: z.string().describe("The cleaned-up question, fully in the target language."),
});

/**
 * Cleans up a spoken or typed question before it is sent: English words people mix in
 * ("court", "lawyer", "bail") become the everyday word in the chosen language, and speech-
 * recognition mistakes and grammar are fixed. The meaning is kept exactly.
 */
export async function POST(req: Request) {
  try {
    await guard(req, "polish");
    const body = await readJson<{ language?: string; text?: string }>(req);
    const lang = getLanguage(body.language);
    if (!lang) throw new UserFacingError("Please choose a language.");
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (!text) throw new UserFacingError("Nothing to correct.");
    if (text.length > 2000) throw new UserFacingError("Please ask a shorter question.");

    const out = await generateStructured({
      schema: PolishSchema,
      system: [
        `You tidy up a question that a person in India spoke into a phone (speech recognition) or typed, before it is sent to a legal help service. Their language is ${lang.aiName}.`,
        `Rewrite it as a clear, natural question in ${lang.aiName}, written only in that script.`,
        `- English words mixed in, in Latin letters or written in the local script (court, lawyer, bail, judge, police, jail, FIR, hearing, surety, case, petition...), become the everyday ${lang.name} word that ordinary, less-educated people say and understand. If people only ever use the English word, write it in ${lang.name} script.`,
        `- Fix obvious speech-recognition mistakes, grammar and punctuation.`,
        `- Keep the meaning exactly. Do not answer the question, add details, or make it longer. Keep names of people and places, and all numbers (as digits 0-9).`,
        `- If it is already correct ${lang.name}, return it unchanged.`,
      ].join("\n"),
      input: { parts: [{ kind: "text", text }] },
      effort: "low",
      maxTokens: 1500,
      speed: "fast",
      signal: req.signal,
    });
    return Response.json({ text: out.text.trim() || text }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}
