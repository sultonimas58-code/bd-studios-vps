import type { Metadata } from "next";
import type { ReactNode } from "react";
import ErrorBoundary from "@/components/ErrorBoundary";
import DatadogInit from "@/components/DatadogInit";
import { ThemeProvider } from "@/components/ThemeProvider";
import { LanguageProvider } from "@/components/LanguageProvider";
import { AppHeaderProvider } from "@/components/AppHeader";
import ScrollToTop from "@/components/ScrollToTop";
import "./globals.css";

const configuredSiteUrl =
  process.env.NEXT_PUBLIC_SITE_URL?.trim() ||
  (process.env.VERCEL_ENV === "production"
    ? process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL
    : process.env.VERCEL_URL) ||
  "http://localhost:3000";
const metadataBase = new URL(/^https?:\/\//i.test(configuredSiteUrl) ? configuredSiteUrl : `https://${configuredSiteUrl}`);

export const metadata: Metadata = {
  metadataBase,
  title: "BD Cut 3 — Video Editor",
  description: "Editor video BD Cut 3: susun, edit, jernihkan, dan ekspor media langsung di perangkat.",
  keywords: ["BD Cut 3", "video editor", "editor video lokal", "BD Studios Blitar"],
  authors: [{ name: "Bang D'Jack (Muhammad Zakaria Sultoni)" }],
  openGraph: {
    title: "BD Cut 3 — Video Editor",
    description: "Editor video lokal BD Studios Blitar. File diproses di perangkat dan tidak disimpan di server.",
    type: "website",
    images: ["/brand/bd-studios-logo.png"],
  },
  twitter: {
    card: "summary_large_image",
    title: "BD Cut 3 — Video Editor",
    description: "Editor video lokal BD Studios Blitar.",
    images: ["/brand/bd-studios-logo.png"],
  },
  other: { "reframe-build": process.env.NEXT_PUBLIC_RELEASE ?? "dev" },
  icons: {
    icon: [
      { url: "/icons/favicon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/icons/bd-studios-192.png", sizes: "192x192", type: "image/png" },
    ],
    shortcut: "/icons/favicon-32.png",
    apple: "/icons/apple-touch-icon.png",
  },
  manifest: "/manifest.webmanifest",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id" suppressHydrationWarning>
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var d=document.documentElement;var theme=localStorage.getItem('theme');if(theme==='light'){d.classList.remove('dark')}else{d.classList.add('dark')}var contrast=localStorage.getItem('contrast');if(contrast==='more'){d.dataset.theme='high-contrast'}var until=Number(localStorage.getItem('reframe_privacy_banner_dismissed_until'));if(until&&Date.now()<until){d.setAttribute('data-privacy-dismissed','')}}catch(e){}})();`,
          }}
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `try { if (window.Capacitor && window.Capacitor.getPlatform() === "android") document.documentElement.dataset.nativeAndroid = "true"; } catch (e) {}`,
          }}
        />
      </head>
      <body className="min-h-screen bg-[var(--bg)] text-[var(--text)] antialiased">
        <DatadogInit />
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-control focus:border focus:border-[var(--border)] focus:bg-[var(--surface)] focus:px-4 focus:py-2 focus:text-[var(--text)]"
        >
          Lewati ke konten utama
        </a>
        <LanguageProvider>
          <ThemeProvider>
            <AppHeaderProvider>
              <ErrorBoundary>
                <main id="main-content" tabIndex={-1}>
                  {children}
                </main>
                <ScrollToTop />
              </ErrorBoundary>
            </AppHeaderProvider>
          </ThemeProvider>
        </LanguageProvider>
      </body>
    </html>
  );
}
