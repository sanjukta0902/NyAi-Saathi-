import { activeProvider } from "@/lib/ai";
import { sessionCookie, verifySession } from "@/lib/security";
import { serverTtsLanguages, sttProvider } from "@/lib/voice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Loaded by the page on start. Besides the app's settings, it gives the browser (or renews)
 * the signed session cookie that every AI route requires. Exposes no secrets.
 */
export async function GET(req: Request) {
  const code = process.env.ACCESS_CODE?.trim();
  const given = req.headers.get("x-access-code")?.trim();
  const provider = activeProvider();
  const body = {
    aiReady: provider !== null,
    provider,
    ttsLanguages: serverTtsLanguages(),
    serverStt: sttProvider() !== null,
    accessRequired: Boolean(code),
    accessOk: !code || given === code,
  };
  let cookie: string | null = null;
  try {
    cookie = sessionCookie(req, verifySession(req));
  } catch {
    /* no secret available: the AI routes will refuse anyway */
  }
  return Response.json(body, {
    headers: {
      "Cache-Control": "no-store",
      ...(cookie ? { "Set-Cookie": cookie } : {}),
    },
  });
}
