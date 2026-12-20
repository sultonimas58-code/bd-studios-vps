"use client";

import {
  ArrowLeftRight,
  Captions,
  Crop,
  Image,
  Layers,
  Music2,
  RotateCcw,
  Scissors,
  SlidersHorizontal,
  Ratio,
  Sparkles,
  Stamp,
  Type,
  Volume2,
  Gauge,
  type LucideIcon,
} from "lucide-react";
import { useLanguage } from "./LanguageProvider";

export const EDITOR_TOOL_ORDER = [
  "Trim",
  "Musik",
  "Filter",
  "Animasi",
  "Teks",
  "Watermark",
  "Overlay",
  "Kecepatan",
  "Subtitle",
  "Rasio",
  "Latar belakang",
  "Volume",
  "Playback",
  "Mirror",
  "Potong",
] as const;

export type EditorToolLabel = (typeof EDITOR_TOOL_ORDER)[number];
export type PanelTarget =
  | "trim"
  | "audio"
  | "adjust"
  | "text"
  | "watermark"
  | "overlay"
  | "subtitle"
  | "resize"
  | "crop"
  | "animation"
  | "playback"
  | "mirror"
  | "background";

type Tool = {
  label: EditorToolLabel;
  icon: LucideIcon;
  target: PanelTarget;
};

const TOOLS: Tool[] = [
  { label: "Trim", icon: Scissors, target: "trim" },
  { label: "Musik", icon: Music2, target: "audio" },
  { label: "Filter", icon: SlidersHorizontal, target: "adjust" },
  { label: "Animasi", icon: Sparkles, target: "animation" },
  { label: "Teks", icon: Type, target: "text" },
  { label: "Watermark", icon: Stamp, target: "watermark" },
  { label: "Overlay", icon: Layers, target: "overlay" },
  { label: "Kecepatan", icon: Gauge, target: "audio" },
  { label: "Subtitle", icon: Captions, target: "subtitle" },
  { label: "Rasio", icon: Ratio, target: "resize" },
  { label: "Latar belakang", icon: Image, target: "background" },
  { label: "Volume", icon: Volume2, target: "audio" },
  { label: "Playback", icon: RotateCcw, target: "playback" },
  { label: "Mirror", icon: ArrowLeftRight, target: "mirror" },
  { label: "Potong", icon: Crop, target: "crop" },
];

/** English names for the tool ids above; the ids themselves stay untranslated because they drive panel routing. */
const TOOL_ENGLISH: Record<EditorToolLabel, string> = {
  Trim: "Trim",
  Musik: "Music",
  Filter: "Filter",
  Animasi: "Animation",
  Teks: "Text",
  Watermark: "Watermark",
  Overlay: "Overlay",
  Kecepatan: "Speed",
  Subtitle: "Subtitles",
  Rasio: "Aspect ratio",
  "Latar belakang": "Background",
  Volume: "Volume",
  Playback: "Playback",
  Mirror: "Mirror",
  Potong: "Crop",
};

export default function EditorToolDock({
  enabled,
  activeLabel,
  onSelectAction,
}: {
  enabled: boolean;
  activeLabel: EditorToolLabel | null;
  onSelectAction: (target: PanelTarget, label: EditorToolLabel) => void;
}) {
  const { text } = useLanguage();
  return (
    <nav aria-label={text("Menu editor video", "Video editor menu")} className="bd-editor-dock" data-testid="editor-tool-dock">
      <div className="bd-editor-tool-list">
        {TOOLS.map(({ label, icon: Icon, target }) => (
          <button
            key={label}
            type="button"
            disabled={!enabled}
            aria-pressed={activeLabel === label}
            aria-label={text(label, TOOL_ENGLISH[label])}
            onClick={() => onSelectAction(target, label)}
            className="bd-editor-tool"
            title={!enabled ? text("Pilih video untuk mengaktifkan alat editor.", "Select a video to enable the editor tools.") : text(`Buka ${label}`, `Open ${TOOL_ENGLISH[label]}`)}
          >
            <Icon size={19} aria-hidden="true" />
            <span>{text(label, TOOL_ENGLISH[label])}</span>
          </button>
        ))}
      </div>
      {!enabled && <p className="bd-editor-dock-hint">{text("Pilih video untuk membuka alat editor.", "Select a video to open the editor tools.")}</p>}
      {enabled && <p className="bd-editor-dock-hint">{text("Animasi hanya berlaku untuk klip video utama.", "Animations only apply to the main video clip.")}</p>}
    </nav>
  );
}
