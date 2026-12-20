"use client";

import { Languages } from "lucide-react";
import { useLanguage } from "./LanguageProvider";

export function LanguageToggle() {
  const { language, setLanguage } = useLanguage();

  return (
    <label className="inline-flex items-center gap-1.5 rounded-control border border-[var(--border)] bg-[var(--surface)] px-2">
      <Languages size={14} aria-hidden="true" className="shrink-0 text-[var(--muted)]" />
      <span className="sr-only">Language / Bahasa</span>
      <select
        value={language}
        onChange={(event) => setLanguage(event.target.value as "id" | "en")}
        aria-label="Language / Bahasa"
        className="h-8 bg-transparent text-xs font-medium text-[var(--text)] outline-none"
      >
        <option value="id">Bahasa Indonesia</option>
        <option value="en">English</option>
      </select>
    </label>
  );
}
