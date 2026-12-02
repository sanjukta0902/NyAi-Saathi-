import * as z from "zod/v4";
import { UserFacingError } from "./errors";
import type { AiInput } from "./ai";

const BASE = "https://generativelanguage.googleapis.com/v1beta";

export const GEMINI_MODEL = process.env.GEMINI_MODEL?.trim() || "gemini-4-hydrogen";
export const GEMINI_TTS_MODEL = process.env.GEMINI_TTS_MODEL?.trim() || "gemini-3.8-flash-lite-tts";
/**
 * Tried in order when the main model is overloaded or out of free quota. Each free model has
 * its own quota, so a longer chain means far fewer "try again later" messages. Comma-separated.
 */
const GEMINI_FALLBACK_MODELS = (
  process.env.GEMINI_FALLBACK_MODELS ??
  "gemini-3.8-flash,gemini-3.6-flash,gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-2.5-flash-lite"
)
  .split(",")
  .map((m) => m.trim())
  .filter((m) => m && m !== GEMINI_MODEL);
const MODELS = [GEMINI_MODEL, ...GEMINI_FALLBACK_MODELS];
/**
 * For short chat answers speed matters more than depth: the light models reply in a second or
 * two, the big ones can take much longer. Falls back to the full chain. Comma-separated.
 */
const FAST_MODELS = [
  ...new Set([
    ...(process.env.GEMINI_FAST_MODELS ?? "gemini-3.5-flash-lite,gemini-3.1-flash-lite,gemini-2.5-flash-lite")
      .split(",")
      .map((m) => m.trim())
      .filter(Boolean),
    ...MODELS,
  ]),
];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Models that just said "out of quota" (429) or "not available" (404) are skipped for a while,
 * so users don't wait on them. Per server instance; resets when the instance restarts.
 */
const cooldownUntil = new Map<string, number>();
function coolDown(model: string, status: number) {
  cooldownUntil.set(model, Date.now() + (status === 404 ? 60 * 60_000 : 60_000));
}
/** Models in preferred order, with ones on cooldown moved to the end (still tried as a last resort). */
function orderByAvailability(models: string[]): string[] {
  const now = Date.now();
  const ready = models.filter((m) => (cooldownUntil.get(m) ?? 0) <= now);
  const cooling = models
    .filter((m) => (cooldownUntil.get(m) ?? 0) > now)
    .sort((a, b) => (cooldownUntil.get(a) ?? 0) - (cooldownUntil.get(b) ?? 0));
  return [...ready, ...cooling];
}

/** A model that hasn't started answering within this time is given up on (it is usually stuck). */
const CONNECT_TIMEOUT_MS = 30_000;
/** Mid-answer, a model silent for this long is treated as stalled. */
export const STALL_TIMEOUT_MS = 25_000;

type Posted = {
  res: Response;
  model: string;
  /** Aborts this one request (used when its streamed answer stalls). */
  abort: () => void;
};

/**
 * POSTs to a model endpoint, retrying briefly when Google reports the model is overloaded
 * (500/503), moving to the next model on overload, quota (429) or no response in time.
 */
