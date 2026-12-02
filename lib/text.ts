/** Splits text into pieces under `max` characters, preferring sentence boundaries. Used by browser and server. */
export function chunkText(text: string, max = 600): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  // Sentence ends: . ! ? and the Devanagari/Bengali danda, Urdu full stop.
  const sentences = clean.match(/[^.!?।॥۔]+[.!?।॥۔]*\s*/g) ?? [clean];
  const chunks: string[] = [];
  let cur = "";
  for (const s of sentences) {
    if ((cur + s).length > max && cur) {
      chunks.push(cur.trim());
      cur = "";
    }
    if (s.length > max) {
      for (let i = 0; i < s.length; i += max) chunks.push(s.slice(i, i + max).trim());
    } else {
      cur += s;
    }
  }
  if (cur.trim()) chunks.push(cur.trim());
  return chunks.filter(Boolean);
}

/** Largest piece of text the /api/tts route accepts in one call. */
export const TTS_MAX_CHARS = 700;
