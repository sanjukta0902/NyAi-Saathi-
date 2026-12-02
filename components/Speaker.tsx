"use client";

import { createContext, useContext } from "react";
import type { Language } from "@/lib/languages";
import { useSpeaker } from "@/lib/client/speech";
import { SpeakerIcon, Spinner, StopIcon } from "./icons";

type Speaker = ReturnType<typeof useSpeaker>;
export const SpeakerContext = createContext<Speaker | null>(null);

export function useSpeakerContext(): Speaker {
  const s = useContext(SpeakerContext);
  if (!s) throw new Error("SpeakerContext missing");
  return s;
}

export function ListenButton({
  id,
  text,
  lang,
  label = "Listen",
  big = false,
}: {
  id: string;
  text: string;
  lang: Language;
  label?: string;
  big?: boolean;
}) {
  const s = useSpeakerContext();
  const playing = s.playingId === id;
  const loading = s.loadingId === id;
  return (
    <button
      type="button"
      className={`listen ${big ? "listen-big" : ""} ${playing ? "is-playing" : ""}`}
      onClick={() => s.speak(id, text, lang)}
      aria-label={playing || loading ? "Stop reading" : `${label} (read aloud)`}
      aria-pressed={playing}
    >
      {loading ? <Spinner size={big ? 22 : 18} /> : playing ? <StopIcon size={big ? 22 : 18} /> : <SpeakerIcon size={big ? 22 : 18} />}
      <span>{playing ? "Stop" : loading ? "Loading…" : label}</span>
    </button>
  );
}
