import Link from "next/link";
import { ArrowLeft, Instagram } from "lucide-react";

const INSTAGRAM_URL = "https://www.instagram.com/bangdjack.real/";

export default function ContactPage() {
  return (
    <main className="min-h-screen bg-[var(--bg)] px-6 py-10 text-[var(--text)]">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/"
          className="mb-10 inline-flex items-center gap-2 text-sm text-[var(--muted)] transition hover:text-[var(--text)]"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          Kembali ke BD Cut 3
        </Link>

        <section className="rounded-3xl border border-white/10 bg-white/[0.03] p-7 sm:p-10">
          <p className="mb-3 text-xs font-semibold uppercase tracking-[0.24em] text-[var(--accent)]">
            BD Studios Blitar
          </p>
          <h1 className="mb-3 text-3xl font-bold sm:text-4xl">Contact Us</h1>
          <p className="mb-8 max-w-xl leading-7 text-[var(--muted)]">
            Untuk pertanyaan atau masukan tentang BD Cut 3, hubungi pemilik melalui Instagram.
          </p>
          <a
            href={INSTAGRAM_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-12 items-center gap-3 rounded-full bg-[var(--accent)] px-6 py-3 font-semibold text-black transition hover:brightness-110 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--accent)]"
          >
            <Instagram size={19} aria-hidden="true" />
            @bangdjack.real
          </a>
          <p className="mt-8 text-xs text-[var(--muted)]">
            © 2026 BD Studios Blitar. All rights reserved.
          </p>
        </section>
      </div>
    </main>
  );
}
