"use client";

import OfflineStatus from "./OfflineStatus";
import { Instagram } from "lucide-react";
import { useLanguage } from "./LanguageProvider";

export default function Footer() {
  const { text } = useLanguage();
  return (
    <footer className="mt-12 w-full border-t border-[var(--border)] bg-[var(--bg)] px-6 py-6 text-[var(--text)]">
      <div className="mx-auto flex max-w-[1440px] flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <p className="text-sm font-semibold">BD Studios Blitar</p>
          <p className="text-xs text-[var(--muted)]">{text("Editor video lokal BD-CUT", "BD-CUT local video editor")}</p>
        </div>
        <div className="flex flex-col gap-2 sm:items-end">
          <OfflineStatus />
          <a
            href="https://www.instagram.com/bangdjack.real/"
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-2 rounded-control text-xs text-[var(--muted)] transition-colors hover:text-[var(--text)]"
            aria-label="Instagram @bangdjack.real"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-[#f9ce34] via-[#ee2a7b] to-[#6228d7] text-white">
              <Instagram size={15} aria-hidden="true" />
            </span>
            <span>Contact Instagram <strong className="font-semibold text-[var(--text)]">@bangdjack.real</strong></span>
          </a>
          <p className="text-xs text-[var(--muted)]">© 2026 BD Studios Blitar. All rights reserved.</p>
        </div>
      </div>
    </footer>
  );
}
