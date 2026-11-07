"use client";

import { createContext, type ReactNode, useCallback, useContext } from "react";
import { DEFAULT_LOCALE, type Locale, type MessageKey, translate } from "./messages";

const I18nContext = createContext<Locale>(DEFAULT_LOCALE);

export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <I18nContext.Provider value={locale}>{children}</I18nContext.Provider>;
}

export function useT() {
  const locale = useContext(I18nContext);
  return useCallback((key: MessageKey, vars?: Record<string, string | number>) => translate(locale, key, vars), [locale]);
}

export function useLocale(): Locale {
  return useContext(I18nContext);
}
