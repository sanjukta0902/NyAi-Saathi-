import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { checkBotId } from "botid/server";
import { UserFacingError } from "./errors";

/* ======================================================================
   Protection for the routes that spend AI / voice quota.

   Hiding endpoint URLs does not protect them: the browser has to call them,
   so anyone can read them. Instead every costly request must pass, in order:
     1. the optional ACCESS_CODE,
     2. a same-origin check (only this website's pages may call the API),
     3. a signed session cookie that only loading the website gives you,
     4. Vercel BotID (blocks scripts and automated browsers; production only),
     5. rate limits per session, per network (IP) and per day overall.
   See SECURITY.md.
   ====================================================================== */

export type GuardedRoute = "explain" | "ask" | "tts" | "stt" | "speak" | "polish";

type Limit = { scope: "session" | "ip" | "global"; limit: number; windowSec: number };

const TEN_MIN = 600;
const DAY = 86_400;

/**
 * Generous enough for a paralegal handling many papers from one office or jail kiosk,
 * tight enough that a script cannot drain the quota.
 */
const POLICY: Record<GuardedRoute, Limit[]> = {
  explain: [
    { scope: "session", limit: 8, windowSec: TEN_MIN },
    { scope: "ip", limit: 60, windowSec: DAY },
    { scope: "global", limit: 600, windowSec: DAY },
  ],
  ask: [
    { scope: "session", limit: 30, windowSec: TEN_MIN },
    { scope: "ip", limit: 300, windowSec: DAY },
    { scope: "global", limit: 3000, windowSec: DAY },
  ],
  tts: [
    { scope: "session", limit: 80, windowSec: TEN_MIN },
    { scope: "ip", limit: 600, windowSec: DAY },
    { scope: "global", limit: 5000, windowSec: DAY },
  ],
  stt: [
    { scope: "session", limit: 30, windowSec: TEN_MIN },
    { scope: "ip", limit: 300, windowSec: DAY },
    { scope: "global", limit: 3000, windowSec: DAY },
  ],
  // Short clean-ups of a typed or spoken question (English words -> the person's language).
  polish: [
    { scope: "session", limit: 60, windowSec: TEN_MIN },
    { scope: "ip", limit: 600, windowSec: DAY },
    { scope: "global", limit: 6000, windowSec: DAY },
  ],
  // Fixed texts read aloud; cached by the CDN, so this only counts cache misses.
  speak: [
    { scope: "ip", limit: 120, windowSec: TEN_MIN },
    { scope: "global", limit: 3000, windowSec: DAY },
  ],
};

/* ---------------------------- Session cookie ---------------------------- */

const COOKIE = "ns_s";
const SESSION_TTL = 7 * DAY;

function secret(): string {
  const explicit = process.env.SESSION_SECRET?.trim();
  if (explicit) return explicit;
  // Fallback: derive a stable secret from the server-only API keys, so the app is protected
  // even before SESSION_SECRET is set. Setting SESSION_SECRET is still recommended.
  const material = [process.env.GEMINI_API_KEY, process.env.ANTHROPIC_API_KEY, process.env.SARVAM_API_KEY]
    .filter(Boolean)
    .join("|");
  if (!material) throw new UserFacingError("Server is missing SESSION_SECRET.", 500, "errAiGeneric");
  return createHash("sha256").update(`nyaisaathi-session|${material}`).digest("hex");
}

const b64url = (buf: Buffer) => buf.toString("base64url");
const sign = (data: string) => b64url(createHmac("sha256", secret()).update(data).digest());

function readCookie(req: Request, name: string): string | null {
  const header = req.headers.get("cookie") ?? "";
  for (const part of header.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=");
  }
  return null;
}

/** Returns the session id if the request carries a valid, unexpired, correctly signed cookie. */
export function verifySession(req: Request): string | null {
  const raw = readCookie(req, COOKIE);
  if (!raw) return null;
  const [sid, exp, sig] = raw.split(".");
  if (!sid || !exp || !sig) return null;
  const expected = sign(`${sid}.${exp}`);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  if (Number(exp) * 1000 < Date.now()) return null;
  return sid;
}

/** A Set-Cookie header value for a new (or renewed) session. */
export function sessionCookie(req: Request, existingSid?: string | null): string {
  const sid = existingSid ?? b64url(randomBytes(18));
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL;
  const value = `${sid}.${exp}.${sign(`${sid}.${exp}`)}`;
  const secure = new URL(req.url).protocol === "https:" || req.headers.get("x-forwarded-proto") === "https";
  return `${COOKIE}=${value}; Path=/api; HttpOnly; SameSite=Strict; Max-Age=${SESSION_TTL}${secure ? "; Secure" : ""}`;
}

