import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AvatarPreset,
  CompanionMood,
  PipMode,
  PipSupportLevel,
  TimerStatus,
} from '../types/companion';
import { formatClock } from '../utils/formatTime';

interface DocumentPictureInPictureOptions {
  width?: number;
  height?: number;
}

interface DocumentPictureInPictureAPI extends EventTarget {
  requestWindow(options?: DocumentPictureInPictureOptions): Promise<Window>;
  readonly window: Window | null;
}

interface WindowWithDocumentPiP extends Window {
  documentPictureInPicture?: DocumentPictureInPictureAPI;
}

interface WebkitPiPVideoElement extends HTMLVideoElement {
  webkitPresentationMode?: 'inline' | 'fullscreen' | 'picture-in-picture';
  webkitSupportsPresentationMode?: (mode: 'inline' | 'fullscreen' | 'picture-in-picture') => boolean;
  webkitSetPresentationMode?: (mode: 'inline' | 'fullscreen' | 'picture-in-picture') => void;
}

export interface PipCanvasSnapshot {
  companionName: string;
  mood: CompanionMood;
  timerStatus: TimerStatus;
  remainingMs: number;
  progress: number;
  completedHours: number;
  isTimerHidden: boolean;
  speechBubbleText: string | null;
  isMicActive: boolean;
  isUserSpeaking: boolean;
  activeAvatar: AvatarPreset;
  getMediaElements: () => {
    idleVideo: HTMLVideoElement | null;
    celebratingVideo: HTMLVideoElement | null;
    isCelebrationVideoActive: boolean;
  };
}

export interface UsePictureInPictureOptions {
  autoPipEnabled: boolean;
  isTimerRunning: boolean;
  isMicActive: boolean;
  snapshot: PipCanvasSnapshot;
  onBeforeOpen?: () => void;
  onTimerPlayAction: () => void;
  onTimerPauseAction: () => void;
}

export interface UsePictureInPictureResult {
  mode: PipMode;
  isOpen: boolean;
  supportLevel: PipSupportLevel;
  isSupported: boolean;
  isAutoPipSupported: boolean;
  pipWindow: Window | null;
  pipPortalContainer: HTMLElement | null;
  error: string | null;
  openPip: () => Promise<boolean>;
  closePip: () => void;
  togglePip: () => Promise<void>;
  returnToTab: () => void;
}

function getDocumentPiPApi(): DocumentPictureInPictureAPI | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as WindowWithDocumentPiP;
  if (
    win.documentPictureInPicture &&
    typeof win.documentPictureInPicture.requestWindow === 'function'
  ) {
    return win.documentPictureInPicture;
  }
  return null;
}

function detectSupportLevel(): PipSupportLevel {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return 'unsupported';
  }

  if (getDocumentPiPApi()) {
    return 'document';
  }

  const canCaptureCanvas =
    typeof HTMLCanvasElement !== 'undefined' &&
    typeof HTMLCanvasElement.prototype.captureStream === 'function';

  const hasStandardVideoPiP =
    Boolean(document.pictureInPictureEnabled) &&
    typeof HTMLVideoElement !== 'undefined' &&
    'requestPictureInPicture' in HTMLVideoElement.prototype;

  const hasWebkitVideoPiP =
    typeof HTMLVideoElement !== 'undefined' &&
    'webkitSetPresentationMode' in HTMLVideoElement.prototype;

  if (canCaptureCanvas && (hasStandardVideoPiP || hasWebkitVideoPiP)) {
    return 'canvas-video';
  }

  if (hasStandardVideoPiP || hasWebkitVideoPiP) {
    return 'native-video';
  }

  return 'unsupported';
}

function getMoodShortLabel(mood: CompanionMood, isUserSpeaking: boolean): string {
  switch (mood) {
    case 'celebrating':
      return 'כל הכבוד! 🎉';
    case 'listening':
      return isUserSpeaking ? 'מקשיבה לך...' : 'מאזינה לך...';
    case 'studying':
      return 'לומדת איתך';
    case 'idle':
    default:
      return 'מוכנה ללמוד';
  }
}

function getMoodAccentColor(mood: CompanionMood): string {
  switch (mood) {
    case 'celebrating':
      return '#fbbf24';
    case 'listening':
      return '#38bdf8';
    case 'studying':
      return '#34d399';
    case 'idle':
    default:
      return '#fbbf24';
  }
}

