"use client";

import { useState } from "react";
import type { UiKey } from "@/lib/i18n";
import type { Language } from "@/lib/languages";
import type { DocumentCategory, Explanation } from "@/lib/schemas";
import { useI18n } from "./I18n";
import { ListenButton } from "./Speaker";
import { PrintIcon } from "./icons";

type Bi = { local: string; english: string };

const BAIL_LABEL: Record<Explanation["bail"]["status"], { key: UiKey; tone: string }> = {
  granted: { key: "bailGranted", tone: "good" },
  rejected: { key: "bailRejected", tone: "bad" },
  pending: { key: "bailPending", tone: "warn" },
  not_applicable: { key: "bailNone", tone: "neutral" },
  unclear: { key: "bailUnclear", tone: "warn" },
};

const CATEGORY_LABEL: Record<DocumentCategory, { key: UiKey; tone: string }> = {
  bail_order: { key: "catBailOrder", tone: "good" },
  bail_rejection: { key: "catBailRejection", tone: "bad" },
  bail_bond: { key: "catBailBond", tone: "neutral" },
  remand_order: { key: "catRemandOrder", tone: "warn" },
  charge_sheet: { key: "catChargeSheet", tone: "warn" },
  fir: { key: "catFir", tone: "neutral" },
  summons: { key: "catSummons", tone: "warn" },
  warrant: { key: "catWarrant", tone: "bad" },
  judgment: { key: "catJudgment", tone: "warn" },
  court_notice: { key: "catCourtNotice", tone: "neutral" },
  prison_document: { key: "catPrisonDocument", tone: "neutral" },
  other_legal: { key: "catOtherLegal", tone: "neutral" },
  not_legal: { key: "catNotLegal", tone: "neutral" },
};

