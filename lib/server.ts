import { UserFacingError, toUserFacing } from "./claude";

/** Rejects the request if ACCESS_CODE is set and the caller didn't send it. */
export function checkAccess(req: Request): void {
  const code = process.env.ACCESS_CODE?.trim();
  if (!code) return;
  const given = req.headers.get("x-access-code")?.trim();
  if (given !== code) throw new UserFacingError("Wrong or missing access code.", 401);
}

export function errorResponse(err: unknown): Response {
  const e = toUserFacing(err);
  // `code` lets the page show the message in the user's own language.
  return Response.json({ error: e.message, code: e.code ?? "errAiGeneric" }, { status: e.status });
}

export async function readJson<T>(req: Request): Promise<T> {
  try {
    return (await req.json()) as T;
  } catch {
    throw new UserFacingError("Invalid request body.", 400);
  }
}
