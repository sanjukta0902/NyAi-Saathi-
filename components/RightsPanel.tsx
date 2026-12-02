"use client";

import { useEffect, useState } from "react";
import type { Language } from "@/lib/languages";
import type { RightsCard } from "@/lib/rights";
import { apiJson } from "@/lib/client/api";
import { ListenButton } from "./Speaker";
import { Spinner } from "./icons";

// Bump when the English source text changes so stale translations are dropped.
const VERSION = "v1";

export default function RightsPanel({ lang }: { lang: Language }) {
  const [items, setItems] = useState<RightsCard[] | null>(null);
  const [english, setEnglish] = useState<RightsCard[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let alive = true;
    setItems(null);
    setErr(null);
    const key = `ns-rights-${VERSION}-${lang.id}`;
    try {
      const cached = localStorage.getItem(key);
      if (cached) {
        const c = JSON.parse(cached) as { items: RightsCard[]; english?: RightsCard[] };
        setItems(c.items);
        setEnglish(c.english ?? null);
        return;
      }
    } catch {
      /* ignore */
    }
    apiJson<{ items: RightsCard[]; english?: RightsCard[] }>(`/api/rights?lang=${lang.id}`)
      .then((r) => {
        if (!alive) return;
        setItems(r.items);
        setEnglish(r.english ?? null);
        try {
          localStorage.setItem(key, JSON.stringify(r));
        } catch {
          /* ignore */
        }
      })
      .catch((e) => alive && setErr((e as Error).message));
    return () => {
      alive = false;
    };
  }, [lang.id, attempt]);

  return (
    <section className="stack" aria-labelledby="rights-h">
      <div className="card">
        <h2 id="rights-h">Know your rights · अपने अधिकार जानें</h2>
        <p className="muted">
          Short explanations of the most important rights of a person who is arrested or in jail in India. Press
          Listen to hear each one in {lang.name}.
        </p>
      </div>

      {!items && !err && (
        <div className="card row" role="status">
          <Spinner /> <span>Preparing in {lang.name}… (first time only, about a minute)</span>
        </div>
      )}
      {err && (
        <div className="alert alert-error" role="alert">
          {err}{" "}
          <button className="link-btn" onClick={() => setAttempt((a) => a + 1)}>
            Try again
          </button>
        </div>
      )}

      {items && (
        <div className="rights-grid">
          {items.map((c, i) => (
            <article key={c.id} className="card right-card">
              <div className="right-num">{i + 1}</div>
              <h3 lang={lang.bcp47} dir={lang.rtl ? "rtl" : "ltr"}>
                {c.title}
              </h3>
              {english && lang.id !== "en" && <p className="muted small">{english.find((e) => e.id === c.id)?.title}</p>}
              <p lang={lang.bcp47} dir={lang.rtl ? "rtl" : "ltr"} className="right-body">
                {c.body}
              </p>
              <ListenButton id={`right-${c.id}`} text={`${c.title}. ${c.body}`} lang={lang} />
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
