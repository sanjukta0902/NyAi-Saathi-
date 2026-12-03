"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Language } from "@/lib/languages";
import { chunkText } from "@/lib/text";
import { ApiError, apiJson, secureFetch } from "./api";

/* ------------------------------------------------------------------ */
/* Read aloud                                                          */
/* ------------------------------------------------------------------ */

/**
 * When the device has no voice for a language, a related language written in the same script
 * is understandable when read aloud (e.g. Maithili text in a Hindi voice).
 * Meitei Mayek and Ol Chiki have no stand-in.
 */
const NEAR_VOICE: Record<string, string[]> = {
  mai: ["hi"],
  doi: ["hi"],
  brx: ["hi"],
  sa: ["hi"],
  ne: ["hi"],
  kok: ["mr", "hi"],
  as: ["bn"],
  ks: ["ur"],
  sd: ["ur"],
};

function findVoice(voices: SpeechSynthesisVoice[], tag: string): SpeechSynthesisVoice | null {
  const base = tag.split("-")[0].toLowerCase();
  const norm = (v: SpeechSynthesisVoice) => v.lang.toLowerCase().replace("_", "-");
  return (
    voices.find((v) => norm(v) === tag.toLowerCase()) ??
    voices.find((v) => norm(v).startsWith(base + "-")) ??
    voices.find((v) => norm(v) === base) ??
    null
  );
}

function browserVoiceFor(lang: Language): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  const own = findVoice(voices, lang.bcp47);
  if (own) return own;
  for (const near of NEAR_VOICE[lang.id] ?? []) {
    const v = findVoice(voices, `${near}-IN`);
    if (v) return v;
  }
  return null;
}

/**
 * The device's own voice for exactly this language (not a stand-in from a related language).
 * Waits briefly because Chrome fills its voice list a moment after the page loads.
 */
async function ownDeviceVoice(lang: Language): Promise<SpeechSynthesisVoice | null> {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  if (window.speechSynthesis.getVoices().length === 0) {
    await new Promise<void>((resolve) => {
      window.speechSynthesis.addEventListener?.("voiceschanged", () => resolve(), { once: true });
      setTimeout(resolve, 2000);
    });
  }
  return findVoice(window.speechSynthesis.getVoices(), lang.bcp47);
}

/**
 * True on a computer whose browser is not Microsoft Edge. Edge (built into Windows, also on Mac)
 * has free natural Microsoft voices for Hindi, Bengali, Tamil, Telugu, Marathi, Gujarati,
 * Kannada, Malayalam, Urdu and more; Chrome and Firefox on a computer mostly do not.
 * Phones have their own built-in voices, so this is never suggested there.
 */
function suggestEdge(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  const phone = /Android|iPhone|iPad|iPod|Mobile/i.test(ua) || (navigator.maxTouchPoints > 1 && /Macintosh/.test(ua));
  return !phone && !ua.includes("Edg/");
}

/** `error` is a dictionary key such as "noVoice". */
export type SpeakerState = { playingId: string | null; loadingId: string | null; error: string | null };

/**
 * A piece to read aloud. With `key` (a fixed dictionary text) the audio comes from the
 * cacheable /api/speak route; without it, `text` is sent to /api/tts.
 */
export type Segment = { text: string; key?: string };

/**
 * One shared player for the page: only one thing reads aloud at a time.
 * Uses the server's natural voices, falling back to the device's own voices.
 */
