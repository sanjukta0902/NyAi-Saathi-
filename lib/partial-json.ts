/**
 * Pulls the (possibly unfinished) value of a string field out of JSON the model is still
 * writing, e.g. `{"answer": "Bail means you can go h` -> `Bail means you can go h`.
 */
export function partialStringField(raw: string, field: string): string {
  const m = new RegExp(`"${field}"\\s*:\\s*"((?:[^"\\\\]|\\\\.)*)`).exec(raw);
  if (!m) return "";
  // Drop a half-written escape at the end (a lone backslash or an unfinished क) first.
  const body = m[1].replace(/\\(u[0-9a-fA-F]{0,3})?$/, "");
  try {
    return JSON.parse(`"${body}"`) as string;
  } catch {
    return "";
  }
}
