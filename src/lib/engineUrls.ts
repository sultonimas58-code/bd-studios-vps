/**
 * Same-origin paths for the locally bundled FFmpeg cores. Shared by the
 * engine worker (which checks each file's SRI hash) and offline cache checks.
 */
export const CORE_BASE_URL = "/ffmpeg/core-0.12.10";
export const MT_CORE_BASE_URL = "/ffmpeg/core-mt-0.12.10";

/**
 * The engine files a page loads: the multi-threaded core when cross-origin
 * isolated, which also needs its worker script, otherwise the
 * single-threaded one.
 */
export function engineFileUrls(isolated: boolean): string[] {
  const base = isolated ? MT_CORE_BASE_URL : CORE_BASE_URL;
  return ["ffmpeg-core.js", "ffmpeg-core.wasm", ...(isolated ? ["ffmpeg-core.worker.js"] : [])].map((name) => `${base}/${name}`);
}
