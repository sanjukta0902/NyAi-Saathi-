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

export async function apiJson<T>(url: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, { ...init, headers: authHeaders((init.headers as Record<string, string>) ?? {}) });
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
    throw new ApiError(b?.error ?? `Request failed (${res.status}).`, res.status, Boolean(b?.fallback), b?.code ?? "errAiGeneric");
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
