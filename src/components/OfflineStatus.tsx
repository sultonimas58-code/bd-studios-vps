"use client";

import { CloudOff, RefreshCw, X } from "lucide-react";
import { useOfflineSupport, type OfflineState } from "@/hooks/useOfflineSupport";
import { useLanguage } from "./LanguageProvider";

function stateText(
  state: Exclude<OfflineState, "unavailable">,
  text: (id: string, english: string) => string,
): string {
  switch (state) {
    case "preparing":
      return text("Menyimpan editor untuk penggunaan offline…", "Saving the editor for offline use…");
    case "needs-engine":
      return text("Buka video sekali saat online agar editor bisa dipakai offline.", "Open a video once while online to use the editor offline.");
    case "ready":
      return text("Berfungsi offline", "Works offline");
  }
}

/**
 * Whether the editor opens offline (in the footer), and a small notice when
 * a new version is ready to load.
 */
export default function OfflineStatus() {
  const { text } = useLanguage();
  const { state, updateReady, applyUpdate, dismissUpdate } = useOfflineSupport();
  return (
    <>
      {state !== "unavailable" && (
        <p className="flex items-center gap-1.5 text-2xs text-[var(--muted)]" data-testid="offline-status" data-state={state}>
          <CloudOff size={12} aria-hidden="true" />
          {stateText(state, text)}
        </p>
      )}
      {updateReady && (
        <div
          role="status"
          className="fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-pill border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs shadow-sm"
        >
          <span>{text("Versi baru BD Cut Studio sudah siap.", "A new version of BD Cut Studio is ready.")}</span>
          <button type="button" className="inline-flex items-center gap-1 font-medium underline underline-offset-2" onClick={applyUpdate}>
            <RefreshCw size={12} aria-hidden="true" />
            {text("Muat ulang", "Reload")}
          </button>
          <button type="button" className="text-[var(--muted)]" aria-label={text("Tutup", "Dismiss")} onClick={dismissUpdate}>
            <X size={12} aria-hidden="true" />
          </button>
        </div>
      )}
    </>
  );
}
