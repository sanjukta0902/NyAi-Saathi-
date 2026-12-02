"use client";

import { useEffect, useRef, useState } from "react";
import type { UiKey } from "@/lib/i18n";
import type { Language } from "@/lib/languages";
import type { Answer } from "@/lib/schemas";
import { apiJson } from "@/lib/client/api";
import { canRecord, useRecorder } from "@/lib/client/speech";
import { useI18n } from "./I18n";
import { ListenButton, useSpeakerContext } from "./Speaker";
import { MicIcon, SendIcon, Spinner, StopIcon } from "./icons";

type Turn = { id: string; role: "user" | "assistant"; text: string; english?: string; lang: Language };

const EXAMPLES: UiKey[] = ["example1", "example2", "example3"];

export default function AskPanel({ serverVoice, context }: { serverVoice: boolean; context: string }) {
  const { t, tr, lang } = useI18n();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [micOk, setMicOk] = useState(false);
  const rec = useRecorder(serverVoice);
  const speaker = useSpeakerContext();
  const endRef = useRef<HTMLDivElement>(null);
  const dir = lang.rtl ? "rtl" : "ltr";

  useEffect(() => {
    setMicOk(canRecord(serverVoice));
  }, [serverVoice]);
  // Braces matter: newer browsers return a Promise from scrollIntoView(), and an effect must
  // return nothing (or a cleanup function), otherwise React crashes the page.
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [turns.length]);

  async function ask(question: string) {
    const text = question.trim();
    if (!text || busy) return;
    setErr(null);
    setQ("");
    const userTurn: Turn = { id: `u${Date.now()}`, role: "user", text, lang };
    const history = turns.map((x) => ({ role: x.role, text: x.text }));
    setTurns((x) => [...x, userTurn]);
    setBusy(true);
    try {
      const a = await apiJson<Answer>("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: lang.id, question: text, context, history }),
      });
      const id = `a${Date.now()}`;
      setTurns((x) => [...x, { id, role: "assistant", text: a.answer, english: a.answer_english, lang }]);
      // Read the answer aloud automatically - many users cannot read.
      speaker.speak(id, a.answer, lang);
    } catch (e) {
      setErr((e as { code?: string }).code ?? (e as Error).message);
      setTurns((x) => x.filter((y) => y.id !== userTurn.id));
      setQ(text);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card no-print" aria-labelledby="ask-h">
      <h2 id="ask-h" className="step-h">
        <span className="step-num step-num-alt">{context ? "3" : "?"}</span>
        <span>{context ? t("askAboutPaper") : t("askQuestion")}</span>
      </h2>
      <p className="muted">
        {t("askHint")} {!context && t("askHintGeneral")}
      </p>

      {turns.length > 0 && (
        <div className="chat" aria-live="polite">
          {turns.map((x) => (
            <div key={x.id} className={`bubble bubble-${x.role}`}>
              <p lang={x.lang.bcp47} dir={x.lang.rtl ? "rtl" : "ltr"}>
                {x.text}
              </p>
              {x.role === "assistant" && (
                <>
                  {x.english && x.lang.id !== "en" && (
                    <details className="small">
                      <summary>{t("englishLabel")}</summary>
                      <p className="english" lang="en" dir="ltr">
                        {x.english}
                      </p>
                    </details>
                  )}
                  <ListenButton id={x.id} text={x.text} lang={x.lang} />
                </>
              )}
            </div>
          ))}
          {busy && (
            <div className="bubble bubble-assistant row">
              <Spinner size={16} /> <span className="muted">{t("thinking")}</span>
            </div>
          )}
          <div ref={endRef} />
        </div>
      )}

      {turns.length === 0 && (
        <div className="examples">
          {EXAMPLES.map((k) => (
            <button key={k} type="button" className="chip" onClick={() => ask(t(k))} disabled={busy}>
              {t(k)}
            </button>
          ))}
        </div>
      )}

      <form
        className="ask-row"
        onSubmit={(e) => {
          e.preventDefault();
          ask(q);
        }}
      >
        {micOk && (
          <button
            type="button"
            className={`btn mic ${rec.status === "recording" ? "is-recording" : ""}`}
            aria-label={rec.status === "recording" ? t("stopRecording") : t("speakQuestion")}
            disabled={busy || rec.status === "transcribing"}
            onClick={() =>
              rec.status === "recording"
                ? rec.stop()
                : (speaker.stop(),
                  rec.start(lang, (txt) => {
                    if (serverVoice) ask(txt);
                    else setQ((prev) => (prev ? prev + " " : "") + txt);
                  }))
            }
          >
            {rec.status === "recording" ? <StopIcon size={22} /> : rec.status === "transcribing" ? <Spinner size={22} /> : <MicIcon size={22} />}
          </button>
        )}
        <input
          className="input"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={rec.status === "recording" ? t("listening") : t("questionPlaceholder")}
          lang={lang.bcp47}
          dir={dir}
          maxLength={2000}
          disabled={busy}
          aria-label={t("questionPlaceholder")}
        />
        <button className="btn btn-primary" disabled={busy || !q.trim()} aria-label={t("askButton")}>
          {busy ? <Spinner size={20} /> : <SendIcon size={20} />}
        </button>
      </form>
      {(err || rec.error) && <p className="error-text">{tr(err ?? rec.error)}</p>}
    </section>
  );
}
