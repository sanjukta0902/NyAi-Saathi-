import type * as z from "zod/v4";
import { claudeGenerateStructured } from "./claude";
import { UserFacingError } from "./errors";
import { geminiGenerateStructured, geminiKey } from "./gemini";

/** Provider-neutral request content. */
export type AiPart = { kind: "text"; text: string } | { kind: "file"; mediaType: string; data: string };
export type AiInput = {
  parts: AiPart[];
  history?: { role: "user" | "assistant"; text: string }[];
};

export type Provider = "gemini" | "anthropic";

/**
 * AI_PROVIDER picks explicitly. Otherwise Gemini is used when GEMINI_API_KEY is set
 * (free tier), then Claude when ANTHROPIC_API_KEY is set.
 */
export function activeProvider(): Provider | null {
  const forced = process.env.AI_PROVIDER?.trim().toLowerCase();
  if (forced === "gemini" || forced === "anthropic") return forced;
  if (geminiKey()) return "gemini";
  if (process.env.ANTHROPIC_API_KEY?.trim()) return "anthropic";
  return null;
}

export function assertAiConfigured(): Provider {
  const p = activeProvider();
  if (!p) {
    throw new UserFacingError(
      "The server has no AI key. Set GEMINI_API_KEY (free) or ANTHROPIC_API_KEY in .env.local or in Vercel → Settings → Environment Variables.",
      500,
    );
  }
  return p;
}

export async function generateStructured<S extends z.ZodType>(opts: {
  schema: S;
  system: string;
  input: AiInput;
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
  /** Characters so far, and (Gemini only) the raw text so far, for showing partial answers. */
  onProgress?: (chars: number, textSoFar?: string) => void;
  signal?: AbortSignal;
  /** Prefer the quickest models (short chat answers). */
  speed?: "fast";
}): Promise<z.infer<S>> {
  const provider = assertAiConfigured();
  return provider === "gemini" ? geminiGenerateStructured(opts) : claudeGenerateStructured(opts);
}
