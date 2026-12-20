"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { ArrowRight, LogOut } from "lucide-react";
import BaseButton from "@/components/ui/BaseButton";
import { useLanguage } from "@/components/LanguageProvider";

export default function AuthLanding() {
  const { text } = useLanguage();
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [authTab, setAuthTab] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [authMessage, setAuthMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let mounted = true;
    void fetch("/api/auth/me", { cache: "no-store" })
      .then((response) => {
        if (mounted) setAuthenticated(response.ok);
      })
      .catch(() => {
        if (mounted) {
          setAuthenticated(false);
          setAuthMessage("Server autentikasi tidak dapat dihubungi.");
        }
      });

    return () => {
      mounted = false;
    };
  }, []);

  const login = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setAuthMessage("");

    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ username, password }),
      });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error || "Login gagal.");
      setPassword("");
      setAuthenticated(true);
    } catch (error) {
      setAuthMessage(error instanceof Error ? error.message : "Login gagal.");
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    setBusy(true);
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    setAuthenticated(false);
    setAuthTab("login");
    setBusy(false);
  };

  if (authenticated === null) {
    return <p className="text-sm text-[var(--text-secondary)]">Memeriksa sesi login…</p>;
  }

  if (!authenticated) {
    return (
      <section className="grid w-full max-w-md gap-5 rounded-[25px] border border-[var(--border)] bg-[var(--surface)] p-5 text-left shadow-[var(--shadow-overlay)] sm:p-7" aria-label="Akses BD Studios">
        <div className="grid grid-cols-2 gap-2 rounded-control border border-[var(--border)] bg-[var(--bg)] p-1" role="tablist" aria-label="Akses aplikasi">
          <button type="button" role="tab" aria-selected={authTab === "login"} onClick={() => { setAuthTab("login"); setAuthMessage(""); }} className={`rounded-control px-3 py-2 text-sm font-bold ${authTab === "login" ? "bg-[var(--surface)] text-[var(--accent-text)]" : "text-[var(--muted)]"}`}>Login</button>
          <button type="button" role="tab" aria-selected={authTab === "register"} onClick={() => { setAuthTab("register"); setAuthMessage(""); }} className={`rounded-control px-3 py-2 text-sm font-bold ${authTab === "register" ? "bg-[var(--surface)] text-[var(--accent-text)]" : "text-[var(--muted)]"}`}>Daftar</button>
        </div>

        {authTab === "login" ? (
          <form className="grid gap-4" onSubmit={login}>
            <div>
              <h2 className="text-xl font-extrabold text-[var(--text)]">Masuk untuk mulai</h2>
              <p className="mt-1 text-sm leading-6 text-[var(--text-secondary)]">Gunakan akun yang sudah diberikan untuk membuka editor dan worker VPS.</p>
            </div>
            <label className="grid gap-2 text-sm font-bold" htmlFor="home-username">Username<input id="home-username" className="field" value={username} onChange={(event) => setUsername(event.target.value)} autoComplete="username" required /></label>
            <label className="grid gap-2 text-sm font-bold" htmlFor="home-password">Password<input id="home-password" type="password" className="field" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="current-password" required /></label>
            <BaseButton type="submit" variant="primary" size="lg" disabled={busy} className="w-full justify-center">{busy ? "Memproses…" : "Login"}</BaseButton>
          </form>
        ) : (
          <p className="rounded-control border border-[var(--border)] bg-[var(--bg)] p-4 text-sm leading-6 text-[var(--text-secondary)]">Pendaftaran akses melalui WhatsApp: 089607895115</p>
        )}
        {authMessage && <p className="text-sm text-[var(--error)]" role="alert">{authMessage}</p>}
      </section>
    );
  }

  return (
    <section className="grid w-full max-w-md gap-4 rounded-[25px] border border-[var(--border)] bg-[var(--surface)] p-5 text-left shadow-[var(--shadow-overlay)] sm:p-7" aria-label="Aplikasi BD Studios">
      <div>
        <p className="text-sm font-bold text-[var(--accent-text)]">Sesi aktif</p>
        <h2 className="mt-1 text-xl font-extrabold text-[var(--text)]">Siap mengolah video?</h2>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Link href="/editor" className="bd-start-button !mt-0 min-w-0 px-5 text-sm">{text("Memulai", "Start")} <ArrowRight size={18} aria-hidden="true" /></Link>
        <Link href="/background" className="inline-flex min-h-14 items-center justify-center rounded-full border border-[var(--border)] bg-[var(--surface)] px-5 text-center text-sm font-bold text-[var(--text)] no-underline transition hover:border-[var(--accent)] hover:text-[var(--accent-text)]">Background Worker VPS</Link>
      </div>
      <BaseButton type="button" variant="secondary" disabled={busy} onClick={logout} className="w-full justify-center"><LogOut size={17} aria-hidden="true" /> Logout</BaseButton>
    </section>
  );
}
