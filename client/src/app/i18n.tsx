import { createContext, useContext, useEffect, useMemo, useState, type PropsWithChildren } from "react";
import { en } from "./translations/en";
import { zhCN } from "./translations/zh-CN";

export type Locale = "en" | "zh-CN";

type I18nContextValue = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: keyof typeof en | string) => string;
};

const STORAGE_KEY = "agent-platform-locale";
const dictionaries = {
  en,
  "zh-CN": zhCN,
} as const;

const defaultContext: I18nContextValue = {
  locale: "en",
  setLocale() {},
  t(key) {
    return dictionaries.en[key as keyof typeof dictionaries.en] ?? key;
  },
};

const I18nContext = createContext<I18nContextValue>(defaultContext);

function readInitialLocale(): Locale {
  if (typeof window === "undefined") {
    return "en";
  }

  const stored = window.localStorage.getItem(STORAGE_KEY);
  return stored === "zh-CN" ? "zh-CN" : "en";
}

export function I18nProvider({ children }: PropsWithChildren) {
  const [locale, setLocale] = useState<Locale>(readInitialLocale);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, locale);
  }, [locale]);

  const value = useMemo<I18nContextValue>(() => {
    const active = dictionaries[locale];
    return {
      locale,
      setLocale,
      t(key) {
        return active[key as keyof typeof active] ?? dictionaries.en[key as keyof typeof dictionaries.en] ?? key;
      },
    };
  }, [locale]);

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n() {
  return useContext(I18nContext);
}