/* ------------------------------ Same origin ----------------------------- */

/** Only pages of this website may call the API (blocks other sites and most non-browser use). */
function checkSameOrigin(req: Request) {
  const site = req.headers.get("sec-fetch-site");
  if (site) {
    if (site !== "same-origin") throw blocked("cross-site request");
    return;
  }
  // Older browsers without Sec-Fetch-Site: compare Origin (or Referer) with our own host.
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const from = req.headers.get("origin") ?? req.headers.get("referer");
  if (!from || !host) throw blocked("missing origin");
  try {
    if (new URL(from).host !== host) throw blocked("origin mismatch");
  } catch (e) {
    if (e instanceof UserFacingError) throw e;
    throw blocked("bad origin");
  }
}

function blocked(why: string): UserFacingError {
  console.warn(`Blocked request: ${why}`);
  return new UserFacingError("Request blocked.", 403, "errBlocked");
}

/* ------------------------------ Rate limits ----------------------------- */

const memory = new Map<string, { count: number; resetAt: number }>();

function redisConfig(): { url: string; token: string } | null {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  return url && token ? { url: url.replace(/\/$/, ""), token } : null;
}

/** Increments a fixed-window counter and returns the new count. Redis when configured, else memory. */
async function hit(key: string, windowSec: number): Promise<number> {
  const redis = redisConfig();
  if (redis) {
    try {
      const res = await fetch(`${redis.url}/pipeline`, {
        method: "POST",
        headers: { Authorization: `Bearer ${redis.token}`, "Content-Type": "application/json" },
        body: JSON.stringify([
          ["INCR", key],
          ["EXPIRE", key, String(windowSec), "NX"],
        ]),
        cache: "no-store",
      });
      if (res.ok) {
        const out = (await res.json()) as { result?: number }[];
        if (typeof out?.[0]?.result === "number") return out[0].result;
      }
      console.warn("Rate-limit store unavailable; using memory", res.status);
    } catch (e) {
      console.warn("Rate-limit store error; using memory", (e as Error).message);
    }
  }
  const now = Date.now();
  const entry = memory.get(key);
  if (!entry || entry.resetAt <= now) {
    memory.set(key, { count: 1, resetAt: now + windowSec * 1000 });
    if (memory.size > 50_000) for (const [k, v] of memory) if (v.resetAt <= now) memory.delete(k);
    return 1;
  }
  entry.count++;
  return entry.count;
}

export function clientIp(req: Request): string {
  // On Vercel, x-forwarded-for is set by the platform; the first address is the visitor.
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "unknown").trim();
}

async function enforceLimits(route: GuardedRoute, sid: string | null, ip: string) {
  const now = Math.floor(Date.now() / 1000);
  for (const rule of POLICY[route]) {
    const id = rule.scope === "session" ? sid : rule.scope === "ip" ? ip : "all";
    if (!id) continue;
    const window = Math.floor(now / rule.windowSec);
    const ipKey = rule.scope === "ip" ? createHash("sha256").update(id).digest("hex").slice(0, 20) : id; // don't store raw IPs
    const count = await hit(`rl:${route}:${rule.scope}:${ipKey}:${window}`, rule.windowSec);
    if (count > rule.limit) {
      console.warn(`Rate limit: ${route} ${rule.scope} ${count}/${rule.limit}`);
      throw new UserFacingError("Too many requests. Please wait and try again.", 429, "errTooMany");
    }
  }
}

/* --------------------------------- Guard -------------------------------- */

/**
 * Call first in every route that spends quota. Throws a UserFacingError (403 / 401 / 429)
 * when the request should not be served.
 */
export async function guard(req: Request, route: GuardedRoute): Promise<{ sid: string | null; ip: string }> {
  // 1. Optional shared access code.
  const code = process.env.ACCESS_CODE?.trim();
  if (code && req.headers.get("x-access-code")?.trim() !== code) {
    throw new UserFacingError("Wrong or missing access code.", 401, "errBlocked");
  }
  // 2. Only this website's own pages.
  checkSameOrigin(req);
  // 3. Signed session from loading the website.
  const sid = verifySession(req);
  if (!sid) throw new UserFacingError("Session missing or expired.", 401, "errSession");
  // 4. Bots and scripts (Vercel BotID; always passes in local development).
  const bot = await checkBotId();
  if (bot.isBot && !bot.isVerifiedBot) throw blocked("bot detected");
  if (bot.isVerifiedBot) throw blocked("verified bot on an AI route");
  // 5. Rate limits.
  const ip = clientIp(req);
  await enforceLimits(route, sid, ip);
  return { sid, ip };
}
