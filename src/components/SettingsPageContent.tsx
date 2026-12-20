"use client";

import Link from "next/link";
import { ArrowLeft, Globe2, Instagram, Moon, ShieldCheck, Sun, WandSparkles } from "lucide-react";
import { useLanguage } from "@/components/LanguageProvider";
import { useTheme } from "@/components/ThemeProvider";
import {
  APP_COPYRIGHT,
  APP_VERSION,
  CONTACT_INSTAGRAM,
  CONTACT_INSTAGRAM_HANDLE,
  CREATOR_FULL_NAME,
  CREATOR_NAME,
} from "@/lib/appInfo";

export default function SettingsPageContent() {
  const { language, setLanguage } = useLanguage();
  const { theme, setTheme } = useTheme();
  const en = language === "en";

  return (
    <div className="bd-settings-page">
      <Link href="/" className="bd-back-link">
        <ArrowLeft size={19} aria-hidden="true" /> {en ? "Back" : "Kembali"}
      </Link>

      <section className="bd-settings-card" aria-labelledby="settings-title">
        <header className="bd-settings-hero">
          <p>BD STUDIO APP · v{APP_VERSION}</p>
          <h1 id="settings-title">{en ? "Settings" : "Pengaturan"}</h1>
          <span>{en ? "Choose how BD Studios Apps works for you." : "Atur bahasa dan tampilan BD Studios Apps."}</span>
        </header>

        <div className="bd-settings-option">
          <div className="bd-settings-label">
            <Sun size={20} aria-hidden="true" />
            <div>
              <h2>{en ? "Appearance" : "Tampilan"}</h2>
              <p>{en ? "Choose light or dark mode." : "Pilih mode terang atau gelap."}</p>
            </div>
          </div>
          <div className="bd-segmented" role="group" aria-label={en ? "Appearance" : "Tampilan"}>
            <button type="button" aria-pressed={theme === "light"} onClick={() => setTheme("light")}>
              <Sun size={16} aria-hidden="true" /> {en ? "Light" : "Terang"}
            </button>
            <button type="button" aria-pressed={theme === "dark"} onClick={() => setTheme("dark")}>
              <Moon size={16} aria-hidden="true" /> {en ? "Dark" : "Gelap"}
            </button>
          </div>
        </div>

        <div className="bd-settings-option bd-language-option">
          <div className="bd-settings-label">
            <Globe2 size={20} aria-hidden="true" />
            <div>
              <h2>{en ? "Language" : "Bahasa"}</h2>
              <p>{en ? "Choose the interface language." : "Pilih bahasa antarmuka."}</p>
            </div>
          </div>
          <label className="bd-language-select">
            <span className="sr-only">{en ? "Language" : "Bahasa"}</span>
            <select value={language} onChange={(event) => setLanguage(event.target.value as "id" | "en")}>
              <option value="id">Bahasa Indonesia</option>
              <option value="en">English</option>
            </select>
          </label>
        </div>

        <div className="bd-about-app">
          <h2>{en ? "About the app" : "Tentang Aplikasi"}</h2>
          <p>
            {en
              ? "BD Studios Apps is a video editor by Bang D'Jack (Muhammad Zakaria Sultoni) of BD Studios Blitar. Trim clips, adjust color, add text and overlays, set the output size, and export a video up to 1080p directly on your device."
              : "BD Studios Apps adalah editor video karya Bang D'Jack (Muhammad Zakaria Sultoni) dari BD Studios Blitar. Potong klip, atur warna, tambahkan teks dan overlay, pilih ukuran keluaran, lalu ekspor video hingga 1080p langsung di perangkat Anda."}
          </p>

          <div className="bd-about-detail">
            <WandSparkles size={20} aria-hidden="true" />
            <div>
              <h3>{en ? "AI and processing" : "AI dan pemrosesan"}</h3>
              <p>
                {en
                  ? "Optional Real-ESRGAN AI clarity enhancement runs frame by frame on your device using locally bundled model/runtime files. Noise reduction and sharpening are applied during export. AI processing can take much longer and depends on device support."
                  : "Peningkatan kejernihan AI Real-ESRGAN bersifat opsional dan memproses video per bingkai di perangkat menggunakan model serta runtime lokal. Pengurangan noise dan penajaman diterapkan saat ekspor. Proses AI dapat memakan waktu lebih lama dan bergantung pada dukungan perangkat."}
              </p>
            </div>
          </div>

          <div className="bd-about-detail">
            <ShieldCheck size={20} aria-hidden="true" />
            <div>
              <h3>{en ? "Privacy and system" : "Privasi dan sistem"}</h3>
              <p>
                {en
                  ? "Video and audio are processed locally with FFmpeg.wasm. BD Studios Apps does not upload or store your media on a server. Exported files are saved to your device's Downloads folder—download the result promptly and keep the screen on while rendering."
                  : "Video dan audio diproses secara lokal menggunakan FFmpeg.wasm. BD Studios Apps tidak mengunggah atau menyimpan media Anda di server. Hasil ekspor disimpan ke folder Download perangkat—segera unduh hasilnya dan biarkan layar tetap menyala selama proses render."}
              </p>
            </div>
          </div>

          <div className="bd-settings-contact">
            <h2>Contact Us</h2>
            <p>
              {en
                ? "Have feedback or suggestions for BD Studios Apps? Reach us on Instagram."
                : "Ada saran atau masukan untuk BD Studios Apps? Hubungi kami melalui Instagram."}
            </p>
            <a
              className="bd-instagram-link"
              href={CONTACT_INSTAGRAM}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Instagram ${CONTACT_INSTAGRAM_HANDLE}`}
            >
              <span className="bd-instagram-icon"><Instagram size={18} aria-hidden="true" /></span>
              <span><small>Instagram</small><strong>{CONTACT_INSTAGRAM_HANDLE}</strong></span>
            </a>
          </div>

          <div className="bd-creator-credit">
            <span>{en ? "Creator" : "Pencipta"}</span>
            <strong>{CREATOR_NAME}</strong>
            <small>{CREATOR_FULL_NAME}</small>
          </div>
          <p className="bd-version-note">BD Studios Blitar · v{APP_VERSION}</p>
          <p className="bd-copyright-note">{APP_COPYRIGHT}</p>
        </div>
      </section>
    </div>
  );
}
