import type { CSSProperties } from 'react';
import {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  Maximize2,
  Mic,
  MicOff,
  PictureInPicture2,
  RotateCcw,
  Sparkles,
  Video,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { preloadImage } from '../services/assetManifest';
import type { AvatarPreset, CompanionMood } from '../types/companion';

export type VideoCelebrationKind = 'half-hour' | 'hour';

export interface PlayCelebrationVideoOptions {
  kind?: VideoCelebrationKind;
  muted: boolean;
  onSpeakingStart?: () => void;
  onSpeakingLevel?: (level: number) => void;
  onEnded?: () => void;
}

export interface PlayCelebrationVideoResult {
  started: boolean;
  mutedFallback: boolean;
}

export interface CompanionAvatarHandle {
  /**
   * Call synchronously inside Start / Resume click handlers so iOS Safari unlocks
   * the celebrating <video> element for unmuted playback 60 minutes later and starts
   * idle looping playback if Low Power Mode paused autoplay.
   */
  primeCelebrationVideo: () => void;
  /**
   * Starts the real celebrating video with built-in audio, staying visible until onEnded.
   */
  playCelebrationVideo: (
    options: PlayCelebrationVideoOptions,
  ) => Promise<PlayCelebrationVideoResult>;
  /**
   * Stops any active celebrating video cleanly and fades back to idle video.
   */
  stopCelebrationVideo: () => void;
  /**
   * Returns live video element refs so Canvas/Native PiP fallback tiers can composite or pop them out.
   */
  getMediaElements: () => {
    idleVideo: HTMLVideoElement | null;
    celebratingVideo: HTMLVideoElement | null;
    isCelebrationVideoActive: boolean;
  };
}

export interface CompanionAvatarProps {
  mood: CompanionMood;
  activeAvatar: AvatarPreset;
  avatars: AvatarPreset[];
  onSelectAvatar: (avatarId: string) => void;
  audioLevel: number;
  soundMuted: boolean;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  isDocumentPipOpen: boolean;
  isPipOpen: boolean;
  pipSupported: boolean;
  autoPipEnabled: boolean;
  autoPipSupported: boolean;
  pipError: string | null;
  onTogglePip: () => void;
  onReturnFromPip: () => void;
  onToggleAutoPip: () => void;
  isMicActive: boolean;
  isUserSpeaking: boolean;
  isTamarSpeaking: boolean;
  speechBubbleText: string | null;
  micError: string | null;
  micSupported: boolean;
  onToggleMic: () => void;
}

type PortraitKey = 'idle' | 'listening' | 'celebrating';

function getMoodLabel(mood: CompanionMood, isMicActive: boolean, isUserSpeaking: boolean): string {
  switch (mood) {
    case 'celebrating':
      return 'כל הכבוד! 🎉';
    case 'thinking':
      return 'חושבת על תשובה...';
    case 'listening':
      return isUserSpeaking ? 'מקשיבה לך...' : 'מאזינה לך...';
    case 'studying':
      return isMicActive ? 'לומדת ומקשיבה לך' : 'לומדת איתך';
    case 'idle':
    default:
      return isMicActive ? 'מוכנה ומקשיבה לך' : 'מוכנה ללמוד';
  }
}

function formatSpokenCompanionName(rawName: string | undefined): string {
  const cleaned = (rawName || 'תמר').replace(/\s*\(חי\)\s*/g, '').trim();
  return cleaned || 'תמר';
}

function isSquareAspect(aspectRatio?: string): boolean {
  if (!aspectRatio) return false;
  const parts = aspectRatio.split('/').map((n) => Number.parseFloat(n.trim()));
  if (parts.length !== 2 || !parts[0] || !parts[1]) return false;
  return Math.abs(parts[0] / parts[1] - 1) < 0.08;
}

function FallbackCompanionPortrait({ mood, name }: { mood: CompanionMood; name: string }) {
  const isCelebrating = mood === 'celebrating';
  const isListening = mood === 'listening';

  return (
    <svg
      className="avatar-fallback-svg"
      viewBox="0 0 280 280"
      role="img"
      aria-label={`איור של ${name} מלוות הלמידה`}
    >
      <defs>
        <radialGradient id="tamarStageBg" cx="42%" cy="28%" r="72%">
          <stop offset="0%" stopColor="#35396d" />
          <stop offset="58%" stopColor="#1b2042" />
          <stop offset="100%" stopColor="#10142c" />
        </radialGradient>
        <linearGradient id="tamarSweater" x1="60" y1="205" x2="220" y2="280" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#ea580c" />
        </linearGradient>
        <linearGradient id="tamarHair" x1="70" y1="45" x2="210" y2="215" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#3a231c" />
          <stop offset="100%" stopColor="#1e1210" />
        </linearGradient>
        <linearGradient id="tamarHeadphones" x1="56" y1="60" x2="224" y2="175" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#fcd34d" />
          <stop offset="100%" stopColor="#fb7185" />
        </linearGradient>
      </defs>

      <rect width="280" height="280" fill="url(#tamarStageBg)" />
      <circle cx="220" cy="64" r="56" fill="#f59e0b" fillOpacity="0.14" />
      <circle cx="64" cy="220" r="64" fill="#fb7185" fillOpacity="0.1" />

      <path
        d="M72 138C72 78 102 52 140 52C178 52 208 78 208 138L216 226C198 238 170 242 140 242C110 242 82 238 64 226L72 138Z"
        fill="url(#tamarHair)"
      />

      <path
        d="M52 280C56 232 90 206 140 206C190 206 224 232 228 280H52Z"
        fill="url(#tamarSweater)"
      />
      <path d="M118 206C124 220 156 220 162 206" fill="#e7b698" />
      <rect x="124" y="176" width="32" height="36" rx="14" fill="#e7b698" />

      <path
        d="M72 132C72 86 101 56 140 56C179 56 208 86 208 132"
        fill="none"
        stroke="url(#tamarHeadphones)"
        strokeWidth="10"
        strokeLinecap="round"
      />

      <ellipse cx="140" cy="136" rx="52" ry="60" fill="#f3c6a8" />
      <ellipse cx="106" cy="148" rx="10" ry="6" fill="#fb7185" fillOpacity="0.28" />
      <ellipse cx="174" cy="148" rx="10" ry="6" fill="#fb7185" fillOpacity="0.28" />

      <path
        d="M84 124C88 84 114 66 144 68C174 70 194 90 196 126C184 106 168 96 150 96C128 96 106 106 84 124Z"
        fill="url(#tamarHair)"
      />

      <rect x="64" y="122" width="20" height="40" rx="10" fill="url(#tamarHeadphones)" />
      <rect x="196" y="122" width="20" height="40" rx="10" fill="url(#tamarHeadphones)" />

      {isCelebrating ? (
        <>
          <path
            d="M111 134C115 127 123 127 127 134"
            stroke="#241714"
            strokeWidth="4"
            strokeLinecap="round"
            fill="none"
          />
          <path
            d="M153 134C157 127 165 127 169 134"
            stroke="#241714"
            strokeWidth="4"
            strokeLinecap="round"
            fill="none"
          />
        </>
      ) : (
        <g className="avatar-fallback-eyes">
          <circle cx="119" cy="133" r="5.5" fill="#241714" />
          <circle cx="161" cy="133" r="5.5" fill="#241714" />
          <circle cx="121" cy="131" r="1.9" fill="#ffffff" />
          <circle cx="163" cy="131" r="1.9" fill="#ffffff" />
        </g>
      )}

      <path
        d={isListening ? 'M109 119Q119 114 128 119' : 'M110 121Q119 117 128 121'}
        stroke="#362018"
        strokeWidth="3.2"
        strokeLinecap="round"
        fill="none"
      />
      <path
        d={isListening ? 'M152 119Q161 114 171 119' : 'M152 121Q161 117 170 121'}
        stroke="#362018"
        strokeWidth="3.2"
        strokeLinecap="round"
        fill="none"
      />

      <path
        d="M140 139L137 148Q140 150 143 148"
        stroke="#c89275"
        strokeWidth="2.4"
        strokeLinecap="round"
        fill="none"
      />

      {isCelebrating ? (
        <path
          d="M123 157C128 171 152 171 157 157Z"
          fill="#b94853"
          stroke="#8a2c38"
          strokeWidth="2"
        />
      ) : (
        <path
          d={
            isListening
              ? 'M126 159C132 166 148 166 154 159'
              : 'M125 158C132 167 148 167 155 158'
          }
          stroke="#9e4246"
          strokeWidth="3.4"
          strokeLinecap="round"
          fill="none"
        />
      )}
    </svg>
  );
}

export const CompanionAvatar = forwardRef<CompanionAvatarHandle, CompanionAvatarProps>(
  function CompanionAvatar(
    {
      mood,
      activeAvatar,
      avatars,
      onSelectAvatar,
      audioLevel,
      soundMuted,
      isFullscreen,
      onToggleFullscreen,
      isDocumentPipOpen,
      isPipOpen,
      pipSupported,
      autoPipEnabled,
      autoPipSupported,
      pipError,
      onTogglePip,
      onReturnFromPip,
      onToggleAutoPip,
      isMicActive,
      isUserSpeaking,
      isTamarSpeaking,
      speechBubbleText,
      micError,
      micSupported,
      onToggleMic,
    },
    ref,
  ) {
    // Track loaded/failed state by URL so switching between avatars is instant with zero flicker
    const [loadedUrls, setLoadedUrls] = useState<Record<string, boolean>>({});
    const [failedUrls, setFailedUrls] = useState<Record<string, boolean>>({});

    // Dual-milestone video companion state ('half-hour' | 'hour' | null)
    const [activeVideoKind, setActiveVideoKind] = useState<VideoCelebrationKind | null>(null);
    const [needsTapToUnmute, setNeedsTapToUnmute] = useState(false);

    const idleVideoRef = useRef<HTMLVideoElement | null>(null);
    const halfHourVideoRef = useRef<HTMLVideoElement | null>(null);
    const celebratingVideoRef = useRef<HTMLVideoElement | null>(null);
    const activeVideoKindRef = useRef<VideoCelebrationKind | null>(null);
    const celebrationGuardTimerRef = useRef(0);
    const celebrationPulseTimerRef = useRef(0);
    const celebrationCallbacksRef = useRef<{
      onSpeakingLevel?: (level: number) => void;
      onEnded?: () => void;
    }>({});

    const isVideoMode =
      activeAvatar.type === 'video' &&
      Boolean(activeAvatar.idleVideo || activeAvatar.halfHourVideo || activeAvatar.celebratingVideo);

    const getMilestoneVideoEl = useCallback(
      (kind: VideoCelebrationKind | null): HTMLVideoElement | null => {
        if (kind === 'half-hour') {
          return halfHourVideoRef.current ?? celebratingVideoRef.current;
        }
        if (kind === 'hour') {
          return celebratingVideoRef.current ?? halfHourVideoRef.current;
        }
        return null;
      },
      [],
    );

    const clearCelebrationTimers = useCallback(() => {
      if (celebrationGuardTimerRef.current) {
        window.clearTimeout(celebrationGuardTimerRef.current);
        celebrationGuardTimerRef.current = 0;
      }
      if (celebrationPulseTimerRef.current) {
        window.clearInterval(celebrationPulseTimerRef.current);
        celebrationPulseTimerRef.current = 0;
      }
    }, []);

    const finishCelebrationPlayback = useCallback(
      (notifyEnded: boolean) => {
        clearCelebrationTimers();
        const wasActive = activeVideoKindRef.current !== null;
        activeVideoKindRef.current = null;
        setActiveVideoKind(null);
        setNeedsTapToUnmute(false);

        for (const vid of [halfHourVideoRef.current, celebratingVideoRef.current]) {
          if (vid) {
            try {
              vid.pause();
              vid.currentTime = 0;
            } catch {
              // Ignore seek/pause errors during teardown
            }
          }
        }

        // Ensure idle loop is still running smoothly underneath
        const idleVideo = idleVideoRef.current;
        if (idleVideo && idleVideo.paused) {
          void idleVideo.play().catch(() => undefined);
        }

        const callbacks = celebrationCallbacksRef.current;
        celebrationCallbacksRef.current = {};
        callbacks.onSpeakingLevel?.(0);
        if (notifyEnded && wasActive) {
          callbacks.onEnded?.();
        }
      },
      [clearCelebrationTimers],
    );

    const stopCelebrationVideo = useCallback(() => {
      finishCelebrationPlayback(false);
    }, [finishCelebrationPlayback]);

    const primeSingleVideo = useCallback(
      (vid: HTMLVideoElement | null, kind: VideoCelebrationKind) => {
        if (!vid || activeVideoKindRef.current === kind) {
          return;
        }
        const prevMuted = vid.muted;
        vid.muted = true;
        const playPromise = vid.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise
            .then(() => {
              if (activeVideoKindRef.current !== kind) {
                vid.pause();
                try {
                  vid.currentTime = 0;
                } catch {
                  // Ignore if metadata not loaded yet
                }
                vid.muted = prevMuted;
              }
            })
            .catch(() => {
              if (activeVideoKindRef.current !== kind) {
                vid.muted = prevMuted;
              }
            });
        }
      },
      [],
    );

    const primeCelebrationVideo = useCallback(() => {
      const idleVideo = idleVideoRef.current;
      if (idleVideo && idleVideo.paused) {
        idleVideo.muted = true;
        void idleVideo.play().catch(() => undefined);
      }

      // Synchronously prime BOTH 30m and 60m videos on Start/Resume/Test taps for iOS Safari unlock
      primeSingleVideo(halfHourVideoRef.current, 'half-hour');
      primeSingleVideo(celebratingVideoRef.current, 'hour');
    }, [primeSingleVideo]);

    const playCelebrationVideo = useCallback(
      async (options: PlayCelebrationVideoOptions): Promise<PlayCelebrationVideoResult> => {
        const requestedKind: VideoCelebrationKind = options.kind ?? 'hour';
        const targetVideo = getMilestoneVideoEl(requestedKind);
        const resolvedKind: VideoCelebrationKind =
          targetVideo === halfHourVideoRef.current ? 'half-hour' : 'hour';

        if (!isVideoMode || !targetVideo) {
          return { started: false, mutedFallback: false };
        }

        // Stop the other milestone video if switching directly from 30m <-> 60m test
        const otherVideo =
          resolvedKind === 'half-hour' ? celebratingVideoRef.current : halfHourVideoRef.current;
        if (otherVideo && !otherVideo.paused) {
          try {
            otherVideo.pause();
            otherVideo.currentTime = 0;
          } catch {
            // Ignore
          }
        }

        clearCelebrationTimers();
        activeVideoKindRef.current = resolvedKind;
        celebrationCallbacksRef.current = {
          onSpeakingLevel: options.onSpeakingLevel,
          onEnded: options.onEnded,
        };
        setNeedsTapToUnmute(false);

        try {
          targetVideo.currentTime = 0;
        } catch {
          // Ignore if video hasn't buffered frame 0 yet
        }

        targetVideo.muted = options.muted;
        targetVideo.volume = 1;

        const startSpeakingPulse = () => {
          const startedAt = Date.now();
          celebrationPulseTimerRef.current = window.setInterval(() => {
            if (activeVideoKindRef.current === null) {
              return;
            }
            const t = Date.now() - startedAt;
            const wave =
              0.42 +
              0.26 * Math.sin(t / 110) +
              0.16 * Math.sin(t / 53) +
              0.1 * Math.cos(t / 190);
            options.onSpeakingLevel?.(Math.max(0.12, Math.min(0.92, wave)));
          }, 70);
        };

        const armSafetyGuard = () => {
          const durationMs =
            Number.isFinite(targetVideo.duration) && targetVideo.duration > 0.5
              ? Math.round(targetVideo.duration * 1000) + 2000
              : 7_500;
          celebrationGuardTimerRef.current = window.setTimeout(() => {
            finishCelebrationPlayback(true);
          }, durationMs);
        };

        try {
          await targetVideo.play();
          setActiveVideoKind(resolvedKind);
          options.onSpeakingStart?.();
          startSpeakingPulse();
          armSafetyGuard();
          return { started: true, mutedFallback: false };
        } catch {
          if (!options.muted) {
            try {
              targetVideo.muted = true;
              await targetVideo.play();
              setActiveVideoKind(resolvedKind);
              setNeedsTapToUnmute(true);
              options.onSpeakingStart?.();
              startSpeakingPulse();
              armSafetyGuard();
              return { started: true, mutedFallback: true };
            } catch {
              // Both unmuted & muted playback failed — fall through to audio fallback
            }
          }

          activeVideoKindRef.current = null;
          celebrationCallbacksRef.current = {};
          setActiveVideoKind(null);
          return { started: false, mutedFallback: false };
        }
      },
      [isVideoMode, getMilestoneVideoEl, clearCelebrationTimers, finishCelebrationPlayback],
    );

    const getMediaElements = useCallback(
      () => ({
        idleVideo: idleVideoRef.current,
        celebratingVideo: getMilestoneVideoEl(activeVideoKindRef.current ?? 'hour'),
        isCelebrationVideoActive: activeVideoKindRef.current !== null,
      }),
      [getMilestoneVideoEl],
    );

    useImperativeHandle(
      ref,
      () => ({
        primeCelebrationVideo,
        playCelebrationVideo,
        stopCelebrationVideo,
        getMediaElements,
      }),
      [primeCelebrationVideo, playCelebrationVideo, stopCelebrationVideo, getMediaElements],
    );

    // Sync top-bar mute toggle live with whichever milestone video is actively playing
    useEffect(() => {
      const activeVid = getMilestoneVideoEl(activeVideoKindRef.current);
      if (activeVid && activeVideoKindRef.current !== null) {
        activeVid.muted = soundMuted;
        if (soundMuted) {
          setNeedsTapToUnmute(false);
        }
      }
    }, [soundMuted, getMilestoneVideoEl]);

    // Stop celebration video cleanly if user switches away from video preset
    useEffect(() => {
      if (!isVideoMode && activeVideoKindRef.current !== null) {
        finishCelebrationPlayback(false);
      }
    }, [isVideoMode, finishCelebrationPlayback]);

    // Ensure idle video plays smoothly whenever video mode becomes active (and not in Document PiP)
    useEffect(() => {
      if (!isVideoMode || isDocumentPipOpen) {
        return;
      }
      const idleVideo = idleVideoRef.current;
      if (idleVideo) {
        idleVideo.muted = true;
        idleVideo.loop = true;
        void idleVideo.play().catch(() => undefined);
      }
    }, [isVideoMode, isDocumentPipOpen, activeAvatar.idleVideo]);

    // Clean up timers on unmount
    useEffect(() => {
      return () => {
        clearCelebrationTimers();
      };
    }, [clearCelebrationTimers]);

    // Preload active avatar's portraits + all selector thumbnails cleanly
    useEffect(() => {
      let cancelled = false;

      const urlsToWarm = new Set<string>();
      if (activeAvatar.poster) urlsToWarm.add(activeAvatar.poster);
      if (activeAvatar.idle) urlsToWarm.add(activeAvatar.idle);
      if (activeAvatar.listening) urlsToWarm.add(activeAvatar.listening);
      if (activeAvatar.celebrating) urlsToWarm.add(activeAvatar.celebrating);
      for (const preset of avatars) {
        if (preset.poster) urlsToWarm.add(preset.poster);
        if (preset.idle) urlsToWarm.add(preset.idle);
      }

      for (const url of urlsToWarm) {
        void preloadImage(url).then((ok) => {
          if (cancelled) {
            return;
          }
          if (ok) {
            setLoadedUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
          } else {
            setFailedUrls((prev) => (prev[url] ? prev : { ...prev, [url]: true }));
          }
        });
      }

      return () => {
        cancelled = true;
      };
    }, [
      activeAvatar.poster,
      activeAvatar.idle,
      activeAvatar.listening,
      activeAvatar.celebrating,
      avatars,
    ]);

    const handleTapToUnmute = () => {
      const activeVid = getMilestoneVideoEl(activeVideoKindRef.current);
      if (activeVid) {
        activeVid.muted = false;
        activeVid.volume = 1;
        void activeVid.play().catch(() => undefined);
      }
      setNeedsTapToUnmute(false);
    };

    const targetPortrait: PortraitKey =
      mood === 'celebrating'
        ? 'celebrating'
        : mood === 'listening' || mood === 'thinking'
          ? 'listening'
          : 'idle';

    const resolveActiveUrlForAvatar = (preset: AvatarPreset): PortraitKey | null => {
      const targetSrc = preset[targetPortrait];
      if (targetSrc && !failedUrls[targetSrc]) {
        return targetPortrait;
      }
      if (preset.idle && !failedUrls[preset.idle]) {
        return 'idle';
      }
      return null;
    };

    const activePortraitKey = resolveActiveUrlForAvatar(activeAvatar);
    const activePortraitUrl = activePortraitKey ? activeAvatar[activePortraitKey] : null;
    const anyPhotoLoaded = Boolean(activePortraitUrl && loadedUrls[activePortraitUrl]);

    const clampedAudio = Math.max(0, Math.min(1, audioLevel));
    const videoAspect = activeAvatar.aspectRatio || '16 / 9';
    const videoIsSquare = isSquareAspect(videoAspect);
    const videoObjectPos = activeAvatar.objectPosition || '50% 20%';

    const stageStyle = {
      '--audio-level': clampedAudio.toFixed(3),
      '--video-aspect': videoAspect,
      '--video-object-position': videoObjectPos,
    } as CSSProperties;

    const moodLabel = getMoodLabel(mood, isMicActive, isUserSpeaking);
    const companionName = formatSpokenCompanionName(activeAvatar.name);

    const photoPresets = avatars.filter((preset) => preset.type !== 'video');
    const visiblePhotoPresets = photoPresets.length > 0 ? photoPresets : [activeAvatar];

    return (
      <section
        className={`companion-panel mood-${mood} ${isFullscreen ? 'is-fullscreen' : ''}`}
        aria-label={`${companionName} מלוות הלמידה`}
      >
        {/* Floating Hebrew speech bubble (subtitle-style & active-only in fullscreen) */}
        <div
          className={`speech-bubble-slot ${speechBubbleText ? 'is-visible' : ''} ${
            mood === 'celebrating' ? 'is-celebrating' : ''
          }`}
          role="status"
          aria-live="polite"
        >
          {speechBubbleText && (
            <div className="speech-bubble">
              <span className="speech-bubble-header">
                {mood === 'celebrating' ? (
                  <>
                    <Sparkles size={14} aria-hidden="true" />
                    {companionName} מעודדת אותך
                  </>
                ) : (
                  <>
                    <Volume2 size={14} aria-hidden="true" />
                    {companionName}
                  </>
                )}
              </span>
              <p className="speech-bubble-text">{speechBubbleText}</p>
            </div>
          )}
        </div>

        {/* Audio-reactive halo + seamless dual-video OR circular photorealistic portrait stage */}
        <div
          className={`avatar-stage ${isVideoMode ? 'is-video' : 'is-photo'} ${
            isVideoMode && videoIsSquare ? 'is-video-square' : ''
          } mood-${mood} ${isUserSpeaking ? 'user-speaking' : ''} ${
            isTamarSpeaking ? 'tamar-speaking' : ''
          }`}
          style={stageStyle}
        >
          {/* Concentric audio-reactive sound rings */}
          <span className="sound-ring sound-ring-outer" aria-hidden="true" />
          <span className="sound-ring sound-ring-mid" aria-hidden="true" />
          <span className="sound-ring sound-ring-inner" aria-hidden="true" />

          {/* Celebration sparkles & floating musical notes */}
          {mood === 'celebrating' && (
            <div className="celebration-particles" aria-hidden="true">
              <span className="particle p-1">✨</span>
              <span className="particle p-2">🎉</span>
              <span className="particle p-3">♪</span>
              <span className="particle p-4">✨</span>
              <span className="particle p-5">♫</span>
              <span className="particle p-6">⭐</span>
            </div>
          )}

          {/* Lifelike animated wrapper (for video avatars, subtle glow only so real motion shines) */}
          <div className={`avatar-motion-shell ${isVideoMode ? 'is-video-shell' : ''}`}>
            <div className="avatar-frame">
              {isDocumentPipOpen ? (
                <div className="pip-placeholder-card" role="status" aria-live="polite">
                  {activeAvatar.poster && (
                    <img
                      src={activeAvatar.poster}
                      alt=""
                      aria-hidden="true"
                      className="pip-placeholder-bg"
                    />
                  )}
                  <div className="pip-placeholder-scrim" aria-hidden="true" />
                  <div className="pip-placeholder-content">
                    <span className="pip-placeholder-icon" aria-hidden="true">
                      <PictureInPicture2 size={22} />
                    </span>
                    <p className="pip-placeholder-title">{companionName} מוצגת כעת בחלון צף</p>
                    <p className="pip-placeholder-sub">
                      אפשר לעבור ללשונית אחרת או למזער — היא נשארת מעל הכל
                    </p>
                    <button
                      type="button"
                      className="pip-placeholder-return-btn"
                      onClick={onReturnFromPip}
                    >
                      <RotateCcw size={15} aria-hidden="true" />
                      <span>החזר לכאן</span>
                    </button>
                  </div>
                </div>
              ) : isVideoMode ? (
                <>
                  {/* Instant poster image layer underneath while video buffers frame 0 */}
                  {activeAvatar.poster && (
                    <img
                      src={activeAvatar.poster}
                      alt={`${companionName} — מלוות למידה בווידאו חי`}
                      className="avatar-video-poster"
                      decoding="async"
                      draggable={false}
                    />
                  )}

                  {/* Base continuous silent idle/listening loop (no disablePictureInPicture for iOS Tier 3 fallback) */}
                  {activeAvatar.idleVideo && (
                    <video
                      ref={idleVideoRef}
                      className="avatar-video avatar-video-idle"
                      src={activeAvatar.idleVideo}
                      poster={activeAvatar.poster || undefined}
                      playsInline
                      muted
                      loop
                      autoPlay
                      preload="auto"
                      aria-label={`${companionName} לומדת ומקשיבה איתך`}
                    />
                  )}

                  {/* Pixel-locked stacked 30-minute milestone video with built-in Hebrew audio */}
                  {activeAvatar.halfHourVideo && (
                    <video
                      ref={halfHourVideoRef}
                      className={`avatar-video avatar-video-half-hour ${
                        activeVideoKind === 'half-hour' ? 'is-active' : ''
                      }`}
                      src={activeAvatar.halfHourVideo}
                      poster={activeAvatar.poster || undefined}
                      playsInline
                      preload="auto"
                      onEnded={() => {
                        if (activeVideoKindRef.current === 'half-hour') {
                          finishCelebrationPlayback(true);
                        }
                      }}
                      onError={() => {
                        if (activeVideoKindRef.current === 'half-hour') {
                          finishCelebrationPlayback(true);
                        }
                      }}
                      aria-label={`${companionName} מעודדת אותך: חצי שעה מאחורינו, ממשיכים ככה`}
                    />
                  )}

                  {/* Pixel-locked stacked 60-minute celebrating video with built-in Hebrew audio */}
                  {activeAvatar.celebratingVideo && (
                    <video
                      ref={celebratingVideoRef}
                      className={`avatar-video avatar-video-celebrating ${
                        activeVideoKind === 'hour' ? 'is-active' : ''
                      }`}
                      src={activeAvatar.celebratingVideo}
                      poster={activeAvatar.poster || undefined}
                      playsInline
                      preload="auto"
                      onEnded={() => {
                        if (activeVideoKindRef.current === 'hour') {
                          finishCelebrationPlayback(true);
                        }
                      }}
                      onError={() => {
                        if (activeVideoKindRef.current === 'hour') {
                          finishCelebrationPlayback(true);
                        }
                      }}
                      aria-label={`${companionName} מעודדת אותך: עברנו שעה, ממשיכים הלאה`}
                    />
                  )}

                  {/* One-tap unmute overlay if browser blocked unmuted autoplay */}
                  {needsTapToUnmute && activeVideoKind !== null && (
                    <button
                      type="button"
                      className="video-unmute-pill"
                      onClick={handleTapToUnmute}
                    >
                      <VolumeX size={15} aria-hidden="true" />
                      <span>לחץ להפעלת קול</span>
                    </button>
                  )}
                </>
              ) : (
                <>
                  {!anyPhotoLoaded && (
                    <FallbackCompanionPortrait mood={mood} name={companionName} />
                  )}

                  {visiblePhotoPresets.map((preset) => {
                    const isSelectedPreset = preset.id === activeAvatar.id;
                    const presetTargetKey = resolveActiveUrlForAvatar(preset);
                    const portraitEntries: Array<{
                      key: PortraitKey;
                      src: string | null;
                      alt: string;
                    }> = [
                      { key: 'idle', src: preset.idle, alt: `${preset.name} — מוכנה ללמוד איתך` },
                      {
                        key: 'listening',
                        src: preset.listening,
                        alt: `${preset.name} — מקשיבה לך בקשב רב`,
                      },
                      {
                        key: 'celebrating',
                        src: preset.celebrating,
                        alt: `${preset.name} — חוגגת איתך שעת למידה`,
                      },
                    ];

                    return (
                      <div
                        key={preset.id}
                        className={`avatar-preset-group ${isSelectedPreset ? 'is-selected' : ''}`}
                        aria-hidden={!isSelectedPreset}
                      >
                        {portraitEntries.map(({ key, src, alt }) => {
                          if (!src || failedUrls[src]) {
                            return null;
                          }
                          const isVisible =
                            Boolean(loadedUrls[src]) && (presetTargetKey === key || key === 'idle');
                          return (
                            <img
                              key={src}
                              src={src}
                              alt={isSelectedPreset ? alt : ''}
                              decoding="async"
                              draggable={false}
                              className={`avatar-photo avatar-layer-${key} ${
                                isVisible ? 'is-active' : ''
                              }`}
                              onLoad={() =>
                                setLoadedUrls((prev) => (prev[src] ? prev : { ...prev, [src]: true }))
                              }
                              onError={() =>
                                setFailedUrls((prev) => (prev[src] ? prev : { ...prev, [src]: true }))
                              }
                            />
                          );
                        })}
                      </div>
                    );
                  })}
                </>
              )}

              {/* Cinematic warm rim-light sheen */}
              <div className="avatar-vignette" aria-hidden="true" />
            </div>
          </div>

          {/* Prominent translucent Fullscreen & Floating PiP buttons right on the video/avatar corner */}
          {!isFullscreen && !isDocumentPipOpen && (
            <div className={`avatar-corner-actions ${isVideoMode ? 'is-video-corner' : ''}`}>
              <button
                type="button"
                className={`avatar-fullscreen-btn ${isVideoMode ? 'is-video-pill' : ''}`}
                onClick={onToggleFullscreen}
                aria-label="מסך מלא"
                title="מסך מלא"
              >
                <Maximize2 size={15} aria-hidden="true" />
                {isVideoMode && <span>מסך מלא</span>}
              </button>

              {pipSupported && (
                <button
                  type="button"
                  className={`avatar-fullscreen-btn avatar-pip-btn ${
                    isVideoMode ? 'is-video-pill' : ''
                  } ${isPipOpen ? 'is-active' : ''}`}
                  onClick={onTogglePip}
                  aria-pressed={isPipOpen}
                  aria-label={isPipOpen ? 'סגור חלון צף' : 'חלון צף'}
                  title={
                    isPipOpen
                      ? 'סגור חלון צף'
                      : 'חלון צף — נשאר מעל הכל במעבר טאב או מזעור (כמו Google Meet)'
                  }
                >
                  <PictureInPicture2 size={15} aria-hidden="true" />
                  {isVideoMode && <span>{isPipOpen ? 'צף פעיל' : 'חלון צף'}</span>}
                </button>
              )}
            </div>
          )}

          {/* Status badge anchored below the frame */}
          <div className={`avatar-mood-badge mood-${mood}`}>
            <span className="mood-dot" aria-hidden="true" />
            <span>{moodLabel}</span>
            {(isUserSpeaking || isTamarSpeaking) && (
              <span className="mini-eq" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            )}
          </div>
        </div>

        {/* Compact Photorealistic Companion Avatar Selector */}
        {avatars.length > 1 && (
          <div
            className={`avatar-selector count-${Math.min(3, avatars.length)}`}
            role="radiogroup"
            aria-label="בחירת מלוות למידה"
          >
            {avatars.map((preset) => {
              const isSelected = preset.id === activeAvatar.id;
              const rawThumb = preset.poster || preset.idle;
              const thumbSrc = rawThumb && !failedUrls[rawThumb] ? rawThumb : null;
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  className={`avatar-option-chip ${isSelected ? 'is-selected' : ''}`}
                  onClick={() => onSelectAvatar(preset.id)}
                >
                  <span className="avatar-option-thumb" aria-hidden="true">
                    {thumbSrc ? (
                      <img
                        src={thumbSrc}
                        alt=""
                        decoding="async"
                        draggable={false}
                        onLoad={() =>
                          setLoadedUrls((prev) =>
                            prev[thumbSrc] ? prev : { ...prev, [thumbSrc]: true },
                          )
                        }
                        onError={() =>
                          setFailedUrls((prev) =>
                            prev[thumbSrc] ? prev : { ...prev, [thumbSrc]: true },
                          )
                        }
                      />
                    ) : (
                      <span className="avatar-option-initial">{preset.name.slice(0, 1)}</span>
                    )}
                    {preset.type === 'video' && (
                      <span className="avatar-video-dot" aria-hidden="true">
                        <Video size={9} />
                      </span>
                    )}
                  </span>
                  <span className="avatar-option-text">
                    <span className="avatar-option-name">{preset.name}</span>
                    {preset.subtitle && (
                      <span className="avatar-option-subtitle">{preset.subtitle}</span>
                    )}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Live Microphone Listening Toggle */}
        <div className="listener-controls">
          <button
            type="button"
            className={`listener-toggle-btn ${isMicActive ? 'is-active' : ''}`}
            onClick={onToggleMic}
            disabled={!micSupported}
            aria-pressed={isMicActive}
          >
            {isMicActive ? (
              <Mic size={18} aria-hidden="true" />
            ) : (
              <MicOff size={18} aria-hidden="true" />
            )}
            <span>{isMicActive ? 'מצב האזנה פעיל' : 'מצב האזנה'}</span>
            {isMicActive && (
              <span className="mic-meter" aria-hidden="true">
                <span
                  className="mic-meter-bar"
                  style={{ transform: `scaleX(${Math.max(0.14, clampedAudio).toFixed(2)})` }}
                />
              </span>
            )}
          </button>

          <p className="listener-hint">
            {isMicActive
              ? isUserSpeaking
                ? `${companionName} קולטת את הקול שלך ומגיבה בזמן אמת (מקומי בדפדפן בלבד)`
                : `דבר בקול בזמן הלמידה — ${companionName} תגיב לגלי הקול שלך`
              : `אופציונלי: הפעל מיקרופון מקומי כדי ש${companionName} תגיב כשאתה מדבר בקול`}
          </p>

          {micError && (
            <p className="listener-error" role="alert">
              {micError}
            </p>
          )}

          {pipSupported && autoPipSupported && (
            <label
              className="auto-pip-toggle"
              title="במעבר ללשונית אחרת או מזעור הדפדפן, החלון הצף יישאר מעל הכל (כמו ב-Google Meet). שים לב: סגירת הטאב לגמרי סוגרת גם את החלון הצף."
            >
              <input type="checkbox" checked={autoPipEnabled} onChange={onToggleAutoPip} />
              <span className="demo-switch" aria-hidden="true" />
              <span className="auto-pip-text">חלון צף אוטומטי במעבר טאב</span>
            </label>
          )}

          {pipError && (
            <p className="listener-error" role="alert">
              {pipError}
            </p>
          )}
        </div>
      </section>
    );
  },
);