export default function ResultView({
  data,
  lang,
  onReexplain,
}: {
  data: Explanation;
  /** Language the explanation was written in (screen labels follow the chosen language). */
  lang: Language;
  onReexplain: (correctedText: string) => void;
}) {
  const { t } = useI18n();
  const [showEnglish, setShowEnglish] = useState(false);
  const [editing, setEditing] = useState(false);
  const [ocrText, setOcrText] = useState(data.extracted_text);
  const [copied, setCopied] = useState(false);
  const dir = lang.rtl ? "rtl" : "ltr";
  const L = (b: Bi) => b.local || b.english;

  const fullText = [
    L(data.summary),
    data.bail.status !== "not_applicable" ? L(data.bail.explanation) : "",
    ...data.amounts.map((a) => `${L(a.what)}: ${a.amount}.`),
    ...data.conditions.map((c) => L(c.meaning)),
    ...data.important_dates.map((d) => `${d.date}: ${L(d.what)}`),
    ...data.next_steps.map(L),
  ]
    .filter(Boolean)
    .join(" ");
  const spoken = data.spoken_script?.trim() || fullText;

  const bail = BAIL_LABEL[data.bail.status];
  const category = CATEGORY_LABEL[data.category] ?? CATEGORY_LABEL.other_legal;
  const importantMissing = data.missing_info.filter((m) => m.severity === "important").length;

  async function copyQuestions() {
    const text = data.lawyer_questions
      .map((q, i) => `${i + 1}. ${q.question.english}${lang.id !== "en" ? `\n   (${q.question.local})` : ""}`)
      .join("\n");
    try {
      await navigator.clipboard.writeText(`Questions for the lawyer\n\n${text}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      /* clipboard blocked */
    }
  }
  const caseRows: [UiKey, string][] = (
    [
      ["caseCourt", data.case_details.court],
      ["caseNumber", data.case_details.case_number],
      ["caseFir", data.case_details.fir_number],
      ["casePoliceStation", data.case_details.police_station],
      ["caseDate", data.case_details.order_date],
      ["caseJudge", data.case_details.judge],
    ] as [UiKey, string][]
  ).filter(([, v]) => v);

  return (
    <article id="result" className="card result" aria-labelledby="result-h">
      <div className="result-head">
        <div>
          <p className="eyebrow">
            {t("explanationLabel")} · {lang.native}
          </p>
          <div className="row wrap-row category-row">
            <span className={`badge badge-${category.tone} badge-sm`}>{t(category.key)}</span>
            {data.category_confidence !== "high" && (
              <span className="muted small">{t(data.category_confidence === "low" ? "confidenceLow" : "confidenceMedium")}</span>
            )}
          </div>
          <h2 id="result-h" lang={lang.bcp47} dir={dir}>
            {L(data.document_type)}
          </h2>
          {showEnglish && lang.id !== "en" && (
            <p className="muted small" lang="en" dir="ltr">
              {data.document_type.english}
            </p>
          )}
        </div>
        <div className="row wrap-row no-print">
          <label className="toggle">
            <input type="checkbox" checked={showEnglish} onChange={(e) => setShowEnglish(e.target.checked)} />
            <span>{t("showEnglish")}</span>
          </label>
          <button type="button" className="btn btn-ghost" onClick={() => window.print()}>
            <PrintIcon size={18} /> <span>{t("print")}</span>
          </button>
        </div>
      </div>

      {(!data.readable || data.category === "not_legal") && (
        <div className="alert alert-warn" role="alert">
          {!data.readable ? t("hardToRead") : t("notLegal")}
        </div>
      )}

      <div className="voice-card no-print">
        <div className="voice-text">
          <strong>{t("hearExplanation")}</strong>
          <span>{t("hearHint")}</span>
        </div>
        <ListenButton id="spoken" text={spoken} lang={lang} label={t("play")} big />
      </div>

      {data.key_points.length > 0 && (
        <section className="r-section key-points" aria-label={t("mostImportant")}>
          <h3>{t("mostImportant")}</h3>
          <ol className="list numbered">
            {data.key_points.map((k, i) => (
              <li key={i} className="list-item key-point">
                <BiText b={k} lang={lang} showEnglish={showEnglish} id={`key-${i}`} large />
              </li>
            ))}
          </ol>
        </section>
      )}

      {importantMissing > 0 && (
        <a href="#missing" className="alert alert-warn missing-jump no-print">
          {t("missingJump", { n: importantMissing })}
        </a>
      )}

      {data.bail.status !== "not_applicable" && (
        <Section title={t("secBail")}>
          <div className={`badge badge-${bail.tone}`}>{t(bail.key)}</div>
          <BiText b={data.bail.explanation} lang={lang} showEnglish={showEnglish} id="bail" />
        </Section>
      )}

      <Section title={t("secSummary")}>
        <BiText b={data.summary} lang={lang} showEnglish={showEnglish} id="summary" large />
      </Section>

      {data.amounts.length > 0 && (
        <Section title={t("secAmounts")}>
          <ul className="list">
            {data.amounts.map((a, i) => (
              <li key={i} className="list-item">
                <div className="amount" dir="ltr">
                  {a.amount}
                </div>
                <BiText b={a.what} lang={lang} showEnglish={showEnglish} id={`amt-${i}`} suffix={`: ${a.amount}`} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {data.conditions.length > 0 && (
        <Section title={t("secConditions")}>
          <ol className="list numbered">
            {data.conditions.map((c, i) => (
              <li key={i} className="list-item">
                <BiText b={c.meaning} lang={lang} showEnglish={showEnglish} id={`cond-${i}`} />
                {showEnglish && c.original && (
                  <p className="original" lang="en" dir="ltr">
                    “{c.original}”
                  </p>
                )}
              </li>
            ))}
          </ol>
        </Section>
      )}

      {data.important_dates.length > 0 && (
        <Section title={t("secDates")}>
          <ul className="list">
            {data.important_dates.map((d, i) => (
              <li key={i} className="list-item">
                <div className="date" dir="ltr">
                  {d.date}
                </div>
                <BiText b={d.what} lang={lang} showEnglish={showEnglish} id={`date-${i}`} prefix={`${d.date}: `} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {data.next_steps.length > 0 && (
        <Section title={t("secNext")}>
          <ol className="list numbered">
            {data.next_steps.map((s, i) => (
              <li key={i} className="list-item">
                <BiText b={s} lang={lang} showEnglish={showEnglish} id={`step-${i}`} />
              </li>
            ))}
          </ol>
        </Section>
      )}

      {data.missing_info.length > 0 && (
        <section className="r-section" id="missing">
          <h3>{t("secMissing")}</h3>
          <ul className="list">
            {data.missing_info.map((m, i) => (
              <li key={i} className={`list-item ${m.severity === "important" ? "missing-important" : ""}`}>
                {m.severity === "important" && <span className="badge badge-bad badge-sm">{t("important")}</span>}
                <BiText b={m.item} lang={lang} showEnglish={showEnglish} id={`miss-${i}`} />
                <p className="why" lang={lang.bcp47} dir={dir}>
                  {L(m.why_it_matters)}
                </p>
                {showEnglish && lang.id !== "en" && (
                  <p className="english" lang="en" dir="ltr">
                    {m.why_it_matters.english}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}

      {data.lawyer_questions.length > 0 && (
        <section className="r-section">
          <div className="row wrap-row section-head">
            <h3>{t("secQuestions")}</h3>
            <button type="button" className="btn btn-ghost no-print" onClick={copyQuestions}>
              {copied ? t("copied") : t("copyForLawyer")}
            </button>
          </div>
          <p className="muted small">{t("questionsHint")}</p>
          <ol className="list numbered">
            {data.lawyer_questions.map((q, i) => (
              <li key={i} className="list-item">
                <BiText b={q.question} lang={lang} showEnglish={lang.id !== "en"} id={`q-${i}`} />
                <p className="why" lang={lang.bcp47} dir={dir}>
                  {L(q.why)}
                </p>
              </li>
            ))}
          </ol>
        </section>
      )}

      {data.charges.length > 0 && (
        <Section title={t("secCharges")}>
          <ul className="list">
            {data.charges.map((c, i) => (
              <li key={i} className="list-item">
                <div className="row wrap-row">
                  <strong dir="ltr">
                    {c.section}
                    {c.law ? `, ${c.law}` : ""}
                  </strong>
                  {c.bailable !== "unknown" && (
                    <span className={`badge badge-${c.bailable === "bailable" ? "good" : "warn"} badge-sm`}>
                      {c.bailable === "bailable" ? t("bailable") : t("nonBailable")}
                    </span>
                  )}
                </div>
                <BiText b={c.plain_meaning} lang={lang} showEnglish={showEnglish} id={`charge-${i}`} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {data.terms.length > 0 && (
        <Section title={t("secTerms")}>
          <dl className="terms">
            {data.terms.map((term, i) => (
              <div key={i} className="term">
                <dt>{term.term}</dt>
                <dd>
                  <BiText b={term.meaning} lang={lang} showEnglish={showEnglish} id={`term-${i}`} prefix={`${term.term}: `} />
                </dd>
              </div>
            ))}
          </dl>
        </Section>
      )}

      {data.warnings.length > 0 && (
        <Section title={t("secWarnings")}>
          <ul className="list warn-list">
            {data.warnings.map((w, i) => (
              <li key={i} className="list-item">
                <BiText b={w} lang={lang} showEnglish={showEnglish} id={`warn-${i}`} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {caseRows.length > 0 && (
        <Section title={t("secCase")}>
          <table className="case-table">
            <tbody>
              {caseRows.map(([k, v]) => (
                <tr key={k}>
                  <th scope="row">{t(k)}</th>
                  <td lang="en" dir="ltr">
                    {v}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}

      {data.extracted_text && (
        <details className="original-text" open={!data.readable || undefined}>
          <summary>{t("ocrTitle")}</summary>
          <p className="muted small no-print">{t("ocrHint")}</p>
          {editing ? (
            <>
              <textarea
                className="input textarea"
                rows={14}
                value={ocrText}
                onChange={(e) => setOcrText(e.target.value)}
                aria-label={t("ocrTitle")}
                lang="en"
                dir="ltr"
              />
              <div className="row wrap-row no-print" style={{ marginTop: 8 }}>
                <button type="button" className="btn btn-primary" disabled={!ocrText.trim()} onClick={() => onReexplain(ocrText)}>
                  {t("explainAgain")}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setOcrText(data.extracted_text);
                    setEditing(false);
                  }}
                >
                  {t("cancel")}
                </button>
              </div>
            </>
          ) : (
            <>
              <pre lang="en" dir="ltr">
                {data.extracted_text}
              </pre>
              <button type="button" className="btn no-print" onClick={() => setEditing(true)}>
                {t("correctText")}
              </button>
            </>
          )}
        </details>
      )}

      <p className="disclaimer">{t("disclaimer")}</p>
    </article>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="r-section">
      <h3>{title}</h3>
      {children}
    </section>
  );
}

function BiText({
  b,
  lang,
  showEnglish,
  id,
  large,
  prefix = "",
  suffix = "",
}: {
  b: Bi;
  lang: Language;
  showEnglish: boolean;
  id: string;
  large?: boolean;
  prefix?: string;
  suffix?: string;
}) {
  const local = b.local || b.english;
  return (
    <div className="bi">
      <div className="bi-row">
        <p className={large ? "local large" : "local"} lang={lang.bcp47} dir={lang.rtl ? "rtl" : "ltr"}>
          {local}
        </p>
        <span className="no-print">
          <ListenButton id={id} text={`${prefix}${local}${suffix}`} lang={lang} />
        </span>
      </div>
      {showEnglish && lang.id !== "en" && b.english && (
        <p className="english" lang="en" dir="ltr">
          {b.english}
        </p>
      )}
    </div>
  );
}
