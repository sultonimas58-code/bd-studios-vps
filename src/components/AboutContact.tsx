"use client";

import { Instagram, ShieldCheck, Sparkles } from "lucide-react";
import { useLanguage } from "./LanguageProvider";

export default function AboutContact() {
  const { text } = useLanguage();

  return (
    <div className="bd-about-contact">
      <section id="about-app" className="bd-info-section" aria-labelledby="about-title">
        <div className="bd-section-kicker"><Sparkles size={14} aria-hidden="true" /> BD CUT 3</div>
        <h2 id="about-title">{text("Tentang Aplikasi", "About the app")}</h2>
        <p>
          {text(
            "BD Cut adalah editor video karya Bang D'Jack (Muhammad Zakaria Sultoni) dari BD Studios Blitar. Video diproses langsung di perangkat Anda; file tidak diunggah atau disimpan di server. Susun media, atur tampilan, lalu ekspor dan unduh hasilnya.",
            "BD Cut is a video editor created by Bang D'Jack (Muhammad Zakaria Sultoni) of BD Studios Blitar. Media is processed on your device; files are not uploaded to or stored on a server. Arrange media, adjust the look, then export and download the result."
          )}
        </p>
        <div className="bd-privacy-note"><ShieldCheck size={16} aria-hidden="true" /> {text("Privat di perangkat • tanpa akun • tanpa watermark", "Private on-device • no account • no watermark")}</div>
      </section>

      <section id="contact-us" className="bd-info-section bd-contact-section" aria-labelledby="contact-title">
        <div className="bd-section-kicker">BD STUDIOS BLITAR</div>
        <h2 id="contact-title">Contact Us</h2>
        <p>{text("Ada saran atau masukan untuk BD Cut? Hubungi kami melalui Instagram.", "Have feedback or suggestions for BD Cut? Reach us on Instagram.")}</p>
        <a
          className="bd-instagram-link"
          href="https://www.instagram.com/bangdjack.real/"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Instagram @bangdjack.real"
        >
          <span className="bd-instagram-icon"><Instagram size={18} aria-hidden="true" /></span>
          <span><small>Instagram</small><strong>@bangdjack.real</strong></span>
        </a>
      </section>
    </div>
  );
}