export function useSpeaker(ttsLanguages: string[], dictVersion: string) {
  const [state, setState] = useState<SpeakerState>({ playingId: null, loadingId: null, error: null });
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const tokenRef = useRef(0);
  const cacheRef = useRef(new Map<string, Promise<string>>());
  // Read at call time: a language change loads new text (and a new version) after the
  // caller already holds this function, so a captured value would be the old language's.
  const versionRef = useRef(dictVersion);
  useEffect(() => {
    versionRef.current = dictVersion;
  }, [dictVersion]);

  // Some browsers load voices asynchronously.
  useEffect(() => {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      window.speechSynthesis.getVoices();
      const handler = () => window.speechSynthesis.getVoices();
      window.speechSynthesis.addEventListener?.("voiceschanged", handler);
      return () => window.speechSynthesis.removeEventListener?.("voiceschanged", handler);
    }
  }, []);

  const stop = useCallback(() => {
    tokenRef.current++;
    audioRef.current?.pause();
    audioRef.current = null;
    if (typeof window !== "undefined" && "speechSynthesis" in window) window.speechSynthesis.cancel();
    setState({ playingId: null, loadingId: null, error: null });
  }, []);

  // Stop any audio when the page unmounts.
  useEffect(() => () => stop(), [stop]);

  const playBrowser = useCallback(async (text: string, lang: Language, id: string, token: number, serverFailed: false | "busy" | "limit" = false) => {
    // Chrome fills its voice list a moment after the page loads; wait briefly for it.
    if (typeof window !== "undefined" && "speechSynthesis" in window && window.speechSynthesis.getVoices().length === 0) {
      await new Promise<void>((resolve) => {
        const done = () => resolve();
        window.speechSynthesis.addEventListener?.("voiceschanged", done, { once: true });
        setTimeout(done, 2000);
      });
      if (tokenRef.current !== token) return;
    }
    const voice = browserVoiceFor(lang);
    if (!voice) {
      // "voiceBusy" when the online voice was tried and is at its limit; otherwise the device simply has no voice.
      // On a computer (not Edge) the fix is free: Edge has natural voices for most Indian languages.
      const error = suggestEdge() ? "voiceTryEdge" : serverFailed === "limit" ? "voiceLimit" : serverFailed ? "voiceBusy" : "noVoice";
      setState({ playingId: null, loadingId: null, error });
      return;
    }
    const synth = window.speechSynthesis;
    synth.cancel();
    // Long utterances get cut off in Chrome; speak sentence by sentence.
    const parts = text.match(/[^.!?।॥۔]+[.!?।॥۔]*/g) ?? [text];
    parts.forEach((p, i) => {
      const u = new SpeechSynthesisUtterance(p.trim());
      u.voice = voice;
      u.lang = voice.lang;
      u.rate = 0.9;
      if (i === parts.length - 1) {
        u.onend = () => tokenRef.current === token && setState({ playingId: null, loadingId: null, error: null });
      }
      u.onerror = () => tokenRef.current === token && setState({ playingId: null, loadingId: null, error: null });
      synth.speak(u);
    });
    setState({ playingId: id, loadingId: null, error: null });
  }, []);

  const speak = useCallback(
    async (id: string, input: string | Segment[], lang: Language, opts: { restart?: boolean; version?: string } = {}) => {
      const version = opts.version ?? versionRef.current;
      if (!opts.restart && (state.playingId === id || state.loadingId === id)) {
        stop();
        return;
      }
      stop();
      const token = ++tokenRef.current;
      // ~600 characters is about 45 seconds of speech: about 3 MB per response, under Vercel's 4.5 MB cap.
      const pieces: Segment[] =
        typeof input === "string"
          ? chunkText(input, 600).map((text) => ({ text }))
          : input.flatMap((s) => (s.key ? [s] : chunkText(s.text, 600).map((text) => ({ text }))));
      const allText = pieces.map((p) => p.text).join(" ");
      if (!allText.trim()) return;

      // The device's own voice first when it has one for this language (most Android phones do
      // for the main Indian languages): it starts instantly, works offline and has no daily
      // limit. The online voice (free tier: a few dozen readings a day) is kept for devices
      // without one.
      setState({ playingId: null, loadingId: id, error: null });
      if (await ownDeviceVoice(lang)) {
        if (tokenRef.current !== token) return;
        playBrowser(allText, lang, id, token);
        return;
      }
      if (tokenRef.current !== token) return;

      if (ttsLanguages.includes(lang.id)) {
        setState({ playingId: null, loadingId: id, error: null });
        const getAudio = (piece: Segment): Promise<string> => {
          const cacheKey = `${lang.id}::${piece.key ?? piece.text}`;
          let p = cacheRef.current.get(cacheKey);
          if (!p) {
            const once = () =>
              apiJson<{ audio: string }>("/api/tts", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ text: piece.text, language: lang.id }),
              }).then((r) => `data:audio/wav;base64,${r.audio}`);
            // The free voice is often "busy" for just a few seconds. If this phone has no voice of
            // its own for the language, waiting and trying again beats staying silent.
            const fresh = () =>
              once().catch(async (err) => {
                // Only a momentary overload is worth waiting for; "used up for today" (429) is not.
                const busy = err instanceof ApiError && err.status >= 500;
                if (!busy || browserVoiceFor(lang)) throw err;
                for (const wait of [2500, 5000]) {
                  await new Promise((r) => setTimeout(r, wait));
                  if (tokenRef.current !== token) throw err;
                  try {
                    return await once();
                  } catch (again) {
                    err = again;
                  }
                }
                throw err;
              });
            p = piece.key
              ? secureFetch(
                  `/api/speak?lang=${encodeURIComponent(lang.id)}&key=${encodeURIComponent(piece.key)}&v=${encodeURIComponent(version)}`,
                ).then(async (r) => {
                  if (r.status === 401) throw new ApiError("voice failed", r.status);
                  // Ready-made clip not available (e.g. the page text was just updated): make it fresh.
                  if (!r.ok) return fresh();
                  return URL.createObjectURL(await r.blob());
                })
              : fresh();
            p.catch(() => cacheRef.current.delete(cacheKey));
            cacheRef.current.set(cacheKey, p);
          }
          return p;
        };
        let i = 0;
        try {
          for (; i < pieces.length; i++) {
            const current = getAudio(pieces[i]);
            if (i + 1 < pieces.length) getAudio(pieces[i + 1]).catch(() => {}); // prefetch the next piece
            const src = await current;
            if (tokenRef.current !== token) return;
            if (i === 0) setState({ playingId: id, loadingId: null, error: null });
            await new Promise<void>((resolve) => {
              const a = new Audio(src);
              audioRef.current = a;
              a.onended = () => resolve();
              a.onerror = () => resolve();
              a.onpause = () => resolve();
              a.play().catch(() => resolve());
            });
            if (tokenRef.current !== token) return;
          }
          setState({ playingId: null, loadingId: null, error: null });
          return;
        } catch (err) {
          if (tokenRef.current !== token) return;
          if (err instanceof ApiError && err.status === 401) {
            setState({ playingId: null, loadingId: null, error: err.message });
            return;
          }
          // Server voice failed (e.g. free limit reached): read the rest with the device's voice.
          playBrowser(
            pieces
              .slice(i)
              .map((p) => p.text)
              .join(" "),
            lang,
            id,
            token,
            err instanceof ApiError && (err.status === 429 || err.code === "voiceLimit") ? "limit" : "busy",
          );
          return;
        }
      }
      playBrowser(allText, lang, id, token);
    },
    [ttsLanguages, state.playingId, state.loadingId, stop, playBrowser],
  );

  const clearError = useCallback(() => setState((s) => ({ ...s, error: null })), []);
  return { ...state, speak, stop, clearError };
}

