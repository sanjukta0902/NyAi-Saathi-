"use client";

import { useState } from "react";
import type { Language } from "@/lib/languages";
import type { DocumentCategory, Explanation } from "@/lib/schemas";
import { ListenButton } from "./Speaker";
import { PrintIcon } from "./icons";

type Bi = { local: string; english: string };

const BAIL_LABEL: Record<Explanation["bail"]["status"], { en: string; tone: string }> = {
  granted: { en: "Bail granted", tone: "good" },
  rejected: { en: "Bail rejected", tone: "bad" },
  pending: { en: "Bail pending", tone: "warn" },
  not_applicable: { en: "No bail decision in this paper", tone: "neutral" },
  unclear: { en: "Bail status unclear", tone: "warn" },
};

const CATEGORY_LABEL: Record<DocumentCategory, { en: string; tone: string }> = {
  bail_order: { en: "Bail order", tone: "good" },
  bail_rejection: { en: "Bail rejected", tone: "bad" },
  bail_bond: { en: "Bail bond / surety form", tone: "neutral" },
  remand_order: { en: "Remand (custody) order", tone: "warn" },
  charge_sheet: { en: "Charge sheet", tone: "warn" },
  fir: { en: "FIR (police complaint)", tone: "neutral" },
  summons: { en: "Summons", tone: "warn" },
  warrant: { en: "Warrant", tone: "bad" },
  judgment: { en: "Judgment", tone: "warn" },
  court_notice: { en: "Court notice / order", tone: "neutral" },
  prison_document: { en: "Prison document", tone: "neutral" },
  other_legal: { en: "Other legal paper", tone: "neutral" },
  not_legal: { en: "Not a legal document", tone: "neutral" },
};