function copyStylesToPipWindow(pipWin: Window): void {
  const targetHead = pipWin.document.head;
  const copiedLinks = new Set<string>();

  // 1. Copy <link rel="stylesheet"> with absolute href so relative paths work in about:blank
  const linkNodes = document.head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]');
  for (const link of Array.from(linkNodes)) {
    if (!link.href || copiedLinks.has(link.href)) {
      continue;
    }
    copiedLinks.add(link.href);
    const cloned = pipWin.document.createElement('link');
    cloned.rel = 'stylesheet';
    cloned.href = link.href;
    if (link.crossOrigin) {
      cloned.crossOrigin = link.crossOrigin;
    }
    targetHead.appendChild(cloned);
  }

  // 2. Copy inline <style> blocks (dev mode / dynamic CSS)
  const styleNodes = document.head.querySelectorAll<HTMLStyleElement>('style');
  for (const styleEl of Array.from(styleNodes)) {
    const cloned = pipWin.document.createElement('style');
    cloned.textContent = styleEl.textContent;
    targetHead.appendChild(cloned);
  }

  // 3. Fallback: copy any remaining accessible document.styleSheets rules safely
  for (const sheet of Array.from(document.styleSheets)) {
    if (sheet.href && copiedLinks.has(sheet.href)) {
      continue;
    }
    try {
      const rules = sheet.cssRules;
      if (!rules || rules.length === 0) {
        continue;
      }
      const styleTag = pipWin.document.createElement('style');
      styleTag.textContent = Array.from(rules)
        .map((rule) => rule.cssText)
        .join('\n');
      targetHead.appendChild(styleTag);
    } catch {
      // Cross-origin stylesheet (e.g., Google Fonts) already cloned via <link> above
      if (sheet.href && !copiedLinks.has(sheet.href)) {
        copiedLinks.add(sheet.href);
        const fallbackLink = pipWin.document.createElement('link');
        fallbackLink.rel = 'stylesheet';
        fallbackLink.href = sheet.href;
        targetHead.appendChild(fallbackLink);
      }
    }
  }
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawCoverSource(
  ctx: CanvasRenderingContext2D,
  source: HTMLVideoElement | HTMLImageElement,
  canvasWidth: number,
  canvasHeight: number,
  focusX = 0.5,
  focusY = 0.22,
): void {
  const sourceWidth =
    source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
  const sourceHeight =
    source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;

  if (!sourceWidth || !sourceHeight) {
    return;
  }

  const canvasRatio = canvasWidth / canvasHeight;
  const sourceRatio = sourceWidth / sourceHeight;

  let sx = 0;
  let sy = 0;
  let sw = sourceWidth;
  let sh = sourceHeight;

  if (sourceRatio > canvasRatio) {
    sw = sourceHeight * canvasRatio;
    sx = Math.max(0, Math.min(sourceWidth - sw, (sourceWidth - sw) * focusX));
  } else {
    sh = sourceWidth / canvasRatio;
    sy = Math.max(0, Math.min(sourceHeight - sh, (sourceHeight - sh) * focusY));
  }

  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, canvasWidth, canvasHeight);
}

/**
 * Google Meet-style 3-Tier Always-On-Top Picture-in-Picture engine:
 * - Tier 1 ('document'): Full interactive React portal window via Document PiP API (Chrome/Edge 116+).
 * - Tier 2 ('canvas-video'): Offscreen 640x400 canvas compositing live avatar + HUD driven by setInterval
 *   (so timer stays live when minimized/backgrounded) streamed into Video PiP (Safari Desktop / Firefox).
 * - Tier 3 ('native-video'): Direct webkitSetPresentationMode('picture-in-picture') on real video (iPhone Safari).
 * Plus Google Meet-style MediaSession 'enterpictureinpicture' auto-PiP on tab switch!
 */
