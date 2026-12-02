"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getLanguage, LANGUAGES, type Language } from "@/lib/languages";
import { apiJson, getAccessCode, setAccessCode, type AppConfig } from "@/lib/client/api";
import { useSpeaker } from "@/lib/client/speech";
import { SpeakerContext } from "./Speaker";
import ExplainPanel from "./ExplainPanel";
import RightsPanel from "./RightsPanel";
import HelpPanel from "./HelpPanel";
import {
  CameraIcon,
  FileIcon,
  GlobeIcon,
  HelpIcon,
  PhoneIcon,
  ScaleIcon,
  ShieldIcon,
  SparkleIcon,
  SpeakerIcon,
} from "./icons";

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
      <div className="hero-wrap no-print">
        <header className="site-header">
          <div className="wrap header-row">
            <div className="brand">
              <span className="brand-mark" aria-hidden>
                <svg viewBox="0 0 64 64" width="40" height="40">
                  <rect width="64" height="64" rx="16" fill="#fff" fillOpacity="0.14" />
                  <path d="M32 12v40M20 52h24M14 22h36" stroke="#fff" strokeWidth="4" strokeLinecap="round" />
                  <path d="M14 22l-7 14h14zM50 22l-7 14h14z" fill="#f6b73c" stroke="#f6b73c" strokeWidth="3" strokeLinejoin="round" />
                </svg>
              </span>
              <div>
                <div className="brand-name">
                  Ny<span className="brand-ai">Ai</span>Saathi
                </div>
                <div className="brand-sub">न्याय का साथी · Your justice companion</div>
              </div>
            </div>
            <a className="helpline" href="tel:15100" aria-label="Call free legal aid helpline 15100">
              <PhoneIcon size={18} />
              <span>
                <small>Free legal aid</small>
                <strong>15100</strong>
              </span>
            </a>
          </div>
        </header>

        <section className="hero wrap" aria-labelledby="hero-h">
          <div className="hero-copy">
            <p className="hero-kicker">
              <SparkleIcon size={16} /> Free · 13 Indian languages · With voice
            </p>
            <h1 id="hero-h">
              Understand your court papers,
              <span className="hero-accent"> in your own language.</span>
            </h1>
            <p className="hero-hindi" lang="hi">
              बेल ऑर्डर, चार्जशीट या कोई भी कोर्ट का कागज़ — अपनी भाषा में समझें और सुनें।
            </p>
            <ol className="hero-steps" aria-label="How it works">
              <li>
                <span className="step-icon">
                  <CameraIcon size={22} />
                </span>
                <span>
                  Take a photo<small lang="hi">फ़ोटो लें</small>
                </span>
              </li>
              <li>
                <span className="step-icon">
                  <SparkleIcon size={22} />
                </span>
                <span>
                  Get it explained<small lang="hi">समझें</small>
                </span>
              </li>
              <li>
                <span className="step-icon">
                  <SpeakerIcon size={22} />
                </span>
                <span>
                  Listen<small lang="hi">सुनें</small>
                </span>
              </li>
            </ol>
          </div>
          <HeroArt />
        </section>
      </div>

      <main className="wrap main">
        <section className="card lang-section no-print" aria-labelledby="lang-h">
          <h2 id="lang-h" className="section-label">
            <span className="label-icon">
              <GlobeIcon size={18} />
            </span>
            Choose your language · अपनी भाषा चुनें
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
              <TabButton id="explain" tab={tab} setTab={setTab} label="Explain a paper" sub="कागज़ समझें" icon={<FileIcon size={20} />} />
              <TabButton id="rights" tab={tab} setTab={setTab} label="Know your rights" sub="अपने अधिकार" icon={<ShieldIcon size={20} />} />
              <TabButton id="help" tab={tab} setTab={setTab} label="How to use" sub="कैसे इस्तेमाल करें" icon={<HelpIcon size={20} />} />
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
          <div className="footer-cta">
            <ScaleIcon size={28} />
            <div>
              <strong>Every person in custody has the right to a free lawyer.</strong>
              <span lang="hi">हिरासत में हर व्यक्ति को मुफ़्त वकील का अधिकार है।</span>
            </div>
            <a className="btn btn-accent" href="tel:15100">
              <PhoneIcon size={18} /> Call 15100
            </a>
          </div>
          <p>
            <strong>This is not legal advice.</strong> AI can make mistakes. Always confirm important details with a
            lawyer or your District Legal Services Authority (DLSA).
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
  icon,
}: {
  id: Tab;
  tab: Tab;
  setTab: (t: Tab) => void;
  label: string;
  sub: string;
  icon: React.ReactNode;
}) {
  return (
    <button role="tab" aria-selected={tab === id} className={`tab ${tab === id ? "active" : ""}`} onClick={() => setTab(id)}>
      <span className="tab-icon">{icon}</span>
      <span className="tab-text">
        <span>{label}</span>
        <span className="tab-sub" lang="hi">
          {sub}
        </span>
      </span>
    </button>
  );
}

