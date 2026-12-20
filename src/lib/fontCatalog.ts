export interface BuiltInFont {
  name: string;
  family: string;
  /** FFmpeg virtual filesystem filename for fonts bundled with the app. */
  ffmpegFile?: string;
  /** Public URL used by preview and FFmpeg worker. */
  url?: string;
}

export const BUILT_IN_FONTS: readonly BuiltInFont[] = [
  { name: "Arial", family: "Arial, sans-serif" },
  { name: "Inter", family: "'Inter', sans-serif" },
  { name: "Roboto", family: "'Roboto', sans-serif" },
  { name: "Poppins", family: "'Poppins', sans-serif" },
  { name: "Montserrat", family: "'Montserrat', sans-serif" },
  { name: "Noto Sans", family: "'BD Noto Sans', sans-serif", ffmpegFile: "bd-noto-sans.ttf", url: "/fonts/BD-NotoSans.ttf" },
  { name: "DejaVu Serif", family: "'BD DejaVu Serif', serif", ffmpegFile: "bd-dejavu-serif.ttf", url: "/fonts/BD-DejaVuSerif.ttf" },
  { name: "DejaVu Mono", family: "'BD DejaVu Mono', monospace", ffmpegFile: "bd-dejavu-mono.ttf", url: "/fonts/BD-DejaVuMono.ttf" },
  { name: "Liberation Serif", family: "'BD Liberation Serif', serif", ffmpegFile: "bd-liberation-serif.ttf", url: "/fonts/BD-LiberationSerif.ttf" },
  { name: "Liberation Mono", family: "'BD Liberation Mono', monospace", ffmpegFile: "bd-liberation-mono.ttf", url: "/fonts/BD-LiberationMono.ttf" },
] as const;

/** Geist is the established export fallback for legacy and unavailable fonts. */
export const EXPORT_FALLBACK_FONT: BuiltInFont = {
  name: "BD Studio Geist",
  family: "'BD Studio Geist', sans-serif",
  ffmpegFile: "reframe-text.ttf",
  url: "/fonts/Geist-Regular.ttf",
};

export function getBundledFontForFamily(name?: string): BuiltInFont | undefined {
  return BUILT_IN_FONTS.find((font) => font.name === name && font.ffmpegFile && font.url) ?? EXPORT_FALLBACK_FONT;
}