async function postWithFallback(
  url: (model: string) => string,
  body: unknown,
  key: string,
  signal?: AbortSignal,
  models: string[] = MODELS,
): Promise<Posted> {
  let last: Posted | null = null;
  for (const model of orderByAvailability(models)) {
    for (let attempt = 0; attempt < 2; attempt++) {
      if (signal?.aborted) throw new UserFacingError("Request cancelled.", 499);
      // One controller per attempt: cancelled by the caller's signal, by the connect timeout,
      // or later by the caller if the streamed answer stalls.
      const ctrl = new AbortController();
      const onOuterAbort = () => ctrl.abort();
      signal?.addEventListener("abort", onOuterAbort, { once: true });
      let timedOut = false;
      const timer = setTimeout(() => {
        timedOut = true;
        ctrl.abort();
      }, CONNECT_TIMEOUT_MS);
      let res: Response;
      try {
        res = await fetch(url(model), {
          method: "POST",
          headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal: ctrl.signal,
        });
      } catch (err) {
        clearTimeout(timer);
        if (signal?.aborted) throw new UserFacingError("Request cancelled.", 499);
        if (timedOut) {
          console.warn(`Gemini ${model} did not respond in ${CONNECT_TIMEOUT_MS / 1000}s; trying next model`);
          coolDown(model, 503);
          break; // next model
        }
        if (attempt === 0) continue;
        throw new UserFacingError("Could not reach the AI service. Please try again.", 502, "errAiBusy");
      }
      clearTimeout(timer);
      const posted: Posted = { res, model, abort: () => ctrl.abort() };
      if (res.ok) return posted;
      last = posted;
      if (res.status === 500 || res.status === 503) {
        console.warn(`Gemini ${model} busy (${res.status}), attempt ${attempt + 1}`);
        if (attempt === 0) {
          await res.body?.cancel();
          await sleep(1500);
          continue;
        }
        coolDown(model, 503);
        break; // next model
      }
      if (res.status === 429 || res.status === 404) {
        console.warn(`Gemini ${model} unavailable (${res.status}); trying next model`);
        coolDown(model, res.status);
        await res.body?.cancel();
        break; // next model (separate quota, or model not offered)
      }
      return posted; // other errors won't be fixed by another model
    }
  }
  if (!last) throw new UserFacingError("The free AI service is very busy right now. Please try again in a minute.", 503, "errAiBusy");
  return last;
}

/** Parses model JSON, tolerating code fences or stray text around the object. */
function parseJsonLoose(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start >= 0 && end > start) return JSON.parse(text.slice(start, end + 1));
    throw new Error("no JSON object");
  }
}

export function geminiKey(): string | null {
  return process.env.GEMINI_API_KEY?.trim() || null;
}

function requireKey(): string {
  const key = geminiKey();
  if (!key) throw new UserFacingError("The server has no GEMINI_API_KEY set.", 500);
  return key;
}

/** Converts a Zod schema to the JSON Schema subset Gemini accepts. */
function toGeminiSchema(schema: z.ZodType): Record<string, unknown> {
  const json = z.toJSONSchema(schema) as Record<string, unknown>;
  delete json.$schema;
  return json;
}

async function geminiError(res: Response): Promise<UserFacingError> {
  let detail = "";
  try {
    const j = (await res.json()) as { error?: { message?: string; status?: string } };
    detail = `${j.error?.status ?? ""} ${j.error?.message ?? ""}`.trim();
  } catch {
    /* ignore */
  }
  console.error("Gemini error", res.status, res.url.replace(/\?.*/, ""), detail);
  if (res.status === 400 && /API key/i.test(detail)) {
    return new UserFacingError("The server's Gemini API key is invalid. Check GEMINI_API_KEY.", 500, "errAiGeneric");
  }
  if (res.status === 401 || res.status === 403) {
    return new UserFacingError("The server's Gemini API key is invalid or not allowed. Check GEMINI_API_KEY.", 500, "errAiGeneric");
  }
  if (res.status === 429 || res.status === 503 || res.status === 500) {
    return new UserFacingError("The free AI service is very busy right now. Please try again in a minute.", 503, "errAiBusy");
  }
  if (res.status === 404) {
    return new UserFacingError(`The AI model is not available. Set GEMINI_MODEL to a current model.`, 500, "errAiGeneric");
  }
  if (res.status === 400) {
    return new UserFacingError(
      "The document could not be processed. Make sure it is a clear photo (JPG/PNG) or a PDF under 3 MB.",
      400,
      "errDocUnreadable",
    );
  }
  return new UserFacingError("The AI service is having trouble. Please try again in a moment.", 502, "errAiGeneric");
}

