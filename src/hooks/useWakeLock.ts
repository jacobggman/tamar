import { useCallback, useEffect, useRef, useState } from 'react';
import type { WakeLockMode } from '../types/companion';

/**
 * Valid minimal 16x16 1-second silent baseline H.264 MP4 (faststart, yuv420p)
 * used as an iOS Safari NoSleep-style keep-awake fallback when Screen Wake Lock
 * is unsupported or unreliable in older iOS Safari / standalone PWAs.
 */
const SILENT_KEEP_AWAKE_MP4_DATA_URI =
  'data:video/mp4;base64,' +
  'AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAAMqbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAA+gAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAAlV0cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAA+gAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAABAAAAAQAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAPoAAAAAAABAAAAAAHNbWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAABAAAAAQABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAABeG1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAThzdGJsAAAAuHN0c2QAAAAAAAAAAQAAAKhhdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAABAAEABIAAAASAAAAAAAAAABFExhdmM2My4xLjEwMiBsaWJ4MjY0AAAAAAAAAAAAAAAAGP//AAAALmF2Y0MBQsAe/+EAFmdCwB7ZHsBEAAADAAQAAAMAEDxYuSABAAVoy4PLIAAAABBwYXNwAAAAAQAAAAEAAAAUYnRydAAAAAAAABRoAAAAAAAAABhzdHRzAAAAAAAAAAEAAAACAAAgAAAAABRzdHNzAAAAAAAAAAEAAAABAAAAHHN0c2MAAAAAAAAAAQAAAAEAAAACAAAAAQAAABxzdHN6AAAAAAAAAAAAAAACAAACgwAAAAoAAAAUc3RjbwAAAAAAAAABAAADWgAAAGF1ZHRhAAAAWW1ldGEAAAAAAAAAIWhkbHIAAAAAAAAAAG1kaXJhcHBsAAAAAAAAAAAAAAAALGlsc3QAAAAkqXRvbwAAABxkYXRhAAAAAQAAAABMYXZmNjMuMS4xMDIAAAAIZnJlZQAAApVtZGF0AAACcAYF//9s3EXpvebZSLeWLNgg2SPu73gyNjQgLSBjb3JlIDE2NSByMzIyMyAwNDgwY2IwIC0gSC4yNjQvTVBFRy00IEFWQyBjb2RlYyAtIENvcHlsZWZ0IDIwMDMtMjAyNSAtIGh0dHA6Ly93d3cudmlkZW9sYW4ub3JnL3gyNjQuaHRtbCAtIG9wdGlvbnM6IGNhYmFjPTAgcmVmPTMgZGVibG9jaz0xOjA6MCBhbmFseXNlPTB4MToweDExMSBtZT1oZXggc3VibWU9NyBwc3k9MSBwc3lfcmQ9MS4wMDowLjAwIG1peGVkX3JlZj0xIG1lX3JhbmdlPTE2IGNocm9tYV9tZT0xIHRyZWxsaXM9MSA4eDhkY3Q9MCBjcW09MCBkZWFkem9uZT0yMSwxMSBmYXN0X3Bza2lwPTEgY2hyb21hX3FwX29mZnNldD0tMiB0aHJlYWRzPTEgbG9va2FoZWFkX3RocmVhZHM9MSBzbGljZWRfdGhyZWFkcz0wIG5yPTAgZGVjaW1hdGU9MSBpbnRlcmxhY2VkPTAgYmx1cmF5X2NvbXBhdD0wIGNvbnN0cmFpbmVkX2ludHJhPTAgYmZyYW1lcz0wIHdlaWdodHA9MCBrZXlpbnQ9MjUwIGtleWludF9taW49MiBzY2VuZWN1dD00MCBpbnRyYV9yZWZyZXNoPTAgcmNfbG9va2FoZWFkPTQwIHJjPWNyZiBtYnRyZWU9MSBjcmY9MjMuMCBxY29tcD0wLjYwIHFwbWluPTAgcXBtYXg9NjkgcXBzdGVwPTQgaXBfcmF0aW89MS40MCBhcT0xOjEuMDAAgAAAAAtliIQFPJigAD+/gAAAAAZBmjgJeoA=';

