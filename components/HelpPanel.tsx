"use client";

import type { UiKey } from "@/lib/i18n";
import { useI18n } from "./I18n";
import { ListenButton } from "./Speaker";

const STEPS: UiKey[] = ["help1", "help2", "help3", "help4", "help5", "help6", "help7"];
const NOTES: UiKey[] = ["helpNote1", "helpNote2", "helpNote3"];

/** Everything on this screen, in reading order (used by the floating Listen button). */
export const HELP_KEYS: UiKey[] = ["helpTitle", "helpIntro", ...STEPS, "helpImportantTitle", ...NOTES];

export default function HelpPanel() {
  const { t, lang } = useI18n();
  return (
    <section className="stack">
      <div className="card prose">
        <div className="row wrap-row section-head">
          <h2>{t("helpTitle")}</h2>
          <ListenButton id="help-all" text={HELP_KEYS.map((k) => ({ key: `ui.${k}`, text: t(k) }))} lang={lang} />
        </div>
        <p>{t("helpIntro")}</p>
        <ol>
          {STEPS.map((k) => (
            <li key={k}>{t(k)}</li>
          ))}
        </ol>
        <h3>{t("helpImportantTitle")}</h3>
        <ul>
          {NOTES.map((k) => (
            <li key={k}>{t(k)}</li>
          ))}
        </ul>
      </div>
    </section>
  );
}
