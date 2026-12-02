"use client";

import { useEffect, useRef, useState } from "react";
import type { Language } from "@/lib/languages";
import type { Answer } from "@/lib/schemas";
import { apiJson } from "@/lib/client/api";
import { canRecord, useRecorder } from "@/lib/client/speech";
import { ListenButton, useSpeakerContext } from "./Speaker";
import { MicIcon, SendIcon, Spinner, StopIcon } from "./icons";

type Turn = { id: string; role: "user" | "assistant"; text: string; english?: string; lang: Language };

const EXAMPLES = [
  "What is a surety? · ज़मानती कौन होता है?",
  "When is my next court date? · अगली तारीख कब है?",
  "Can I get bail if I cannot pay? · पैसे नहीं हैं तो ज़मानत कैसे मिलेगी?",
];

export default function AskPanel({ lang, serverVoice, context }: { lang: Language; serverVoice: boolean; context: string }) {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [micOk, setMicOk] = useState(false);
  const rec = useRecorder(serverVoice);
  const speaker = useSpeakerContext();
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => setMicOk(canRecord(serverVoice)), [serverVoice]);
  useEffect(() => endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), [turns.length]);

  async function ask(question: string) {
    const text = question.trim();
    if (!text || busy) return;
    setErr(null);
    setQ("");
    const userTurn: Turn = { id: `u${Date.now()}`, role: "user", text, lang };
    const history = turns.map((t) => ({ role: t.role, text: t.text }));
    setTurns((t) => [...t, userTurn]);
    setBusy(true);
    try {
      const a = await apiJson<Answer>("/api/ask", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ language: lang.id, question: text, context, history }),
      });
      const id = `a${Date.now()}`;
      setTurns((t) => [...t, { id, role: "assistant", text: a.answer, english: a.answer_english, lang }]);
      // Read the answer aloud automatically - many users cannot read.
      speaker.speak(id, a.answer, lang);
    } catch (e) {
      setErr((e as Error).message);
      setTurns((t) => t.filter((x) => x.id !== userTurn.id));
      setQ(text);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card no-print" aria-labelledby="ask-h">
      <h2 id="ask-h" className="step-h">
        <span className="step-num step-num-alt">{context ? "3" : "?"}</span>
        <span>
          {context ? "Ask a question about this paper" : "Ask a question"} <small lang="hi">सवाल पूछें</small>
        </span>
      </h2>
      <p className="muted">
        Type or speak in {lang.name}. The answer will be read aloud.
        {!context && " You can also ask general questions about bail and your rights."}
      </p>

      {turns.length > 0 && (
        <div className="chat" aria-live="polite">
          {turns.map((t) => (
            <div key={t.id} className={`bubble bubble-${t.role}`}>
              <p lang={t.lang.bcp47} dir={t.lang.rtl ? "rtl" : "ltr"}>
                {t.text}
              </p>
              {t.role === "assistant" && (
                <>
                  {t.english && t.lang.id !== "en" && (
                    <details className="small">
                      <summary>English</summary>
                      <p className="english">{t.english}</p>
                    </details>
                  )}
                  <ListenButton id={t.id} text={t.text} lang={t.lang} />
                </>
              )}
            </div>
          ))}
          {busy && (
            <div className="bubble bubble-assistant row">
              <Spinner size={16} /> <span className="muted">Thinking…</span>
            </div>
          )}
          <div ref={endRef} />
        </div>
      )}

      {turns.length === 0 && (
        <div className="examples">
          {EXAMPLES.map((ex) => (
            <button key={ex} type="button" className="chip" onClick={() => ask(ex.split(" · ")[lang.id === "hi" ? 1 : 0])} disabled={busy}>
              {ex}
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
            aria-label={rec.status === "recording" ? "Stop recording" : "Speak your question"}
            disabled={busy || rec.status === "transcribing"}
            onClick={() =>
              rec.status === "recording"
                ? rec.stop()
                : (speaker.stop(),
                  rec.start(lang, (t) => {
                    if (serverVoice) ask(t);
                    else setQ((prev) => (prev ? prev + " " : "") + t);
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
          placeholder={rec.status === "recording" ? "Listening… press ■ when done" : `Your question in ${lang.name}…`}
          lang={lang.bcp47}
          dir={lang.rtl ? "rtl" : "ltr"}
          maxLength={2000}
          disabled={busy}
          aria-label="Your question"
        />
        <button className="btn btn-primary" disabled={busy || !q.trim()} aria-label="Ask">
          {busy ? <Spinner size={20} /> : <SendIcon size={20} />}
        </button>
      </form>
      {(err || rec.error) && <p className="error-text">{err ?? rec.error}</p>}
    </section>
  );
}
