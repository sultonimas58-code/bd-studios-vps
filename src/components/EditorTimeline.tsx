"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  AudioLines,
  ChevronLeft,
  ChevronRight,
  Image as ImageIcon,
  Music,
  Plus,
  Scissors,
  Trash2,
  Type,
  Volume2,
  VolumeX,
} from "lucide-react";
import { cn, formatDuration } from "@/lib/utils";
import type { TextOverlay } from "@/lib/types";
import { useLanguage } from "./LanguageProvider";

export interface TimelineClip {
  id: string;
  name: string;
  duration: number;
  status: "reading" | "ready" | "error";
}

interface Props {
  file: File | null;
  duration: number;
  currentTime: number;
  trimStart: number;
  trimEnd: number | null;
  onSeek: (time: number) => void;
  onTrimChange: (trimStart: number, trimEnd: number | null) => void;
  texts: TextOverlay[];
  selectedTextId: string | null;
  onSelectText: (id: string | null) => void;
  onUpdateText: (id: string, updates: Partial<TextOverlay>) => void;
  onAddText: (track?: number) => void;
  hasImageOverlay: boolean;
  onOpenOverlay: () => void;
  hasMusic: boolean;
  musicName?: string;
  onOpenAudio: () => void;
  /** Video segments on the video track; the first one is the editor's source. */
  clips?: TimelineClip[];
  onAddClips?: (files: File[]) => void;
  onMoveClip?: (from: number, to: number) => void;
  onRemoveClip?: (id: string) => void;
  /** Global length of all clips, so the playhead and bars span the whole playlist. */
  totalDuration?: number;
  /** Start time of each clip on the global timeline. */
  clipStarts?: number[];
  /** Filmstrip generation is heavy on device: keep it off until the clip is ready. */
  enabled?: boolean;
  /** Clip audio on/off, toggled from the timeline bar. */
  keepAudio?: boolean;
  onToggleAudio?: () => void;
}

const FRAME_COUNT = 8;
const FREE_TRACKS = [0, 1, 2] as const;
const MIN_SPAN = 0.2; // seconds; shortest text clip

/** Extracts evenly spaced frames from the clip for the filmstrip. */
function useFilmstrip(file: File | null, duration: number, enabled: boolean) {
  const [frames, setFrames] = useState<string[]>([]);

  useEffect(() => {
    // A new file starts with an empty filmstrip.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFrames([]);
    if (!file || !enabled || !(duration > 0)) return;

    let cancelled = false;
    const url = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    video.src = url;

    const grab = (time: number) =>
      new Promise<string | null>((resolve) => {
        const onSeeked = () => {
          video.removeEventListener("seeked", onSeeked);
          try {
            const canvas = document.createElement("canvas");
            const ratio = video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 16 / 9;
            canvas.width = 160;
            canvas.height = Math.max(2, Math.round(160 / ratio));
            const ctx = canvas.getContext("2d");
            if (!ctx) return resolve(null);
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL("image/jpeg", 0.6));
          } catch {
            resolve(null);
          }
        };
        video.addEventListener("seeked", onSeeked, { once: true });
        video.currentTime = Math.min(Math.max(time, 0), Math.max(duration - 0.05, 0));
      });

    (async () => {
      await new Promise<void>((resolve) => {
        video.onloadedmetadata = () => resolve();
        video.onerror = () => resolve();
      });
      const out: string[] = [];
      for (let i = 0; i < FRAME_COUNT; i += 1) {
        if (cancelled) break;
        const frame = await grab(((i + 0.5) / FRAME_COUNT) * duration);
        if (frame) out.push(frame);
      }
      if (!cancelled) setFrames(out);
    })();

    return () => {
      cancelled = true;
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(url);
    };
  }, [file, duration, enabled]);

  return frames;
}

type Drag =
  | { kind: "seek" }
  | { kind: "trim-start" }
  | { kind: "trim-end" }
  | {
      kind: "text-move" | "text-start" | "text-end";
      id: string;
      origStart: number;
      origEnd: number;
      originTime: number;
    };

