import { Capacitor, registerPlugin } from "@capacitor/core";

interface MediaSaverPlugin {
  beginSave(options: { fileName: string; mimeType: string }): Promise<{ fileName: string }>;
  writeChunk(options: { base64: string }): Promise<void>;
  finishSave(): Promise<{ fileName: string; uri: string; location: string }>;
  cancelSave(): Promise<void>;
}

const mediaSaver = registerPlugin<MediaSaverPlugin>("MediaSaver");
const CHUNK_BYTES = 768 * 1024;

export function isNativeAndroid(): boolean {
  return (
    typeof window !== "undefined" &&
    Capacitor.isNativePlatform() &&
    Capacitor.getPlatform() === "android"
  );
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const step = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += step) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + step));
  }
  return btoa(binary);
}

/** Save one exported Blob to Android Downloads without buffering the whole file in the native bridge. */
export async function saveBlobToAndroidDownloads(blob: Blob, fileName: string): Promise<string> {
  if (!isNativeAndroid()) {
    throw new Error("Android file saving is available only in the BD Cut Studio APK.");
  }

  await mediaSaver.beginSave({ fileName, mimeType: blob.type || "application/octet-stream" });
  try {
    for (let offset = 0; offset < blob.size; offset += CHUNK_BYTES) {
      const bytes = new Uint8Array(await blob.slice(offset, offset + CHUNK_BYTES).arrayBuffer());
      await mediaSaver.writeChunk({ base64: toBase64(bytes) });
    }
    const saved = await mediaSaver.finishSave();
    return saved.location;
  } catch (error) {
    try {
      await mediaSaver.cancelSave();
    } catch {
      // Keep the original save error; native cancellation is best-effort cleanup.
    }
    throw error;
  }
}
