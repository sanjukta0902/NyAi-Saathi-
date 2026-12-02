"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Language } from "@/lib/languages";
import { chunkText } from "@/lib/text";
import { ApiError, apiJson, authHeaders } from "./api";

/* ------------------------------------------------------------------ */
/* Read aloud                                                          */
/* ------------------------------------------------------------------ */

function browserVoiceFor(lang: Language): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  const base = lang.bcp47.split("-")[0].toLowerCase();
  return (
    voices.find((v) => v.lang.toLowerCase() === lang.bcp47.toLowerCase()) ??
    voices.find((v) => v.lang.toLowerCase().replace("_", "-").startsWith(base + "-")) ??
    voices.find((v) => v.lang.toLowerCase() === base) ??
    null
  );
}

export type SpeakerState = { playingId: string | null; loadingId: string | null; error: string | null };

/**
 * One shared player for the page: only one thing reads aloud at a time.
 * Uses natural server voices (Sarvam) when configured, otherwise the device's voices.
 */
export function useSpeaker(ttsLanguages: string[]) {
  const [state, setState] = useState<SpeakerState>({ playingId: null, loadingId: null, error: null });
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const tokenRef = useRef(0);
  const cacheRef = useRef(new Map<string, Promise<string>>());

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

  useEffect(() => stop, [stop]);

  const playBrowser = useCallback((text: string, lang: Language, id: string, token: number) => {
    const voice = browserVoiceFor(lang);
    if (!voice) {
      setState({
        playingId: null,
        loadingId: null,
        error: `This device has no ${lang.name} voice installed, so it cannot read this aloud. Try another phone or computer, or ask the person helping you to read it.`,
      });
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
    async (id: string, text: string, lang: Language) => {
      if (state.playingId === id || state.loadingId === id) {
        stop();
        return;
      }
      stop();
      const token = ++tokenRef.current;
      if (!text.trim()) return;

      if (ttsLanguages.includes(lang.id)) {
        setState({ playingId: null, loadingId: id, error: null });
        // ~600 characters is about 45 seconds of speech: about 3 MB per response, under Vercel's 4.5 MB cap.
        const pieces = chunkText(text, 600);
        const getAudio = (piece: string): Promise<string> => {
          const key = `${lang.id}::${piece}`;
          let p = cacheRef.current.get(key);
          if (!p) {
            p = apiJson<{ audio: string }>("/api/tts", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ text: piece, language: lang.id }),
            }).then((r) => r.audio);
            p.catch(() => cacheRef.current.delete(key));
            cacheRef.current.set(key, p);
          }
          return p;
        };
        let i = 0;
        try {
          for (; i < pieces.length; i++) {
            const current = getAudio(pieces[i]);
            if (i + 1 < pieces.length) getAudio(pieces[i + 1]).catch(() => {}); // prefetch the next piece
            const b64 = await current;
            if (tokenRef.current !== token) return;
            if (i === 0) setState({ playingId: id, loadingId: null, error: null });
            await new Promise<void>((resolve) => {
              const a = new Audio(`data:audio/wav;base64,${b64}`);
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
          playBrowser(pieces.slice(i).join(" "), lang, id, token);
          return;
        }
      }
      playBrowser(text, lang, id, token);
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

type RecognitionCtor = new () => {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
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
                const res = await fetch("/api/stt", { method: "POST", body: form, headers: authHeaders() });
                const j = (await res.json().catch(() => ({}))) as { transcript?: string; error?: string };
                if (!res.ok) throw new Error(j.error ?? "Could not understand the recording.");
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
          .catch(() => setError("Microphone permission was denied. Allow the microphone in the browser settings."));
        return;
      }

      const Ctor = getRecognitionCtor();
      if (!Ctor) {
        setError("Voice input is not supported in this browser. Please type the question.");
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
          e.error === "not-allowed"
            ? "Microphone permission was denied."
            : e.error === "language-not-supported"
              ? `This browser cannot recognise ${lang.name} speech. Please type the question.`
              : "Could not hear clearly. Please try again.",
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
