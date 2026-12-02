import { generateStructured } from "@/lib/ai";
import { UserFacingError } from "@/lib/errors";
import { getLanguage } from "@/lib/languages";
import { rightsTranslatePrompt } from "@/lib/prompts";
import { RIGHTS_EN, type RightsCard } from "@/lib/rights";
import { RightsTranslationSchema } from "@/lib/schemas";
import { checkAccess, errorResponse } from "@/lib/server";

export const runtime = "nodejs";
export const maxDuration = 300;

// Per-instance cache; translations of fixed content don't change.
const cache = new Map<string, Promise<RightsCard[]>>();

function translate(langId: string, langName: string): Promise<RightsCard[]> {
  let p = cache.get(langId);
  if (!p) {
    p = generateStructured({
      schema: RightsTranslationSchema,
      system: rightsTranslatePrompt(langName),
      input: { parts: [{ kind: "text", text: JSON.stringify({ items: RIGHTS_EN }) }] },
      effort: "low",
      maxTokens: 16000,
    }).then((r) => {
      const byId = new Map(r.items.map((i) => [i.id, i]));
      // Fall back to English for any card the translation dropped.
      return RIGHTS_EN.map((en) => byId.get(en.id) ?? en);
    });
    p.catch(() => cache.delete(langId));
    cache.set(langId, p);
  }
  return p;
}

export async function GET(req: Request) {
  try {
    const url = new URL(req.url);
    const lang = getLanguage(url.searchParams.get("lang"));
    if (!lang) throw new UserFacingError("Unknown language.");
    if (lang.id === "en") return Response.json({ items: RIGHTS_EN });
    checkAccess(req);
    const items = await translate(lang.id, lang.name);
    return Response.json({ items, english: RIGHTS_EN });
  } catch (err) {
    return errorResponse(err);
  }
}
