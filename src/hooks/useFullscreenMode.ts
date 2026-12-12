import { useCallback, useEffect, useRef, useState } from 'react';

interface FullscreenElementWithWebkit extends HTMLElement {
  webkitRequestFullscreen?: () => Promise<void> | void;
}

interface DocumentWithWebkitFullscreen extends Document {
  webkitFullscreenElement?: Element | null;
  webkitExitFullscreen?: () => Promise<void> | void;
}

function getNativeFullscreenElement(): Element | null {
  if (typeof document === 'undefined') {
    return null;
  }
  const doc = document as DocumentWithWebkitFullscreen;
  return doc.fullscreenElement ?? doc.webkitFullscreenElement ?? null;
}

export interface UseFullscreenModeResult {
  isFullscreen: boolean;
  isNativeFullscreen: boolean;
  enterFullscreen: () => void;
  exitFullscreen: () => void;
  toggleFullscreen: () => void;
}

/**
 * Fullscreen / Immersive Study Mode hook compatible with Desktop, Android, AND iPhone Safari:
 * - Uses native Fullscreen API (`requestFullscreen` / `webkitRequestFullscreen`) when supported.
 * - On iPhone Safari (where document Fullscreen API is unsupported/rejected), seamlessly stays
 *   in an edge-to-edge full-viewport immersive mode (`position: fixed; inset: 0; height: 100dvh`)
 *   without ever calling `video.webkitEnterFullscreen()` (preserving dual-video crossfade + HUD).
 */
export function useFullscreenMode(): UseFullscreenModeResult {
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const wasNativeActiveRef = useRef(false);

  const enterFullscreen = useCallback(() => {
    setIsFullscreen(true);

    if (typeof document === 'undefined') {
      return;
    }

    const rootEl = document.documentElement as FullscreenElementWithWebkit;
    const requestFn = rootEl.requestFullscreen ?? rootEl.webkitRequestFullscreen;

    if (typeof requestFn === 'function') {
      try {
        const result = requestFn.call(rootEl);
        if (result && typeof (result as Promise<void>).then === 'function') {
          (result as Promise<void>)
            .then(() => {
              const active = Boolean(getNativeFullscreenElement());
              wasNativeActiveRef.current = active;
              setIsNativeFullscreen(active);
            })
            .catch(() => {
              // Stay cleanly in full-viewport immersive mode (e.g. iPhone Safari or sandboxed frame)
              wasNativeActiveRef.current = false;
              setIsNativeFullscreen(false);
            });
        }
      } catch {
        wasNativeActiveRef.current = false;
        setIsNativeFullscreen(false);
      }
    }
  }, []);

  const exitFullscreen = useCallback(() => {
    setIsFullscreen(false);
    wasNativeActiveRef.current = false;
    setIsNativeFullscreen(false);

    if (typeof document === 'undefined') {
      return;
    }

    if (!getNativeFullscreenElement()) {
      return;
    }

    const doc = document as DocumentWithWebkitFullscreen;
    const exitFn = doc.exitFullscreen ?? doc.webkitExitFullscreen;
    if (typeof exitFn === 'function') {
      try {
        const result = exitFn.call(doc);
        if (result && typeof (result as Promise<void>).catch === 'function') {
          (result as Promise<void>).catch(() => undefined);
        }
      } catch {
        // Ignore if already exited
      }
    }
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (isFullscreen) {
      exitFullscreen();
    } else {
      enterFullscreen();
    }
  }, [isFullscreen, enterFullscreen, exitFullscreen]);

  // Sync with browser native fullscreen exit (e.g. Esc or OS gesture)
  useEffect(() => {
    const handleFullscreenChange = () => {
      const nativeNow = Boolean(getNativeFullscreenElement());
      setIsNativeFullscreen(nativeNow);

      if (nativeNow) {
        wasNativeActiveRef.current = true;
        setIsFullscreen(true);
      } else if (wasNativeActiveRef.current) {
        wasNativeActiveRef.current = false;
        setIsFullscreen(false);
      }
    };

    document.addEventListener('fullscreenchange', handleFullscreenChange);
    document.addEventListener('webkitfullscreenchange', handleFullscreenChange);

    return () => {
      document.removeEventListener('fullscreenchange', handleFullscreenChange);
      document.removeEventListener('webkitfullscreenchange', handleFullscreenChange);
    };
  }, []);

  // Support Escape key even when running in non-native viewport immersive mode
  useEffect(() => {
    if (!isFullscreen) {
      return;
    }

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        exitFullscreen();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isFullscreen, exitFullscreen]);

  // Lock background page scroll while immersive fullscreen is open
  useEffect(() => {
    if (typeof document === 'undefined') {
      return;
    }
    document.body.classList.toggle('is-immersive-fullscreen', isFullscreen);
    return () => {
      document.body.classList.remove('is-immersive-fullscreen');
    };
  }, [isFullscreen]);

  return {
    isFullscreen,
    isNativeFullscreen,
    enterFullscreen,
    exitFullscreen,
    toggleFullscreen,
  };
}
