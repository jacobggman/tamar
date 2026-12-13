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
  ArrowUpRight,
  Award,
  Clock3,
  Eye,
  EyeOff,
  Mic,
  MicOff,
  Pause,
  Play,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  CompanionAvatarHandle,
  PlayCelebrationVideoOptions,
  PlayCelebrationVideoResult,
  VideoCelebrationKind,
} from './CompanionAvatar';
import type { AvatarPreset, CompanionMood, TimerStatus } from '../types/companion';
import { formatClock } from '../utils/formatTime';

export interface FloatingCompanionPipProps {
  companionName: string;
  mood: CompanionMood;
  activeAvatar: AvatarPreset;
  audioLevel: number;
  timerStatus: TimerStatus;
  remainingMs: number;
  progress: number;
  completedHours: number;
  isTimerHidden: boolean;
  soundMuted: boolean;
  isMicActive: boolean;
  isUserSpeaking: boolean;
  isTamarSpeaking: boolean;
  micSupported: boolean;
  speechBubbleText: string | null;
  onReturnToTab: () => void;
  onPrimaryTimerAction: () => void;
  onToggleTimerHidden: () => void;
  onTestHalfHourPraise: () => void;
  onTestHourlyPraise: () => void;
  onToggleMic: () => void;
  onToggleSound: () => void;
}

type PortraitKey = 'idle' | 'listening' | 'celebrating';

