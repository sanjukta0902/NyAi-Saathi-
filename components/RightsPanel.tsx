"use client";

import { useI18n } from "./I18n";
import { ListenButton } from "./Speaker";

export default function RightsPanel() {
  const { t, lang, dict } = useI18n();
  return (
    <section className="stack" aria-labelledby="rights-h">
      <div className="card">
        <h2 id="rights-h">{t("rightsTitle")}</h2>
        <p className="muted">{t("rightsIntro")}</p>
      </div>

      <div className="rights-grid">
        {dict.rights.map((c, i) => (
          <article key={c.id} className="card right-card">
            <div className="right-num">{i + 1}</div>
            <h3>{c.title}</h3>
            <p className="right-body">{c.body}</p>
            <ListenButton id={`right-${c.id}`} text={[{ key: `rights.${c.id}`, text: `${c.title}. ${c.body}` }]} lang={lang} />
          </article>
        ))}
      </div>
    </section>
  );
}
