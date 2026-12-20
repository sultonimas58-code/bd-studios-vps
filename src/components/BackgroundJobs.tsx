"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, CheckCircle2, CircleAlert, Clock3, Download, Loader2, LockKeyhole, UploadCloud } from "lucide-react";
import BaseButton from "@/components/ui/BaseButton";

const MAX_UPLOAD_BYTES = 512 * 1024 * 1024;
const POLL_INTERVAL_MS = 2000;
const STORAGE_KEY = "bd-background-job-id";

type JobStatus = "idle" | "queued" | "running" | "done" | "error";
type Job = { id: string; status: Exclude<JobStatus, "idle">; progress?: number; fileName?: string; error?: string };

function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} KiB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

function safeHeaderFileName(name: string) {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120) || "video.bin";
}

export default function BackgroundJobs() {
  const [file, setFile] = useState<File | null>(null);
  const [mode, setMode] = useState<"ai" | "normal">("ai");
  const [job, setJob] = useState<Job | null>(null);
  const [status, setStatus] = useState<JobStatus>("idle");
  const [progress, setProgress] = useState(0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const pollAbortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);

  const pollJob = useCallback(async (id: string, controller?: AbortController) => {
    try {
      const response = await fetch(`/api/jobs/${encodeURIComponent(id)}`, {
        cache: "no-store",
        signal: controller?.signal,
      });
      const payload = (await response.json()) as Partial<Job> & { error?: string };
      if (!response.ok) throw new Error(payload.error || "Status job tidak dapat dibaca.");
      if (!mountedRef.current) return payload;
      const nextStatus = payload.status as Exclude<JobStatus, "idle">;
      setJob({ id, status: nextStatus, progress: payload.progress, fileName: payload.fileName });
      setStatus(nextStatus);
      setProgress(Math.max(0, Math.min(100, Number(payload.progress || 0))));
      if (nextStatus === "error") setMessage(payload.error || "Worker gagal memproses video.");
      if (nextStatus === "done") setMessage("Video selesai diproses dan siap diunduh.");
      if (["done", "error"].includes(nextStatus)) localStorage.removeItem(STORAGE_KEY);
      return payload;
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return null;
      if (mountedRef.current) {
        setStatus("error");
        setMessage(error instanceof Error ? error.message : "Gagal mengambil status job.");
      }
      return null;
    }
  }, []);

  const startPolling = useCallback((id: string) => {
    pollAbortRef.current?.abort();
    const controller = new AbortController();
    pollAbortRef.current = controller;
    void pollJob(id, controller).then((first) => {
      if (first?.status === "done" || first?.status === "error") return;
      const timer = window.setInterval(async () => {
        const next = await pollJob(id, controller);
        if (next?.status === "done" || next?.status === "error") window.clearInterval(timer);
      }, POLL_INTERVAL_MS);
      controller.signal.addEventListener("abort", () => window.clearInterval(timer), { once: true });
    });
  }, [pollJob]);

  useEffect(() => {
    mountedRef.current = true;
    const savedId = window.localStorage.getItem(STORAGE_KEY);
    const resumeTimer = savedId ? window.setTimeout(() => startPolling(savedId), 0) : null;
    return () => {
      mountedRef.current = false;
      if (resumeTimer !== null) window.clearTimeout(resumeTimer);
      pollAbortRef.current?.abort();
    };
  }, [startPolling]);

  const onFileChange = (selected: File | null) => {
    setMessage("");
    setJob(null);
    setStatus("idle");
    setProgress(0);
    if (selected && selected.size > MAX_UPLOAD_BYTES) {
      setFile(null);
      setMessage(`Ukuran file ${formatBytes(selected.size)} melebihi batas 512 MiB.`);
      return;
    }
    setFile(selected);
  };

  const submit = async () => {
    if (!file || busy) return;
    if (file.size > MAX_UPLOAD_BYTES) {
      setMessage("Ukuran file melebihi batas 512 MiB.");
      return;
    }
    pollAbortRef.current?.abort();
    const uploadController = new AbortController();
    setBusy(true);
    setMessage("");
    setStatus("queued");
    setProgress(0);
    try {
      const response = await fetch("/api/jobs", {
        method: "POST",
        body: file,
        headers: {
          "x-file-name": safeHeaderFileName(file.name),
          "x-job-mode": mode === "ai" ? "ai" : "ffmpeg",
        },
        signal: uploadController.signal,
      });
      const payload = (await response.json()) as Job & { error?: string };
      if (!response.ok) throw new Error(payload.error || "Upload ke VPS gagal.");
      localStorage.setItem(STORAGE_KEY, payload.id);
      setJob(payload);
      setStatus(payload.status);
      setMessage("Video masuk antrean. Status diperbarui setiap 2 detik.");
      startPolling(payload.id);
    } catch (error) {
      if (!(error instanceof DOMException && error.name === "AbortError")) {
        setStatus("error");
        setMessage(error instanceof Error ? error.message : "Upload ke VPS gagal.");
      }
    } finally {
      if (mountedRef.current) setBusy(false);
    }
  };

  const statusLabel: Record<JobStatus, string> = {
    idle: "Belum ada job",
    queued: "Queued · menunggu antrean",
    running: "Running · sedang diproses",
    done: "Done · selesai",
    error: "Error · terjadi masalah",
  };
  const isError = status === "error";

  return (
    <div className="min-h-screen bg-[var(--bg)] px-4 py-5 text-[var(--text)] sm:px-6 sm:py-8">
      <div className="mx-auto w-full max-w-2xl">
        <Link href="/" className="bd-back-link mb-3 inline-flex"><ArrowLeft size={17} aria-hidden="true" /> Kembali</Link>
        <section className="overflow-hidden rounded-[25px] border border-[var(--border)] bg-[var(--surface)] shadow-[var(--shadow-overlay)]">
          <header className="border-b border-[var(--border)] bg-gradient-to-br from-[var(--accent-muted)] to-transparent px-5 py-6 sm:px-8 sm:py-8">
            <p className="mb-2 text-[11px] font-extrabold uppercase tracking-[.2em] text-[var(--accent-text)]">BD Studios · VPS</p>
            <h1 className="text-3xl font-extrabold tracking-[-.045em] sm:text-4xl">Background Worker</h1>
            <p className="mt-3 max-w-prose text-sm leading-6 text-[var(--text-secondary)]">Kirim video ke worker pribadi di VPS dan pantau prosesnya tanpa menahan halaman ini.</p>
            <p className="mt-3 inline-flex items-center gap-2 rounded-full border border-[var(--border)] px-3 py-1.5 text-xs text-[var(--muted)]"><LockKeyhole size={14} aria-hidden="true" /> Private-use · tanpa autentikasi</p>
          </header>

          <div className="grid gap-5 p-5 sm:p-8">
            <label className="grid gap-2 text-sm font-bold" htmlFor="background-video">File video <span className="font-normal text-[var(--muted)]">(maks. 512 MiB)</span>
              <input id="background-video" type="file" accept="video/*" disabled={busy} onChange={(event) => onFileChange(event.target.files?.[0] || null)} className="field w-full cursor-pointer text-sm" />
            </label>
            {file && <p className="-mt-2 truncate text-xs text-[var(--muted)]">Dipilih: {file.name} · {formatBytes(file.size)}</p>}

            <fieldset className="grid gap-2">
              <legend className="text-sm font-bold">Mode AI</legend>
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Pilih mode pemrosesan">
                {(["ai", "normal"] as const).map((value) => (
                  <button key={value} type="button" onClick={() => setMode(value)} aria-pressed={mode === value} className={`rounded-control border px-3 py-3 text-left text-sm transition ${mode === value ? "border-[var(--accent)] bg-[var(--accent-muted)] text-[var(--accent-text)]" : "border-[var(--border)] bg-[var(--bg)] text-[var(--text-secondary)]"}`}>
                    <strong className="block">{value === "ai" ? "AI (default)" : "Normal"}</strong>
                    <span className="mt-1 block text-xs font-normal text-[var(--muted)]">{value === "ai" ? "Peningkatan berbasis worker" : "Pemrosesan standar"}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            <BaseButton type="button" variant="primary" size="lg" disabled={!file || busy} onClick={submit} className="w-full justify-center"><UploadCloud size={18} aria-hidden="true" /> {busy ? "Mengirim…" : "Kirim ke VPS"}</BaseButton>

            <div className="rounded-control border border-[var(--border)] bg-[var(--bg)] p-4" aria-live="polite">
              <div className="flex items-center gap-2 text-sm font-bold">
                {status === "running" ? <Loader2 className="animate-spin" size={18} aria-hidden="true" /> : status === "done" ? <CheckCircle2 size={18} aria-hidden="true" /> : isError ? <CircleAlert size={18} aria-hidden="true" /> : status === "queued" ? <Clock3 size={18} aria-hidden="true" /> : <Clock3 size={18} aria-hidden="true" />}
                <span>Status: {statusLabel[status]}</span>
              </div>
              {status === "running" && <div className="mt-3 h-2 overflow-hidden rounded-full bg-[var(--border)]"><div className="h-full rounded-full bg-[var(--accent)] transition-[width]" style={{ width: `${progress}%` }} /></div>}
              {status === "running" && <p className="mt-2 text-xs text-[var(--muted)]">Progress: {progress}% · polling setiap 2 detik</p>}
              {message && <p className={`mt-2 text-sm leading-5 ${isError ? "text-[var(--error)]" : "text-[var(--text-secondary)]"}`}>{message}</p>}
              {job?.id && <p className="mt-2 break-all text-[11px] text-[var(--muted)]">Job ID: {job.id}</p>}
            </div>

            {status === "done" && job && <a className="btn btn-primary btn-lg inline-flex w-full justify-center" href={`/api/jobs/${encodeURIComponent(job.id)}/download`} download><Download size={18} aria-hidden="true" /> Download hasil</a>}
            {status === "error" && <BaseButton type="button" variant="secondary" onClick={() => { setStatus("idle"); setMessage(""); setJob(null); }}>Coba lagi</BaseButton>}
          </div>
        </section>
      </div>
    </div>
  );
}