export default function ResultView({
  data,
  lang,
  onReexplain,
}: {
  data: Explanation;
  lang: Language;
  onReexplain: (correctedText: string) => void;
}) {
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
  const caseRows = Object.entries({
    Court: data.case_details.court,
    "Case number": data.case_details.case_number,
    "FIR number": data.case_details.fir_number,
    "Police station": data.case_details.police_station,
    "Date of order": data.case_details.order_date,
    Judge: data.case_details.judge,
  }).filter(([, v]) => v);

  return (
    <article id="result" className="card result" aria-labelledby="result-h">
      <div className="result-head">
        <div>
          <p className="eyebrow">Explanation · {lang.name}</p>
          <div className="row wrap-row category-row">
            <span className={`badge badge-${category.tone} badge-sm`}>{category.en}</span>
            {data.category_confidence !== "high" && (
              <span className="muted small">
                ({data.category_confidence === "low" ? "not sure" : "probably"} — check with a lawyer)
              </span>
            )}
          </div>
          <h2 id="result-h" lang={lang.bcp47} dir={dir}>
            {L(data.document_type)}
          </h2>
          {lang.id !== "en" && <p className="muted small">{data.document_type.english}</p>}
        </div>
        <div className="row no-print">
          <label className="toggle">
            <input type="checkbox" checked={showEnglish} onChange={(e) => setShowEnglish(e.target.checked)} />
            <span>Show English (for lawyer / paralegal)</span>
          </label>
          <button type="button" className="btn btn-ghost" onClick={() => window.print()}>
            <PrintIcon size={18} /> <span>Print</span>
          </button>
        </div>
      </div>

      {(!data.readable || data.category === "not_legal") && (
        <div className="alert alert-warn" role="alert">
          {!data.readable
            ? "Parts of the photo were hard to read. Take a clearer photo in good light with the whole page visible, or correct the text below under “Text read from the document” and explain again."
            : "This does not look like a court or police document."}
        </div>
      )}

      <div className="voice-card no-print">
        <div className="voice-text">
          <strong>Hear the explanation</strong>
          <span lang="hi">सुनकर समझें · for anyone who cannot read</span>
        </div>
        <ListenButton id="spoken" text={spoken} lang={lang} label="Play · सुनें" big />
      </div>

      {data.key_points.length > 0 && (
        <section className="r-section key-points" aria-label="Most important">
          <h3>
            Most important <span className="muted small">· सबसे ज़रूरी</span>
          </h3>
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
          ⚠ {importantMissing} important {importantMissing === 1 ? "thing is" : "things are"} missing or unclear in
          this paper. See below.
        </a>
      )}

      {data.bail.status !== "not_applicable" && (
        <Section title="Bail" en="Bail status">
          <div className={`badge badge-${bail.tone}`}>{bail.en}</div>
          <BiText b={data.bail.explanation} lang={lang} showEnglish={showEnglish} id="bail" />
        </Section>
      )}

      <Section title="What this paper says" en="Summary">
        <BiText b={data.summary} lang={lang} showEnglish={showEnglish} id="summary" large />
      </Section>

      {data.amounts.length > 0 && (
        <Section title="Money / bond amounts" en="Amounts">
          <ul className="list">
            {data.amounts.map((a, i) => (
              <li key={i} className="list-item">
                <div className="amount">{a.amount}</div>
                <BiText b={a.what} lang={lang} showEnglish={showEnglish} id={`amt-${i}`} suffix={`: ${a.amount}`} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {data.conditions.length > 0 && (
        <Section title="Conditions you must follow" en="Bail conditions">
          <ol className="list numbered">
            {data.conditions.map((c, i) => (
              <li key={i} className="list-item">
                <BiText b={c.meaning} lang={lang} showEnglish={showEnglish} id={`cond-${i}`} />
                {showEnglish && c.original && <p className="original">“{c.original}”</p>}
              </li>
            ))}
          </ol>
        </Section>
      )}

      {data.important_dates.length > 0 && (
        <Section title="Important dates" en="Dates">
          <ul className="list">
            {data.important_dates.map((d, i) => (
              <li key={i} className="list-item">
                <div className="date">{d.date}</div>
                <BiText b={d.what} lang={lang} showEnglish={showEnglish} id={`date-${i}`} prefix={`${d.date}: `} />
              </li>
            ))}
          </ul>
        </Section>
      )}

      {data.next_steps.length > 0 && (
        <Section title="What to do next" en="Next steps">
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
          <h3>
            Missing or unclear in this paper <span className="muted small">· कागज़ में क्या कमी है</span>
          </h3>
          <ul className="list">
            {data.missing_info.map((m, i) => (
              <li key={i} className={`list-item ${m.severity === "important" ? "missing-important" : ""}`}>
                {m.severity === "important" && <span className="badge badge-bad badge-sm">Important</span>}
                <BiText b={m.item} lang={lang} showEnglish={showEnglish} id={`miss-${i}`} />
                <p className="why" lang={lang.bcp47} dir={dir}>
                  {L(m.why_it_matters)}
                </p>
                {showEnglish && lang.id !== "en" && <p className="english">{m.why_it_matters.english}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {data.lawyer_questions.length > 0 && (
        <section className="r-section">
          <div className="row wrap-row section-head">
            <h3>
              Questions to ask your lawyer <span className="muted small">· वकील से पूछें</span>
            </h3>
            <button type="button" className="btn btn-ghost no-print" onClick={copyQuestions}>
              {copied ? "Copied ✓" : "Copy for lawyer"}
            </button>
          </div>
          <p className="muted small">
            Show these to your legal aid lawyer. The English line under each question is for the lawyer.
          </p>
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
        <Section title="Charges (sections of law)" en="Charges">
          <ul className="list">
            {data.charges.map((c, i) => (
              <li key={i} className="list-item">
                <div className="row wrap-row">
                  <strong>
                    {c.section}
                    {c.law ? `, ${c.law}` : ""}
                  </strong>
                  {c.bailable !== "unknown" && (
                    <span className={`badge badge-${c.bailable === "bailable" ? "good" : "warn"} badge-sm`}>
                      {c.bailable === "bailable" ? "Bailable" : "Non-bailable"}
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
        <Section title="Words used in this paper" en="Legal terms">
          <dl className="terms">
            {data.terms.map((t, i) => (
              <div key={i} className="term">
                <dt>{t.term}</dt>
                <dd>
                  <BiText b={t.meaning} lang={lang} showEnglish={showEnglish} id={`term-${i}`} prefix={`${t.term}: `} />
                </dd>
              </div>
            ))}
          </dl>
        </Section>
      )}

      {data.warnings.length > 0 && (
        <Section title="Please check with a lawyer" en="Warnings">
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
        <Section title="Case details" en="As written in the document">
          <table className="case-table">
            <tbody>
              {caseRows.map(([k, v]) => (
                <tr key={k}>
                  <th scope="row">{k}</th>
                  <td>{v}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}

      {data.extracted_text && (
        <details className="original-text" open={!data.readable || undefined}>
          <summary>Text read from the document (OCR)</summary>
          <p className="muted small no-print">
            Compare this with the paper. If a word, amount or date was read wrongly, correct it here and explain again.
          </p>
          {editing ? (
            <>
              <textarea
                className="input textarea"
                rows={14}
                value={ocrText}
                onChange={(e) => setOcrText(e.target.value)}
                aria-label="Corrected document text"
              />
              <div className="row wrap-row no-print" style={{ marginTop: 8 }}>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={!ocrText.trim()}
                  onClick={() => onReexplain(ocrText)}
                >
                  Explain again with this text
                </button>
                <button
                  type="button"
                  className="btn btn-ghost"
                  onClick={() => {
                    setOcrText(data.extracted_text);
                    setEditing(false);
                  }}
                >
                  Cancel
                </button>
              </div>
            </>
          ) : (
            <>
              <pre>{data.extracted_text}</pre>
              <button type="button" className="btn no-print" onClick={() => setEditing(true)}>
                Correct the text
              </button>
            </>
          )}
        </details>
      )}

      <p className="disclaimer">
        This explanation was made by AI and may contain mistakes. It is not legal advice. Check amounts, dates and
        conditions with the original paper and a lawyer. Free legal aid: DLSA or call 15100.
      </p>
    </article>
  );
}

function Section({ title, en, children }: { title: string; en: string; children: React.ReactNode }) {
  return (
    <section className="r-section">
      <h3>
        {title} {en !== title && <span className="muted small">· {en}</span>}
      </h3>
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
      {showEnglish && lang.id !== "en" && b.english && <p className="english">{b.english}</p>}
    </div>
  );
}
