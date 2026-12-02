"use client";

import { createContext, useContext } from "react";
import { format, type Dict, type UiKey } from "@/lib/i18n";
import type { Language } from "@/lib/languages";

export type I18n = {
  lang: Language;
  dict: Dict;
  /** Screen text in the chosen language. */
  t: (key: UiKey, vars?: Record<string, string | number>) => string;
  /** Translates a dictionary key, or returns the string unchanged if it is not one (e.g. a server message). */
  tr: (maybeKey: string | null | undefined) => string;
};

export const I18nContext = createContext<I18n | null>(null);

export function useI18n(): I18n {
  const v = useContext(I18nContext);
  if (!v) throw new Error("I18nContext missing");
  return v;
}

export function makeI18n(lang: Language, dict: Dict): I18n {
  const t = (key: UiKey, vars?: Record<string, string | number>) => format(dict.ui[key] ?? key, vars);
  const tr = (m: string | null | undefined) => (m ? (m in dict.ui ? dict.ui[m as UiKey] : m) : "");
  return { lang, dict, t, tr };
}
