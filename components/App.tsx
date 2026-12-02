"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DEFAULT_LANGUAGE_ID, getLanguage, LANGUAGES, type Language } from "@/lib/languages";
import { EN_DICT, loadDict, type Dict, type UiKey } from "@/lib/i18n";
import { apiJson, getAccessCode, setAccessCode, type AppConfig } from "@/lib/client/api";
import { useSpeaker, type Segment } from "@/lib/client/speech";
import { I18nContext, makeI18n, useI18n } from "./I18n";
import { PageVoiceButton, SpeakerContext } from "./Speaker";
import ExplainPanel, { type ExplainActions } from "./ExplainPanel";
import RightsPanel from "./RightsPanel";
import HelpPanel, { HELP_KEYS } from "./HelpPanel";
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
  Spinner,
  StopIcon,
} from "./icons";

const LANG_KEY = "ns-language";
type Tab = "explain" | "rights" | "help";

const seg = (dict: Dict, key: UiKey): Segment => ({ key: `ui.${key}`, text: dict.ui[key] });

export default function App() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [configError, setConfigError] = useState<string | null>(null);
  const [lang, setLang] = useState<Language>(getLanguage(DEFAULT_LANGUAGE_ID)!);
  const [dict, setDict] = useState<Dict>(EN_DICT);
  const [tab, setTab] = useState<Tab>("explain");
  const [resultSpeech, setResultSpeech] = useState<Segment[] | null>(null);
  const explainActions = useRef<ExplainActions | null>(null);
  const ttsLanguages = useMemo(() => config?.ttsLanguages ?? [], [config]);
  const speaker = useSpeaker(ttsLanguages, dict.version);
  const i18n = useMemo(() => makeI18n(lang, dict), [lang, dict]);
  const { t } = i18n;

  const loadConfig = useCallback(async () => {
    try {
      setConfig(await apiJson<AppConfig>("/api/config"));
      setConfigError(null);
    } catch (e) {
      setConfigError((e as Error).message);
    }
  }, []);

  // Restore the saved language and load its text.
  useEffect(() => {
    let saved: Language | undefined;
    try {
      saved = getLanguage(localStorage.getItem(LANG_KEY));
    } catch {
      /* ignore */
    }
    const l = saved ?? getLanguage(DEFAULT_LANGUAGE_ID)!;
    setLang(l);
    loadDict(l.id).then(setDict);
    loadConfig();
  }, [loadConfig]);

  // Whole page follows the language: text direction and the lang attribute (for fonts and screen readers).
  useEffect(() => {
    document.documentElement.lang = lang.bcp47;
    document.documentElement.dir = lang.rtl ? "rtl" : "ltr";
  }, [lang]);

  const chooseLang = (l: Language) => {
    speaker.stop();
    setLang(l);
    try {
      localStorage.setItem(LANG_KEY, l.id);
    } catch {
      /* ignore */
    }
    // Greet the person by voice in their language: many users cannot read.
    loadDict(l.id).then((d) => {
      setDict(d);
      speaker.speak("greeting", [seg(d, "greeting")], l, { restart: true, version: d.version });
    });
  };

  // What the big floating Listen button reads on each screen.
  const pageSegments = useMemo<Segment[]>(() => {
    if (tab === "rights") {
      return [seg(dict, "rightsTitle"), seg(dict, "rightsIntro"), ...dict.rights.map((r) => ({ key: `rights.${r.id}`, text: `${r.title}. ${r.body}` }))];
    }
    if (tab === "help") return HELP_KEYS.map((k) => seg(dict, k));
    return resultSpeech ?? [seg(dict, "pageExplainIntro")];
  }, [tab, dict, resultSpeech]);

  const needsCode = config?.accessRequired && !config.accessOk;

  return (
    <I18nContext.Provider value={i18n}>
      <SpeakerContext.Provider value={speaker}>
        <div className="hero-wrap no-print">
          <header className="site-header">
            <div className="wrap header-row">
              <div className="brand">
                <picture>
                  <source srcSet="/logo-mark-dark.png" media="(prefers-color-scheme: dark)" />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img className="brand-logo" src="/logo-mark.png" alt="" width={228} height={162} />
                </picture>
                <div>
                  <div className="brand-name" dir="ltr">
                    <picture>
                      <source srcSet="/logo-wordmark-dark.png" media="(prefers-color-scheme: dark)" />
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img className="brand-wordmark" src="/logo-wordmark.png" alt="NyAiSaathi" width={473} height={87} />
                    </picture>
                  </div>
                  <div className="brand-sub">{t("brandSub")}</div>
                </div>
              </div>
              <a className="helpline" href="tel:15100" aria-label={t("helplineAria")}>
                <PhoneIcon size={18} />
                <span>
                  <small>{t("helplineLabel")}</small>
                  <strong>15100</strong>
                </span>
              </a>
            </div>
          </header>

          <section className="hero wrap" aria-labelledby="hero-h">
            <div className="hero-copy">
              <p className="hero-kicker">
                <SparkleIcon size={16} /> {t("heroKicker")}
              </p>
              <h1 id="hero-h">
                {t("heroTitle1")}
                <span className="hero-accent"> {t("heroTitle2")}</span>
              </h1>
              <p className="hero-hindi">{t("heroSub")}</p>
              <ol className="hero-steps" aria-label={t("howItWorks")}>
                <li>
                  <button
                    type="button"
                    className="hero-step"
                    onClick={() => {
                      setTab("explain");
                      explainActions.current?.takePhoto();
                    }}
                  >
                    <span className="step-icon">
                      <CameraIcon size={22} />
                    </span>
                    <span>{t("stepPhoto")}</span>
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className="hero-step"
                    onClick={() => {
                      setTab("explain");
                      // Let the Explain screen become visible before scrolling to it.
                      requestAnimationFrame(() => explainActions.current?.explainOrGuide());
                    }}
                  >
                    <span className="step-icon">
                      <SparkleIcon size={22} />
                    </span>
                    <span>{t("stepExplain")}</span>
                  </button>
                </li>
                <li>
                  <button
                    type="button"
                    className={`hero-step ${speaker.playingId === "page" ? "is-playing" : ""}`}
                    onClick={() => speaker.speak("page", pageSegments, lang)}
                    aria-pressed={speaker.playingId === "page"}
                  >
                    <span className="step-icon">
                      {speaker.loadingId === "page" ? (
                        <Spinner size={22} />
                      ) : speaker.playingId === "page" ? (
                        <StopIcon size={22} />
                      ) : (
                        <SpeakerIcon size={22} />
                      )}
                    </span>
                    <span>
                      {speaker.playingId === "page" ? t("stop") : speaker.loadingId === "page" ? t("loading") : t("stepListen")}
                    </span>
                  </button>
                </li>
              </ol>
            </div>
            <HeroArt word={t("secBail")} />
          </section>
        </div>

        <main className="wrap main">
          <section className="card lang-section no-print" aria-labelledby="lang-h">
            <h2 id="lang-h" className="section-label">
              <span className="label-icon">
                <GlobeIcon size={18} />
              </span>
              {t("chooseLanguage")}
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
                  dir={l.rtl ? "rtl" : "ltr"}
                >
                  <span className="lang-native">{l.native}</span>
                  {l.id !== "en" && (
                    <span className="lang-en" lang="en" dir="ltr">
                      {l.name}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </section>

          {configError && (
            <div className="alert alert-error no-print" role="alert">
              {t("serverError")}{" "}
              <button className="link-btn" onClick={loadConfig}>
                {t("retry")}
              </button>
            </div>
          )}
          {config && !config.aiReady && (
            <div className="alert alert-warn no-print" role="alert" lang="en" dir="ltr">
              <strong>Setup needed:</strong> the server has no AI key. Add a free <code>GEMINI_API_KEY</code> (from
              aistudio.google.com) to <code>.env.local</code> (local) or Vercel&apos;s Environment Variables, then restart /
              redeploy.
            </div>
          )}

          {needsCode ? (
            <AccessGate onDone={loadConfig} />
          ) : (
            <>
              <nav className="tabs no-print" role="tablist" aria-label={t("howItWorks")}>
                <TabButton id="explain" tab={tab} setTab={setTab} label={t("tabExplain")} icon={<FileIcon size={20} />} />
                <TabButton id="rights" tab={tab} setTab={setTab} label={t("tabRights")} icon={<ShieldIcon size={20} />} />
                <TabButton id="help" tab={tab} setTab={setTab} label={t("tabHelp")} icon={<HelpIcon size={20} />} />
              </nav>

              {speaker.error && (
                <div className="alert alert-warn no-print" role="status">
                  {i18n.tr(speaker.error)}{" "}
                  <button className="link-btn" onClick={speaker.clearError}>
                    {t("dismiss")}
                  </button>
                </div>
              )}

              <div hidden={tab !== "explain"}>
                <ExplainPanel
                  serverVoice={Boolean(config?.serverStt)}
                  onResultSpeech={setResultSpeech}
                  actionsRef={explainActions}
                />
              </div>
              {tab === "rights" && <RightsPanel />}
              {tab === "help" && <HelpPanel />}
            </>
          )}
        </main>

        <footer className="site-footer no-print">
          <div className="wrap">
            <div className="footer-cta">
              <ScaleIcon size={28} />
              <div>
                <strong>{t("footerRight")}</strong>
              </div>
              <a className="btn btn-accent" href="tel:15100">
                <PhoneIcon size={18} /> {t("callHelpline")}
              </a>
            </div>
            <p>{t("notAdvice")}</p>
            <p className="muted">
              {t("privacyNote")} {config?.provider === "gemini" && t("geminiNote")}
            </p>
          </div>
        </footer>

        {!needsCode && <PageVoiceButton segments={pageSegments} lang={lang} />}
      </SpeakerContext.Provider>
    </I18nContext.Provider>
  );
}

function TabButton({
  id,
  tab,
  setTab,
  label,
  icon,
}: {
  id: Tab;
  tab: Tab;
  setTab: (t: Tab) => void;
  label: string;
  icon: React.ReactNode;
}) {
  return (
    <button role="tab" aria-selected={tab === id} className={`tab ${tab === id ? "active" : ""}`} onClick={() => setTab(id)}>
      <span className="tab-icon">{icon}</span>
      <span className="tab-text">
        <span>{label}</span>
      </span>
    </button>
  );
}

/** Illustration: a court paper turning into speech. Purely decorative. */
function HeroArt({ word }: { word: string }) {
  const short = word.length > 10 ? word.slice(0, 10) : word;
  return (
    <div className="hero-art" aria-hidden>
      <svg viewBox="0 0 320 280" width="100%" height="100%">
        <defs>
          <linearGradient id="paper" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#f3efe6" />
          </linearGradient>
          <linearGradient id="bubble" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#c2334c" />
            <stop offset="1" stopColor="#a6233a" />
          </linearGradient>
        </defs>
        <circle cx="170" cy="140" r="120" fill="#ffffff" fillOpacity="0.07" />
        <circle cx="170" cy="140" r="82" fill="#ffffff" fillOpacity="0.07" />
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
        <g>
          <path d="M178 120h112a16 16 0 0 1 16 16v54a16 16 0 0 1-16 16h-62l-22 20v-20h-28a16 16 0 0 1-16-16v-54a16 16 0 0 1 16-16z" fill="url(#bubble)" />
          <text x="234" y="162" textAnchor="middle" fontFamily="var(--font)" fontWeight="800" fontSize="26" fill="#ffffff">
            {short}
          </text>
          <text x="234" y="188" textAnchor="middle" fontFamily="var(--font)" fontWeight="600" fontSize="15" fill="#ffe8eb">
            = bail
          </text>
        </g>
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
  const { t } = useI18n();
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
        else setErr(t("accessWrong"));
      }}
    >
      <h2>{t("accessTitle")}</h2>
      <p className="muted">{t("accessText")}</p>
      <input
        className="input"
        type="password"
        autoComplete="off"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        aria-label={t("accessTitle")}
      />
      {err && <p className="error-text">{err}</p>}
      <button className="btn btn-primary" disabled={busy || !code.trim()}>
        {t("continue")}
      </button>
    </form>
  );
}
