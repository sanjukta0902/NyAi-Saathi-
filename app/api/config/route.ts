import { activeProvider } from "@/lib/ai";
import { serverTtsLanguages, sttProvider } from "@/lib/voice";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const code = process.env.ACCESS_CODE?.trim();
  const given = req.headers.get("x-access-code")?.trim();
  const provider = activeProvider();
  return Response.json(
    {
      aiReady: provider !== null,
      provider,
      ttsLanguages: serverTtsLanguages(),
      serverStt: sttProvider() !== null,
      accessRequired: Boolean(code),
      accessOk: !code || given === code,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
