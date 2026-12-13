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
  soundMuted: boolean;
  isMicActive: boolean;
  isUserSpeaking: boolean;
  isTamarSpeaking: boolean;
  micSupported: boolean;
  speechBubbleText: string | null;
  onReturnToTab: () => void;
  onPrimaryTimerAction: () => void;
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
 * Rendered via React `createPortal` inside the Document Picture-in-Picture floating window
 * (Desktop Chrome/Edge 116+, Google Meet-style). Stays on top across tabs & minimized browsers
 * with live video crossfade, audio-reactive glow, live countdown timer, and interactive controls.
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
      soundMuted,
      isMicActive,
      isUserSpeaking,
      isTamarSpeaking,
      micSupported,
      speechBubbleText,
      onReturnToTab,
      onPrimaryTimerAction,
      onTestHourlyPraise,
      onToggleMic,
      onToggleSound,
    },
    ref,
  ) {
    const [isCelebrationVideoActive, setIsCelebrationVideoActive] = useState(false);
    const [needsTapToUnmute, setNeedsTapToUnmute] = useState(false);

    const idleVideoRef = useRef<HTMLVideoElement | null>(null);
    const celebratingVideoRef = useRef<HTMLVideoElement | null>(null);
    const celebrationActiveRef = useRef(false);
    const guardTimerRef = useRef(0);
    const pulseTimerRef = useRef(0);
    const callbacksRef = useRef<{
      onSpeakingLevel?: (level: number) => void;
      onEnded?: () => void;
    }>({});

    const isVideoMode =
      activeAvatar.type === 'video' &&
      Boolean(activeAvatar.idleVideo || activeAvatar.celebratingVideo);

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
        const wasActive = celebrationActiveRef.current;
        celebrationActiveRef.current = false;
        setIsCelebrationVideoActive(false);
        setNeedsTapToUnmute(false);

        const celebVid = celebratingVideoRef.current;
        if (celebVid) {
          try {
            celebVid.pause();
            celebVid.currentTime = 0;
          } catch {
            // Ignore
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

    const primeCelebrationVideo = useCallback(() => {
      const idleVid = idleVideoRef.current;
      if (idleVid && idleVid.paused) {
        idleVid.muted = true;
        void idleVid.play().catch(() => undefined);
      }

      const celebVid = celebratingVideoRef.current;
      if (!celebVid || celebrationActiveRef.current) {
        return;
      }

      const prevMuted = celebVid.muted;
      celebVid.muted = true;
      const playPromise = celebVid.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            if (!celebrationActiveRef.current) {
              celebVid.pause();
              try {
                celebVid.currentTime = 0;
              } catch {
                // Ignore
              }
              celebVid.muted = prevMuted;
            }
          })
          .catch(() => {
            if (!celebrationActiveRef.current) {
              celebVid.muted = prevMuted;
            }
          });
      }
    }, []);

    const playCelebrationVideo = useCallback(
      async (options: PlayCelebrationVideoOptions): Promise<PlayCelebrationVideoResult> => {
        const celebVid = celebratingVideoRef.current;
        if (!isVideoMode || !celebVid || !activeAvatar.celebratingVideo) {
          return { started: false, mutedFallback: false };
        }

        clearTimers();
        celebrationActiveRef.current = true;
        callbacksRef.current = {
          onSpeakingLevel: options.onSpeakingLevel,
          onEnded: options.onEnded,
        };
        setNeedsTapToUnmute(false);

        try {
          celebVid.currentTime = 0;
        } catch {
          // Ignore
        }

        celebVid.muted = options.muted;
        celebVid.volume = 1;

        const startPulse = () => {
          const startedAt = Date.now();
          pulseTimerRef.current = window.setInterval(() => {
            if (!celebrationActiveRef.current) {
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
            Number.isFinite(celebVid.duration) && celebVid.duration > 0.5
              ? Math.round(celebVid.duration * 1000) + 2000
              : 7_500;
          guardTimerRef.current = window.setTimeout(() => {
            finishCelebration(true);
          }, durationMs);
        };

        try {
          await celebVid.play();
          setIsCelebrationVideoActive(true);
          options.onSpeakingStart?.();
          startPulse();
          armGuard();
          return { started: true, mutedFallback: false };
        } catch {
          if (!options.muted) {
            try {
              celebVid.muted = true;
              await celebVid.play();
              setIsCelebrationVideoActive(true);
              setNeedsTapToUnmute(true);
              options.onSpeakingStart?.();
              startPulse();
              armGuard();
              return { started: true, mutedFallback: true };
            } catch {
              // Fall through to voice fallback
            }
          }
          celebrationActiveRef.current = false;
          callbacksRef.current = {};
          setIsCelebrationVideoActive(false);
          return { started: false, mutedFallback: false };
        }
      },
      [isVideoMode, activeAvatar.celebratingVideo, clearTimers, finishCelebration],
    );

    const stopCelebrationVideo = useCallback(() => {
      finishCelebration(false);
    }, [finishCelebration]);

    const getMediaElements = useCallback(
      () => ({
        idleVideo: idleVideoRef.current,
        celebratingVideo: celebratingVideoRef.current,
        isCelebrationVideoActive: celebrationActiveRef.current,
      }),
      [],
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

    // Sync mute toggle live while celebrating video is playing inside PiP
    useEffect(() => {
      const celebVid = celebratingVideoRef.current;
      if (celebVid && celebrationActiveRef.current) {
        celebVid.muted = soundMuted;
        if (soundMuted) {
          setNeedsTapToUnmute(false);
        }
      }
    }, [soundMuted]);

    // Ensure idle loop starts immediately inside PiP portal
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
      const celebVid = celebratingVideoRef.current;
      if (celebVid) {
        celebVid.muted = false;
        celebVid.volume = 1;
        void celebVid.play().catch(() => undefined);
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
      <div className={`pip-shell mood-${mood}`} style={stageStyle}>
        {/* Compact RTL Header */}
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

          <button
            type="button"
            className="pip-return-btn"
            onClick={onReturnToTab}
            title="חזרה ללשונית הראשית"
          >
            <span>חזרה ללשונית</span>
            <ArrowUpRight size={14} aria-hidden="true" />
          </button>
        </header>

        {/* Live Video / Photorealistic Companion Stage */}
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
              {activeAvatar.celebratingVideo && (
                <video
                  ref={celebratingVideoRef}
                  className={`pip-media pip-video-celebrating ${
                    isCelebrationVideoActive ? 'is-active' : ''
                  }`}
                  src={activeAvatar.celebratingVideo}
                  poster={activeAvatar.poster || undefined}
                  playsInline
                  preload="auto"
                  onEnded={() => finishCelebration(true)}
                  onError={() => finishCelebration(true)}
                />
              )}

              {needsTapToUnmute && isCelebrationVideoActive && (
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

          {/* Audio-reactive edge glow */}
          <div className="pip-stage-glow" aria-hidden="true" />

          {/* Celebration / active Hebrew speech bubble */}
          {speechBubbleText && (
            <div
              className={`pip-speech-bubble ${mood === 'celebrating' ? 'is-celebrating' : ''}`}
              role="status"
              aria-live="polite"
            >
              {speechBubbleText}
            </div>
          )}
        </div>

        {/* Interactive Countdown Timer & Controls Deck */}
        <footer className="pip-deck">
          <div className="pip-clock-row">
            <div
              className="pip-clock tabular-clock"
              dir="ltr"
              aria-label={`זמן נותר ${formatClock(remainingMs)}`}
            >
              {formatClock(remainingMs)}
            </div>
            <div className="pip-hours-pill">
              <Award size={13} aria-hidden="true" />
              <span>שעות: {completedHours}</span>
            </div>
          </div>

          <div className="pip-progress-track" aria-hidden="true">
            <div
              className="pip-progress-fill"
              style={{ width: `${Math.max(0, Math.min(100, progress * 100)).toFixed(2)}%` }}
            />
          </div>

          <div className="pip-controls-row">
            <button
              type="button"
              className={`pip-btn-primary ${isRunning ? 'is-running' : ''}`}
              onClick={() => {
                primeCelebrationVideo();
                onPrimaryTimerAction();
              }}
            >
              {isRunning ? (
                <>
                  <Pause size={15} aria-hidden="true" />
                  <span>השהה</span>
                </>
              ) : isPaused ? (
                <>
                  <Play size={15} aria-hidden="true" />
                  <span>המשך</span>
                </>
              ) : (
                <>
                  <Play size={15} aria-hidden="true" />
                  <span>התחל</span>
                </>
              )}
            </button>

            <button
              type="button"
              className="pip-btn-chip is-praise"
              onClick={onTestHourlyPraise}
              aria-label="בדיקת עידוד"
              title="בדיקת עידוד שעה"
            >
              <Sparkles size={15} aria-hidden="true" />
              <span className="pip-btn-label">עידוד</span>
            </button>

            <button
              type="button"
              className={`pip-btn-chip ${isMicActive ? 'is-mic-active' : ''}`}
              onClick={onToggleMic}
              disabled={!micSupported}
              aria-pressed={isMicActive}
              aria-label={isMicActive ? 'כיבוי מצב האזנה' : 'הפעלת מצב האזנה'}
              title={isMicActive ? 'מצב האזנה פעיל' : 'האזנה'}
            >
              {isMicActive ? (
                <Mic size={15} aria-hidden="true" />
              ) : (
                <MicOff size={15} aria-hidden="true" />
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
                <VolumeX size={16} aria-hidden="true" />
              ) : (
                <Volume2 size={16} aria-hidden="true" />
              )}
            </button>
          </div>
        </footer>
      </div>
    );
  },
);