type GeminiPart = { text?: string; thought?: boolean; inlineData?: { mimeType?: string; data?: string } };
type GeminiChunk = {
  candidates?: { content?: { parts?: GeminiPart[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
};

/** Structured JSON generation, streamed so the page can show progress. */
export async function geminiGenerateStructured<S extends z.ZodType>(opts: {
  schema: S;
  system: string;
  input: AiInput;
  onProgress?: (chars: number, textSoFar: string) => void;
  signal?: AbortSignal;
  maxTokens?: number;
  speed?: "fast";
}): Promise<z.infer<S>> {
  const key = requireKey();
  const models = opts.speed === "fast" ? FAST_MODELS : MODELS;

  const contents = [
    ...(opts.input.history ?? []).map((h) => ({
      role: h.role === "assistant" ? "model" : "user",
      parts: [{ text: h.text }],
    })),
    {
      role: "user",
      parts: opts.input.parts.map((p) =>
        p.kind === "text" ? { text: p.text } : { inlineData: { mimeType: p.mediaType, data: p.data } },
      ),
    },
  ];

  const body = {
    systemInstruction: { parts: [{ text: opts.system }] },
    contents,
    generationConfig: {
      responseMimeType: "application/json",
      responseJsonSchema: toGeminiSchema(opts.schema),
      maxOutputTokens: opts.maxTokens ?? 32000,
    },
  };

  // When Google is overloaded, a streamed reply sometimes stops halfway with no finish
  // reason. That is transient, so start the whole request again (at most twice more).
  for (let attempt = 1; ; attempt++) {
    const out = await streamOnce(body, key, opts.onProgress, opts.signal, models);
    const cutOff = out.finishReason === "" && !out.blockReason;
    if (cutOff && attempt < 3) {
      console.warn(`Gemini reply cut off after ${out.text.length} chars (attempt ${attempt}); retrying`);
      opts.onProgress?.(0, "");
      continue;
    }
    try {
      return finishStructured(opts.schema, out);
    } catch (err) {
      // A malformed answer is usually a one-off: ask again (the next try may use another model).
      if (err instanceof UserFacingError && err.code === RETRYABLE && attempt < 3) {
        console.warn(`Gemini answer malformed (attempt ${attempt}); retrying`);
        opts.onProgress?.(0, "");
        continue;
      }
      if (err instanceof UserFacingError && err.code === RETRYABLE) err.code = "errAiGeneric";
      throw err;
    }
  }
}

/** Internal marker for answers worth asking again. */
const RETRYABLE = "retryable";

type StreamResult = { text: string; finishReason: string; blockReason: string };

async function streamOnce(
  body: unknown,
  key: string,
  onProgress: ((chars: number, textSoFar: string) => void) | undefined,
  signal: AbortSignal | undefined,
  models: string[] = MODELS,
): Promise<StreamResult> {
  const { res, model, abort } = await postWithFallback(
    (m) => `${BASE}/models/${encodeURIComponent(m)}:streamGenerateContent?alt=sse`,
    body,
    key,
    signal,
    models,
  );
  if (!res.ok || !res.body) throw await geminiError(res);

  // Parse server-sent events: lines of "data: {json}".
  const reader = res.body.getReader();
  // If the model goes silent mid-answer, abort it so the caller can retry on another model
  // instead of hanging until the server's time limit.
  let stalled = false;
  let stallTimer: ReturnType<typeof setTimeout> | undefined;
  const armStall = () => {
    clearTimeout(stallTimer);
    stallTimer = setTimeout(() => {
      stalled = true;
      abort();
    }, STALL_TIMEOUT_MS);
  };
  armStall();
  const decoder = new TextDecoder();
  let buf = "";
  let text = "";
  let finishReason = "";
  let blockReason = "";
  const handle = (line: string) => {
    if (!line.startsWith("data:")) return;
    const payload = line.slice(5).trim();
    if (!payload) return;
    let chunk: GeminiChunk;
    try {
      chunk = JSON.parse(payload) as GeminiChunk;
    } catch {
      return;
    }
    if (chunk.promptFeedback?.blockReason) blockReason = chunk.promptFeedback.blockReason;
    const cand = chunk.candidates?.[0];
    if (cand?.finishReason) finishReason = cand.finishReason;
    for (const part of cand?.content?.parts ?? []) {
      if (part.text && !part.thought) {
        text += part.text;
        onProgress?.(text.length, text);
      }
    }
  };
  try {
    for (;;) {
      const { value, done } = await reader.read();
      armStall();
      buf += decoder.decode(value ?? new Uint8Array(), { stream: !done });
      let nl: number;
      while ((nl = buf.indexOf("\n")) >= 0) {
        handle(buf.slice(0, nl).trim());
        buf = buf.slice(nl + 1);
      }
      if (done) break;
    }
  } catch (err) {
    clearTimeout(stallTimer);
    if (stalled) {
      console.warn(`Gemini ${model} stalled for ${STALL_TIMEOUT_MS / 1000}s; retrying on another model`);
      coolDown(model, 503);
      return { text, finishReason: "", blockReason }; // treated as cut off: the caller retries
    }
    if (signal?.aborted) throw new UserFacingError("Request cancelled.", 499);
    // Connection dropped mid-reply: report it as cut off so the caller retries.
    console.warn("Gemini stream dropped:", (err as Error).message);
    return { text, finishReason: "", blockReason };
  }
  clearTimeout(stallTimer);
  handle(buf.trim());
  return { text, finishReason, blockReason };
}

function finishStructured<S extends z.ZodType>(schema: S, out: StreamResult): z.infer<S> {
  const { text, finishReason, blockReason } = out;
  if (blockReason || ["SAFETY", "PROHIBITED_CONTENT", "BLOCKLIST", "SPII"].includes(finishReason)) {
    throw new UserFacingError("The AI declined to process this content. Please try a different photo or text.", 422, "errAiDeclined");
  }
  if (finishReason === "MAX_TOKENS") {
    throw new UserFacingError("The document is too long to explain in one go. Try fewer pages at a time.", 413, "errDocTooLong");
  }

  let json: unknown;
  try {
    json = parseJsonLoose(text);
  } catch {
    console.error(
      `Gemini returned non-JSON (finish=${finishReason}, len=${text.length}): START>>${text.slice(0, 300)}<< END>>${text.slice(-300)}<<`,
    );
    throw new UserFacingError(
      finishReason === ""
        ? "The free AI service is overloaded and stopped mid-answer. Please try again in a minute."
        : "The AI returned an unexpected response. Please try again.",
      502,
      finishReason === "" ? "errAiBusy" : RETRYABLE,
    );
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    console.error("Gemini schema mismatch", parsed.error.issues.slice(0, 5));
    throw new UserFacingError("The AI returned an incomplete response. Please try again.", 502, RETRYABLE);
  }
  return parsed.data;
}

/** Plain text generation (used for transcription). */
export async function geminiTranscribe(audioBase64: string, mimeType: string, languageName: string | null): Promise<string> {
  const key = requireKey();
  const { res } = await postWithFallback(
    (model) => `${BASE}/models/${encodeURIComponent(model)}:generateContent`,
    {
      systemInstruction: {
        parts: [
          {
            text:
              "You are a speech transcriber. Output only the exact words spoken, in the speaker's own language and its usual script. " +
              "Do not translate, answer, summarise or add anything. If nothing intelligible is spoken, output nothing.",
          },
        ],
      },
      contents: [
        {
          role: "user",
          parts: [
            { inlineData: { mimeType, data: audioBase64 } },
            { text: languageName ? `The speaker is probably speaking ${languageName}. Transcribe it.` : "Transcribe it." },
          ],
        },
      ],
    },
    key,
    undefined,
    // Transcription is simple: try the fastest model first.
    [...new Set([...GEMINI_FALLBACK_MODELS, GEMINI_MODEL])],
  );
  if (!res.ok) throw await geminiError(res);
  const j = (await res.json()) as GeminiChunk;
  return (j.candidates?.[0]?.content?.parts ?? [])
    .filter((p) => p.text && !p.thought)
    .map((p) => p.text)
    .join("")
    .trim();
}

type FoundAudio = { data: string; mime: string; rate: number };

/** Finds the first base64 audio payload anywhere in an Interactions API response. */
function findAudio(node: unknown, depth = 0): FoundAudio | null {
  if (!node || typeof node !== "object" || depth > 8) return null;
  const o = node as Record<string, unknown>;
  if (typeof o.data === "string" && o.data.length > 100) {
    return {
      data: o.data,
      mime: typeof o.mime_type === "string" ? o.mime_type : "audio/wav",
      rate: typeof o.sample_rate === "number" ? o.sample_rate : 24000,
    };
  }
  for (const v of Object.values(o)) {
    const found = Array.isArray(v) ? v.map((x) => findAudio(x, depth + 1)).find(Boolean) : findAudio(v, depth + 1);
    if (found) return found;
  }
  return null;
}

/** Wraps raw 16-bit mono PCM (base64) in a WAV header so every browser can play it. */
function pcmToWavBase64(pcmB64: string, rate: number): string {
  const pcm = Buffer.from(pcmB64, "base64");
  const header = Buffer.alloc(44);
  header.write("RIFF", 0);
  header.writeUInt32LE(36 + pcm.length, 4);
  header.write("WAVE", 8);
  header.write("fmt ", 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([header, pcm]).toString("base64");
}

// Free voice models, each with its own quota. The preview model only returns raw PCM and
// ignores speaking-style hints, so it gets a simpler request.
const FULL_TTS_MODEL = "gemini-3.8-flash-tts";
const PREVIEW_TTS_MODEL = "gemini-3.1-flash-tts-preview";
const TTS_MODELS = [...new Set([GEMINI_TTS_MODEL, FULL_TTS_MODEL, PREVIEW_TTS_MODEL])];

function ttsBody(model: string, text: string) {
  const preview = model === PREVIEW_TTS_MODEL;
  return {
    model,
    store: false,
    input: [
      {
        type: "user_input",
        content: [
          preview
            ? { type: "text", text }
            : {
                type: "text",
                text,
                annotations: [{ type: "speech_metadata", style: "calm, warm and slow, like explaining to an elder" }],
              },
        ],
      },
    ],
    ...(preview ? {} : { response_format: { type: "audio", mime_type: "audio/wav", sample_rate: 24000 } }),
    generation_config: { speech_config: [{ voice: "Kore" }] },
  };
}

/** Text to speech. Returns base64 WAV (24 kHz mono). */
export async function geminiSpeak(text: string, opts: { preferFull?: boolean } = {}): Promise<string> {
  const key = requireKey();
  const preferred = opts.preferFull ? [...new Set([FULL_TTS_MODEL, ...TTS_MODELS])] : TTS_MODELS;
  let res: Response | null = null;
  let allOutOfQuota = true; // every voice said "limit reached" (free tier: a few per day)
  for (const model of orderByAvailability(preferred)) {
    res = await fetch(`${BASE}/interactions`, {
      method: "POST",
      headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify(ttsBody(model, text)),
    });
    if (res.ok) break;
    if (res.status !== 429) allOutOfQuota = false;
    if (res.status === 429 || res.status === 404) coolDown(model, res.status);
    // Try the next voice on quota, overload, or a request this model doesn't accept.
    if (![400, 404, 429, 500, 503].includes(res.status)) break;
    console.warn(`Gemini voice ${model} unavailable (${res.status}); trying next`);
    await res.body?.cancel();
  }
  if (!res || !res.ok) {
    const err = await geminiError(res!);
    // "Used up for today" is different from "busy for a moment": retrying won't help.
    err.code = allOutOfQuota ? "voiceLimit" : "voiceBusy";
    if (allOutOfQuota) err.status = 429;
    throw err;
  }
  const audio = findAudio(await res.json());
  if (!audio) throw new UserFacingError("The voice service returned no audio.", 502, "voiceBusy");
  return /l16|pcm/i.test(audio.mime) ? pcmToWavBase64(audio.data, audio.rate) : audio.data;
}
