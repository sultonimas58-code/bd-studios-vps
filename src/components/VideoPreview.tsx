/* eslint-disable jsx-a11y/no-noninteractive-tabindex, jsx-a11y/no-noninteractive-element-interactions */
"use client";

import { useEffect, useRef, useState, useCallback, RefObject } from "react";
import { EditRecipe, TextOverlay, TimelineTrack, MultiTrackEditorState, OverlayPosition } from "@/lib/types";
import CropOverlay from "./CropOverlay";
import { clampCrop, isFullFrame, type CropRect } from "@/lib/crop";
import { outputFrame, sourceRect, SAFE_AREAS } from "@/lib/framing";
import { cn, formatDuration } from "@/lib/utils";
import { resolveOutputSize } from "@/lib/ffmpegArgs";
import { Camera, Columns2, Grid3x3, Frame, SquareDashed, Maximize2, Minimize2, Play, Pause } from "lucide-react";
import ComparisonPreview from "./ComparisonPreview";
import DraggableTextOverlays from "./DraggableTextOverlays";
import { trackFeature } from "@/lib/featureTelemetry";
import { isNativeAndroid, saveBlobToAndroidDownloads } from "@/lib/nativeDownloads";
import { useLanguage } from "./LanguageProvider";

interface Props {
  file: File | null;
  recipe?: EditRecipe;
  backgroundImageFile?: File | null;
  videoRef: RefObject<HTMLVideoElement | null>;
  selectedTextId?: string | null;
  onSelectText?: (id: string | null) => void;
  onUpdateText?: (id: string, updates: Partial<TextOverlay>) => void;
  imageOverlay?: { file: File; position: OverlayPosition; size: number; opacity: number; x: number; y: number } | null;
  onImageOverlayPositionChange?: (x: number, y: number) => void;
  // Phase 1 MVP: Multi-track support
  multiTrackState?: MultiTrackEditorState | null;
  multiTrackVideoRefs?: Record<string, RefObject<HTMLVideoElement | null>>;
  /** While the Crop section is open: the crop box to draw, and where its changes go. */
  cropEditor?: { ratio: number | null; onChange: (crop: CropRect) => void } | null;
  /** Dragging the picture pans the crop window; the result is exported too. */
  onCropChange?: (crop: CropRect) => void;
  /** Playback position, for the timeline under the preview. */
  onTimeUpdate?: (time: number) => void;
  /** Ordered clips played back to back without merging (first one is `file`). */
  playlist?: File[] | null;
  /** Global start time of each playlist clip. */
  clipStarts?: number[];
  onClipChange?: (index: number) => void;
  /** Ask the preview to jump to a global timeline position. */
  seekRequest?: { index: number; time: number; nonce: number } | null;
  /** Fill the available stage height (one-screen editor layout) instead of a fixed max height. */
  fillHeight?: boolean;
  /** Controlled fullscreen, so the editor's own control row can toggle it. */
  fullscreen?: boolean;
  onFullscreenChange?: (open: boolean) => void;
  /** Reports playback, for the editor's play/pause button. */
  onPlayingChange?: (playing: boolean) => void;
}

