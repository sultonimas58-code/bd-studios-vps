import Image from "next/image";
import { useRef, useState, useEffect } from "react";
import { OverlayPosition } from "@/lib/types";
import { ArrowUpLeft, ArrowUpRight, ArrowDownLeft, ArrowDownRight, Upload, Trash2, FileImage } from "lucide-react";
import { useLanguage } from "./LanguageProvider";

interface ImageOverlayPanelProps {
  overlayFile: File | null;
  setOverlayFile: (file: File | null) => void;
  setOverlayPosition: (p: OverlayPosition) => void;
  overlaySize: number;
  setOverlaySize: (v: number) => void;
  overlayOpacity: number;
  setOverlayOpacity: (v: number) => void;
  overlayX: number;
  overlayY: number;
}

const POSITIONS: { value: OverlayPosition; icon: React.ReactNode; label: string }[] = [
  { value: "top-left",     icon: <ArrowUpLeft size={11} />,  label: "TL" },
  { value: "top-right",    icon: <ArrowUpRight size={11} />, label: "TR" },
  { value: "bottom-left",  icon: <ArrowDownLeft size={11} />, label: "BL" },
  { value: "bottom-right", icon: <ArrowDownRight size={11} />, label: "BR" },
];

export default function ImageOverlayPanel({
  overlayFile,
  setOverlayFile,
  setOverlayPosition,
  overlaySize,
  setOverlaySize,
  overlayOpacity,
  setOverlayOpacity,
  overlayX,
  overlayY,
}: ImageOverlayPanelProps) {
  const { text } = useLanguage();
  const inputRef = useRef<HTMLInputElement>(null);
  const [thumbUrl, setThumbUrl] = useState<string>("");
  const isPresetActive = (value: OverlayPosition) => {
    const presetX = value.endsWith("left") ? 12 : 88;
    const presetY = value.startsWith("top") ? 12 : 88;
    return Math.abs(overlayX - presetX) < 0.5 && Math.abs(overlayY - presetY) < 0.5;
  };

  useEffect(() => {
    if (!overlayFile) {
      // Part of the same object-URL lifecycle below, not a derivable value.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setThumbUrl("");
      return;
    }
    const url = URL.createObjectURL(overlayFile);
    setThumbUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [overlayFile]);

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) setOverlayFile(file);
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <div className="w-full text-2xs text-[var(--text)] space-y-3">
      
      {/* Side-by-Side Area */}
      <div className="flex gap-2.5 items-center w-full">
        
        {/* Left Side: Dynamic Upload / Preview Square */}
        <label htmlFor="overlay-file-input" className={`w-14 h-11 shrink-0 rounded-lg overflow-hidden flex flex-col items-center justify-center transition border ${
          overlayFile 
            ? "border-[var(--border)] bg-[var(--bg)] pointer-events-none"
            : "border-dashed border-[var(--border)] hover:bg-[var(--surface-2)] text-[var(--muted)] hover:text-[var(--text)] cursor-pointer"
        }`}>
          {thumbUrl ? (
            <Image
              src={thumbUrl}
              alt={text("Pratinjau overlay", "Overlay preview")}
              width={56}
              height={44}
              unoptimized
              className="w-full h-full object-cover"
            />
          ) : (
            <>
              <Upload size={14} className="opacity-80" />
              <span className="text-2xs mt-0.5 font-medium">{text("Unggah", "Upload")}</span>
            </>
          )}
          <input
            id="overlay-file-input"
            ref={inputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={handleUpload}
            className="hidden"
            disabled={!!overlayFile}
            aria-label={text("Unggah gambar overlay", "Upload overlay image")}
          />
        </label>

        {/* Right Side: Horizontal Details Card */}
        <div className="flex-1 min-w-0 h-11 rounded-lg border border-[var(--border)] bg-[var(--bg)] flex items-center justify-between px-3 gap-2.5">
          {overlayFile ? (
            <>
              {/* File Info block */}
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <FileImage size={14} className="text-[var(--muted)] shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-2xs font-medium text-[var(--text)] truncate">
                    {overlayFile.name}
                  </p>
                  <p className="text-2xs text-[var(--muted)] mt-0.5">
                    {(overlayFile.size / 1024).toFixed(0)} KB
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setOverlayFile(null)}
                aria-label={text("Hapus gambar overlay", "Remove overlay image")}
                className="w-6 h-6 rounded flex items-center justify-center bg-[var(--error-bg)] hover:bg-[var(--error-hover)] text-[var(--error)] border border-[var(--error-border)] transition shrink-0"
              >
                <Trash2 size={11} aria-hidden="true" />
              </button>
            </>
          ) : (
            <span className="text-2xs text-[var(--muted)] italic">
              {text("Belum ada aset dipilih", "No asset selected")}
            </span>
          )}
        </div>
      </div>

      {/* Position, size, and opacity */}
      {overlayFile && (
        <div className="space-y-1.5 pt-1 animate-fade-in">
          <p className="text-xs text-[var(--muted)]">{text("Seret gambar langsung di preview untuk mengatur posisi. Gunakan tombol sudut untuk penempatan cepat.", "Drag the image right on the preview to set its position. Use the corner buttons for quick placement.")}</p>
          <div className="flex items-center justify-between gap-2">
            <span className="text-[var(--muted)] w-8">{text("Pos:", "Pos:")}</span>
            <div className="grid grid-cols-4 gap-1 flex-1">
              {POSITIONS.map(({ value, icon, label }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setOverlayPosition(value)}
                  aria-pressed={isPresetActive(value)}
                  className={`rounded border py-0.5 text-center text-2xs transition flex items-center justify-center gap-0.5 ${
                    isPresetActive(value)
                      ? "border-[var(--selected)] text-[var(--text)] bg-[var(--selected-bg)]"
                      : "border-[var(--border)] text-[var(--muted)] hover:bg-[var(--surface-2)]"
                  }`}
                >
                  <span className={isPresetActive(value) ? "text-[var(--selected)]" : "text-[var(--muted)]"}>
                    {icon}
                  </span>
                  <span>{label}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <label htmlFor="image-overlay-size" className="text-[var(--muted)]">{text("Ukuran", "Size")}</label>
            <span className="tabular text-[var(--text)]">{overlaySize}px</span>
          </div>
          <input id="image-overlay-size" type="range" min="40" max="1200" step="10" value={overlaySize} onChange={(e) => setOverlaySize(Number(e.target.value))} className="w-full accent-film-600" aria-label={text("Ukuran gambar overlay", "Image overlay size")} />
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="image-overlay-opacity" className="text-[var(--muted)]">{text("Opasitas", "Opacity")}</label>
            <span className="tabular text-[var(--text)]">{overlayOpacity}%</span>
          </div>
          <input id="image-overlay-opacity" type="range" min="0" max="100" step="1" value={overlayOpacity} onChange={(e) => setOverlayOpacity(Number(e.target.value))} className="w-full accent-film-600" aria-label={text("Opasitas gambar overlay", "Image overlay opacity")} />
          <p className="text-2xs text-[var(--muted)]">{text("Posisi:", "Position:")} {Math.round(overlayX)}%, {Math.round(overlayY)}% {text("dari frame output", "of the output frame")}</p>
        </div>
      )}
    </div>
  );
}
