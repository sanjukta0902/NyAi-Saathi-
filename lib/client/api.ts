"use client";

const CODE_KEY = "ns-access-code";

export function getAccessCode(): string {
  try {
    return localStorage.getItem(CODE_KEY) ?? "";
  } catch {
    return "";
  }
}

export function setAccessCode(code: string) {
  try {
    localStorage.setItem(CODE_KEY, code);
  } catch {
    /* private mode */
  }
}

export function authHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const code = getAccessCode();
  return code ? { ...extra, "x-access-code": code } : extra;
}

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public fallback = false,
    /** Screen-text key for the message in the user's language. */
    public code?: string,
  ) {
    super(message);
  }
}

/* ---------------------------- Session handling ---------------------------- */

let sessionReady: Promise<void> | null = null;

/** Gets (or renews) the signed session cookie that the server requires for every AI call. */
export function refreshSession(): Promise<void> {
  sessionReady = fetch("/api/config", { cache: "no-store", credentials: "same-origin", headers: authHeaders() })
    .then(() => undefined)
    .catch(() => undefined);
  return sessionReady;
}

/**
 * fetch() for the protected API routes: waits for the session, sends the access code if any,
 * and if the server says the session expired, renews it and retries once.
 */
export async function secureFetch(url: string, init: RequestInit = {}): Promise<Response> {
  if (!sessionReady) refreshSession();
  await sessionReady;
  const go = () =>
    fetch(url, {
      ...init,
      credentials: "same-origin",
      headers: authHeaders((init.headers as Record<string, string>) ?? {}),
    });
  let res = await go();
  if (res.status === 401) {
    const peek = (await res
      .clone()
      .json()
      .catch(() => null)) as { code?: string } | null;
    if (peek?.code === "errSession") {
      await refreshSession();
      res = await go();
    }
  }
  return res;
}

export async function apiJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = url.startsWith("/api/config")
      ? await fetch(url, { ...init, headers: authHeaders((init.headers as Record<string, string>) ?? {}) })
      : await secureFetch(url, init);
  } catch {
    throw new ApiError("No internet connection. Please check the network and try again.", 0, false, "noInternet");
  }
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    /* non-JSON */
  }
  if (!res.ok) {
    const b = body as { error?: string; fallback?: boolean; code?: string } | null;
    // 502/503/504 without our own error body = the server ran out of time or the AI is overloaded.
    const fallbackCode = res.status >= 502 && res.status <= 504 ? "errAiBusy" : "errAiGeneric";
    throw new ApiError(b?.error ?? `Request failed (${res.status}).`, res.status, Boolean(b?.fallback), b?.code ?? fallbackCode);
  }
  return body as T;
}

export type AppConfig = {
  aiReady: boolean;
  provider: "gemini" | "anthropic" | null;
  /** Language ids that have a natural server voice. */
  ttsLanguages: string[];
  serverStt: boolean;
  accessRequired: boolean;
  accessOk: boolean;
};