function getNativeWakeLock(): WakeLock | null {
  if (typeof navigator === 'undefined') {
    return null;
  }
  const nav = navigator as Navigator & { wakeLock?: WakeLock };
  return nav.wakeLock && typeof nav.wakeLock.request === 'function' ? nav.wakeLock : null;
}

function detectIosDevice(): boolean {
  if (typeof navigator === 'undefined') {
    return false;
  }
  const ua = navigator.userAgent || '';
  const isTouchMac = navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1;
  return /iPad|iPhone|iPod/.test(ua) || isTouchMac;
}

export interface UseWakeLockOptions {
  enabled: boolean;
  isTimerRunning: boolean;
}

export interface UseWakeLockResult {
  mode: WakeLockMode;
  isActive: boolean;
  isIos: boolean;
  supportsNativeWakeLock: boolean;
  statusLabel: string;
  detailLabel: string;
  activateFromGesture: () => void;
  deactivate: () => void;
}

/**
 * Keeps the screen awake on both Desktop and iPhone Safari/PWA:
 * 1. Primary: Screen Wake Lock API with automatic visibilitychange re-request.
 * 2. iOS Safari fallback: tiny hidden muted looping inline MP4 video started inside a user gesture.
 */
export function useWakeLock(options: UseWakeLockOptions): UseWakeLockResult {
  const { enabled, isTimerRunning } = options;

  const isIos = detectIosDevice();
  const supportsNativeWakeLock = getNativeWakeLock() !== null;

  const [nativeActive, setNativeActive] = useState(false);
  const [videoActive, setVideoActive] = useState(false);

  const sentinelRef = useRef<WakeLockSentinel | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const enabledRef = useRef(enabled);
  const runningRef = useRef(isTimerRunning);

  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);

  useEffect(() => {
    runningRef.current = isTimerRunning;
  }, [isTimerRunning]);

  const ensureHiddenVideo = useCallback((): HTMLVideoElement | null => {
    if (typeof document === 'undefined') {
      return null;
    }
    if (videoRef.current) {
      return videoRef.current;
    }

    const video = document.createElement('video');
    video.setAttribute('playsinline', 'true');
    video.setAttribute('webkit-playsinline', 'true');
    video.setAttribute('muted', 'true');
    video.setAttribute('loop', 'true');
    video.setAttribute('aria-hidden', 'true');
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.src = SILENT_KEEP_AWAKE_MP4_DATA_URI;

    // Keep element tiny and non-interactive while still composited for iOS Safari
    video.style.position = 'fixed';
    video.style.width = '1px';
    video.style.height = '1px';
    video.style.bottom = '0';
    video.style.left = '0';
    video.style.opacity = '0.001';
    video.style.pointerEvents = 'none';
    video.style.zIndex = '-1';

    document.body.appendChild(video);
    videoRef.current = video;
    return video;
  }, []);

  const stopVideoFallback = useCallback(() => {
    const video = videoRef.current;
    if (video && !video.paused) {
      try {
        video.pause();
      } catch {
        // Ignore
      }
    }
    setVideoActive(false);
  }, []);

  const startVideoFallback = useCallback(() => {
    const video = ensureHiddenVideo();
    if (!video) {
      return;
    }
    video.muted = true;
    video.loop = true;
    video.playsInline = true;
    const playPromise = video.play();
    if (playPromise && typeof playPromise.then === 'function') {
      playPromise
        .then(() => {
          setVideoActive(true);
        })
        .catch(() => {
          setVideoActive(false);
        });
    } else {
      setVideoActive(!video.paused);
    }
  }, [ensureHiddenVideo]);

  const releaseNativeWakeLock = useCallback(async () => {
    const sentinel = sentinelRef.current;
    sentinelRef.current = null;
    if (sentinel && !sentinel.released) {
      try {
        await sentinel.release();
      } catch {
        // Already released
      }
    }
    setNativeActive(false);
  }, []);

  const requestNativeWakeLock = useCallback(async (): Promise<boolean> => {
    const wakeLockApi = getNativeWakeLock();
    if (!wakeLockApi) {
      return false;
    }
    if (sentinelRef.current && !sentinelRef.current.released) {
      setNativeActive(true);
      return true;
    }

    try {
      const sentinel = await wakeLockApi.request('screen');
      sentinelRef.current = sentinel;
      setNativeActive(true);

      sentinel.onrelease = () => {
        if (sentinelRef.current === sentinel) {
          sentinelRef.current = null;
        }
        setNativeActive(false);
      };

      return true;
    } catch {
      setNativeActive(false);
      return false;
    }
  }, []);

  const deactivate = useCallback(() => {
    void releaseNativeWakeLock();
    stopVideoFallback();
  }, [releaseNativeWakeLock, stopVideoFallback]);

  /**
   * Call synchronously inside Start / Resume / Toggle click handlers so iOS Safari
   * permits both Wake Lock and the silent inline video fallback.
   */
  const activateFromGesture = useCallback(() => {
    // On iOS/iPadOS or when Wake Lock is absent, start the muted looping inline video
    // immediately inside the user gesture before any async await breaks gesture trust.
    if (isIos || !supportsNativeWakeLock) {
      startVideoFallback();
    }

    if (supportsNativeWakeLock) {
      void requestNativeWakeLock().then((acquired) => {
        if (!acquired && enabledRef.current && runningRef.current) {
          startVideoFallback();
        }
      });
    }
  }, [isIos, supportsNativeWakeLock, startVideoFallback, requestNativeWakeLock]);

  // Synchronize wake lock when enabled/running state changes
  useEffect(() => {
    if (!enabled || !isTimerRunning) {
      deactivate();
      return;
    }

    if (supportsNativeWakeLock) {
      void requestNativeWakeLock();
    }
  }, [enabled, isTimerRunning, supportsNativeWakeLock, requestNativeWakeLock, deactivate]);

  // Re-acquire Wake Lock automatically when user switches back to this tab / wakes screen
  useEffect(() => {
    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && enabledRef.current && runningRef.current) {
        if (supportsNativeWakeLock) {
          void requestNativeWakeLock();
        }
        if (isIos && videoRef.current?.paused) {
          startVideoFallback();
        }
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [supportsNativeWakeLock, isIos, requestNativeWakeLock, startVideoFallback]);

  // Clean up DOM element & Wake Lock sentinel on unmount
  useEffect(() => {
    return () => {
      void releaseNativeWakeLock();
      if (videoRef.current) {
        try {
          videoRef.current.pause();
          videoRef.current.remove();
        } catch {
          // Ignore
        }
        videoRef.current = null;
      }
    };
  }, [releaseNativeWakeLock]);

  let mode: WakeLockMode = 'off';
  if (!enabled) {
    mode = 'off';
  } else if (!isTimerRunning) {
    mode = 'standby';
  } else if (nativeActive && videoActive) {
    mode = 'hybrid';
  } else if (nativeActive) {
    mode = 'wake-lock';
  } else if (videoActive) {
    mode = 'ios-video';
  } else {
    mode = 'standby';
  }

  const isActive = mode === 'wake-lock' || mode === 'ios-video' || mode === 'hybrid';

  let statusLabel = 'שמירת מסך כבויה';
  let detailLabel = 'המסך עשוי להיכבות לפי הגדרות המכשיר';

  if (mode === 'hybrid') {
    statusLabel = 'מסך דלוק פעיל (iPhone)';
    detailLabel = 'מוגן באמצעות Wake Lock וגיבוי וידאו שקט לאייפון';
  } else if (mode === 'wake-lock') {
    statusLabel = 'מסך דלוק פעיל';
    detailLabel = 'מוגן באמצעות Screen Wake Lock API';
  } else if (mode === 'ios-video') {
    statusLabel = 'מסך דלוק פעיל (גיבוי iOS)';
    detailLabel = 'מוגן באמצעות נגן שקט תואם Safari באייפון';
  } else if (mode === 'standby') {
    statusLabel = 'שמירת מסך דלוק';
    detailLabel = 'יופעל אוטומטית ברגע שהטיימר יתחיל לרוץ';
  }

  return {
    mode,
    isActive,
    isIos,
    supportsNativeWakeLock,
    statusLabel,
    detailLabel,
    activateFromGesture,
    deactivate,
  };
}