function getPipMoodLabel(mood: CompanionMood, isUserSpeaking: boolean): string {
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

/**
 * Google Meet-style full-bleed face-first Document Picture-in-Picture companion window.
 * Supports dual 30-min & 60-min real speaking videos + complete Hide/Show Timer mode
 * (zero timer numbers/progress/hours when hidden; pure unobstructed face when unhovered!).
 */
export const FloatingCompanionPip = forwardRef<CompanionAvatarHandle, FloatingCompanionPipProps>(
  function FloatingCompanionPip(
    {
      companionName,
      mood,
      activeAvatar,
      audioLevel,
      timerStatus,
      remainingMs,
      progress,
      completedHours,
      isTimerHidden,
      soundMuted,
      isMicActive,
      isUserSpeaking,
      isTamarSpeaking,
      micSupported,
      speechBubbleText,
      onReturnToTab,
      onPrimaryTimerAction,
      onToggleTimerHidden,
      onTestHalfHourPraise,
      onTestHourlyPraise,
      onToggleMic,
      onToggleSound,
    },
    ref,
  ) {
    const [activeVideoKind, setActiveVideoKind] = useState<VideoCelebrationKind | null>(null);
    const [needsTapToUnmute, setNeedsTapToUnmute] = useState(false);

    const idleVideoRef = useRef<HTMLVideoElement | null>(null);
    const halfHourVideoRef = useRef<HTMLVideoElement | null>(null);
    const celebratingVideoRef = useRef<HTMLVideoElement | null>(null);
    const activeVideoKindRef = useRef<VideoCelebrationKind | null>(null);
    const guardTimerRef = useRef(0);
    const pulseTimerRef = useRef(0);
    const callbacksRef = useRef<{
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

    const clearTimers = useCallback(() => {
      if (guardTimerRef.current) {
        window.clearTimeout(guardTimerRef.current);
        guardTimerRef.current = 0;
      }
      if (pulseTimerRef.current) {
        window.clearInterval(pulseTimerRef.current);
        pulseTimerRef.current = 0;
      }
    }, []);

    const finishCelebration = useCallback(
      (notifyEnded: boolean) => {
        clearTimers();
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
              // Ignore
            }
          }
        }

        const idleVid = idleVideoRef.current;
        if (idleVid && idleVid.paused) {
          void idleVid.play().catch(() => undefined);
        }

        const cbs = callbacksRef.current;
        callbacksRef.current = {};
        cbs.onSpeakingLevel?.(0);
        if (notifyEnded && wasActive) {
          cbs.onEnded?.();
        }
      },
      [clearTimers],
    );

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
                  // Ignore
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
      const idleVid = idleVideoRef.current;
      if (idleVid && idleVid.paused) {
        idleVid.muted = true;
        void idleVid.play().catch(() => undefined);
      }

      primeSingleVideo(halfHourVideoRef.current, 'half-hour');
      primeSingleVideo(celebratingVideoRef.current, 'hour');
    }, [primeSingleVideo]);

    const playCelebrationVideo = useCallback(
      async (options: PlayCelebrationVideoOptions): Promise<PlayCelebrationVideoResult> => {
        const requestedKind: VideoCelebrationKind = options.kind ?? 'hour';
        const targetVid = getMilestoneVideoEl(requestedKind);
        const resolvedKind: VideoCelebrationKind =
          targetVid === halfHourVideoRef.current ? 'half-hour' : 'hour';

        if (!isVideoMode || !targetVid) {
          return { started: false, mutedFallback: false };
        }

        const otherVid =
          resolvedKind === 'half-hour' ? celebratingVideoRef.current : halfHourVideoRef.current;
        if (otherVid && !otherVid.paused) {
          try {
            otherVid.pause();
            otherVid.currentTime = 0;
          } catch {
            // Ignore
          }
        }

        clearTimers();
        activeVideoKindRef.current = resolvedKind;
        callbacksRef.current = {
          onSpeakingLevel: options.onSpeakingLevel,
          onEnded: options.onEnded,
        };
        setNeedsTapToUnmute(false);

        try {
          targetVid.currentTime = 0;
        } catch {
          // Ignore
        }

        targetVid.muted = options.muted;
        targetVid.volume = 1;

        const startPulse = () => {
          const startedAt = Date.now();
          pulseTimerRef.current = window.setInterval(() => {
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

        const armGuard = () => {
          const durationMs =
            Number.isFinite(targetVid.duration) && targetVid.duration > 0.5
              ? Math.round(targetVid.duration * 1000) + 2000
              : 7_500;
          guardTimerRef.current = window.setTimeout(() => {
            finishCelebration(true);
          }, durationMs);
        };

        try {
          await targetVid.play();
          setActiveVideoKind(resolvedKind);
          options.onSpeakingStart?.();
          startPulse();
          armGuard();
          return { started: true, mutedFallback: false };
        } catch {
          if (!options.muted) {
            try {
              targetVid.muted = true;
              await targetVid.play();
              setActiveVideoKind(resolvedKind);
              setNeedsTapToUnmute(true);
              options.onSpeakingStart?.();
              startPulse();
              armGuard();
              return { started: true, mutedFallback: true };
            } catch {
              // Fall through to voice fallback
            }
          }
          activeVideoKindRef.current = null;
          callbacksRef.current = {};
          setActiveVideoKind(null);
          return { started: false, mutedFallback: false };
        }
      },
      [isVideoMode, getMilestoneVideoEl, clearTimers, finishCelebration],
    );

    const stopCelebrationVideo = useCallback(() => {
      finishCelebration(false);
    }, [finishCelebration]);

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

    useEffect(() => {
      const activeVid = getMilestoneVideoEl(activeVideoKindRef.current);
      if (activeVid && activeVideoKindRef.current !== null) {
        activeVid.muted = soundMuted;
        if (soundMuted) {
          setNeedsTapToUnmute(false);
        }
      }
    }, [soundMuted, getMilestoneVideoEl]);

    useEffect(() => {
      if (!isVideoMode) {
        return;
      }
      const idleVid = idleVideoRef.current;
      if (idleVid) {
        idleVid.muted = true;
        idleVid.loop = true;
        void idleVid.play().catch(() => undefined);
      }
    }, [isVideoMode, activeAvatar.idleVideo]);

    useEffect(() => {
      return () => {
        clearTimers();
      };
    }, [clearTimers]);

    const handleTapToUnmute = () => {
      const activeVid = getMilestoneVideoEl(activeVideoKindRef.current);
      if (activeVid) {
        activeVid.muted = false;
        activeVid.volume = 1;
        void activeVid.play().catch(() => undefined);
      }
      setNeedsTapToUnmute(false);
    };

    const clampedAudio = Math.max(0, Math.min(1, audioLevel));
    const stageStyle = {
      '--audio-level': clampedAudio.toFixed(3),
    } as CSSProperties;

    const targetPortrait: PortraitKey =
      mood === 'celebrating' ? 'celebrating' : mood === 'listening' ? 'listening' : 'idle';

    const portraitEntries: Array<{ key: PortraitKey; src: string | null }> = [
      { key: 'idle', src: activeAvatar.idle },
      { key: 'listening', src: activeAvatar.listening },
      { key: 'celebrating', src: activeAvatar.celebrating },
    ];

    const isRunning = timerStatus === 'running';
    const isPaused = timerStatus === 'paused';

    return (
      <div
        className={`pip-shell mood-${mood} ${isUserSpeaking ? 'user-speaking' : ''} ${
          isTimerHidden ? 'is-timer-hidden' : ''
        }`}
        style={stageStyle}
      >
        {/* 1. True Full-Bleed Live Companion Stage (100% × 100%, NEVER squished by HUD chrome) */}
        <div
          className={`pip-stage ${isVideoMode ? 'is-video' : 'is-photo'} mood-${mood} ${
            isUserSpeaking ? 'user-speaking' : ''
          }`}
        >
          {isVideoMode ? (
            <>
              {activeAvatar.poster && (
                <img
                  src={activeAvatar.poster}
                  alt={companionName}
                  className="pip-media pip-poster"
                  draggable={false}
                />
              )}
              {activeAvatar.idleVideo && (
                <video
                  ref={idleVideoRef}
                  className="pip-media pip-video-idle"
                  src={activeAvatar.idleVideo}
                  poster={activeAvatar.poster || undefined}
                  playsInline
                  muted
                  loop
                  autoPlay
                  preload="auto"
                />
              )}
              {activeAvatar.halfHourVideo && (
                <video
                  ref={halfHourVideoRef}
                  className={`pip-media pip-video-half-hour ${
                    activeVideoKind === 'half-hour' ? 'is-active' : ''
                  }`}
                  src={activeAvatar.halfHourVideo}
                  poster={activeAvatar.poster || undefined}
                  playsInline
                  preload="auto"
                  onEnded={() => {
                    if (activeVideoKindRef.current === 'half-hour') {
                      finishCelebration(true);
                    }
                  }}
                  onError={() => {
                    if (activeVideoKindRef.current === 'half-hour') {
                      finishCelebration(true);
                    }
                  }}
                />
              )}
              {activeAvatar.celebratingVideo && (
                <video
                  ref={celebratingVideoRef}
                  className={`pip-media pip-video-celebrating ${
                    activeVideoKind === 'hour' ? 'is-active' : ''
                  }`}
                  src={activeAvatar.celebratingVideo}
                  poster={activeAvatar.poster || undefined}
                  playsInline
                  preload="auto"
                  onEnded={() => {
                    if (activeVideoKindRef.current === 'hour') {
                      finishCelebration(true);
                    }
                  }}
                  onError={() => {
                    if (activeVideoKindRef.current === 'hour') {
                      finishCelebration(true);
                    }
                  }}
                />
              )}

              {needsTapToUnmute && activeVideoKind !== null && (
                <button type="button" className="video-unmute-pill" onClick={handleTapToUnmute}>
                  <VolumeX size={14} aria-hidden="true" />
                  <span>לחץ להפעלת קול</span>
                </button>
              )}
            </>
          ) : (
            portraitEntries.map(({ key, src }) => {
              if (!src) return null;
              const isVisible = targetPortrait === key || key === 'idle';
              return (
                <img
                  key={src}
                  src={src}
                  alt={companionName}
                  draggable={false}
                  className={`pip-media pip-photo-layer avatar-layer-${key} ${
                    isVisible ? 'is-active' : ''
                  }`}
                />
              );
            })
          )}

          {/* Subtle edge vignettes only at very top & bottom — center face stays bright */}
          <div className="pip-scrim-top" aria-hidden="true" />
          <div className="pip-scrim-bottom" aria-hidden="true" />

          {/* Audio-reactive inset glow */}
          <div className="pip-stage-glow" aria-hidden="true" />
        </div>

        {/* 2. Floating Top Bar Overlay (hidden until hover when isTimerHidden or Medium PiP) */}
        <header className="pip-header">
          <div className="pip-identity">
            <span className={`pip-mood-dot mood-${mood}`} aria-hidden="true" />
            <span className="pip-name">{companionName}</span>
            <span className="pip-mood-text">{getPipMoodLabel(mood, isUserSpeaking)}</span>
            {(isUserSpeaking || isTamarSpeaking) && (
              <span className="mini-eq" aria-hidden="true">
                <i />
                <i />
                <i />
              </span>
            )}
          </div>

          <div className="pip-header-actions">
            <button
              type="button"
              className={`pip-header-icon-btn ${isTimerHidden ? 'is-timer-off' : ''}`}
              onClick={onToggleTimerHidden}
              aria-pressed={isTimerHidden}
              aria-label={isTimerHidden ? 'הצג טיימר' : 'הסתר טיימר'}
              title={isTimerHidden ? 'הצג טיימר' : 'הסתר טיימר'}
            >
              {isTimerHidden ? (
                <Eye size={13} aria-hidden="true" />
              ) : (
                <EyeOff size={13} aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              className="pip-return-btn"
              onClick={onReturnToTab}
              aria-label="חזרה ללשונית"
              title="חזרה ללשונית הראשית"
            >
              <span className="pip-return-label">חזרה</span>
              <ArrowUpRight size={14} aria-hidden="true" />
            </button>
          </div>
        </header>

        {/* 3. Celebration / Active Hebrew Speech Subtitle Pill (above bottom bar, never over eyes) */}
        {speechBubbleText && (
          <div
            className={`pip-speech-bubble ${mood === 'celebrating' ? 'is-celebrating' : ''}`}
            role="status"
            aria-live="polite"
          >
            {speechBubbleText}
          </div>
        )}

        {/* 4. Adaptive Translucent Bottom Overlay (Normal deck -> Hover-reveal -> Side-by-Side Strip) */}
        <footer className="pip-deck">
          {!isTimerHidden && (
            <>
              <div className="pip-clock-row">
                <div className="pip-clock-group">
                  <div
                    className="pip-clock tabular-clock"
                    dir="ltr"
                    aria-label={`זמן נותר ${formatClock(remainingMs)}`}
                  >
                    {formatClock(remainingMs)}
                  </div>
                  {mood === 'celebrating' && (
                    <span className="pip-strip-cheer" aria-hidden="true">
                      כל הכבוד! 🎉
                    </span>
                  )}
                </div>

                <div className="pip-hours-pill">
                  <Award size={12} aria-hidden="true" />
                  <span>שעות: {completedHours}</span>
                </div>

                <div className="pip-strip-top-actions">
                  <button
                    type="button"
                    className="pip-strip-return-btn"
                    onClick={onToggleTimerHidden}
                    aria-label="הסתר טיימר"
                    title="הסתר טיימר"
                  >
                    <EyeOff size={12} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="pip-strip-return-btn"
                    onClick={onReturnToTab}
                    aria-label="חזרה ללשונית"
                    title="חזרה ללשונית הראשית"
                  >
                    <ArrowUpRight size={13} aria-hidden="true" />
                  </button>
                </div>
              </div>

              <div className="pip-progress-track" aria-hidden="true">
                <div
                  className="pip-progress-fill"
                  style={{ width: `${Math.max(0, Math.min(100, progress * 100)).toFixed(2)}%` }}
                />
              </div>
            </>
          )}

          <div className="pip-controls-row">
            <button
              type="button"
              className={`pip-btn-primary ${isRunning ? 'is-running' : ''}`}
              onClick={() => {
                primeCelebrationVideo();
                onPrimaryTimerAction();
              }}
              aria-label={isRunning ? 'השהה' : isPaused ? 'המשך' : 'התחל'}
              title={isRunning ? 'השהה' : isPaused ? 'המשך' : 'התחל'}
            >
              {isRunning ? (
                <>
                  <Pause size={14} aria-hidden="true" />
                  <span className="pip-primary-label">השהה</span>
                </>
              ) : isPaused ? (
                <>
                  <Play size={14} aria-hidden="true" />
                  <span className="pip-primary-label">המשך</span>
                </>
              ) : (
                <>
                  <Play size={14} aria-hidden="true" />
                  <span className="pip-primary-label">התחל</span>
                </>
              )}
            </button>

            {isTimerHidden && (
              <button
                type="button"
                className="pip-btn-icon pip-show-timer-ctrl"
                onClick={onToggleTimerHidden}
                aria-label="הצג טיימר"
                title="הצג טיימר"
              >
                <Eye size={14} aria-hidden="true" />
              </button>
            )}

            <button
              type="button"
              className="pip-btn-chip pip-secondary-ctrl pip-half-ctrl is-praise"
              onClick={onTestHalfHourPraise}
              aria-label="בדיקת 30 דק׳"
              title="בדיקת עידוד 30 דק׳"
            >
              <Clock3 size={14} aria-hidden="true" />
              <span className="pip-btn-label">30ד׳</span>
            </button>

            <button
              type="button"
              className="pip-btn-chip pip-secondary-ctrl is-praise"
              onClick={onTestHourlyPraise}
              aria-label="בדיקת שעה"
              title="בדיקת עידוד שעה"
            >
              <Sparkles size={14} aria-hidden="true" />
              <span className="pip-btn-label">שעה</span>
            </button>

            <button
              type="button"
              className={`pip-btn-chip pip-secondary-ctrl ${isMicActive ? 'is-mic-active' : ''}`}
              onClick={onToggleMic}
              disabled={!micSupported}
              aria-pressed={isMicActive}
              aria-label={isMicActive ? 'כיבוי מצב האזנה' : 'הפעלת מצב האזנה'}
              title={isMicActive ? 'מצב האזנה פעיל' : 'האזנה'}
            >
              {isMicActive ? (
                <Mic size={14} aria-hidden="true" />
              ) : (
                <MicOff size={14} aria-hidden="true" />
              )}
              <span className="pip-btn-label">{isMicActive ? 'מאזינה' : 'האזנה'}</span>
            </button>

            <button
              type="button"
              className={`pip-btn-icon ${soundMuted ? 'is-muted' : ''}`}
              onClick={onToggleSound}
              aria-label={soundMuted ? 'בטל השתקת קול' : 'השתק קול'}
              title={soundMuted ? 'מושתק — לחץ להפעלה' : 'קול פעיל'}
            >
              {soundMuted ? (
                <VolumeX size={14} aria-hidden="true" />
              ) : (
                <Volume2 size={14} aria-hidden="true" />
              )}
            </button>

            {isTimerHidden && (
              <button
                type="button"
                className="pip-btn-icon pip-strip-only-return"
                onClick={onReturnToTab}
                aria-label="חזרה ללשונית"
                title="חזרה ללשונית הראשית"
              >
                <ArrowUpRight size={14} aria-hidden="true" />
              </button>
            )}
          </div>
        </footer>
      </div>
    );
  },
);
