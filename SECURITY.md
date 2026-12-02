# Security: protecting the AI quota

## The problem

The app's API routes call paid / quota-limited services (Google Gemini, Sarvam, Claude). Before this
change, anyone could call `/api/explain`, `/api/ask`, `/api/tts` or `/api/stt` directly from a script
and use up the quota.

## Why the endpoints are not "hidden"

Renaming or obfuscating the URLs does not protect them. The website itself has to call them, so
anyone can read them in the browser's developer tools within seconds. Real protection means
checking **who is calling and how often**. That is what is implemented below.

## What every costly request must pass

Implemented in `lib/security.ts` (`guard()`), called first in each protected route.

| # | Check | What it stops | Response |
|---|---|---|---|
| 1 | **Access code** (optional, `ACCESS_CODE`) | Everyone without the code | 401 |
| 2 | **Same-origin** (`Sec-Fetch-Site: same-origin`, or `Origin`/`Referer` matching the site) | Other websites using the API from their pages; casual scripts | 403 |
| 3 | **Signed session cookie** (`ns_s`, HMAC-SHA256, HttpOnly, SameSite=Strict, 7 days, only sent to `/api`) | Requests from anything that did not load the website; forged or tampered cookies | 401 |
| 4 | **Vercel BotID** (`checkBotId()`, Basic, free on all plans) | Scripts, headless and automated browsers. Runs only in production; always passes in local development | 403 |
| 5 | **Rate limits** per session, per network (IP) and overall per day | A real browser being used to hammer the API; runaway use | 429 |

### Rate limits (`POLICY` in `lib/security.ts`)

| Route | Per session / 10 min | Per network / day | Whole site / day |
|---|---|---|---|
| `/api/explain` | 8 | 60 | 600 |
| `/api/ask` | 30 | 300 | 3,000 |
| `/api/tts` (read aloud, per sentence group) | 80 | 600 | 5,000 |
| `/api/stt` (voice questions) | 30 | 300 | 3,000 |
| `/api/speak` (fixed texts; CDN cache misses only) | — | 120 per 10 min | 3,000 |

The per-network limits are generous on purpose: a legal-aid office or jail kiosk may serve many
people from one internet connection. Adjust them in `POLICY`.

**Where the counters live:** by default, in each server's memory. On Vercel this resets when a
server instance restarts, and instances don't share counts, so the limits are approximate. For
exact limits shared across all instances, connect a free **Upstash Redis** store (Vercel dashboard
→ Storage → Marketplace → Upstash Redis). It adds `KV_REST_API_URL` / `KV_REST_API_TOKEN`
(or `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN`), which the app uses automatically.
Raw IP addresses are never stored; they are hashed in the counter keys.

### Other fixes

- **Voice cache bypass closed.** `/api/speak` reads fixed texts and is cached by Vercel's CDN. It
  used to accept any `v=` value, so changing `v` skipped the cache and forced a fresh, paid voice
  generation every time. Now only the current text version is accepted (`400` otherwise), and only
  known text keys.
- **Security headers** (`next.config.ts`): Content-Security-Policy (scripts and connections only to
  this site and Vercel's bot check), HSTS, `X-Frame-Options: DENY` / `frame-ancestors 'none'`,
  `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`, `Referrer-Policy: same-origin`,
  `no-store` on API responses, and a tight `Permissions-Policy` (camera and microphone for this site only).
- **API keys** stay server-side only (environment variables), never sent to the browser.
- **Input limits** (already in place): max 10 pages, ~4 MB per upload, 2,000-character questions,
  700-character voice pieces, 4 MB audio, 30-second recordings.

## Settings

| Variable | Needed | Purpose |
|---|---|---|
| `SESSION_SECRET` | Recommended | Secret used to sign session cookies. Any long random string, e.g. the output of `openssl rand -hex 32`. If not set, one is derived from the server's API keys. |
| `ACCESS_CODE` | Optional | Strongest protection: only people with the code can use the AI. |
| `KV_REST_API_URL` + `KV_REST_API_TOKEN` (or `UPSTASH_REDIS_REST_*`) | Recommended | Shared, exact rate limits across Vercel instances (free Upstash Redis). |

## Optional extra layers on Vercel

- **BotID Deep Analysis** (Pro plan): stronger bot detection. Vercel dashboard → project → Firewall → Rules.
- **Vercel Firewall rate-limit rules**: limits enforced at the edge before the app runs.
- **Spending caps at the providers**: set a budget/quota limit in Google AI Studio and Sarvam so a
  bill can never exceed what you choose, whatever happens.

## Testing it

Local development: BotID always passes, so test the other layers with `curl` / scripts:

- no `Origin`, no cookie → `403`
- other website's `Origin` → `403`
- forged cookie → `401`
- real cookie from `/api/config` + more than 8 explain calls in 10 minutes → `429`
- `/api/speak` with a made-up `v` → `400`

In production, calls to the protected routes from `curl` or scripts are also refused by BotID.
