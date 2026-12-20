import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(__dirname, "../../..");
const cases = [
  ["CORE_BASE_URL", "core-0.12.10", "ffmpeg-core.js"],
  ["CORE_BASE_URL", "core-0.12.10", "ffmpeg-core.wasm"],
  ["MT_CORE_BASE_URL", "core-mt-0.12.10", "ffmpeg-core.js"],
  ["MT_CORE_BASE_URL", "core-mt-0.12.10", "ffmpeg-core.wasm"],
  ["MT_CORE_BASE_URL", "core-mt-0.12.10", "ffmpeg-core.worker.js"],
] as const;

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

describe("locally bundled FFmpeg assets", () => {
  const worker = readFileSync(path.join(root, "src/lib/ffmpeg.worker.ts"), "utf8");
  const urls = readFileSync(path.join(root, "src/lib/engineUrls.ts"), "utf8");

  it("contains every file referenced by the single- and multi-threaded engine", () => {
    for (const [, directory, filename] of cases) {
      expect(existsSync(path.join(root, "public/ffmpeg", directory, filename)), `${directory}/${filename}`).toBe(true);
    }
  });

  it.each(cases)("has a correct SRI hash for %s/%s/%s", (base, directory, filename) => {
    const bytes = readFileSync(path.join(root, "public/ffmpeg", directory, filename));
    const hash = `sha384-${createHash("sha384").update(bytes).digest("base64")}`;
    const entry = new RegExp(
      `\\[\\x60\\$\\{${base}\\}/${escapeRegExp(filename)}\\x60\\]\\s*:\\s*[\"']${escapeRegExp(hash)}[\"']`
    );
    expect(worker).toMatch(entry);
  });

  it("uses same-origin core paths and has no FFmpeg CDN dependency", () => {
    expect(urls).toContain('"/ffmpeg/core-0.12.10"');
    expect(urls).toContain('"/ffmpeg/core-mt-0.12.10"');
    expect(urls).not.toMatch(/https?:\/\/.*ffmpeg/i);
  });
});
