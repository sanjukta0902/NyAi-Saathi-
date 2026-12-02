"use client";

import { useEffect, useRef, useState } from "react";
import type { UiKey } from "@/lib/i18n";
import type { Language } from "@/lib/languages";
import type { Answer } from "@/lib/schemas";
import { apiJson, secureFetch } from "@/lib/client/api";
import { canDictateLive, canRecord, useLiveDictation, useRecorder } from "@/lib/client/speech";
import { useI18n } from "./I18n";
import { ListenButton, useSpeakerContext } from "./Speaker";
import { MicIcon, SendIcon, Spinner, StopIcon } from "./icons";

type Turn = { id: string; role: "user" | "assistant"; text: string; english?: string; lang: Language; partial?: boolean };

type AskMsg =
  | { type: "ping" }
  | { type: "partial"; text: string }
  | { type: "result"; data: Answer }
  | { type: "error"; error: string; code?: string };

const EXAMPLES: UiKey[] = ["example1", "example2", "example3"];

export default function AskPanel({ serverVoice, context }: { serverVoice: boolean; context: string }) {
  const { t, tr, lang } = useI18n();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [micOk, setMicOk] = useState(false);
  const live = useLiveDictation();
  const rec = useRecorder(serverVoice);
  const speaker = useSpeakerContext();
  const endRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLTextAreaElement>(null);
  const dir = lang.rtl ? "rtl" : "ltr";
  const [polishing, setPolishing] = useState(false);
  const qRef = useRef(q);
  qRef.current = q;
  const lastPolished = useRef("");
  const wasListening = useRef(false);

  const listening = live.listening || rec.status === "recording";
  const lastText = turns[turns.length - 1]?.text ?? "";

  useEffect(() => {
    setMicOk(canDictateLive(lang) || canRecord(serverVoice));
  }, [serverVoice, lang]);
  // Braces matter: newer browsers return a Promise from scrollIntoView(), and an effect must
  // return nothing (or a cleanup function), otherwise React crashes the page.
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [turns.length, lastText.length]);
  // Grow the question box with the text (dictated questions can be long).
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [q]);

  /**
   * Tidies the question in the box: English words become the person's language, and speech
   * mistakes and grammar are fixed. Only replaces the text if the person hasn't changed it since.
   */
  async function polish(text: string) {
    const original = text.trim();
    if (!original || original === lastPolished.current) return;
    lastPolished.current = original;
    setPolishing(true);
    try {
      const r = await apiJson<{ text: string }>("/api/polish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: lang.id, text: original }),
      });
      if (qRef.current.trim() === original && r.text) {
        lastPolished.current = r.text.trim();
        setQ(r.text);
      }
    } catch {
      /* keep the person's own words */
    } finally {
      setPolishing(false);
    }
  }

  // When the person stops speaking, tidy what was heard.
  useEffect(() => {
    if (wasListening.current && !live.listening) polish(qRef.current);
    wasListening.current = live.listening;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live.listening]);

  // Typed English words in another language: translate them after a short pause in typing.
  useEffect(() => {
    if (lang.id === "en" || listening || busy || !/[A-Za-z]{2,}/.test(q)) return;
    const timer = setTimeout(() => polish(q), 1500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, lang.id, listening, busy]);

  function stopMic() {
    if (live.listening) live.stop();
    if (rec.status === "recording") rec.stop();
  }

  function startMic() {
    setErr(null);
    live.clearError();
    speaker.stop();
    // Words appear in the box while speaking. Nothing is sent until Send is pressed.
    live.start(lang, q, setQ, () =>
      // This browser can't do live words for this language: record, then put the text in the box.
      rec.start(lang, (txt) => {
        const joined = (qRef.current.trim() ? qRef.current.trim() + " " : "") + txt;
        setQ(joined);
        polish(joined);
      }),
    );
  }

  async function ask(question: string) {
    const text = question.trim();
    if (!text || busy) return;
    stopMic();
    setErr(null);
    setQ("");
    const userTurn: Turn = { id: `u${Date.now()}`, role: "user", text, lang };
    const answerId = `a${Date.now()}`;
    const history = turns.filter((x) => !x.partial).map((x) => ({ role: x.role, text: x.text }));
    setTurns((x) => [...x, userTurn]);
    setBusy(true);
    const showPartial = (partial: string) =>
      setTurns((x) => {
        const rest = x.filter((y) => y.id !== answerId);
        return partial ? [...rest, { id: answerId, role: "assistant", text: partial, lang, partial: true }] : rest;
      });
    try {
      let res: Response;
      try {
        res = await secureFetch("/api/ask", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ language: lang.id, question: text, context, history }),
        });
      } catch {
        throw new Error("noInternet");
      }
      if (!res.ok || !res.body) {
        const j = (await res.json().catch(() => null)) as { code?: string } | null;
        throw new Error(j?.code ?? (res.status >= 502 && res.status <= 504 ? "errAiBusy" : "errAiGeneric"));
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let answer: Answer | null = null;
      for (let done = false; !done && !answer; ) {
        const chunk = await reader.read();
        done = chunk.done;
        buf += decoder.decode(chunk.value ?? new Uint8Array(), { stream: !done });
        let nl: number;
        while ((nl = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, nl).trim();
          buf = buf.slice(nl + 1);
          if (!line) continue;
          const msg = JSON.parse(line) as AskMsg;
          if (msg.type === "partial") showPartial(msg.text);
          else if (msg.type === "result") answer = msg.data;
          else if (msg.type === "error") throw new Error(msg.code ?? "errAiGeneric");
        }
      }
      if (!answer) throw new Error("connectionClosed");
      const final = answer;
      setTurns((x) => [
        ...x.filter((y) => y.id !== answerId),
        { id: answerId, role: "assistant", text: final.answer, english: final.answer_english, lang },
      ]);
      // Read the answer aloud automatically - many users cannot read.
      speaker.speak(answerId, final.answer, lang);
    } catch (e) {
      const m = (e as Error).message;
      setErr(m === "Failed to fetch" ? "noInternet" : m);
      setTurns((x) => x.filter((y) => y.id !== userTurn.id && y.id !== answerId));
      setQ(text);
    } finally {
      setBusy(false);
    }
  }

  const waitingForFirstWords = busy && turns[turns.length - 1]?.role !== "assistant";
  const micError = live.error ?? rec.error;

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
        <div className="chat" aria-live="polite" aria-busy={busy}>
          {turns.map((x) => (
            <div key={x.id} className={`bubble bubble-${x.role}${x.partial ? " is-writing" : ""}`}>
              <p lang={x.lang.bcp47} dir={x.lang.rtl ? "rtl" : "ltr"}>
                {x.text}
              </p>
              {x.role === "assistant" && !x.partial && (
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
          {waitingForFirstWords && (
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
            className={`btn mic ${listening ? "is-recording" : ""}`}
            aria-label={listening ? t("stopRecording") : t("speakQuestion")}
            aria-pressed={listening}
            disabled={busy || rec.status === "transcribing"}
            onClick={() => (listening ? stopMic() : startMic())}
          >
            {listening ? <StopIcon size={22} /> : rec.status === "transcribing" ? <Spinner size={22} /> : <MicIcon size={22} />}
          </button>
        )}
        <textarea
          ref={boxRef}
          rows={1}
          className={`input ask-input${live.listening ? " is-live" : ""}`}
          value={q}
          onChange={(e) => {
            // Typing takes over from the microphone.
            if (live.listening) live.stop();
            setQ(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              ask(q);
            }
          }}
          placeholder={listening ? t("dictating") : t("questionPlaceholder")}
          lang={lang.bcp47}
          dir={dir}
          maxLength={2000}
          disabled={busy}
          aria-label={t("questionPlaceholder")}
        />
        <button type="submit" className="btn btn-primary" disabled={busy || !q.trim()} aria-label={t("askButton")}>
          {busy ? <Spinner size={20} /> : <SendIcon size={20} />}
        </button>
      </form>
      {polishing && !live.listening && (
        <p className="live-hint" role="status">
          <Spinner size={14} /> {t("polishing")}
        </p>
      )}
      {live.listening && (
        <p className="live-hint" role="status">
          <span className="live-dot" aria-hidden="true" /> {t("dictatingHint")}
        </p>
      )}
      {(err || micError) && <p className="error-text">{tr(err ?? micError)}</p>}
    </section>
  );
}
