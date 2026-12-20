#!/usr/bin/env node
import { spawn, execFile } from "node:child_process";
import { once } from "node:events";
import { mkdir, readFile, writeFile, readdir, unlink } from "node:fs/promises";
import { join, resolve } from "node:path";
import { promisify } from "node:util";
import { enhanceRgbFrame } from "./realesrgan-server.mjs";

const exec = promisify(execFile);
const JOBS_DIR = resolve(process.env.BD_JOBS_DIR || "/var/lib/bd-studios-vps/jobs");
const POLL_MS = Number(process.env.BD_WORKER_POLL_MS || 1000);
const MAX_WIDTH = 1920, MAX_HEIGHT = 1080;
const now = () => new Date().toISOString();
const paths = (id) => ({ json: join(JOBS_DIR, `${id}.json`), input: join(JOBS_DIR, `${id}.input`), output: join(JOBS_DIR, `${id}.mp4`) });
async function update(job, patch) { Object.assign(job, patch, { updatedAt: now() }); await writeFile(paths(job.id).json, JSON.stringify(job, null, 2)); }
async function duration(file) { try { const { stdout } = await exec("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file]); return Number(stdout.trim()) || 0; } catch { return 0; } }

function runFfmpeg(job) { return new Promise(async (resolvePromise, rejectPromise) => { const p = paths(job.id); const total = await duration(p.input); const args = ["-hide_banner", "-nostdin", "-y", "-i", p.input, "-vf", `scale='min(${MAX_WIDTH},iw)':'min(${MAX_HEIGHT},ih)':force_original_aspect_ratio=decrease`, "-c:v", "libx264", "-preset", process.env.BD_FFMPEG_PRESET || "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", "-progress", "pipe:1", "-nostats", p.output]; const child = spawn("ffmpeg", args, { stdio: ["ignore", "pipe", "pipe"] }); let stderr = ""; child.stdout.on("data", (chunk) => { for (const line of chunk.toString().split(/\r?\n/)) { const [key, value] = line.split("="); if (key === "out_time_ms" && total > 0) update(job, { progress: Math.max(1, Math.min(99, Math.round((Number(value) / 1000000 / total) * 100))) }).catch(() => {}); } }); child.stderr.on("data", (chunk) => { stderr = (stderr + chunk).slice(-4000); }); child.on("error", rejectPromise); child.on("close", (code) => code === 0 ? resolvePromise() : rejectPromise(new Error(`ffmpeg gagal (exit ${code}): ${stderr}`))); }); }

async function probeVideo(file) {
  const { stdout } = await exec("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height,avg_frame_rate,nb_frames,duration", "-of", "json", file]);
  const stream = JSON.parse(stdout).streams?.[0];
  if (!stream?.width || !stream?.height) throw new Error("Input tidak memiliki stream video yang dapat diproses.");
  const [num, den] = String(stream.avg_frame_rate || "0/1").split("/").map(Number);
  const fps = num > 0 && den > 0 ? num / den : 30;
  const factor = Math.min(1, MAX_WIDTH / stream.width, MAX_HEIGHT / stream.height);
  const width = Math.max(2, Math.floor(stream.width * factor / 2) * 2);
  const height = Math.max(2, Math.floor(stream.height * factor / 2) * 2);
  const totalDuration = Number(stream.duration) || await duration(file);
  const frames = Number(stream.nb_frames) || Math.max(1, Math.ceil(totalDuration * fps));
  return { width, height, fps, frames };
}

async function* rawFrames(stdout, frameBytes) {
  let pending = Buffer.alloc(0);
  for await (const chunk of stdout) {
    pending = Buffer.concat([pending, chunk]);
    while (pending.length >= frameBytes) { yield pending.subarray(0, frameBytes); pending = pending.subarray(frameBytes); }
  }
  if (pending.length !== 0) throw new Error(`ffmpeg menghasilkan frame RGB terpotong (${pending.length} byte tersisa).`);
}
async function writeFrame(stdin, frame) { if (!stdin.write(frame)) await once(stdin, "drain"); }

async function runAi(job) {
  const p = paths(job.id);
  const { width, height, fps, frames } = await probeVideo(p.input);
  const frameBytes = width * height * 3;
  const tileSize = Number(process.env.BD_AI_TILE_SIZE || 128);
  const tilePadding = Number(process.env.BD_AI_TILE_PADDING || 16);
  const decode = spawn("ffmpeg", ["-hide_banner", "-nostdin", "-i", p.input, "-vf", `scale=${width}:${height}:flags=lanczos`, "-f", "rawvideo", "-pix_fmt", "rgb24", "pipe:1"], { stdio: ["ignore", "pipe", "pipe"] });
  const encode = spawn("ffmpeg", ["-hide_banner", "-nostdin", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${width}x${height}`, "-r", String(fps), "-i", "pipe:0", "-i", p.input, "-map", "0:v:0", "-map", "1:a?", "-c:v", "libx264", "-preset", process.env.BD_FFMPEG_PRESET || "veryfast", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", "-movflags", "+faststart", p.output], { stdio: ["pipe", "ignore", "pipe"] });
  let decodeError = "", encodeError = "";
  decode.stderr.on("data", (chunk) => { decodeError = (decodeError + chunk).slice(-4000); });
  encode.stderr.on("data", (chunk) => { encodeError = (encodeError + chunk).slice(-4000); });
  try {
    let index = 0;
    for await (const frame of rawFrames(decode.stdout, frameBytes)) {
      const enhanced = await enhanceRgbFrame(frame, width, height, { tileSize, tilePadding });
      await writeFrame(encode.stdin, enhanced);
      index += 1;
      if (index === 1 || index % 5 === 0) await update(job, { progress: Math.max(1, Math.min(99, Math.round(index / frames * 100))), ai: { width, height, fps, tileSize, tilePadding, model: "realesr-general-x4v3.onnx" } });
    }
    if (decode.exitCode !== 0 && decode.exitCode !== null) throw new Error(`ffmpeg decode gagal (exit ${decode.exitCode}): ${decodeError}`);
    encode.stdin.end();
    const [encodeCode] = await once(encode, "close");
    if (encodeCode !== 0) throw new Error(`ffmpeg encode gagal (exit ${encodeCode}): ${encodeError}`);
  } catch (error) { decode.kill("SIGTERM"); encode.kill("SIGTERM"); throw error; }
}

async function claim() { for (const name of (await readdir(JOBS_DIR).catch(() => [])).filter((n) => n.endsWith(".json")).sort()) { try { const job = JSON.parse(await readFile(join(JOBS_DIR, name), "utf8")); if (job.status === "queued") { await update(job, { status: "running", progress: 1, startedAt: now() }); return job; } } catch { /* another process may be writing */ } } return null; }
async function processJob(job) { try { if (job.mode === "ai") await runAi(job); else await runFfmpeg(job); await update(job, { status: "done", progress: 100, finishedAt: now() }); await unlink(paths(job.id).input).catch(() => {}); } catch (error) { await update(job, { status: "error", error: error instanceof Error ? error.message : String(error) }); } }
await mkdir(JOBS_DIR, { recursive: true });
console.log(`BD Studios worker aktif; polling ${JOBS_DIR}`);
while (true) { const job = await claim(); if (job) await processJob(job); else await new Promise((r) => setTimeout(r, POLL_MS)); }
