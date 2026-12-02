import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type * as z from "zod/v4";
import { UserFacingError } from "./errors";
import type { AiInput } from "./ai";

export const MODEL = process.env.ANTHROPIC_MODEL?.trim() || "claude-opus-5-5";
const SUPPORTS_FALLBACK = /^claude-(opus-5|sonnet-5-5|fable-5)/.test(MODEL);

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif"] as const;
type ImageType = (typeof IMAGE_TYPES)[number];

let client: Anthropic | null = null;
function getClient(): Anthropic {
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new UserFacingError("The server has no ANTHROPIC_API_KEY set.", 500);
  }
  client ??= new Anthropic();
  return client;
}

function toContent(input: AiInput): Anthropic.Beta.BetaContentBlockParam[] {
  return input.parts.map((p): Anthropic.Beta.BetaContentBlockParam => {
    if (p.kind === "text") return { type: "text", text: p.text };
    if (p.mediaType === "application/pdf") {
      return { type: "document", source: { type: "base64", media_type: "application/pdf", data: p.data } };
    }
    if (IMAGE_TYPES.includes(p.mediaType as ImageType)) {
      return { type: "image", source: { type: "base64", media_type: p.mediaType as ImageType, data: p.data } };
    }
    throw new UserFacingError("Unsupported file type.");
  });
}

/**
 * Calls Claude with a JSON schema output, streaming under the hood so long outputs
 * never hit HTTP timeouts. `onProgress` gets the number of characters generated so far.
 */
export async function claudeGenerateStructured<S extends z.ZodType>(opts: {
  schema: S;
  system: string;
  input: AiInput;
  effort?: "low" | "medium" | "high";
  maxTokens?: number;
  onProgress?: (chars: number) => void;
  signal?: AbortSignal;
}): Promise<z.infer<S>> {
  const anthropic = getClient();
  const history: Anthropic.Beta.BetaMessageParam[] = (opts.input.history ?? []).map((h) => ({
    role: h.role,
    content: h.text,
  }));
  const stream = anthropic.beta.messages.stream(
    {
      model: MODEL,
      max_tokens: opts.maxTokens ?? 32000,
      // If a safety classifier declines, the API retries on a fallback model inside the same call.
      // Haiku models have no server-side fallback, so only send it for Opus / Sonnet / Fable.
      ...(SUPPORTS_FALLBACK ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" as const } : {}),
      system: [{ type: "text", text: opts.system, cache_control: { type: "ephemeral" } }],
      output_config: { effort: opts.effort ?? "medium", format: betaZodOutputFormat(opts.schema) },
      messages: [...history, { role: "user", content: toContent(opts.input) }],
    },
    { signal: opts.signal },
  );

  let chars = 0;
  stream.on("text", (delta) => {
    chars += delta.length;
    opts.onProgress?.(chars);
  });

  let message: Anthropic.Beta.BetaMessage;
  try {
    message = await stream.finalMessage();
  } catch (err) {
    throw toUserFacing(err);
  }

  if (message.stop_reason === "refusal") {
    throw new UserFacingError("The AI declined to process this request. Please try different content.", 422);
  }
  if (message.stop_reason === "max_tokens") {
    throw new UserFacingError("The document is too long to explain in one go. Try fewer pages at a time.", 413);
  }

  const text = message.content
    .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
    .map((b) => b.text)
    .join("");

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new UserFacingError("The AI returned an unexpected response. Please try again.", 502);
  }
  const parsed = opts.schema.safeParse(json);
  if (!parsed.success) {
    throw new UserFacingError("The AI returned an incomplete response. Please try again.", 502);
  }
  return parsed.data;
}

export function toUserFacing(err: unknown): UserFacingError {
  if (err instanceof UserFacingError) return err;
  if (err instanceof Anthropic.AuthenticationError) {
    return new UserFacingError("The server's Anthropic API key is invalid. Check ANTHROPIC_API_KEY.", 500);
  }
  if (err instanceof Anthropic.RateLimitError) {
    return new UserFacingError("Too many requests right now. Please wait a minute and try again.", 429, "errAiBusy");
  }
  if (err instanceof Anthropic.BadRequestError) {
    console.error("Anthropic bad request:", err.message);
    return new UserFacingError(
      "The document could not be processed. Make sure it is a clear photo (JPG/PNG) or a PDF under 3 MB.",
      400,
      "errDocUnreadable",
    );
  }
  if (err instanceof Anthropic.APIError) {
    console.error("Anthropic API error:", err.status, err.message);
    return new UserFacingError("The AI service is having trouble. Please try again in a moment.", 502, "errAiBusy");
  }
  if (err instanceof Error && err.name === "AbortError") {
    return new UserFacingError("Request cancelled.", 499);
  }
  console.error(err);
  return new UserFacingError("Something went wrong on the server. Please try again.", 500);
}

export { UserFacingError };
