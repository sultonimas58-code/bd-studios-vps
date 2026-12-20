"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

export type Language = "id" | "en";

interface LanguageContextValue {
  language: Language;
  setLanguage: (language: Language) => void;
  text: (id: string, english: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | undefined>(undefined);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [language, setLanguageState] = useState<Language>("id");

  useEffect(() => {
    const saved = localStorage.getItem("bd-cut-language");
    if (saved === "id" || saved === "en") {
      // Browser storage is unavailable during server rendering; restore the saved preference after hydration.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setLanguageState(saved);
      document.documentElement.lang = saved;
    }
  }, []);

  const setLanguage = (next: Language) => {
    setLanguageState(next);
    localStorage.setItem("bd-cut-language", next);
    document.documentElement.lang = next;
  };

  const text = (id: string, english: string) => (language === "id" ? id : english);

  return (
    <LanguageContext.Provider value={{ language, setLanguage, text }}>
      {children}
    </LanguageContext.Provider>
  );
}

/** Indonesian defaults, so isolated components (tests, stories) still render. */
const DEFAULT_LANGUAGE: LanguageContextValue = {
  language: "id",
  setLanguage: () => {},
  text: (id: string) => id,
};

export function useLanguage(): LanguageContextValue {
  return useContext(LanguageContext) ?? DEFAULT_LANGUAGE;
}
