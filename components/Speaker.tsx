"use client";

import { createContext, useContext } from "react";
import type { Language } from "@/lib/languages";
import { useSpeaker, type Segment } from "@/lib/client/speech";
import { useI18n } from "./I18n";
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
  label,
  big = false,
}: {
  id: string;
  text: string | Segment[];
  lang: Language;
  label?: string;
  big?: boolean;
}) {
  const s = useSpeakerContext();
  const { t } = useI18n();
  const playing = s.playingId === id;
  const loading = s.loadingId === id;
  return (
    <button
      type="button"
      className={`listen ${big ? "listen-big" : ""} ${playing ? "is-playing" : ""}`}
      onClick={() => s.speak(id, text, lang)}
      aria-label={playing || loading ? t("stop") : (label ?? t("listen"))}
      aria-pressed={playing}
    >
      {loading ? <Spinner size={big ? 22 : 18} /> : playing ? <StopIcon size={big ? 22 : 18} /> : <SpeakerIcon size={big ? 22 : 18} />}
      <span>{playing ? t("stop") : loading ? t("loading") : (label ?? t("listen"))}</span>
    </button>
  );
}

/** Big floating button that reads the current screen aloud. Always visible. */
export function PageVoiceButton({ segments, lang }: { segments: Segment[]; lang: Language }) {
  const s = useSpeakerContext();
  const { t } = useI18n();
  const id = "page";
  const playing = s.playingId === id;
  const loading = s.loadingId === id;
  return (
    <button
      type="button"
      className={`page-voice no-print ${playing ? "is-playing" : ""} ${loading ? "is-loading" : ""}`}
      onClick={() => s.speak(id, segments, lang)}
      aria-label={playing || loading ? t("stop") : t("listenPage")}
    >
      <span className="page-voice-icon">
        {loading ? <Spinner size={30} /> : playing ? <StopIcon size={30} /> : <SpeakerIcon size={32} />}
      </span>
      <span className="page-voice-label">{playing ? t("stop") : loading ? t("loading") : t("listen")}</span>
      {playing && (
        <span className="page-voice-bars" aria-hidden>
          <i />
          <i />
          <i />
          <i />
        </span>
      )}
    </button>
  );
}
