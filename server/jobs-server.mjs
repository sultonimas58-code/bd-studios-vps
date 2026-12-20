#!/usr/bin/env node
import http from "node:http";
import { randomUUID } from "node:crypto";
import { mkdir, writeFile, readFile, stat, readdir, unlink } from "node:fs/promises";
import { createWriteStream } from "node:fs";
import { dirname, join, resolve, basename } from "node:path";

const PORT = Number(process.env.PORT || 8787);
const JOBS_DIR = resolve(process.env.BD_JOBS_DIR || "/var/lib/bd-studios-vps/jobs");
const MAX_UPLOAD = Number(process.env.BD_MAX_UPLOAD_BYTES || 512 * 1024 * 1024);
const MAX_JOBS = Number(process.env.BD_MAX_JOB_FILES || 100);
const CLEANUP_DAYS = Number(process.env.BD_CLEANUP_DAYS || 7);
const ALLOWED_MODES = new Set(["ffmpeg", "standard", "ai"]);
const mime = "application/json; charset=utf-8";

const now = () => new Date().toISOString();
const paths = (id) => ({ json: join(JOBS_DIR, `${id}.json`), input: join(JOBS_DIR, `${id}.input`), output: join(JOBS_DIR, `${id}.mp4`) });
async function ensureDirs() { await mkdir(JOBS_DIR, { recursive: true, mode: 0o750 }); }
async function save(job) { await writeFile(paths(job.id).json, JSON.stringify(job, null, 2), { mode: 0o640 }); }
async function load(id) { return JSON.parse(await readFile(paths(id).json, "utf8")); }
function cleanName(value) { const name = basename(String(value || "video.bin")).replace(/[^a-zA-Z0-9._-]/g, "_"); return name.slice(0, 120) || "video.bin"; }
function send(res, status, body, extra = {}) { res.writeHead(status, { "Content-Type": mime, "Cache-Control": "no-store", ...extra }); res.end(JSON.stringify(body)); }
async function cleanup() {
  const cutoff = Date.now() - CLEANUP_DAYS * 86400000;
  for (const name of await readdir(JOBS_DIR).catch(() => [])) {
    if (!name.endsWith(".json")) continue;
    try { const job = JSON.parse(await readFile(join(JOBS_DIR, name), "utf8")); if (["done", "error"].includes(job.status) && Date.parse(job.updatedAt) < cutoff) { const p = paths(job.id); await Promise.all([unlink(p.json).catch(() => {}), unlink(p.input).catch(() => {}), unlink(p.output).catch(() => {})]); } } catch { /* ignore corrupt/partial files */ }
  }
}
async function requestBody(req, destination) {
  const declared = Number(req.headers["content-length"] || 0);
  if (declared > MAX_UPLOAD) throw Object.assign(new Error("Upload melebihi batas 512 MiB."), { status: 413 });
  return new Promise((resolvePromise, reject) => {
    let size = 0; const stream = createWriteStream(destination, { flags: "wx", mode: 0o640 });
    req.on("data", (chunk) => { size += chunk.length; if (size > MAX_UPLOAD) { req.destroy(); stream.destroy(); reject(Object.assign(new Error("Upload melebihi batas."), { status: 413 })); } else stream.write(chunk); });
    req.on("end", () => { stream.end(() => resolvePromise(size)); });
    req.on("error", reject); stream.on("error", reject);
  });
}
async function countJobs() { return (await readdir(JOBS_DIR)).filter((n) => n.endsWith(".json")).length; }
async function handler(req, res) {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`); const parts = url.pathname.split("/").filter(Boolean);
  if (req.method === "GET" && url.pathname === "/api/health") return send(res, 200, { ok: true, service: "bd-studios-worker", time: now() });
  if (req.method === "POST" && url.pathname === "/api/jobs") {
    if (await countJobs() >= MAX_JOBS) return send(res, 429, { error: "Antrian penuh; coba lagi nanti." });
    const mode = String(req.headers["x-job-mode"] || "ffmpeg").toLowerCase();
    if (!ALLOWED_MODES.has(mode)) return send(res, 400, { error: "Mode harus ffmpeg, standard, atau ai." });
    const id = randomUUID(); const p = paths(id); const createdAt = now();
    const job = { id, status: "queued", mode: mode === "standard" ? "ffmpeg" : mode, fileName: cleanName(req.headers["x-file-name"]), size: 0, progress: 0, createdAt, updatedAt: createdAt };
    try { job.size = await requestBody(req, p.input); await save(job); return send(res, 202, job, { Location: `/api/jobs/${id}` }); } catch (error) { await unlink(p.input).catch(() => {}); return send(res, error.status || 500, { error: error.message }); }
  }
  if (parts[0] === "api" && parts[1] === "jobs" && parts[2]) {
    const id = parts[2]; if (!/^[0-9a-f-]{36}$/.test(id)) return send(res, 400, { error: "ID job tidak valid." });
    try { const job = await load(id); if (req.method === "GET" && parts.length === 3) return send(res, 200, job); if (req.method === "GET" && parts[3] === "download") { if (job.status !== "done") return send(res, 409, { error: "Hasil belum siap.", status: job.status }); const p = paths(id); const info = await stat(p.output); res.writeHead(200, { "Content-Type": "video/mp4", "Content-Length": info.size, "Content-Disposition": `attachment; filename="${cleanName(job.fileName).replace(/\.[^.]+$/, "")}.mp4"`, "X-Content-Type-Options": "nosniff" }); return createReadStreamSafe(p.output, res); } } catch (error) { return send(res, error.code === "ENOENT" ? 404 : 500, { error: error.code === "ENOENT" ? "Job tidak ditemukan." : error.message }); }
  }
  return send(res, 404, { error: "Endpoint tidak ditemukan." });
}
function createReadStreamSafe(file, res) { import("node:fs").then(({ createReadStream }) => { const stream = createReadStream(file); stream.on("error", () => res.destroy()); stream.pipe(res); }); }
await ensureDirs(); await cleanup();
http.createServer((req, res) => handler(req, res).catch((error) => send(res, 500, { error: error.message }))).listen(PORT, "127.0.0.1", () => console.log(`BD Studios job API listening on 127.0.0.1:${PORT}; jobs=${JOBS_DIR}`));