export default function VideoPreview({
  file,
  recipe,
  backgroundImageFile = null,
  videoRef,
  selectedTextId = null,
  onSelectText,
  onUpdateText,
  imageOverlay = null,
  onImageOverlayPositionChange,
  multiTrackState,
  multiTrackVideoRefs,
  cropEditor = null,
  onCropChange,
  onTimeUpdate,
  playlist = null,
  clipStarts,
  onClipChange,
  seekRequest = null,
  fillHeight = false,
  fullscreen: fullscreenProp,
  onFullscreenChange,
  onPlayingChange,
}: Props) {
  const { text } = useLanguage();
  const lastId = useRef(0);
  const urlRef = useRef<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);
  const pendingSeek = useRef<number | null>(null);
  const activeFile = playlist && playlist.length > 0 ? playlist[Math.min(activeIndex, playlist.length - 1)]! : file;
  const timeOffset = clipStarts?.[activeIndex] ?? 0;
  const [mediaDuration, setMediaDuration] = useState(0);
  const [backgroundImageUrl, setBackgroundImageUrl] = useState<string | null>(null);
  const [reversePlaying, setReversePlaying] = useState(false);
  const [forwardPlaying, setForwardPlaying] = useState(false);
  const [reversePlayhead, setReversePlayhead] = useState(0);
  const [showOverlay, setShowOverlay] = useState(false);
  const [showComparison, setShowComparison] = useState(false);
  const [showGridOverlay, setShowGridOverlay] = useState(false);
  // Preview-only: never part of the edit, so it can't reach the export.
  const [showSafeArea, setShowSafeArea] = useState(false);
  const [internalFullscreen, setInternalFullscreen] = useState(false);
  const isFullscreen = fullscreenProp ?? internalFullscreen;
  const setFullscreen = useCallback(
    (open: boolean) => {
      if (onFullscreenChange) onFullscreenChange(open);
      else setInternalFullscreen(open);
    },
    [onFullscreenChange]
  );
  const [sourceRatio, setSourceRatio] = useState(16 / 9);
  const [containerDimensions, setContainerDimensions] = useState({
    width: 0,
    height: 0,
  });
  const previewContainerRef = useRef<HTMLDivElement>(null);
  const imageDragRef = useRef<{ pointerId: number; offsetX: number; offsetY: number } | null>(null);
  const [imageOverlayUrl, setImageOverlayUrl] = useState<{ file: File; url: string; aspectRatio: number } | null>(null);
  const onLoadedRef = useRef<(() => void) | null>(null);
  const reverseRef = useRef(Boolean(recipe?.reverse));

  useEffect(() => {
    if (!backgroundImageFile) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- The effect owns this local object URL.
      setBackgroundImageUrl(null);
      return;
    }
    const url = URL.createObjectURL(backgroundImageFile);
    setBackgroundImageUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [backgroundImageFile]);

  // Fullscreen is an in-app overlay rather than the browser Fullscreen API:
  // the WebView used by the APK can hide the page toolbar, which left no way
  // back. The overlay keeps its own always-visible exit button and Escape key.
  useEffect(() => {
    if (!isFullscreen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFullscreen(false);
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isFullscreen, setFullscreen]);

  const toggleFullscreen = useCallback(() => setFullscreen(!isFullscreen), [setFullscreen, isFullscreen]);
  
  // Phase 1 MVP: Multi-track URL management
  const multiTrackUrlRefs = useRef<Record<string, string | null>>({});

  const handleGrabFrame = useCallback(() => {
    const video = videoRef.current;
    if (!video || video.readyState < 2) return;

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      canvas.toBlob((blob) => {
        if (!blob) return;

      const totalSec = Math.floor(video.currentTime);
      const mins = String(Math.floor(totalSec / 60)).padStart(2, "0");
        const secs = String(totalSec % 60).padStart(2, "0");
        const filename = `frame-${mins}m${secs}s.png`;

        if (isNativeAndroid()) {
          void saveBlobToAndroidDownloads(blob, filename).catch((error) => {
            console.error("Could not save the video frame:", error);
          });
          return;
        }

        const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    }, "image/png");
  }, [videoRef]);

  useEffect(() => {
    if (!activeFile) return;

    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    // Part of the same object-URL/video-element imperative lifecycle below
    // (video.src, video.load()), not a derivable value.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setIsLoading(true);
    const id = ++lastId.current;
    const url = URL.createObjectURL(activeFile);

    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current);
    }
    urlRef.current = url;

    const video = videoRef.current;
    if (!video) return;

    video.src = url;
    video.load();

    const handleLoaded = () => {
      if (lastId.current !== id) return;
      if (pendingSeek.current !== null) {
        video.currentTime = pendingSeek.current;
        pendingSeek.current = null;
        return;
      }
      if (!reverseRef.current) video.play().catch(() => {});
    };

    onLoadedRef.current = handleLoaded;

    video.addEventListener("loadeddata", handleLoaded);

    return () => {
      if (onLoadedRef.current) {
        video.removeEventListener("loadeddata", onLoadedRef.current);
        onLoadedRef.current = null;
      }

      if (video) {
        video.pause();
        video.removeAttribute("src");
        video.load();
      }

      if (urlRef.current === url) {
        URL.revokeObjectURL(urlRef.current);
        urlRef.current = null;
      }
    };
  }, [activeFile, videoRef]);

  // Playlist: a seek request picks the clip and the local position.
  useEffect(() => {
    if (!seekRequest) return;
    if (seekRequest.index !== activeIndex) {
      pendingSeek.current = seekRequest.time;
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setActiveIndex(seekRequest.index);
      return;
    }
    const video = videoRef.current;
    if (video) video.currentTime = seekRequest.time;
    // Only a new request (nonce) should seek.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seekRequest?.nonce]);

  // A new playlist (or a reordered one) starts from its first clip.
  const playlistKey = playlist?.map((clip) => `${clip.name}:${clip.size}:${clip.lastModified}`).join("|") ?? "";
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setActiveIndex(0);
  }, [playlistKey]);

  // Phase 1 MVP: Setup multi-track video sources
  useEffect(() => {
    if (!multiTrackState || !multiTrackVideoRefs) return;

    multiTrackState.timelineTracks.forEach((track) => {
      if (track.type !== "video" || !track.source) return;

      const videoRef = multiTrackVideoRefs[track.id];
      if (!videoRef?.current) return;

      // Cleanup old URL
      if (multiTrackUrlRefs.current[track.id]) {
        URL.revokeObjectURL(multiTrackUrlRefs.current[track.id]!);
      }

      // Create new URL and load
      const url = URL.createObjectURL(track.source);
      multiTrackUrlRefs.current[track.id] = url;
      videoRef.current.src = url;
      videoRef.current.load();

      // Auto-play for preview
      videoRef.current.play().catch(() => {});
    });

    return () => {
      // Cleanup URLs on unmount
      Object.values(multiTrackUrlRefs.current).forEach((url) => {
        if (url) URL.revokeObjectURL(url);
      });
      multiTrackUrlRefs.current = {};
    };
  }, [multiTrackState, multiTrackVideoRefs]);

  // Narrow dependencies: these used to re-run on every recipe change (every
  // slider tick), re-assigning the same values on the media element.
  const keepAudio = recipe?.keepAudio;
  const speed = recipe?.speed;
  const reverse = Boolean(recipe?.reverse);
  const trimStart = recipe?.trimStart ?? 0;
  const trimEnd = recipe?.trimEnd ?? null;

  useEffect(() => {
    reverseRef.current = reverse;
  }, [reverse]);

  useEffect(() => {
    if (!videoRef.current || keepAudio === undefined) return;
    videoRef.current.muted = !keepAudio;
  }, [keepAudio, videoRef]);

  useEffect(() => {
    if (!videoRef.current || speed === undefined) return;
    videoRef.current.playbackRate = speed;
  }, [speed, videoRef]);

  // Reverse is implemented as repeated, bounded seeks rather than a negative
  // playbackRate (unsupported by browser media elements). The dedicated
  // slider remains directly seekable while playback is paused or running.
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    video.pause();
    setReversePlaying(false);
    const end = trimEnd ?? (Number.isFinite(video.duration) ? video.duration : 0);
    if (reverse && video.readyState > 0) {
      if (video.currentTime < trimStart || video.currentTime > end) video.currentTime = end;
      setReversePlayhead(video.currentTime);
    } else {
      setReversePlayhead(video.currentTime || 0);
    }
  }, [file, reverse, trimStart, trimEnd, videoRef]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !reverse || !reversePlaying) return;
    const end = trimEnd ?? (Number.isFinite(video.duration) ? video.duration : 0);
    const lowerBound = Math.max(0, Math.min(trimStart, end));
    if (video.currentTime <= lowerBound + 0.02) video.currentTime = end;

    let frameId = 0;
    let previousTime = performance.now();
    let lastSeekAt = previousTime;
    let lastDisplayAt = previousTime;
    const seekFrame = (now: number) => {
      const elapsed = Math.min(100, now - previousTime);
      previousTime = now;
      if (now - lastSeekAt >= 33) {
        const next = Math.max(lowerBound, video.currentTime - (elapsed * (speed ?? 1)) / 1000);
        video.currentTime = next;
        lastSeekAt = now;
        if (now - lastDisplayAt >= 80 || next <= lowerBound) {
          setReversePlayhead(next);
          lastDisplayAt = now;
        }
        if (next <= lowerBound) {
          setReversePlaying(false);
          return;
        }
      }
      frameId = requestAnimationFrame(seekFrame);
    };
    frameId = requestAnimationFrame(seekFrame);
    return () => cancelAnimationFrame(frameId);
  }, [reverse, reversePlaying, speed, trimStart, trimEnd, videoRef]);

  // Preview every clip animation with the same timing the export uses.
  useEffect(() => {
    const video = videoRef.current;
    const animationName = recipe?.animation ?? "none";
    if (!video || animationName === "none" || typeof video.animate !== "function") return;

    const start = Math.max(0, trimStart);
    const end = trimEnd ?? (Number.isFinite(video.duration) ? video.duration : 0);
    const clipDuration = Math.max(0.1, (end - start) / Math.max(0.25, speed ?? 1));
    let keyframes: Keyframe[];
    let animationDuration: number;
    let startsAt = 0;
    switch (animationName) {
      case "fade-in":
        keyframes = [{ opacity: 0 }, { opacity: 1 }];
        animationDuration = Math.max(0.001, Math.min(0.5, clipDuration)) * 1000;
        break;
      case "fade-out":
        keyframes = [{ opacity: 1 }, { opacity: 0 }];
        animationDuration = Math.max(0.001, Math.min(0.5, clipDuration / 2)) * 1000;
        startsAt = Math.max(0, clipDuration * 1000 - animationDuration);
        break;
      case "zoom-in":
        keyframes = [{ transform: "scale(1)" }, { transform: "scale(1.15)" }];
        animationDuration = clipDuration * 1000;
        break;
      case "zoom-out":
        keyframes = [{ transform: "scale(1.15)" }, { transform: "scale(1)" }];
        animationDuration = clipDuration * 1000;
        break;
      case "swirl":
        keyframes = [{ transform: "rotate(0deg) scale(1)" }, { transform: "rotate(12deg) scale(1.12)" }];
        animationDuration = clipDuration * 1000;
        break;
      case "slide-right":
        keyframes = [{ transform: "translateX(-60%)" }, { transform: "translateX(0)" }];
        animationDuration = Math.max(0.001, Math.min(0.6, clipDuration)) * 1000;
        break;
      default:
        return;
    }
    const clipAnimation = video.animate(keyframes, { duration: animationDuration, fill: "both", easing: "linear" });
    clipAnimation.pause();
    const syncToPlayhead = () => {
      const sourceElapsed = recipe?.reverse ? end - video.currentTime : video.currentTime - start;
      const elapsed = Math.max(0, Math.min(clipDuration, sourceElapsed / Math.max(0.25, speed ?? 1))) * 1000;
      clipAnimation.currentTime = elapsed - startsAt;
    };
    let frameId = 0;
    const animateWhilePlaying = () => {
      syncToPlayhead();
      if (!video.paused && !video.ended) frameId = requestAnimationFrame(animateWhilePlaying);
    };
    const onPlay = () => {
      cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(animateWhilePlaying);
    };
    const onPause = () => {
      cancelAnimationFrame(frameId);
      syncToPlayhead();
    };
    video.addEventListener("loadeddata", syncToPlayhead);
    video.addEventListener("timeupdate", syncToPlayhead);
    video.addEventListener("seeking", syncToPlayhead);
    video.addEventListener("seeked", syncToPlayhead);
    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);
    syncToPlayhead();
    return () => {
      cancelAnimationFrame(frameId);
      video.removeEventListener("loadeddata", syncToPlayhead);
      video.removeEventListener("timeupdate", syncToPlayhead);
      video.removeEventListener("seeking", syncToPlayhead);
      video.removeEventListener("seeked", syncToPlayhead);
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPause);
      clipAnimation.cancel();
    };
  }, [file, recipe?.animation, recipe?.reverse, speed, trimStart, trimEnd, mediaDuration, videoRef]);

  /**
   * Track preview container dimensions for text overlay positioning.
   * ResizeObserver also catches layout-driven size changes (sidebar, panel
   * expansion) that a window `resize` listener missed, and the guard skips
   * re-renders when the size hasn't meaningfully changed.
   */
  useEffect(() => {
    const el = previewContainerRef.current;
    if (!el) return;

    let last = { width: -1, height: -1 };
    const update = (width: number, height: number) => {
      if (Math.abs(last.width - width) < 1 && Math.abs(last.height - height) < 1) return;
      last = { width, height };
      setContainerDimensions(last);
    };

    const rect = el.getBoundingClientRect();
    update(rect.width, rect.height);

    if (typeof ResizeObserver === "undefined") {
      const onResize = () => {
        const r = el.getBoundingClientRect();
        update(r.width, r.height);
      };
      window.addEventListener("resize", onResize);
      return () => window.removeEventListener("resize", onResize);
    }

    const observer = new ResizeObserver((entries) => {
      const box = entries[0]?.contentRect;
      if (box) update(box.width, box.height);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [file]);

  // The output frame inside the viewer, shared by the framing overlay and
  // the safe-area guides (src/lib/framing.ts).
  const frame = recipe ? outputFrame(recipe, sourceRatio) : null;
  const outputSize = recipe ? resolveOutputSize(recipe) : null;
  const outputAspectRatio = outputSize ? outputSize.width / outputSize.height : 16 / 9;
  const overlay = showOverlay ? frame : null;
  // After "OK" in the crop panel the preview shows the cut video itself: the
  // kept part, scaled to fill the export frame without stretching. Only "fit"
  // framing (the default) pads the picture; "fill" covers the frame.
  const appliedCrop =
    recipe && !cropEditor && recipe.framing !== "fill" && !isFullFrame(recipe.crop)
      ? recipe.crop
      : null;
  const keptBox =
    appliedCrop && sourceRatio > 0
      ? sourceRect((sourceRatio * appliedCrop.width) / appliedCrop.height, outputAspectRatio)
      : null;
  // Touch-drag on the picture moves the crop window; centre guides snap it.
  const panRef = useRef<{ x: number; y: number; crop: CropRect; frame: { w: number; h: number } } | null>(null);
  const [panGuides, setPanGuides] = useState<{ x: boolean; y: boolean }>({ x: false, y: false });
  const canPan = Boolean(appliedCrop && onCropChange);
  const endPan = () => {
    panRef.current = null;
    setPanGuides({ x: false, y: false });
  };
  const inset = (value: string) => parseFloat(value) / 100;
  const frameWidth = frame ? containerDimensions.width * (1 - inset(frame.left) - inset(frame.right)) : 0;
  const frameHeight = frame ? containerDimensions.height * (1 - inset(frame.top) - inset(frame.bottom)) : 0;
  const reverseMin = Math.max(0, trimStart);
  const reverseMax = trimEnd ?? mediaDuration;
  const useCustomControls = reverse || Boolean(recipe?.mirror) || Boolean(recipe?.animation && recipe.animation !== "none");
  const seekMin = reverse ? reverseMin : 0;
  const seekMax = reverse ? Math.max(reverseMin + 0.01, reverseMax) : Math.max(0.01, mediaDuration);
  const togglePreviewPlayback = () => {
    const video = videoRef.current;
    if (!video) return;
    if (!reverse) {
      if (video.paused) video.play().catch(() => {});
      else video.pause();
      return;
    }
    if (reversePlaying) {
      setReversePlaying(false);
      return;
    }
    const end = reverseMax > reverseMin ? reverseMax : video.duration;
    if (video.currentTime <= reverseMin + 0.02 || video.currentTime > end) video.currentTime = end;
    setReversePlayhead(video.currentTime);
    video.pause();
    setReversePlaying(true);
  };
  const imagePreviewWidth = recipe && frameWidth > 0 && imageOverlay ? imageOverlay.size * (frameWidth / resolveOutputSize(recipe).width) : 0;
  const currentImageOverlayUrl = imageOverlay && imageOverlayUrl && imageOverlayUrl.file === imageOverlay.file
    ? imageOverlayUrl.url
    : null;
  const imageAspectRatio = imageOverlay && imageOverlayUrl?.file === imageOverlay.file ? imageOverlayUrl.aspectRatio : 1;
  const imagePreviewHeight = imagePreviewWidth * imageAspectRatio;
  const clampCenterPercent = (position: number, size: number, frameSize: number) => {
    const halfSizePercent = frameSize > 0 ? Math.min(50, (size / frameSize) * 50) : 50;
    return Math.max(halfSizePercent, Math.min(100 - halfSizePercent, position));
  };
  const imageCenterX = imageOverlay ? clampCenterPercent(imageOverlay.x, imagePreviewWidth, frameWidth) : 50;
  const imageCenterY = imageOverlay ? clampCenterPercent(imageOverlay.y, imagePreviewHeight, frameHeight) : 50;

  useEffect(() => {
    if (!imageOverlay?.file) return;
    const url = URL.createObjectURL(imageOverlay.file);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- This effect owns the object URL lifecycle.
    setImageOverlayUrl({ file: imageOverlay.file, url, aspectRatio: 1 });
    return () => URL.revokeObjectURL(url);
  }, [imageOverlay?.file]);

  const handleImagePointerDown = (e: React.PointerEvent<HTMLImageElement>) => {
    if (!imageOverlay || !onImageOverlayPositionChange) return;
    e.preventDefault();
    e.stopPropagation();
    const frameRect = e.currentTarget.parentElement?.getBoundingClientRect();
    if (!frameRect) return;
    const imageRect = e.currentTarget.getBoundingClientRect();
    const renderedCenterX = imageRect.left - frameRect.left + imageRect.width / 2;
    const renderedCenterY = imageRect.top - frameRect.top + imageRect.height / 2;
    imageDragRef.current = {
      pointerId: e.pointerId,
      offsetX: e.clientX - frameRect.left - renderedCenterX,
      offsetY: e.clientY - frameRect.top - renderedCenterY,
    };
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handleImagePointerMove = (e: React.PointerEvent<HTMLImageElement>) => {
    const drag = imageDragRef.current;
    if (!drag || drag.pointerId !== e.pointerId || !imageOverlay || !onImageOverlayPositionChange) return;
    const frameRect = e.currentTarget.parentElement?.getBoundingClientRect();
    if (!frameRect || frameRect.width <= 0 || frameRect.height <= 0) return;
    const imageRect = e.currentTarget.getBoundingClientRect();
    const imageWidth = imageRect.width;
    const imageHeight = imageRect.height;
    const centerX = e.clientX - frameRect.left - drag.offsetX;
    const centerY = e.clientY - frameRect.top - drag.offsetY;
    const minX = Math.min(50, (imageWidth / 2 / frameRect.width) * 100);
    const maxX = Math.max(50, 100 - minX);
    const minY = Math.min(50, (imageHeight / 2 / frameRect.height) * 100);
    const maxY = Math.max(50, 100 - minY);
    onImageOverlayPositionChange(
      Math.max(minX, Math.min(maxX, (centerX / frameRect.width) * 100)),
      Math.max(minY, Math.min(maxY, (centerY / frameRect.height) * 100)),
    );
  };

  const handleImagePointerEnd = (e: React.PointerEvent<HTMLImageElement>) => {
    if (imageDragRef.current?.pointerId !== e.pointerId) return;
    imageDragRef.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };

  if (!file) return null;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.code === "Space") {
      const target = e.target as HTMLElement;
      if (
        target.tagName === "INPUT" ||
        target.tagName === "TEXTAREA" ||
        target.isContentEditable
      ) {
        return;
      }

      const video = videoRef.current;
      if (video) {
        e.preventDefault(); // Prevent default page scroll
        if (reverse) {
          if (reversePlaying) {
            setReversePlaying(false);
          } else {
            const end = trimEnd ?? video.duration;
            if (video.currentTime <= trimStart + 0.02) video.currentTime = end;
            setReversePlayhead(video.currentTime);
            setReversePlaying(true);
          }
          return;
        }
        if (video.paused) {
          video.play().catch(() => {});
        } else {
          video.pause();
        }
      }
    }
  };

  // Pressed state comes from `.btn[aria-pressed="true"]` (warm brown outline).
  const toolButton = (pressed: boolean) => cn("btn btn-sm", pressed ? "btn-secondary" : "btn-ghost");

  return (
    <>
      <div
        ref={previewContainerRef}
        role="group"
        // The frame wipes open once when a video is first shown (clip-path on
        // this wrapper only; the <video> itself is never animated).
        className={cn(
          "frame-reveal relative aspect-video w-full overflow-hidden rounded-[4px] border border-[var(--viewer-frame)] bg-[var(--viewer)]",
          fillHeight && "bd-frame-fill",
          isFullscreen && "bd-preview-fullscreen"
        )}
        tabIndex={0}
        onKeyDown={handleKeyDown}
        aria-label={reverse
          ? text("Pratinjau video mundur", "Reverse video preview")
          : text("Pratinjau video (tekan Spasi untuk putar/jeda)", "Video preview (press Space to play/pause)")}
        style={{
          aspectRatio: outputSize ? `${outputSize.width} / ${outputSize.height}` : undefined,
          "--frame-ar": outputAspectRatio,
          // Phones keep the preview shorter so a swipe can start outside it.
          maxHeight: "var(--preview-max-height, 72dvh)",
          maxWidth: outputSize ? `min(100%, calc(72dvh * ${outputAspectRatio}))` : undefined,
          backgroundColor: recipe?.backgroundColor ?? "#000000",
          backgroundImage: backgroundImageUrl && recipe?.framing === "fit" ? `url("${backgroundImageUrl}")` : undefined,
          backgroundPosition: "center",
          backgroundSize: "cover",
        } as React.CSSProperties}
      >
        {isFullscreen && (
          <button
            type="button"
            onClick={() => setFullscreen(false)}
            className="bd-preview-exit btn btn-primary btn-sm"
            aria-label={text("Keluar layar penuh", "Exit fullscreen")}
          >
            <Minimize2 size={16} aria-hidden="true" />
            {text("Keluar", "Exit")}
          </button>
        )}
        {isLoading && (
          <div
            className="absolute inset-0 flex items-center justify-center text-xs text-white/60"
            role="status"
          >
            {text("Memuat pratinjau…", "Loading preview…")}
          </div>
        )}
        {/* The video itself is never transitioned or animated. */}
        <div
          className="absolute overflow-hidden"
          data-testid="video-frame"
          style={
            keptBox && appliedCrop
              ? {
                  top: `${keptBox.top}%`,
                  bottom: `${keptBox.bottom}%`,
                  left: `${keptBox.left}%`,
                  right: `${keptBox.right}%`,
                }
              : { inset: 0 }
          }
        >
        <video
          ref={videoRef}
          controls={false}
          className={cn("object-contain", isLoading && "invisible")}
          data-testid="preview-video"
          style={{
            scale: recipe?.mirror ? "-1 1" : undefined,
            objectFit: appliedCrop ? "fill" : recipe?.framing === "fill" ? "cover" : "contain",
            filter: recipe
              ? `brightness(${1 + (recipe.brightness ?? 0)}) contrast(${recipe.contrast ?? 1}) saturate(${recipe.saturation ?? 1})`
              : undefined,
            ...(appliedCrop
              ? {
                  position: "absolute" as const,
                  width: `${100 / appliedCrop.width}%`,
                  height: `${100 / appliedCrop.height}%`,
                  maxWidth: "none",
                  left: `${(-appliedCrop.x / appliedCrop.width) * 100}%`,
                  top: `${(-appliedCrop.y / appliedCrop.height) * 100}%`,
                }
              : { width: "100%", height: "100%" }),
          }}
          onPointerDown={(event) => {
            if (!canPan || !appliedCrop || !previewContainerRef.current) return;
            const frameRect = previewContainerRef.current.getBoundingClientRect();
            panRef.current = {
              x: event.clientX,
              y: event.clientY,
              crop: appliedCrop,
              frame: { w: frameRect.width, h: frameRect.height },
            };
            event.currentTarget.setPointerCapture?.(event.pointerId);
          }}
          onPointerMove={(event) => {
            const drag = panRef.current;
            if (!drag || !onCropChange) return;
            const crop = drag.crop;
            const dx = (event.clientX - drag.x) / Math.max(drag.frame.w, 1) / crop.width;
            const dy = (event.clientY - drag.y) / Math.max(drag.frame.h, 1) / crop.height;
            let next = clampCrop({ ...crop, x: crop.x - dx, y: crop.y - dy });
            const centreX = Math.abs(next.x + next.width / 2 - 0.5) < 0.02;
            const centreY = Math.abs(next.y + next.height / 2 - 0.5) < 0.02;
            if (centreX) next = { ...next, x: Math.round((0.5 - next.width / 2) * 10000) / 10000 };
            if (centreY) next = { ...next, y: Math.round((0.5 - next.height / 2) * 10000) / 10000 };
            setPanGuides({ x: centreX, y: centreY });
            onCropChange(next);
          }}
          onPointerUp={endPan}
          onPointerCancel={endPan}
          onClick={(event) => {
            // Chrome toggles playback when a <video> is clicked; while the
            // picture can be dragged that click is part of the gesture.
            if (canPan) {
              event.preventDefault();
              event.stopPropagation();
            }
          }}
          onLoadedData={(e) => {
            const { videoWidth, videoHeight } = e.currentTarget;
            if (videoWidth > 0 && videoHeight > 0) setSourceRatio(videoWidth / videoHeight);
            setMediaDuration(Number.isFinite(e.currentTarget.duration) ? e.currentTarget.duration : 0);
            setReversePlayhead(e.currentTarget.currentTime || 0);
            onTimeUpdate?.(timeOffset + (e.currentTarget.currentTime || 0));
            setIsLoading(false);
          }}
          onTimeUpdate={(event) => {
            setReversePlayhead(event.currentTarget.currentTime);
            onTimeUpdate?.(timeOffset + event.currentTarget.currentTime);
          }}
          onEnded={() => {
            if (playlist && activeIndex < playlist.length - 1) {
              const next = activeIndex + 1;
              setActiveIndex(next);
              onClipChange?.(next);
            } else {
              onPlayingChange?.(false);
            }
          }}
          onPlay={() => {
            setForwardPlaying(true);
            onPlayingChange?.(true);
          }}
          onPause={() => {
            setForwardPlaying(false);
            onPlayingChange?.(false);
          }}
          playsInline
          muted={!recipe?.keepAudio || reverse}
        >
          <track kind="captions" />
        </video>
        </div>

        {canPan && (
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            {panGuides.x && <span className="bd-centre-guide is-v" data-testid="centre-guide-v" />}
            {panGuides.y && <span className="bd-centre-guide is-h" data-testid="centre-guide-h" />}
          </div>
        )}

        {/* Phase 1 MVP: Multi-track overlay rendering */}
        {multiTrackState && multiTrackVideoRefs && multiTrackState.timelineTracks.length > 1 && (
          <div className="absolute inset-0 pointer-events-none" role="region" aria-label={text("Lapisan overlay multi-track", "Multi-track overlay layers")}>
            {multiTrackState.timelineTracks
              .filter((track) => track.visible && track.type === "video" && track.source && track.zIndex > 0)
              .sort((a, b) => a.zIndex - b.zIndex)
              .map((track) => {
                const videoRef = multiTrackVideoRefs[track.id];
                if (!videoRef) return null;

                return (
                  <video
                    key={track.id}
                    ref={videoRef}
                    className="absolute"
                    style={{
                      left: track.position.x === -1 ? "50%" : `${track.position.x}px`,
                      top: track.position.y === -1 ? "50%" : `${track.position.y}px`,
                      width: `${track.scale * 100}%`,
                      height: "auto",
                      opacity: track.opacity / 100,
                      transform:
                        track.position.x === -1 && track.position.y === -1
                          ? "translate(-50%, -50%)"
                          : "none",
                      zIndex: track.zIndex,
                    }}
                    muted
                    playsInline
                  >
                    <track kind="captions" />
                  </video>
                );
              })}
          </div>
        )}

        {cropEditor && recipe && (
          <CropOverlay crop={recipe.crop} ratio={cropEditor.ratio} sourceRatio={sourceRatio} frameRatio={outputAspectRatio} onChange={cropEditor.onChange} />
        )}

        {/* Letterbox / Crop overlay */}
        {overlay && !cropEditor && (
          <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
            {overlay.mode === "fit" ? (
              // Letterbox: the bars the output will add
              <>
                <div className="absolute left-0 right-0 top-0 bg-black/70" style={{ height: overlay.top }} />
                <div className="absolute left-0 right-0 bottom-0 bg-black/70" style={{ height: overlay.bottom }} />
                <div className="absolute top-0 bottom-0 left-0 bg-black/70" style={{ width: overlay.left }} />
                <div className="absolute top-0 bottom-0 right-0 bg-black/70" style={{ width: overlay.right }} />
              </>
            ) : (
              // Fill/crop: dim what will be cropped, outline what survives
              <>
                <div className="absolute left-0 right-0 top-0 bg-black/60" style={{ height: overlay.top }} />
                <div className="absolute left-0 right-0 bottom-0 bg-black/60" style={{ height: overlay.bottom }} />
                <div className="absolute top-0 bottom-0 left-0 bg-black/60" style={{ width: overlay.left }} />
                <div className="absolute top-0 bottom-0 right-0 bg-black/60" style={{ width: overlay.right }} />
                <div
                  className="absolute border border-dashed border-white/80"
                  style={{
                    top: overlay.top,
                    bottom: overlay.bottom,
                    left: overlay.left,
                    right: overlay.right,
                  }}
                />
              </>
            )}
          </div>
        )}

        {/* Safe-area guides inside the output frame (preview only) */}
        {showSafeArea && frame && (
          <div
            className="pointer-events-none absolute"
            style={{ top: frame.top, bottom: frame.bottom, left: frame.left, right: frame.right }}
            aria-hidden="true"
            data-testid="safe-area-guides"
          >
            {SAFE_AREAS.map((area) => (
              <div key={area.label} className="absolute border border-dashed border-amber-300/80" style={{ inset: area.inset }}>
                <span className="absolute left-1 top-0.5 text-[10px] leading-none text-amber-200/90">{area.label}</span>
              </div>
            ))}
          </div>
        )}

        {/* 3x3 Grid Overlay */}
        {showGridOverlay && (
          <div className="absolute inset-0 pointer-events-none" aria-hidden="true">
            <div className="absolute top-0 bottom-0 left-1/3 border-l border-white/40" />
            <div className="absolute top-0 bottom-0 right-1/3 border-l border-white/40" />
            <div className="absolute left-0 right-0 top-1/3 border-t border-white/40" />
            <div className="absolute left-0 right-0 bottom-1/3 border-t border-white/40" />
          </div>
        )}

        {/* Draggable Text Overlays, placed and sized within the output frame as the export draws them */}
        {recipe && frame && !isLoading && containerDimensions.width > 0 && (() => {
          return (
            <div
              className="pointer-events-none absolute"
              style={{ top: frame.top, bottom: frame.bottom, left: frame.left, right: frame.right }}
            >
              <DraggableTextOverlays
                recipe={recipe}
                timeOffset={timeOffset}
                containerWidth={frameWidth}
                containerHeight={frameHeight}
                scale={frameWidth / resolveOutputSize(recipe).width}
                videoRef={videoRef}
                selectedTextId={selectedTextId ?? null}
                onSelectText={onSelectText || (() => {})}
                onUpdateText={onUpdateText || (() => {})}
              />
            </div>
          );
        })()}

        {imageOverlay && currentImageOverlayUrl && frame && !isLoading && frameWidth > 0 && frameHeight > 0 && (
          <div className="pointer-events-none absolute overflow-hidden" style={{ top: frame.top, bottom: frame.bottom, left: frame.left, right: frame.right }}>
            <img
              src={currentImageOverlayUrl}
              alt={text("Overlay", "Overlay")}
              draggable={false}
              onLoad={(e) => {
                const ratio = e.currentTarget.naturalWidth > 0 ? e.currentTarget.naturalHeight / e.currentTarget.naturalWidth : 1;
                setImageOverlayUrl((current) => current?.file === imageOverlay.file ? { ...current, aspectRatio: ratio } : current);
              }}
              onPointerDown={handleImagePointerDown}
              onPointerMove={handleImagePointerMove}
              onPointerUp={handleImagePointerEnd}
              onPointerCancel={handleImagePointerEnd}
              className="pointer-events-auto absolute cursor-move select-none"
              style={{
                left: `${imageCenterX}%`, top: `${imageCenterY}%`, transform: "translate(-50%, -50%)",
                width: imagePreviewWidth, maxWidth: "none", height: "auto", opacity: imageOverlay.opacity / 100,
                touchAction: "none", userSelect: "none",
              }}
              data-testid="image-overlay-preview"
              aria-label={text("Seret overlay gambar untuk mengatur posisi", "Drag image overlay to position")}
            />
          </div>
        )}
      </div>

      {useCustomControls && !isLoading && (
        <div role="toolbar" aria-label={reverse ? text("Kontrol playback terbalik", "Reverse playback controls") : text("Kontrol preview", "Preview controls")} className="bd-preview-custom-controls mt-2 flex flex-wrap items-center gap-2">
          <button type="button" className="btn btn-secondary btn-sm" onClick={togglePreviewPlayback}>
            {(reverse ? reversePlaying : forwardPlaying) ? <Pause size={14} aria-hidden="true" /> : <Play size={14} aria-hidden="true" />}
            {reverse
              ? reversePlaying ? text("Jeda mundur", "Pause reverse") : text("Putar mundur", "Play reverse")
              : forwardPlaying ? text("Jeda", "Pause") : text("Putar", "Play")}
          </button>
          <label className="min-w-[10rem] flex-1">
            <span className="sr-only">{text(`Posisi video, ${formatDuration(reversePlayhead)}`, `Video position, ${formatDuration(reversePlayhead)}`)}</span>
            <input
              type="range"
              min={seekMin}
              max={seekMax}
              step="0.01"
              value={Math.min(Math.max(reversePlayhead, seekMin), seekMax)}
              onChange={(event) => {
                const nextTime = Number(event.target.value);
                if (videoRef.current) videoRef.current.currentTime = nextTime;
                setReversePlayhead(nextTime);
              }}
              aria-label={reverse ? text("Cari posisi video mundur", "Seek reverse video position") : text("Cari posisi video", "Seek video position")}
              className="w-full accent-[var(--accent)]"
            />
          </label>
          <output className="tabular text-xs text-[var(--muted)]" aria-live="off">
            {formatDuration(reversePlayhead)} / {formatDuration(reverse ? reverseMax : mediaDuration)}
          </output>
        </div>
      )}

      {/* Viewer toolbar: below the picture so controls never cover the video. */}
      {!isLoading && (
        <div role="toolbar" aria-label={text("Alat pratinjau", "Preview tools")} className="mt-3 flex flex-wrap items-center gap-1.5">
          {recipe && (
            <>
              <button
                type="button"
                onClick={() => {
                  if (!showOverlay) trackFeature("preview_tool", "framing_guide");
                  setShowOverlay((v) => !v);
                }}
                className={toolButton(showOverlay)}
                aria-pressed={showOverlay}
                title={text("Lihat bagaimana bingkai output memotong atau menambahkan letterbox pada video", "Show how the output frame crops or letterboxes the video")}
              >
                <Frame size={14} aria-hidden="true" />
                {text("Panduan framing", "Framing guide")}
              </button>
              <button
                type="button"
                onClick={() => {
                  trackFeature("safe_area", showSafeArea ? "hide" : "show");
                  setShowSafeArea((v) => !v);
                }}
                className={toolButton(showSafeArea)}
                aria-pressed={showSafeArea}
                title={text("Tampilkan safe area 90% dan 80% di dalam bingkai output (tidak diekspor)", "Show 90% and 80% safe areas inside the output frame (not exported)")}
              >
                <SquareDashed size={14} aria-hidden="true" />
                {text("Area aman", "Safe area")}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!showGridOverlay) trackFeature("preview_tool", "grid");
                  setShowGridOverlay((v) => !v);
                }}
                className={toolButton(showGridOverlay)}
                aria-pressed={showGridOverlay}
                title={text("Grid sepertiga (rule of thirds)", "Rule-of-thirds grid")}
              >
                <Grid3x3 size={14} aria-hidden="true" />
                {text("Grid", "Grid")}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!showComparison) trackFeature("preview_tool", "compare");
                  setShowComparison((v) => !v);
                }}
                className={toolButton(showComparison)}
                aria-pressed={showComparison}
                title={text("Bandingkan video asli dengan penyesuaian Anda secara berdampingan", "Compare the original with your adjustments side by side")}
              >
                <Columns2 size={14} aria-hidden="true" />
                {text("Bandingkan", "Compare")}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="btn btn-ghost btn-sm"
            aria-label={isFullscreen ? text("Kembali ke ukuran normal", "Back to normal size") : text("Layar penuh", "Fullscreen")}
            title={isFullscreen ? text("Kembali ke ukuran normal", "Back to normal size") : text("Layar penuh", "Fullscreen")}
          >
            {isFullscreen ? <Minimize2 size={14} aria-hidden="true" /> : <Maximize2 size={14} aria-hidden="true" />}
            {isFullscreen ? text("Keluar layar penuh", "Exit fullscreen") : text("Layar penuh", "Fullscreen")}
          </button>
          <button
            type="button"
            onClick={() => {
              trackFeature("preview_tool", "save_frame");
              handleGrabFrame();
            }}
            className="btn btn-ghost btn-sm ml-auto"
            title={text("Unduh frame saat ini sebagai PNG", "Download the current frame as a PNG")}
          >
            <Camera size={14} aria-hidden="true" />
            {text("Simpan frame", "Save frame")}
          </button>
        </div>
      )}

      {showComparison && file && (
        <div className="mt-4">
          <ComparisonPreview file={file} recipe={recipe} videoRef={videoRef} />
        </div>
      )}
    </>
  );
}
