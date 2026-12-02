"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getLanguage, LANGUAGES, type Language } from "@/lib/languages";
import { apiJson, getAccessCode, setAccessCode, type AppConfig } from "@/lib/client/api";
import { useSpeaker } from "@/lib/client/speech";
import { SpeakerContext } from "./Speaker";
import ExplainPanel from "./ExplainPanel";
import RightsPanel from "./RightsPanel";
import HelpPanel from "./HelpPanel";

const LANG_KEY = "ns-language";
type Tab = "explain" | "rights" | "help";

export default function App() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [lang, setLang] = useState<Language>(LANGUAGES[0]);
  const [tab, setTab] = useState<Tab>("explain");
  const ttsLanguages = useMemo(() => config?.ttsLanguages ?? [], [config]);
  const speaker = useSpeaker(ttsLanguages);

  const loadConfig = useCallback(async () => {
    try {
      setConfig(await apiJson<AppConfig>("/api/config"));
      setConfigError(null);
    } catch (e) {
      setConfigError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    try {
      const saved = getLanguage(localStorage.getItem(LANG_KEY));
      if (saved) setLang(saved);
    } catch {
      /* ignore */
    }
    loadConfig();
  }, [loadConfig]);

  const chooseLang = (l: Language) => {
    speaker.stop();
    setLang(l);
    try {
      localStorage.setItem(LANG_KEY, l.id);
    } catch {
      /* ignore */
    }
  };

  const needsCode = config?.accessRequired && !config.accessOk;

  return (
    <SpeakerContext.Provider value={speaker}>
      <header className="site-header no-print">
        <div className="wrap header-row">
          <div className="brand">
            <svg viewBox="0 0 64 64" width="36" height="36" aria-hidden>
              <rect width="64" height="64" rx="14" fill="var(--brand)" />
              <path d="M32 12v40M20 52h24M14 22h36" stroke="#f7f3ec" strokeWidth="4" strokeLinecap="round" />
              <path d="M14 22l-7 14h14zM50 22l-7 14h14z" fill="none" stroke="#f2b84b" strokeWidth="3.5" strokeLinejoin="round" />
            </svg>
            <div>
              <div className="brand-name">NyAiSaathi</div>
              <div className="brand-sub">अपने कोर्ट के कागज़ समझें · Understand your court papers</div>
            </div>
          </div>
        </div>
      </header>

      <main className="wrap">
        <section className="lang-section no-print" aria-labelledby="lang-h">
          <h2 id="lang-h" className="section-label">
            Choose language · भाषा चुनें
          </h2>
          <div className="lang-grid" role="radiogroup" aria-labelledby="lang-h">
            {LANGUAGES.map((l) => (
              <button
                key={l.id}
                type="button"
                role="radio"
                aria-checked={l.id === lang.id}
                className={`lang-btn ${l.id === lang.id ? "active" : ""}`}
                onClick={() => chooseLang(l)}
                lang={l.bcp47}
              >
                <span className="lang-native">{l.native}</span>
                {l.id !== "en" && <span className="lang-en">{l.name}</span>}
              </button>
            ))}
          </div>
        </section>

        {configError && (
          <div className="alert alert-error no-print" role="alert">
            Could not reach the server: {configError}{" "}
            <button className="link-btn" onClick={loadConfig}>
              Retry
            </button>
          </div>
        )}
        {config && !config.aiReady && (
          <div className="alert alert-warn no-print" role="alert">
            <strong>Setup needed:</strong> the server has no AI key. Add a free <code>GEMINI_API_KEY</code> (from
            aistudio.google.com) to <code>.env.local</code> (local) or Vercel&apos;s Environment Variables, then restart /
            redeploy.
          </div>
        )}

        {needsCode ? (
          <AccessGate onDone={loadConfig} />
        ) : (
          <>
            <nav className="tabs no-print" role="tablist" aria-label="Sections">
              <TabButton id="explain" tab={tab} setTab={setTab} label="Explain a paper" sub="कागज़ समझें" />
              <TabButton id="rights" tab={tab} setTab={setTab} label="Know your rights" sub="अपने अधिकार" />
              <TabButton id="help" tab={tab} setTab={setTab} label="How to use" sub="कैसे इस्तेमाल करें" />
            </nav>

            {speaker.error && (
              <div className="alert alert-warn no-print" role="status">
                {speaker.error}{" "}
                <button className="link-btn" onClick={speaker.clearError}>
                  Dismiss
                </button>
              </div>
            )}

            <div hidden={tab !== "explain"}>
              <ExplainPanel lang={lang} serverVoice={Boolean(config?.serverStt)} />
            </div>
            {tab === "rights" && <RightsPanel lang={lang} />}
            {tab === "help" && <HelpPanel />}
          </>
        )}
      </main>

      <footer className="site-footer no-print">
        <div className="wrap">
          <p>
            <strong>This is not legal advice.</strong> AI can make mistakes. Always confirm important details with a
            lawyer. Free legal aid: your District Legal Services Authority (DLSA), or call <strong>15100</strong>.
          </p>
          <p className="muted">
            Documents are processed to produce the explanation and are not stored by this app.
            {config?.provider === "gemini" &&
              " This service uses Google Gemini's free tier, so Google may use what is sent to improve its products. Where possible, cover names and addresses before taking the photo."}
          </p>
        </div>
      </footer>
    </SpeakerContext.Provider>
  );
}

function TabButton({
  id,
  tab,
  setTab,
  label,
  sub,
}: {
  id: Tab;
  tab: Tab;
  setTab: (t: Tab) => void;
  label: string;
  sub: string;
}) {
  return (
    <button role="tab" aria-selected={tab === id} className={`tab ${tab === id ? "active" : ""}`} onClick={() => setTab(id)}>
      <span>{label}</span>
      <span className="tab-sub" lang="hi">
        {sub}
      </span>
    </button>
  );
}

function AccessGate({ onDone }: { onDone: () => Promise<void> }) {
  const [code, setCode] = useState(getAccessCode());
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <form
      className="card gate"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setAccessCode(code.trim());
        const res = await apiJson<AppConfig>("/api/config").catch(() => null);
        setBusy(false);
        if (res?.accessOk) await onDone();
        else setErr("That code is not correct.");
      }}
    >
      <h2>Enter access code</h2>
      <p className="muted">This service is provided through legal aid volunteers. Ask your paralegal or DLSA office for the code.</p>
      <input
        className="input"
        type="password"
        autoComplete="off"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        aria-label="Access code"
      />
      {err && <p className="error-text">{err}</p>}
      <button className="btn btn-primary" disabled={busy || !code.trim()}>
        Continue
      </button>
    </form>
  );
}