export function usePictureInPicture(
  options: UsePictureInPictureOptions,
): UsePictureInPictureResult {
  const {
    autoPipEnabled,
    isTimerRunning,
    isMicActive,
    snapshot,
    onBeforeOpen,
    onTimerPlayAction,
    onTimerPauseAction,
  } = options;

  const supportLevel = useMemo(() => detectSupportLevel(), []);
  const isSupported = supportLevel !== 'unsupported';
  const isAutoPipSupported =
    typeof navigator !== 'undefined' &&
    'mediaSession' in navigator &&
    typeof navigator.mediaSession?.setActionHandler === 'function';

  const [mode, setMode] = useState<PipMode>('closed');
  const [pipWindow, setPipWindow] = useState<Window | null>(null);
  const [pipPortalContainer, setPipPortalContainer] = useState<HTMLElement | null>(null);
  const [error, setError] = useState<string | null>(null);

  const modeRef = useRef<PipMode>('closed');
  const pipWindowRef = useRef<Window | null>(null);
  const canvasIntervalRef = useRef<number>(0);
  const canvasStreamRef = useRef<MediaStream | null>(null);
  const canvasVideoRef = useRef<WebkitPiPVideoElement | null>(null);
  const nativeVideoRef = useRef<WebkitPiPVideoElement | null>(null);
  const imageCacheRef = useRef<Map<string, HTMLImageElement>>(new Map());

  const snapshotRef = useRef(snapshot);
  const onBeforeOpenRef = useRef(onBeforeOpen);
  const onTimerPlayRef = useRef(onTimerPlayAction);
  const onTimerPauseRef = useRef(onTimerPauseAction);

  useEffect(() => {
    snapshotRef.current = snapshot;
  }, [snapshot]);

  useEffect(() => {
    onBeforeOpenRef.current = onBeforeOpen;
  }, [onBeforeOpen]);

  useEffect(() => {
    onTimerPlayRef.current = onTimerPlayAction;
  }, [onTimerPlayAction]);

  useEffect(() => {
    onTimerPauseRef.current = onTimerPauseAction;
  }, [onTimerPauseAction]);

  const setPipMode = useCallback((nextMode: PipMode) => {
    modeRef.current = nextMode;
    setMode(nextMode);
  }, []);

  const cleanupCanvasPipResources = useCallback(() => {
    if (canvasIntervalRef.current) {
      window.clearInterval(canvasIntervalRef.current);
      canvasIntervalRef.current = 0;
    }

    if (canvasStreamRef.current) {
      for (const track of canvasStreamRef.current.getTracks()) {
        track.stop();
      }
      canvasStreamRef.current = null;
    }

    const vid = canvasVideoRef.current;
    canvasVideoRef.current = null;
    if (vid) {
      try {
        vid.pause();
        vid.srcObject = null;
        vid.remove();
      } catch {
        // Ignore teardown issues
      }
    }
  }, []);

  const closePip = useCallback(() => {
    setError(null);

    // Tier 1 cleanup
    const docWin = pipWindowRef.current;
    pipWindowRef.current = null;
    setPipWindow(null);
    setPipPortalContainer(null);
    if (docWin && !docWin.closed) {
      try {
        docWin.close();
      } catch {
        // Ignore
      }
    }

    // Tier 2 cleanup
    const canvasVid = canvasVideoRef.current;
    if (canvasVid) {
      if (document.pictureInPictureElement === canvasVid) {
        void document.exitPictureInPicture().catch(() => undefined);
      } else if (
        canvasVid.webkitPresentationMode === 'picture-in-picture' &&
        canvasVid.webkitSetPresentationMode
      ) {
        try {
          canvasVid.webkitSetPresentationMode('inline');
        } catch {
          // Ignore
        }
      }
    }
    cleanupCanvasPipResources();

    // Tier 3 cleanup
    const nativeVid = nativeVideoRef.current;
    nativeVideoRef.current = null;
    if (nativeVid) {
      if (document.pictureInPictureElement === nativeVid) {
        void document.exitPictureInPicture().catch(() => undefined);
      } else if (
        nativeVid.webkitPresentationMode === 'picture-in-picture' &&
        nativeVid.webkitSetPresentationMode
      ) {
        try {
          nativeVid.webkitSetPresentationMode('inline');
        } catch {
          // Ignore
        }
      }
    }

    setPipMode('closed');
  }, [cleanupCanvasPipResources, setPipMode]);

  const returnToTab = useCallback(() => {
    try {
      window.focus();
    } catch {
      // Ignore if focus blocked
    }
    closePip();
  }, [closePip]);

  const getCachedImage = useCallback((url: string | null | undefined): HTMLImageElement | null => {
    if (!url) {
      return null;
    }
    const existing = imageCacheRef.current.get(url);
    if (existing) {
      return existing.complete && existing.naturalWidth > 0 ? existing : null;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    imageCacheRef.current.set(url, img);
    return null;
  }, []);

  const openDocumentPip = useCallback(async (): Promise<boolean> => {
    const api = getDocumentPiPApi();
    if (!api) {
      return false;
    }

    try {
      const win = await api.requestWindow({
        width: 340,
        height: 460,
      });

      win.document.documentElement.lang = 'he';
      win.document.documentElement.dir = 'rtl';
      win.document.title = 'תמר — חלון צף';
      win.document.body.className = 'tamar-pip-body';

      copyStylesToPipWindow(win);

      const container = win.document.createElement('div');
      container.id = 'tamar-pip-root';
      container.className = 'pip-portal-root';
      win.document.body.appendChild(container);

      pipWindowRef.current = win;
      setPipWindow(win);
      setPipPortalContainer(container);
      setPipMode('document');

      const handlePageHide = () => {
        if (pipWindowRef.current === win) {
          pipWindowRef.current = null;
          setPipWindow(null);
          setPipPortalContainer(null);
          setPipMode('closed');
        }
      };

      win.addEventListener('pagehide', handlePageHide, { once: true });
      return true;
    } catch {
      return false;
    }
  }, [setPipMode]);

  const openCanvasVideoPip = useCallback(async (): Promise<boolean> => {
    if (typeof document === 'undefined' || typeof HTMLCanvasElement === 'undefined') {
      return false;
    }

    const canvas = document.createElement('canvas');
    if (typeof canvas.captureStream !== 'function') {
      return false;
    }

    canvas.width = 640;
    canvas.height = 400;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return false;
    }

    const drawFrame = () => {
      const snap = snapshotRef.current;
      const w = canvas.width;
      const h = canvas.height;

      // Deep indigo background base
      const bgGrad = ctx.createLinearGradient(0, 0, w, h);
      bgGrad.addColorStop(0, '#161c3d');
      bgGrad.addColorStop(1, '#080c1d');
      ctx.fillStyle = bgGrad;
      ctx.fillRect(0, 0, w, h);

      // Pick live active media source (celebrating video > idle video > active portrait)
      const media = snap.getMediaElements();
      let drawn = false;

      if (
        snap.activeAvatar.type === 'video' &&
        media.isCelebrationVideoActive &&
        media.celebratingVideo &&
        media.celebratingVideo.readyState >= 2
      ) {
        drawCoverSource(ctx, media.celebratingVideo, w, h, 0.5, 0.22);
        drawn = true;
      } else if (
        snap.activeAvatar.type === 'video' &&
        media.idleVideo &&
        media.idleVideo.readyState >= 2
      ) {
        drawCoverSource(ctx, media.idleVideo, w, h, 0.5, 0.22);
        drawn = true;
      }

      if (!drawn) {
        const photoUrl =
          snap.mood === 'celebrating'
            ? snap.activeAvatar.celebrating || snap.activeAvatar.poster || snap.activeAvatar.idle
            : snap.mood === 'listening'
              ? snap.activeAvatar.listening || snap.activeAvatar.poster || snap.activeAvatar.idle
              : snap.activeAvatar.poster || snap.activeAvatar.idle;
        const img = getCachedImage(photoUrl);
        if (img) {
          drawCoverSource(ctx, img, w, h, 0.5, 0.2);
        }
      }

      // Subtle cinema vignette top & bottom for crisp readability
      const topGrad = ctx.createLinearGradient(0, 0, 0, 96);
      topGrad.addColorStop(0, 'rgba(6, 9, 22, 0.72)');
      topGrad.addColorStop(1, 'rgba(6, 9, 22, 0)');
      ctx.fillStyle = topGrad;
      ctx.fillRect(0, 0, w, 96);

      // Subtle bottom vignette only when timer HUD or celebration subtitle is shown
      if (!snap.isTimerHidden || (snap.speechBubbleText && snap.mood === 'celebrating')) {
        const botGrad = ctx.createLinearGradient(0, h - 135, 0, h);
        botGrad.addColorStop(0, 'rgba(6, 9, 22, 0)');
        botGrad.addColorStop(1, 'rgba(6, 9, 22, 0.88)');
        ctx.fillStyle = botGrad;
        ctx.fillRect(0, h - 135, w, 135);
      }

      // Top-right RTL mood pill
      const moodText = `${snap.companionName} • ${getMoodShortLabel(snap.mood, snap.isUserSpeaking)}`;
      ctx.save();
      ctx.font = '700 18px Heebo, Arial, sans-serif';
      const pillMetrics = ctx.measureText(moodText);
      const pillW = Math.min(w - 32, pillMetrics.width + 44);
      const pillH = 34;
      const pillX = w - pillW - 16;
      const pillY = 14;
      drawRoundedRect(ctx, pillX, pillY, pillW, pillH, 17);
      ctx.fillStyle = 'rgba(11, 15, 35, 0.74)';
      ctx.fill();
      ctx.strokeStyle =
        snap.mood === 'celebrating'
          ? 'rgba(251, 191, 36, 0.75)'
          : snap.mood === 'listening'
            ? 'rgba(56, 189, 248, 0.65)'
            : 'rgba(255, 236, 209, 0.24)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Status dot
      ctx.beginPath();
      ctx.arc(pillX + pillW - 16, pillY + pillH / 2, 5, 0, Math.PI * 2);
      ctx.fillStyle = getMoodAccentColor(snap.mood);
      ctx.fill();

      ctx.direction = 'rtl';
      ctx.textAlign = 'right';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f8f5ef';
      ctx.fillText(moodText, pillX + pillW - 28, pillY + pillH / 2 + 1);
      ctx.restore();

      // Celebration / speaking Hebrew subtitle bubble
      if (snap.speechBubbleText && snap.mood === 'celebrating') {
        ctx.save();
        ctx.font = '700 18px Heebo, Arial, sans-serif';
        const subText = snap.speechBubbleText.slice(0, 48);
        const subW = Math.min(w - 40, ctx.measureText(subText).width + 34);
        const subH = 38;
        const subX = (w - subW) / 2;
        const subY = snap.isTimerHidden ? h - 56 : h - 126;
        drawRoundedRect(ctx, subX, subY, subW, subH, 14);
        ctx.fillStyle = 'rgba(48, 28, 16, 0.88)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(251, 191, 36, 0.72)';
        ctx.lineWidth = 1.5;
        ctx.stroke();

        ctx.direction = 'rtl';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#fef3c7';
        ctx.fillText(subText, w / 2, subY + subH / 2 + 1);
        ctx.restore();
      }

      // Bottom translucent Timer HUD bar (completely omitted when isTimerHidden is true)
      if (!snap.isTimerHidden) {
        const hudX = 16;
        const hudY = h - 78;
        const hudW = w - 32;
        const hudH = 62;
        drawRoundedRect(ctx, hudX, hudY, hudW, hudH, 18);
        ctx.fillStyle = 'rgba(11, 15, 35, 0.8)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(255, 236, 209, 0.2)';
        ctx.lineWidth = 1.2;
        ctx.stroke();

        // Thin progress bar along bottom edge of HUD
        const progTrackX = hudX + 14;
        const progTrackY = hudY + hudH - 9;
        const progTrackW = hudW - 28;
        drawRoundedRect(ctx, progTrackX, progTrackY, progTrackW, 4, 2);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
        ctx.fill();

        if (snap.progress > 0) {
          const fillW = Math.max(8, progTrackW * Math.min(1, snap.progress));
          drawRoundedRect(ctx, progTrackX, progTrackY, fillW, 4, 2);
          const barGrad = ctx.createLinearGradient(progTrackX, 0, progTrackX + fillW, 0);
          barGrad.addColorStop(0, '#fbbf24');
          barGrad.addColorStop(1, '#fb7185');
          ctx.fillStyle = barGrad;
          ctx.fill();
        }

        // Crisp LTR countdown clock on the left side of HUD
        ctx.save();
        ctx.direction = 'ltr';
        ctx.font = '700 32px Rubik, Heebo, monospace';
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = '#f8f5ef';
        ctx.fillText(formatClock(snap.remainingMs), hudX + 18, hudY + 28);
        ctx.restore();

        // Right side RTL completed hours + timer status
        ctx.save();
        ctx.direction = 'rtl';
        ctx.textAlign = 'right';
        ctx.textBaseline = 'middle';
        ctx.font = '700 17px Heebo, Arial, sans-serif';
        ctx.fillStyle = '#fde68a';
        ctx.fillText(`שעות שהושלמו: ${snap.completedHours}`, hudX + hudW - 18, hudY + 21);

        ctx.font = '500 14px Heebo, Arial, sans-serif';
        ctx.fillStyle = '#b9c1dc';
        const statusStr =
          snap.timerStatus === 'running'
            ? 'הטיימר פעיל'
            : snap.timerStatus === 'paused'
              ? 'מושהה'
              : snap.timerStatus === 'completed'
                ? 'הסשן הושלם!'
                : 'מוכן להתחלה';
        ctx.fillText(statusStr, hudX + hudW - 18, hudY + 41);
        ctx.restore();
      }
    };

    try {
      drawFrame();
      const stream = canvas.captureStream(20);
      canvasStreamRef.current = stream;

      const pipVideo = document.createElement('video') as WebkitPiPVideoElement;
      pipVideo.muted = true;
      pipVideo.playsInline = true;
      pipVideo.autoplay = true;
      pipVideo.setAttribute('playsinline', 'true');
      pipVideo.setAttribute('webkit-playsinline', 'true');
      pipVideo.srcObject = stream;
      pipVideo.style.position = 'fixed';
      pipVideo.style.width = '1px';
      pipVideo.style.height = '1px';
      pipVideo.style.bottom = '0';
      pipVideo.style.left = '0';
      pipVideo.style.opacity = '0.001';
      pipVideo.style.pointerEvents = 'none';
      pipVideo.style.zIndex = '-1';
      document.body.appendChild(pipVideo);
      canvasVideoRef.current = pipVideo;

      // Drive canvas with setInterval (~15fps) so timer stays live even when minimized!
      canvasIntervalRef.current = window.setInterval(drawFrame, 66);

      await pipVideo.play();

      const handleLeave = () => {
        if (modeRef.current === 'canvas-video') {
          cleanupCanvasPipResources();
          setPipMode('closed');
        }
      };

      const handleWebkitPresentationChange = () => {
        if (pipVideo.webkitPresentationMode !== 'picture-in-picture') {
          handleLeave();
        }
      };

      pipVideo.addEventListener('leavepictureinpicture', handleLeave, { once: true });
      pipVideo.addEventListener('webkitpresentationmodechanged', handleWebkitPresentationChange);

      if (typeof pipVideo.requestPictureInPicture === 'function') {
        await pipVideo.requestPictureInPicture();
        setPipMode('canvas-video');
        return true;
      }

      if (
        typeof pipVideo.webkitSetPresentationMode === 'function' &&
        (!pipVideo.webkitSupportsPresentationMode ||
          pipVideo.webkitSupportsPresentationMode('picture-in-picture'))
      ) {
        pipVideo.webkitSetPresentationMode('picture-in-picture');
        setPipMode('canvas-video');
        return true;
      }

      cleanupCanvasPipResources();
      return false;
    } catch {
      cleanupCanvasPipResources();
      return false;
    }
  }, [cleanupCanvasPipResources, getCachedImage, setPipMode]);

  const openNativeVideoPip = useCallback(async (): Promise<boolean> => {
    const media = snapshotRef.current.getMediaElements();
    const targetVideo = (
      media.isCelebrationVideoActive && media.celebratingVideo
        ? media.celebratingVideo
        : media.idleVideo
    ) as WebkitPiPVideoElement | null;

    if (!targetVideo) {
      return false;
    }

    try {
      if (targetVideo.paused) {
        await targetVideo.play();
      }

      const handleLeave = () => {
        if (modeRef.current === 'native-video') {
          nativeVideoRef.current = null;
          setPipMode('closed');
        }
      };

      const handleWebkitChange = () => {
        if (targetVideo.webkitPresentationMode !== 'picture-in-picture') {
          targetVideo.removeEventListener('webkitpresentationmodechanged', handleWebkitChange);
          handleLeave();
        }
      };

      if (
        typeof targetVideo.webkitSetPresentationMode === 'function' &&
        (!targetVideo.webkitSupportsPresentationMode ||
          targetVideo.webkitSupportsPresentationMode('picture-in-picture'))
      ) {
        nativeVideoRef.current = targetVideo;
        targetVideo.addEventListener('webkitpresentationmodechanged', handleWebkitChange);
        targetVideo.webkitSetPresentationMode('picture-in-picture');
        setPipMode('native-video');
        return true;
      }

      if (typeof targetVideo.requestPictureInPicture === 'function') {
        nativeVideoRef.current = targetVideo;
        targetVideo.addEventListener('leavepictureinpicture', handleLeave, { once: true });
        await targetVideo.requestPictureInPicture();
        setPipMode('native-video');
        return true;
      }

      return false;
    } catch {
      nativeVideoRef.current = null;
      return false;
    }
  }, [setPipMode]);

  const openPipInternal = useCallback(
    async (opts?: { silentErrors?: boolean }): Promise<boolean> => {
      if (modeRef.current !== 'closed') {
        return true;
      }

      setError(null);
      onBeforeOpenRef.current?.();

      // Tier 1: Exact Google Meet Document Picture-in-Picture (Desktop Chrome/Edge 116+)
      if (await openDocumentPip()) {
        return true;
      }

      // Tier 2: Canvas-composited live Video PiP (Safari Desktop / Firefox / Chrome auto-PiP fallback)
      if (await openCanvasVideoPip()) {
        return true;
      }

      // Tier 3: Native Video PiP directly on real idle video element (iPhone Safari)
      if (await openNativeVideoPip()) {
        return true;
      }

      if (!opts?.silentErrors) {
        setError('הדפדפן חסם או אינו תומך בחלון צף כרגע. נסה ב-Chrome/Edge במחשב או ב-Safari.');
      }
      return false;
    },
    [openDocumentPip, openCanvasVideoPip, openNativeVideoPip],
  );

  const openPip = useCallback(async (): Promise<boolean> => {
    return openPipInternal({ silentErrors: false });
  }, [openPipInternal]);

  const togglePip = useCallback(async (): Promise<void> => {
    if (modeRef.current !== 'closed') {
      closePip();
    } else {
      await openPip();
    }
  }, [closePip, openPip]);

  // Google Meet-style Auto-PiP on tab switch + native mediaSession metadata & play/pause controls
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) {
      return;
    }

    const mediaSession = navigator.mediaSession;
    const snap = snapshotRef.current;

    try {
      if (typeof MediaMetadata !== 'undefined') {
        const artUrl = snap.activeAvatar.poster || snap.activeAvatar.idle;
        mediaSession.metadata = new MediaMetadata({
          title: `${snap.companionName} — לומדת איתך`,
          artist: 'תמר • מלוות הלמידה שלך',
          album: 'סשן לימודים',
          artwork: artUrl ? [{ src: artUrl, sizes: '768x768', type: 'image/jpeg' }] : [],
        });
      }
      mediaSession.playbackState = isTimerRunning ? 'playing' : 'paused';
    } catch {
      // Ignore MediaMetadata errors in unsupported browsers
    }

    const safeSetHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null,
    ) => {
      try {
        mediaSession.setActionHandler(action, handler);
      } catch {
        // Specific action (e.g., enterpictureinpicture) not supported in this browser
      }
    };

    safeSetHandler('play', () => {
      onTimerPlayRef.current();
    });

    safeSetHandler('pause', () => {
      onTimerPauseRef.current();
    });

    // Enable Google Meet-style auto-PiP on tab switch when active
    const shouldArmAutoPip =
      autoPipEnabled &&
      isSupported &&
      (isTimerRunning || isMicActive || snap.activeAvatar.type === 'video');

    if (shouldArmAutoPip) {
      safeSetHandler('enterpictureinpicture' as MediaSessionAction, () => {
        if (modeRef.current === 'closed') {
          void openPipInternal({ silentErrors: true });
        }
      });
    } else {
      safeSetHandler('enterpictureinpicture' as MediaSessionAction, null);
    }

    return () => {
      safeSetHandler('enterpictureinpicture' as MediaSessionAction, null);
    };
  }, [
    autoPipEnabled,
    isSupported,
    isTimerRunning,
    isMicActive,
    snapshot.activeAvatar.id,
    snapshot.activeAvatar.type,
    snapshot.activeAvatar.poster,
    snapshot.activeAvatar.idle,
    snapshot.companionName,
    openPipInternal,
  ]);

  // Close PiP window cleanly if main tab unloads
  useEffect(() => {
    const handleBeforeUnload = () => {
      if (pipWindowRef.current && !pipWindowRef.current.closed) {
        try {
          pipWindowRef.current.close();
        } catch {
          // Ignore
        }
      }
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => {
      window.removeEventListener('beforeunload', handleBeforeUnload);
      closePip();
    };
  }, [closePip]);

  return {
    mode,
    isOpen: mode !== 'closed',
    supportLevel,
    isSupported,
    isAutoPipSupported,
    pipWindow,
    pipPortalContainer,
    error,
    openPip,
    closePip,
    togglePip,
    returnToTab,
  };
}