export default function EditorTimeline({
  file,
  duration,
  currentTime,
  trimStart,
  trimEnd,
  onSeek,
  onTrimChange,
  texts,
  selectedTextId,
  onSelectText,
  onUpdateText,
  onAddText,
  hasImageOverlay,
  onOpenOverlay,
  hasMusic,
  musicName,
  onOpenAudio,
  clips = [],
  onAddClips,
  onMoveClip,
  onRemoveClip,
  totalDuration,
  clipStarts,
  enabled = true,
  keepAudio = true,
  onToggleAudio,
}: Props) {
  const { text } = useLanguage();
  const trackRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const [scrollLeft, setScrollLeft] = useState(0);
  const clipInputRef = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [selectedClip, setSelectedClip] = useState<string | null>(null);
  const frames = useFilmstrip(file, duration, enabled && !!file);

  const end = trimEnd ?? duration;
  const total = (totalDuration ?? duration) > 0 ? (totalDuration ?? duration) : 0;
  const multi = clips.length > 1;
  const clipIndex = clips.findIndex((clip) => clip.id === selectedClip);
  // The strip is wider than the screen for long videos: during playback it
  // scrolls to the left while the playhead stays at a fixed spot.
  const PX_PER_SECOND = 22;
  const contentWidth = Math.max(viewportWidth, total * PX_PER_SECOND);
  const scale = total > 0 ? contentWidth / total : 0;

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    setViewportWidth(el.clientWidth);
    const observer = new ResizeObserver(() => setViewportWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, [file]);

  useEffect(() => {
    const el = viewportRef.current;
    if (!el || scale <= 0) return;
    const target = Math.min(
      Math.max(currentTime * scale - el.clientWidth * 0.3, 0),
      Math.max(el.scrollWidth - el.clientWidth, 0)
    );
    if (Math.abs(el.scrollLeft - target) > 1) el.scrollLeft = target;
  }, [currentTime, scale]);

  const timeFromClientX = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el || total <= 0) return 0;
      const rect = el.getBoundingClientRect();
      const ratio = Math.min(Math.max((clientX - rect.left) / rect.width, 0), 1);
      return ratio * total;
    },
    [total]
  );

  const applyDrag = useCallback(
    (clientX: number) => {
      if (!drag) return;
      const time = timeFromClientX(clientX);
      if (drag.kind === "trim-start") {
        const nextStart = Math.min(time, Math.max(end - MIN_SPAN, 0));
        onTrimChange(nextStart, trimEnd);
        onSeek(nextStart);
        return;
      }
      if (drag.kind === "trim-end") {
        const nextEnd = Math.max(time, trimStart + MIN_SPAN);
        onTrimChange(trimStart, nextEnd >= total - 0.05 ? null : nextEnd);
        onSeek(nextEnd);
        return;
      }
      if (drag.kind === "seek") {
        onSeek(Math.min(Math.max(time, trimStart), end));
        return;
      }

      // Text clips: move the whole bar, or drag one of its edges.
      const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
      let start = drag.origStart;
      let stop = drag.origEnd;
      if (drag.kind === "text-move") {
        const shift = time - drag.originTime;
        const span = drag.origEnd - drag.origStart;
        start = clamp(drag.origStart + shift, 0, Math.max(total - span, 0));
        stop = start + span;
      } else if (drag.kind === "text-start") {
        start = clamp(time, 0, drag.origEnd - MIN_SPAN);
      } else {
        stop = clamp(time, drag.origStart + MIN_SPAN, total);
      }
      onUpdateText(drag.id, {
        start: Math.round(start * 10) / 10,
        end: Math.round(stop * 10) / 10,
      });
      onSeek(clamp(time, 0, total));
    },
    [drag, end, onSeek, onTrimChange, onUpdateText, timeFromClientX, total, trimEnd, trimStart]
  );

  useEffect(() => {
    if (!drag) return;
    const move = (event: PointerEvent) => applyDrag(event.clientX);
    const up = () => setDrag(null);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
    };
  }, [applyDrag, drag]);

  if (!file) return null;

  const pct = (value: number) => (total > 0 ? Math.min(Math.max((value / total) * 100, 0), 100) : 0);
  const step = [1, 2, 5, 10, 15, 30, 60, 120, 300].find((value) => value * scale >= 60) ?? 600;
  const ticks: number[] = [];
  for (let t = 0; t <= total + 0.001; t += step) ticks.push(Math.round(t * 10) / 10);
  // Fixed spot for the playhead; the strip scrolls underneath it.
  const playheadX = Math.min(Math.max(currentTime * scale - scrollLeft, 0), Math.max(viewportWidth - 2, 0));
  const barStyle = (start: number, stop: number) => ({
    left: `${pct(start)}%`,
    width: `${Math.max(pct(stop) - pct(start), 0.8)}%`,
  });

  return (
    <section aria-label={text("Timeline", "Timeline")} className="bd-timeline">
      <div className="bd-timeline-head">
        <span className="bd-timeline-title">
          <Scissors size={13} aria-hidden="true" /> {text("Timeline", "Timeline")}
        </span>
        <div className="bd-timeline-actions">
          <button type="button" className="bd-timeline-add" onClick={() => onAddText()}>
            <Plus size={13} aria-hidden="true" /> {text("Tambah teks", "Add text")}
          </button>
          <button
            type="button"
            className={cn("bd-timeline-add", hasImageOverlay && "is-on")}
            onClick={onOpenOverlay}
          >
            <ImageIcon size={13} aria-hidden="true" /> {text("Gambar", "Image")}
          </button>
          <span className="bd-timeline-time">
            {formatDuration(Math.min(currentTime, total))} / {formatDuration(total)}
          </span>
        </div>
      </div>

      <div className="bd-timeline-body">
        <div className="bd-timeline-labels" aria-hidden="true">
          <span className="bd-ruler-spacer" />
          {FREE_TRACKS.map((track) => (
            <span key={track}>{text(`Lapis ${track + 1}`, `Layer ${track + 1}`)}</span>
          ))}
          <span>{text("Video", "Video")}</span>
        </div>

        <div
          ref={viewportRef}
          className="bd-timeline-viewport"
          onScroll={(event) => setScrollLeft(event.currentTarget.scrollLeft)}
        >
        <div
          ref={trackRef}
          className="bd-timeline-content"
          style={{ width: contentWidth > 0 ? `${contentWidth}px` : undefined }}
        >
          <div className="bd-timeline-ruler" aria-hidden="true">
            {ticks.map((tick) => (
              <span key={tick} className="bd-ruler-tick" style={{ left: `${pct(tick)}%` }}>
                {Math.round(tick)}s
              </span>
            ))}
          </div>
        <div
          className="bd-timeline-tracks"
          onPointerDown={(event) => {
            if (event.target !== event.currentTarget) return;
            setDrag({ kind: "seek" });
            applyDrag(event.clientX);
          }}
        >
          {/* Three free layers above the video: any mix of text, image and music. */}
          {FREE_TRACKS.map((track) => {
            const trackTexts = texts.filter((overlay) => (overlay.track ?? 0) === track);
            return (
              <div
                key={track}
                className="bd-track bd-track-free"
                role="group"
                aria-label={text(`Lapisan ${track + 1}`, `Layer ${track + 1}`)}
                onPointerDown={(event) => {
                  if (event.target !== event.currentTarget) return;
                  setDrag({ kind: "seek" });
                  applyDrag(event.clientX);
                }}
              >
                {trackTexts.map((overlay) => {
                  const start = overlay.start ?? 0;
                  const stop = overlay.end ?? total;
                  const selected = overlay.id === selectedTextId;
                  return (
                    <div
                      key={overlay.id}
                      className={cn("bd-clip bd-clip-text", selected && "is-selected")}
                      style={barStyle(start, stop)}
                      role="button"
                      tabIndex={0}
                      aria-label={text(
                        `Teks “${overlay.text}” dari ${formatDuration(start)} sampai ${formatDuration(stop)}`,
                        `Text “${overlay.text}” from ${formatDuration(start)} to ${formatDuration(stop)}`
                      )}
                      onPointerDown={(event) => {
                        event.stopPropagation();
                        onSelectText(overlay.id);
                        setDrag({
                          kind: "text-move",
                          id: overlay.id,
                          origStart: start,
                          origEnd: stop,
                          originTime: timeFromClientX(event.clientX),
                        });
                      }}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          onSelectText(overlay.id);
                        }
                        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
                          const delta = event.key === "ArrowRight" ? 0.1 : -0.1;
                          const span = stop - start;
                          const nextStart = Math.min(Math.max(start + delta, 0), Math.max(total - span, 0));
                          onUpdateText(overlay.id, {
                            start: Math.round(nextStart * 10) / 10,
                            end: Math.round((nextStart + span) * 10) / 10,
                          });
                        }
                      }}
                    >
                      <Type size={11} aria-hidden="true" />
                      <span className="bd-clip-label">{overlay.text || text("(kosong)", "(empty)")}</span>
                      <span
                        className="bd-clip-handle is-start"
                        role="presentation"
                        onPointerDown={(event) => {
                          event.stopPropagation();
                          onSelectText(overlay.id);
                          setDrag({
                            kind: "text-start",
                            id: overlay.id,
                            origStart: start,
                            origEnd: stop,
                            originTime: start,
                          });
                        }}
                      />
                      <span
                        className="bd-clip-handle is-end"
                        role="presentation"
                        onPointerDown={(event) => {
                          event.stopPropagation();
                          onSelectText(overlay.id);
                          setDrag({
                            kind: "text-end",
                            id: overlay.id,
                            origStart: start,
                            origEnd: stop,
                            originTime: stop,
                          });
                        }}
                      />
                    </div>
                  );
                })}

                {track === 1 &&
                  (hasImageOverlay ? (
                    <button
                      type="button"
                      className="bd-clip bd-clip-overlay"
                      style={barStyle(0, total)}
                      onClick={onOpenOverlay}
                    >
                      <ImageIcon size={11} aria-hidden="true" />
                      <span className="bd-clip-label">{text("Overlay gambar", "Image overlay")}</span>
                    </button>
                  ) : (
                    <button type="button" className="bd-track-empty" onClick={onOpenOverlay}>
                      <ImageIcon size={12} aria-hidden="true" /> {text("Gambar", "Image")}
                    </button>
                  ))}

                {track === 2 &&
                  (hasMusic ? (
                    <button type="button" className="bd-clip bd-clip-audio" style={barStyle(0, total)} onClick={onOpenAudio}>
                      <AudioLines size={11} aria-hidden="true" />
                      <span className="bd-clip-label">{musicName || text("Soundtrack", "Soundtrack")}</span>
                    </button>
                  ) : (
                    <button type="button" className="bd-track-empty" onClick={onOpenAudio}>
                      <Music size={12} aria-hidden="true" /> {text("Musik", "Music")}
                    </button>
                  ))}

                {trackTexts.length === 0 && track === 0 && (
                  <button type="button" className="bd-track-empty" onClick={() => onAddText(track)}>
                    <Plus size={12} aria-hidden="true" /> {text("Teks di sini", "Text here")}
                  </button>
                )}
              </div>
            );
          })}

          {/* Video track: one block per clip once there are several. */}
          {multi ? (
            <div className="bd-track bd-track-video bd-track-segments" role="group" aria-label={text("Track video", "Video track")}>
              {clips.map((clip, index) => (
                <button
                  key={clip.id}
                  type="button"
                  className={cn("bd-segment", selectedClip === clip.id && "is-selected")}
                  style={{ flexGrow: Math.max(clip.duration || 1, 0.5) }}
                  onClick={() => {
                    setSelectedClip(clip.id);
                    onSeek(clipStarts?.[index] ?? 0);
                  }}
                  aria-pressed={selectedClip === clip.id}
                >
                  <span className="bd-segment-index">{index + 1}</span>
                  <span className="bd-clip-label">
                    {clip.status === "reading"
                      ? text("Membaca…", "Reading…")
                      : clip.status === "error"
                        ? text("Gagal dibaca", "Can't read")
                        : formatDuration(clip.duration)}
                  </span>
                </button>
              ))}
            </div>
          ) : (
          <div className="bd-track bd-track-video">
            <div className="bd-timeline-frames" aria-hidden="true">
              {frames.length > 0 ? (
                frames.map((frame, index) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={index} src={frame} alt="" draggable={false} />
                ))
              ) : (
                <span className="bd-timeline-placeholder">
                  {enabled ? text("Menyiapkan pratinjau…", "Preparing preview…") : text("Timeline", "Timeline")}
                </span>
              )}
            </div>
            <div className="bd-timeline-dim" style={{ left: 0, width: `${pct(trimStart)}%` }} aria-hidden="true" />
            <div className="bd-timeline-dim" style={{ right: 0, width: `${100 - pct(end)}%` }} aria-hidden="true" />
            <button
              type="button"
              className={cn("bd-timeline-handle", drag?.kind === "trim-start" && "is-active")}
              style={{ left: `${pct(trimStart)}%` }}
              aria-label={text("Geser awal trim", "Drag trim start")}
              onPointerDown={(event) => {
                event.stopPropagation();
                setDrag({ kind: "trim-start" });
              }}
            />
            <button
              type="button"
              className={cn("bd-timeline-handle", drag?.kind === "trim-end" && "is-active")}
              style={{ left: `${pct(end)}%` }}
              aria-label={text("Geser akhir trim", "Drag trim end")}
              onPointerDown={(event) => {
                event.stopPropagation();
                setDrag({ kind: "trim-end" });
              }}
            />
          </div>
          )}

        </div>
        </div>
        <div className="bd-timeline-playhead" data-testid="timeline-playhead" style={{ left: `${playheadX}px` }} aria-hidden="true" />
        </div>
      </div>

      <div className="bd-clipbar">
        {onToggleAudio && (
          <button
            type="button"
            className={cn("bd-clipbar-btn bd-audio-toggle", !keepAudio && "is-muted")}
            aria-pressed={!keepAudio}
            onClick={onToggleAudio}
            aria-label={keepAudio ? text("Bisukan audio klip", "Mute clip audio") : text("Bunyikan audio klip", "Unmute clip audio")}
            title={keepAudio ? text("Bisukan audio klip", "Mute clip audio") : text("Bunyikan audio klip", "Unmute clip audio")}
          >
            {keepAudio ? <Volume2 size={16} aria-hidden="true" /> : <VolumeX size={16} aria-hidden="true" />}
          </button>
        )}
        <button type="button" className="bd-timeline-add" onClick={() => clipInputRef.current?.click()}>
          <Plus size={13} aria-hidden="true" /> {text("Tambah klip", "Add clip")}
        </button>
        <input
          ref={clipInputRef}
          type="file"
          accept="video/*,image/*"
          multiple
          className="hidden"
          onChange={(event) => {
            const files = [...(event.target.files ?? [])];
            if (files.length > 0) onAddClips?.(files);
            event.target.value = "";
          }}
        />
        {multi && (
          <>
            <button
              type="button"
              className="bd-clipbar-btn"
              disabled={clipIndex <= 0}
              aria-label={text("Geser klip ke kiri", "Move clip left")}
              onClick={() => onMoveClip?.(clipIndex, clipIndex - 1)}
            >
              <ChevronLeft size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="bd-clipbar-btn"
              disabled={clipIndex < 0 || clipIndex >= clips.length - 1}
              aria-label={text("Geser klip ke kanan", "Move clip right")}
            >
              <ChevronRight size={14} aria-hidden="true" onClick={() => onMoveClip?.(clipIndex, clipIndex + 1)} />
            </button>
            <button
              type="button"
              className="bd-clipbar-btn"
              disabled={clipIndex < 0 || clips.length < 2}
              aria-label={text("Hapus klip dari daftar", "Remove clip from the list")}
              onClick={() => selectedClip && onRemoveClip?.(selectedClip)}
            >
              <Trash2 size={13} aria-hidden="true" />
            </button>
          </>
        )}
        {multi && <span className="bd-clipbar-note">{text("Ketuk klip untuk memilih, lalu geser urutannya.", "Tap a clip to select it, then reorder.")}</span>}
      </div>
    </section>
  );
}