/** Illustration: a court paper turning into speech. Purely decorative. */
function HeroArt() {
  return (
    <div className="hero-art" aria-hidden>
      <svg viewBox="0 0 320 280" width="100%" height="100%">
        <defs>
          <linearGradient id="paper" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#f3efe6" />
          </linearGradient>
          <linearGradient id="bubble" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#f6b73c" />
            <stop offset="1" stopColor="#f08a24" />
          </linearGradient>
        </defs>
        <circle cx="170" cy="140" r="120" fill="#ffffff" fillOpacity="0.07" />
        <circle cx="170" cy="140" r="82" fill="#ffffff" fillOpacity="0.07" />
        {/* paper */}
        <g transform="rotate(-6 120 140)">
          <rect x="52" y="48" width="140" height="180" rx="12" fill="url(#paper)" />
          <rect x="70" y="70" width="70" height="9" rx="4.5" fill="#0d4f45" />
          <rect x="70" y="92" width="104" height="6" rx="3" fill="#c9c2b4" />
          <rect x="70" y="106" width="96" height="6" rx="3" fill="#c9c2b4" />
          <rect x="70" y="120" width="104" height="6" rx="3" fill="#c9c2b4" />
          <rect x="70" y="134" width="80" height="6" rx="3" fill="#c9c2b4" />
          <rect x="70" y="156" width="104" height="6" rx="3" fill="#c9c2b4" />
          <rect x="70" y="170" width="90" height="6" rx="3" fill="#c9c2b4" />
          <circle cx="160" cy="203" r="13" fill="none" stroke="#d9534f" strokeWidth="3" />
          <path d="M154 203h12M160 197v12" stroke="#d9534f" strokeWidth="2.5" strokeLinecap="round" />
        </g>
        {/* speech bubble with local script */}
        <g>
          <path d="M178 120h112a16 16 0 0 1 16 16v54a16 16 0 0 1-16 16h-62l-22 20v-20h-28a16 16 0 0 1-16-16v-54a16 16 0 0 1 16-16z" fill="url(#bubble)" />
          <text x="234" y="160" textAnchor="middle" fontFamily="var(--font)" fontWeight="800" fontSize="30" fill="#3b1f00">
            जमानत
          </text>
          <text x="234" y="188" textAnchor="middle" fontFamily="var(--font)" fontWeight="600" fontSize="15" fill="#5a3200">
            = bail
          </text>
        </g>
        {/* sound waves */}
        <g stroke="#ffffff" strokeWidth="5" strokeLinecap="round" fill="none" className="hero-waves">
          <path d="M262 70a24 24 0 0 1 0 34" />
          <path d="M276 58a42 42 0 0 1 0 58" />
          <path d="M290 46a60 60 0 0 1 0 82" />
        </g>
        <circle cx="244" cy="87" r="14" fill="#ffffff" />
        <path d="M238 82v10h5l7 6V76l-7 6z" fill="#0d4f45" />
      </svg>
    </div>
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
