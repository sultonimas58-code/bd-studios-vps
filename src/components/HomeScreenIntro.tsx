"use client";

import Link from "next/link";
import { ArrowRight, Settings } from "lucide-react";
import BrandLogo from "./BrandLogo";
import { useLanguage } from "./LanguageProvider";
import { APP_VERSION } from "@/lib/appInfo";

export default function HomeScreenIntro() {
  const { text } = useLanguage();

  return (
    <div className="bd-home-shell">
      <header className="bd-home-header" role="banner">
        <div className="bd-home-brand" aria-label="BD Studios Apps">
          <BrandLogo size={48} className="bd-home-logo" />
          <span className="bd-home-brand-copy">
            <strong>BD STUDIOS</strong>
            <span>APPS <small>v{APP_VERSION}</small></span>
          </span>
        </div>
        <Link href="/setting" className="bd-home-settings" aria-label={text("Pengaturan", "Settings")} title={text("Pengaturan", "Settings")}>
          <Settings size={21} aria-hidden="true" />
        </Link>
      </header>

      <main className="bd-home-simple" aria-labelledby="home-title">
        <h1 id="home-title" className="sr-only">BD Studios Apps</h1>
        <div className="flex flex-col items-center gap-3">
          <Link href="/editor" className="bd-start-button bd-home-start">
            {text("Memulai", "Start")} <ArrowRight size={19} aria-hidden="true" />
          </Link>
          <Link href="/background" className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-5 py-3 text-sm font-bold text-[var(--text)] no-underline transition hover:border-[var(--accent)] hover:text-[var(--accent-text)]">
            Background Worker VPS
          </Link>
        </div>
      </main>
    </div>
  );
}