/* ------------------------------------------------------------------ */
/* Voice input                                                          */
/* ------------------------------------------------------------------ */

/** Decodes any recorded audio and re-encodes it as 16 kHz mono 16-bit WAV. */
export async function toWav16k(blob: Blob): Promise<Blob> {
  const RATE = 16000;
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  let decoded: AudioBuffer;
  try {
    decoded = await ctx.decodeAudioData(await blob.arrayBuffer());
  } finally {
    ctx.close().catch(() => {});
  }
  const frames = Math.max(1, Math.ceil(decoded.duration * RATE));
  const offline = new OfflineAudioContext(1, frames, RATE);
  const src = offline.createBufferSource();
  src.buffer = decoded;
  src.connect(offline.destination);
  src.start();
  const pcm = (await offline.startRendering()).getChannelData(0);

  const buf = new ArrayBuffer(44 + pcm.length * 2);
  const v = new DataView(buf);
  const str = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, "RIFF");
  v.setUint32(4, 36 + pcm.length * 2, true);
  str(8, "WAVE");
  str(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, RATE, true);
  v.setUint32(28, RATE * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  str(36, "data");
  v.setUint32(40, pcm.length * 2, true);
  for (let i = 0; i < pcm.length; i++) {
    const s = Math.max(-1, Math.min(1, pcm[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: "audio/wav" });
}

type RecognitionResult = ArrayLike<{ transcript: string }> & { isFinal?: boolean };
type RecognitionCtor = new () => {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous?: boolean;
  onresult: ((e: { results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort?(): void;
};

function getRecognitionCtor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function canRecord(serverVoice: boolean): boolean {
  if (typeof window === "undefined") return false;
  if (serverVoice && typeof MediaRecorder !== "undefined" && typeof navigator.mediaDevices?.getUserMedia === "function") return true;
  return getRecognitionCtor() !== null;
}

/** Records a spoken question and returns the transcript. */
export function useRecorder(serverVoice: boolean) {
  const [status, setStatus] = useState<"idle" | "recording" | "transcribing">("idle");
  const [error, setError] = useState<string | null>(null);
  const stopRef = useRef<(() => void) | null>(null);

  const start = useCallback(
    (lang: Language, onText: (text: string) => void) => {
      setError(null);
      if (serverVoice && typeof MediaRecorder !== "undefined" && navigator.mediaDevices?.getUserMedia) {
        navigator.mediaDevices
          .getUserMedia({ audio: true })
          .then((streamIn) => {
            const mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg"].find(
              (m) => MediaRecorder.isTypeSupported?.(m),
            );
            const rec = new MediaRecorder(streamIn, mime ? { mimeType: mime } : undefined);
            const chunks: Blob[] = [];
            rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
            const timer = setTimeout(() => rec.state === "recording" && rec.stop(), 30_000);
            rec.onstop = async () => {
              clearTimeout(timer);
              streamIn.getTracks().forEach((t) => t.stop());
              setStatus("transcribing");
              try {
                const recorded = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
                // Convert to 16 kHz mono WAV: small, and accepted by every speech service.
                const blob = await toWav16k(recorded).catch(() => recorded);
                const form = new FormData();
                form.append("audio", blob, blob.type === "audio/wav" ? "question.wav" : "question");
                form.append("language", lang.id);
                const res = await secureFetch("/api/stt", { method: "POST", body: form });
                const j = (await res.json().catch(() => ({}))) as { transcript?: string; error?: string };
                if (!res.ok) throw new Error(j.error ?? "cantHear");
                if (j.transcript) onText(j.transcript);
              } catch (err) {
                setError((err as Error).message);
              } finally {
                setStatus("idle");
              }
            };
            stopRef.current = () => rec.state === "recording" && rec.stop();
            rec.start();
            setStatus("recording");
          })
          .catch(() => setError("micDenied"));
        return;
      }

      const Ctor = getRecognitionCtor();
      if (!Ctor) {
        setError("voiceUnsupported");
        return;
      }
      const r = new Ctor();
      r.lang = lang.bcp47;
      r.interimResults = false;
      r.maxAlternatives = 1;
      r.onresult = (e) => {
        const t = e.results[0]?.[0]?.transcript;
        if (t) onText(t);
      };
      r.onerror = (e) =>
        setError(
          e.error === "not-allowed" ? "micDenied" : e.error === "language-not-supported" ? "langUnsupported" : "cantHear",
        );
      r.onend = () => setStatus("idle");
      stopRef.current = () => r.stop();
      r.start();
      setStatus("recording");
    },
    [serverVoice],
  );

  const stop = useCallback(() => stopRef.current?.(), []);
  return { status, error, start, stop, clearError: () => setError(null) };
}

/* ------------------------------------------------------------------ */
/* Live dictation (words appear while speaking)                         */
/* ------------------------------------------------------------------ */

/**
 * Languages the browser's live speech recognition (Google's on Chrome / Android, Apple's on
 * Safari) handles, with the tag it expects. Other languages use recording + server transcription.
 */
const LIVE_STT: Record<string, string> = {
  hi: "hi-IN",
  bn: "bn-IN",
  ta: "ta-IN",
  te: "te-IN",
  mr: "mr-IN",
  gu: "gu-IN",
  kn: "kn-IN",
  ml: "ml-IN",
  ur: "ur-IN",
  pa: "pa-Guru-IN",
  ne: "ne-NP",
  en: "en-IN",
};

/** True when words can appear live while speaking in this language, in this browser. */
export function canDictateLive(lang: Language): boolean {
  return Boolean(LIVE_STT[lang.id]) && getRecognitionCtor() !== null;
}

/**
 * Live dictation: `onText` is called repeatedly with the full text so far (earlier final words
 * plus the words still being recognised, which the recogniser keeps correcting). Nothing is sent
 * anywhere by this hook: the person reviews the text and presses Send.
 *
 * `onUnsupported` is called if the browser turns out not to support this language or can't reach
 * its speech service, so the caller can fall back to recording.
 */
export function useLiveDictation() {
  const [listening, setListening] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<InstanceType<RecognitionCtor> | null>(null);

  const stop = useCallback(() => {
    recRef.current?.stop();
  }, []);

  const start = useCallback(
    (lang: Language, baseText: string, onText: (text: string) => void, onUnsupported: () => void) => {
      const Ctor = getRecognitionCtor();
      const tag = LIVE_STT[lang.id];
      if (!Ctor || !tag) {
        onUnsupported();
        return;
      }
      setError(null);
      const r = new Ctor();
      r.lang = tag;
      r.continuous = true; // keep listening across pauses until stopped
      r.interimResults = true; // show words while they are still being recognised
      r.maxAlternatives = 1;
      const prefix = baseText.trim() ? baseText.trim() + " " : "";
      let gotAnything = false;
      r.onresult = (e) => {
        gotAnything = true;
        let finalText = "";
        let interim = "";
        for (let i = 0; i < e.results.length; i++) {
          const res = e.results[i];
          const t = res[0]?.transcript ?? "";
          if (res.isFinal) finalText += t;
          else interim += t;
        }
        onText(tidy(prefix + finalText + interim));
      };
      r.onerror = (e) => {
        if (e.error === "language-not-supported" || e.error === "service-not-allowed" || (e.error === "network" && !gotAnything)) {
          recRef.current = null;
          setListening(false);
          onUnsupported();
          return;
        }
        if (e.error === "not-allowed") setError("micDenied");
        else if (e.error === "no-speech") setError("cantHear");
        else if (e.error !== "aborted") setError("cantHear");
      };
      r.onend = () => {
        if (recRef.current === r) recRef.current = null;
        setListening(false);
      };
      recRef.current = r;
      try {
        r.start();
        setListening(true);
      } catch {
        recRef.current = null;
        onUnsupported();
      }
    },
    [],
  );

  // Stop listening if the component goes away.
  useEffect(
    () => () => {
      recRef.current?.abort?.();
    },
    [],
  );

  return { listening, error, start, stop, clearError: () => setError(null) };
}

/** Light clean-up of dictated text: single spaces and a capital first letter (for Latin script). */
function tidy(s: string): string {
  const t = s.replace(/\s+/g, " ").trimStart();
  return t.charAt(0).toUpperCase() + t.slice(1);
}
