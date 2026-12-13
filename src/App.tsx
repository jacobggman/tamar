import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Clock3,
  Eye,
  EyeOff,
  Mic,
  MicOff,
  Minimize2,
  MoonStar,
  Pause,
  PictureInPicture2,
  Play,
  Sparkles,
  SunMedium,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AgentLogPanel } from './components/AgentLogPanel';
import {
  CompanionAvatar,
  type CompanionAvatarHandle,
  type VideoCelebrationKind,
} from './components/CompanionAvatar';
import { FloatingCompanionPip } from './components/FloatingCompanionPip';
import { StudyTimerCard } from './components/StudyTimerCard';
import { useFullscreenMode } from './hooks/useFullscreenMode';
import { usePictureInPicture } from './hooks/usePictureInPicture';
import { useStudyTimer } from './hooks/useStudyTimer';
import { useVoiceListener } from './hooks/useVoiceListener';
import { useWakeLock } from './hooks/useWakeLock';
import { LocalStubCompanionAgent } from './services/agentBridge';
import {
  DEFAULT_AVATAR_PRESET,
  EMPTY_MANIFEST,
  loadAssetManifest,
  preloadImage,
} from './services/assetManifest';
import { buildHourlyPhrase, hebrewVoice } from './services/hebrewVoice';
import type {
  AgentFeedback,
  AssetManifest,
  AvatarPreset,
  CompanionMood,
  MilestoneEvent,
} from './types/companion';
import { formatClock } from './utils/formatTime';

const CELEBRATION_DURATION_MS = 6800;
const STORAGE_KEY_SELECTED_AVATAR = 'tamar_selected_avatar_v2';
const STORAGE_KEY_AUTO_PIP = 'tamar_auto_pip_v1';
const STORAGE_KEY_TIMER_HIDDEN = 'tamar_timer_hidden_v1';

function cleanCompanionName(rawName: string | undefined): string {
  const cleaned = (rawName || 'תמר').replace(/\s*\(חי\)\s*/g, '').trim();
  return cleaned || 'תמר';
}

function readStoredAvatarId(): string | null {
  if (typeof window === 'undefined') {
    return null;
  }
  try {
    return window.localStorage.getItem(STORAGE_KEY_SELECTED_AVATAR);
  } catch {
    return null;
  }
}

function saveStoredAvatarId(id: string): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY_SELECTED_AVATAR, id);
  } catch {
    // Ignore storage restrictions in private browsing
  }
}

function readStoredBoolean(key: string, defaultValue: boolean): boolean {
  if (typeof window === 'undefined') {
    return defaultValue;
  }
  try {
    const val = window.localStorage.getItem(key);
    return val === null ? defaultValue : val === 'true';
  } catch {
    return defaultValue;
  }
}

function saveStoredBoolean(key: string, value: boolean): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    // Ignore storage restrictions
  }
}

export function App() {
  const [manifest, setManifest] = useState<AssetManifest>(EMPTY_MANIFEST);
  const [manifestLoaded, setManifestLoaded] = useState(false);
  const [selectedAvatarId, setSelectedAvatarId] = useState<string | null>(() =>
    readStoredAvatarId(),
  );
  const [keepAwakeEnabled, setKeepAwakeEnabled] = useState(true);
  const [autoPipEnabled, setAutoPipEnabled] = useState<boolean>(() =>
    readStoredBoolean(STORAGE_KEY_AUTO_PIP, true),
  );
  const [isTimerHidden, setIsTimerHidden] = useState<boolean>(() =>
    readStoredBoolean(STORAGE_KEY_TIMER_HIDDEN, false),
  );
  const [soundMuted, setSoundMuted] = useState(false);
  const [demoMode, setDemoMode] = useState(false);

  const [isCelebrating, setIsCelebrating] = useState(false);
  const [isTamarSpeaking, setIsTamarSpeaking] = useState(false);
  const [speakingLevel, setSpeakingLevel] = useState(0);
  const [customBubbleText, setCustomBubbleText] = useState<string | null>(null);
  const [showDefaultGreeting, setShowDefaultGreeting] = useState(true);
  const [feedEntries, setFeedEntries] = useState<AgentFeedback[]>([]);

  const avatarHandleRef = useRef<CompanionAvatarHandle | null>(null);
  const pipAvatarHandleRef = useRef<CompanionAvatarHandle | null>(null);
  const isDocumentPipOpenRef = useRef(false);
  const agentRef = useRef<LocalStubCompanionAgent | null>(null);
  const celebrationTimeoutRef = useRef<number>(0);
  const bubbleTimeoutRef = useRef<number>(0);
  const soundMutedRef = useRef(soundMuted);

  useEffect(() => {
    soundMutedRef.current = soundMuted;
  }, [soundMuted]);

  const getActiveVideoHandle = useCallback((): CompanionAvatarHandle | null => {
    if (isDocumentPipOpenRef.current && pipAvatarHandleRef.current) {
      return pipAvatarHandleRef.current;
    }
    return avatarHandleRef.current;
  }, []);

  // Load dynamic assets manifest (live video companion + photorealistic portraits + 30m/60m Hebrew MP3s)
  useEffect(() => {
    let active = true;
    void loadAssetManifest().then((loaded) => {
      if (!active) {
        return;
      }
      setManifest(loaded);
      setManifestLoaded(true);
      hebrewVoice.setHourCompleteAudioUrl(loaded.hourCompleteAudio);
      hebrewVoice.setHalfHourCompleteAudioUrl(loaded.halfHourCompleteAudio);

      const urls: Array<string | null | undefined> = [];
      for (const preset of loaded.avatars) {
        urls.push(preset.poster, preset.idle, preset.listening, preset.celebrating);
      }
      void Promise.all(urls.map((url) => preloadImage(url ?? null)));
    });

    return () => {
      active = false;
    };
  }, []);

  const activeAvatar: AvatarPreset = useMemo(() => {
    const list = manifest.avatars;
    if (!list.length) {
      return DEFAULT_AVATAR_PRESET;
    }
    if (selectedAvatarId) {
      const matched = list.find((preset) => preset.id === selectedAvatarId);
      if (matched) {
        return matched;
      }
    }
    return list[0];
  }, [manifest.avatars, selectedAvatarId]);

  const activeAvatarRef = useRef<AvatarPreset>(activeAvatar);
  useEffect(() => {
    activeAvatarRef.current = activeAvatar;
  }, [activeAvatar]);

  // Connect Tamar's agent bridge adapter (local stub today, pluggable realtime AI agent tomorrow)
  useEffect(() => {
    const agent = new LocalStubCompanionAgent();
    agentRef.current = agent;

    const unsubscribe = agent.onFeedback((feedback) => {
      setFeedEntries((prev) => [feedback, ...prev].slice(0, 25));
      if (feedback.kind === 'listening') {
        setShowDefaultGreeting(false);
        setCustomBubbleText(feedback.message);
        if (bubbleTimeoutRef.current) {
          window.clearTimeout(bubbleTimeoutRef.current);
        }
        bubbleTimeoutRef.current = window.setTimeout(() => {
          setCustomBubbleText(null);
        }, 5500);
      }
    });

    void agent.connect();

    return () => {
      unsubscribe();
      void agent.disconnect();
      agentRef.current = null;
    };
  }, []);

  const showBubbleTemporarily = useCallback((text: string, durationMs: number) => {
    setShowDefaultGreeting(false);
    setCustomBubbleText(text);
    if (bubbleTimeoutRef.current) {
      window.clearTimeout(bubbleTimeoutRef.current);
    }
    bubbleTimeoutRef.current = window.setTimeout(() => {
      setCustomBubbleText(null);
    }, durationMs);
  }, []);

  const triggerEncouragement = useCallback(
    (event: MilestoneEvent) => {
      if (celebrationTimeoutRef.current) {
        window.clearTimeout(celebrationTimeoutRef.current);
        celebrationTimeoutRef.current = 0;
      }

      const currentAvatar = activeAvatarRef.current;
      const videoKind: VideoCelebrationKind | null =
        event.kind === 'half-hour' ? 'half-hour' : event.kind === 'hour' ? 'hour' : null;
      const hasBuiltInVideoClip =
        videoKind === 'half-hour'
          ? Boolean(currentAvatar.halfHourVideo || currentAvatar.celebratingVideo)
          : videoKind === 'hour'
            ? Boolean(currentAvatar.celebratingVideo)
            : false;

      const shouldUseBuiltInVideoAudio =
        currentAvatar.type === 'video' &&
        Boolean(currentAvatar.hasBuiltInAudio) &&
        videoKind !== null &&
        hasBuiltInVideoClip;

      void agentRef.current?.onMilestone(event);

      const phrase = buildHourlyPhrase({
        kind: event.kind,
        hourNumber: event.hourNumber,
        isTest: event.isTest,
        isSessionComplete: event.isSessionComplete,
      });

      const activeHandle = getActiveVideoHandle();

      if (shouldUseBuiltInVideoAudio && videoKind && activeHandle) {
        // Stop any external voice synth & inactive video handle so there is NEVER double audio!
        hebrewVoice.stopSpeaking();
        if (activeHandle === pipAvatarHandleRef.current) {
          avatarHandleRef.current?.stopCelebrationVideo();
        } else {
          pipAvatarHandleRef.current?.stopCelebrationVideo();
        }

        setIsCelebrating(true);
        showBubbleTemporarily(phrase, 16_000);

        void activeHandle
          .playCelebrationVideo({
            kind: videoKind,
            muted: soundMutedRef.current,
            onSpeakingStart: () => setIsTamarSpeaking(true),
            onSpeakingLevel: (level) => setSpeakingLevel(level),
            onEnded: () => {
              setIsTamarSpeaking(false);
              setSpeakingLevel(0);
              setIsCelebrating(false);
              showBubbleTemporarily(phrase, 2400);
            },
          })
          .then((videoResult) => {
            if (videoResult.started) {
              return;
            }
            celebrationTimeoutRef.current = window.setTimeout(() => {
              setIsCelebrating(false);
            }, CELEBRATION_DURATION_MS);

            void hebrewVoice
              .speakHourlyEncouragement({
                kind: event.kind,
                hourNumber: event.hourNumber,
                isDemo: event.isDemo,
                isTest: event.isTest,
                isSessionComplete: event.isSessionComplete,
                muted: soundMutedRef.current,
                onSpeakingStart: () => setIsTamarSpeaking(true),
                onSpeakingLevel: (level) => setSpeakingLevel(level),
                onSpeakingEnd: () => {
                  setIsTamarSpeaking(false);
                  setSpeakingLevel(0);
                },
              })
              .then((result) => {
                showBubbleTemporarily(result.phrase, CELEBRATION_DURATION_MS + 1400);
              });
          });
        return;
      }

      // Photo companion (or non-30m/60m session completion): chime + Hebrew voice clip
      setIsCelebrating(true);
      celebrationTimeoutRef.current = window.setTimeout(() => {
        setIsCelebrating(false);
      }, CELEBRATION_DURATION_MS);

      void hebrewVoice
        .speakHourlyEncouragement({
          kind: event.kind,
          hourNumber: event.hourNumber,
          isDemo: event.isDemo,
          isTest: event.isTest,
          isSessionComplete: event.isSessionComplete,
          muted: soundMutedRef.current,
          onSpeakingStart: () => setIsTamarSpeaking(true),
          onSpeakingLevel: (level) => setSpeakingLevel(level),
          onSpeakingEnd: () => {
            setIsTamarSpeaking(false);
            setSpeakingLevel(0);
          },
        })
        .then((result) => {
          showBubbleTemporarily(result.phrase, CELEBRATION_DURATION_MS + 1400);
        });
    },
    [getActiveVideoHandle, showBubbleTemporarily],
  );

  const handleSessionComplete = useCallback(
    (info: { elapsedMs: number; hitMilestoneBoundary: boolean }) => {
      if (info.hitMilestoneBoundary) {
        return;
      }

      triggerEncouragement({
        kind: 'session-complete',
        hourNumber: 0,
        elapsedMs: info.elapsedMs,
        isDemo: false,
        isSessionComplete: true,
      });
    },
    [triggerEncouragement],
  );

  const timer = useStudyTimer({
    initialDurationMinutes: 60,
    demoMode,
    onMilestone: triggerEncouragement,
    onSessionComplete: handleSessionComplete,
  });

  const wakeLock = useWakeLock({
    enabled: keepAwakeEnabled,
    isTimerRunning: timer.status === 'running',
  });

  const handleMicAudioSample = useCallback((level: number, isSpeaking: boolean) => {
    agentRef.current?.onAudioLevel(level, isSpeaking);
  }, []);

  const voiceListener = useVoiceListener(handleMicAudioSample);
  const fullscreen = useFullscreenMode();

  const companionMood: CompanionMood = useMemo(() => {
    if (isCelebrating) {
      return 'celebrating';
    }
    if (voiceListener.isListening && voiceListener.isUserSpeaking) {
      return 'listening';
    }
    if (timer.status === 'running') {
      return 'studying';
    }
    if (voiceListener.isListening) {
      return 'listening';
    }
    return 'idle';
  }, [isCelebrating, voiceListener.isListening, voiceListener.isUserSpeaking, timer.status]);

  const spokenCompanionName = useMemo(
    () => cleanCompanionName(activeAvatar.name),
    [activeAvatar.name],
  );

  const displayedCompletedHours = Math.max(timer.totalCompletedHours, timer.sessionCompletedHours);
  const isTimerRunning = timer.status === 'running';
  const isTimerPaused = timer.status === 'paused';

  const handleStart = useCallback(() => {
    hebrewVoice.unlockAudio();
    getActiveVideoHandle()?.primeCelebrationVideo();
    if (keepAwakeEnabled) {
      wakeLock.activateFromGesture();
    }
    timer.start();
    showBubbleTemporarily('יצאנו לדרך! אני לומדת איתך — אעודד אותך בכל חצי שעה ושעה.', 4200);
  }, [getActiveVideoHandle, keepAwakeEnabled, wakeLock, timer, showBubbleTemporarily]);

  const handleResume = useCallback(() => {
    hebrewVoice.unlockAudio();
    getActiveVideoHandle()?.primeCelebrationVideo();
    if (keepAwakeEnabled) {
      wakeLock.activateFromGesture();
    }
    timer.resume();
    showBubbleTemporarily('ממשיכים! את הקצב הזה אני אוהבת.', 3400);
  }, [getActiveVideoHandle, keepAwakeEnabled, wakeLock, timer, showBubbleTemporarily]);

  const handlePause = useCallback(() => {
    timer.pause();
    wakeLock.deactivate();
  }, [timer, wakeLock]);

  const handlePrimaryTimerAction = useCallback(() => {
    if (isTimerRunning) {
      handlePause();
    } else if (isTimerPaused) {
      handleResume();
    } else {
      handleStart();
    }
  }, [isTimerRunning, isTimerPaused, handlePause, handleResume, handleStart]);

  const getMainMediaElements = useCallback(() => {
    return (
      avatarHandleRef.current?.getMediaElements() ?? {
        idleVideo: null,
        celebratingVideo: null,
        isCelebrationVideoActive: false,
      }
    );
  }, []);

  const handleBeforePipOpen = useCallback(() => {
    if (fullscreen.isFullscreen) {
      fullscreen.exitFullscreen();
    }
  }, [fullscreen]);

  const pip = usePictureInPicture({
    autoPipEnabled,
    isTimerRunning,
    isMicActive: voiceListener.isListening,
    snapshot: {
      companionName: spokenCompanionName,
      mood: companionMood,
      timerStatus: timer.status,
      remainingMs: timer.remainingMs,
      progress: timer.progress,
      completedHours: displayedCompletedHours,
      isTimerHidden,
      speechBubbleText: showDefaultGreeting ? null : customBubbleText,
      isMicActive: voiceListener.isListening,
      isUserSpeaking: voiceListener.isUserSpeaking,
      activeAvatar,
      getMediaElements: getMainMediaElements,
    },
    onBeforeOpen: handleBeforePipOpen,
    onTimerPlayAction: () => {
      if (timer.status === 'paused') {
        handleResume();
      } else if (timer.status !== 'running') {
        handleStart();
      }
    },
    onTimerPauseAction: () => {
      if (timer.status === 'running') {
        handlePause();
      }
    },
  });

  const isDocumentPipOpen = pip.mode === 'document';

  useEffect(() => {
    const prevOpen = isDocumentPipOpenRef.current;
    isDocumentPipOpenRef.current = isDocumentPipOpen;

    if (prevOpen === isDocumentPipOpen) {
      return;
    }

    // Transitioning between main tab and Document PiP unmounts/stops the previous video surface
    // without invoking onEnded — clean up celebration & speaking state so neither view gets stuck.
    avatarHandleRef.current?.stopCelebrationVideo();
    pipAvatarHandleRef.current?.stopCelebrationVideo();
    hebrewVoice.stopSpeaking();

    if (celebrationTimeoutRef.current) {
      window.clearTimeout(celebrationTimeoutRef.current);
      celebrationTimeoutRef.current = 0;
    }
    setIsCelebrating(false);
    setIsTamarSpeaking(false);
    setSpeakingLevel(0);
  }, [isDocumentPipOpen]);

  useEffect(() => {
    return () => {
      if (celebrationTimeoutRef.current) {
        window.clearTimeout(celebrationTimeoutRef.current);
      }
      if (bubbleTimeoutRef.current) {
        window.clearTimeout(bubbleTimeoutRef.current);
      }
      hebrewVoice.stopSpeaking();
    };
  }, []);

  const handleReset = useCallback(() => {
    timer.reset();
    wakeLock.deactivate();
    hebrewVoice.stopSpeaking();
    avatarHandleRef.current?.stopCelebrationVideo();
    pipAvatarHandleRef.current?.stopCelebrationVideo();
    if (celebrationTimeoutRef.current) {
      window.clearTimeout(celebrationTimeoutRef.current);
      celebrationTimeoutRef.current = 0;
    }
    setIsCelebrating(false);
    setIsTamarSpeaking(false);
    setSpeakingLevel(0);
    showBubbleTemporarily('הטיימר אופס. מוכנה לסשן הבא מתי שתרצה!', 3600);
  }, [timer, wakeLock, showBubbleTemporarily]);

  const handleToggleKeepAwake = useCallback(() => {
    setKeepAwakeEnabled((prev) => {
      const next = !prev;
      if (next && timer.status === 'running') {
        wakeLock.activateFromGesture();
      } else if (!next) {
        wakeLock.deactivate();
      }
      return next;
    });
  }, [timer.status, wakeLock]);

  const handleToggleAutoPip = useCallback(() => {
    setAutoPipEnabled((prev) => {
      const next = !prev;
      saveStoredBoolean(STORAGE_KEY_AUTO_PIP, next);
      return next;
    });
  }, []);

  const handleToggleTimerHidden = useCallback(() => {
    setIsTimerHidden((prev) => {
      const next = !prev;
      saveStoredBoolean(STORAGE_KEY_TIMER_HIDDEN, next);
      return next;
    });
  }, []);

  const handleToggleSound = useCallback(() => {
    setSoundMuted((prev) => {
      const next = !prev;
      if (next) {
        hebrewVoice.stopSpeaking();
        setIsTamarSpeaking(false);
        setSpeakingLevel(0);
      } else {
        hebrewVoice.unlockAudio();
      }
      return next;
    });
  }, []);

  const handleTestHalfHourPraise = useCallback(() => {
    hebrewVoice.unlockAudio();
    triggerEncouragement({
      kind: 'half-hour',
      hourNumber: timer.sessionCompletedHours,
      elapsedMs: timer.elapsedMs,
      isDemo: demoMode,
      isTest: true,
    });
  }, [demoMode, timer.elapsedMs, timer.sessionCompletedHours, triggerEncouragement]);

  const handleTestHourlyPraise = useCallback(() => {
    hebrewVoice.unlockAudio();
    triggerEncouragement({
      kind: 'hour',
      hourNumber: Math.max(1, timer.sessionCompletedHours + 1),
      elapsedMs: timer.elapsedMs,
      isDemo: demoMode,
      isTest: true,
    });
  }, [demoMode, timer.elapsedMs, timer.sessionCompletedHours, triggerEncouragement]);

  const handleToggleDemoMode = useCallback(() => {
    hebrewVoice.unlockAudio();
    getActiveVideoHandle()?.primeCelebrationVideo();
    setDemoMode((prev) => {
      const next = !prev;
      showBubbleTemporarily(
        next
          ? 'מצב הדגמה הופעל: כל 20 שניות לסירוגין — עידוד חצי שעה ואז עידוד שעה!'
          : 'חזרנו למצב רגיל: עידוד בחצי שעה ובכל שעה עגולה.',
        4200,
      );
      return next;
    });
  }, [getActiveVideoHandle, showBubbleTemporarily]);

  const handleSelectAvatar = useCallback(
    (avatarId: string) => {
      hebrewVoice.stopSpeaking();
      avatarHandleRef.current?.stopCelebrationVideo();
      pipAvatarHandleRef.current?.stopCelebrationVideo();
      if (celebrationTimeoutRef.current) {
        window.clearTimeout(celebrationTimeoutRef.current);
        celebrationTimeoutRef.current = 0;
      }
      setIsCelebrating(false);
      setIsTamarSpeaking(false);
      setSpeakingLevel(0);

      setSelectedAvatarId(avatarId);
      saveStoredAvatarId(avatarId);
      const chosen = manifest.avatars.find((preset) => preset.id === avatarId);
      if (chosen) {
        const spokenName = cleanCompanionName(chosen.name);
        showBubbleTemporarily(`היי! אני ${spokenName}. מוכנה ללמוד איתך!`, 3400);
      }
    },
    [manifest.avatars, showBubbleTemporarily],
  );

  const speechBubbleText = useMemo(() => {
    if (!showDefaultGreeting) {
      return customBubbleText;
    }
    if (fullscreen.isFullscreen) {
      return null;
    }
    if (!manifestLoaded) {
      return 'מוכנה ללמוד איתך — לחץ "התחל" ונצא לדרך.';
    }
    return `היי! אני ${spokenCompanionName}. מוכנה ללמוד איתך — לחץ "התחל" ונצא לדרך.`;
  }, [
    showDefaultGreeting,
    customBubbleText,
    fullscreen.isFullscreen,
    manifestLoaded,
    spokenCompanionName,
  ]);

  const pipSpeechBubbleText = useMemo(() => {
    if (showDefaultGreeting) {
      return null;
    }
    return customBubbleText;
  }, [showDefaultGreeting, customBubbleText]);

  const reactiveAudioLevel = Math.max(voiceListener.audioLevel, speakingLevel);

  return (
    <div className={`app-shell ${fullscreen.isFullscreen ? 'is-fullscreen-mode' : ''}`}>
      <div className="ambient-backdrop" aria-hidden="true">
        <span className="ambient-orb orb-warm" />
        <span className="ambient-orb orb-coral" />
        <span className="ambient-orb orb-indigo" />
      </div>

      {/* Top utility header */}
      <header className="top-bar">
        <div className="brand-block">
          <div className="brand-mark" aria-hidden="true">
            ת
          </div>
          <div className="brand-copy">
            <h1 className="brand-title">תמר</h1>
            <p className="brand-subtitle">מלוות הלמידה שלך</p>
          </div>
        </div>

        <div className="top-bar-actions">
          <button
            type="button"
            className={`status-pill-btn timer-vis-pill ${isTimerHidden ? 'is-hidden-state' : ''}`}
            onClick={handleToggleTimerHidden}
            aria-pressed={isTimerHidden}
            aria-label={isTimerHidden ? 'הצג טיימר' : 'הסתר טיימר'}
            title={
              isTimerHidden
                ? 'הצג שוב את הטיימר'
                : 'הסתר את הטיימר במסך הראשי ובחלון הצף (העידוד הקולי ממשיך לפעול)'
            }
          >
            {isTimerHidden ? (
              <Eye size={15} aria-hidden="true" />
            ) : (
              <EyeOff size={15} aria-hidden="true" />
            )}
            <span>{isTimerHidden ? 'הצג טיימר' : 'הסתר טיימר'}</span>
          </button>

          <button
            type="button"
            className={`status-pill-btn wake-pill ${wakeLock.isActive ? 'is-active' : ''} ${
              keepAwakeEnabled && !wakeLock.isActive ? 'is-standby' : ''
            }`}
            onClick={handleToggleKeepAwake}
            aria-pressed={keepAwakeEnabled}
            aria-label={wakeLock.statusLabel}
            title={wakeLock.detailLabel}
          >
            {keepAwakeEnabled ? (
              <SunMedium size={15} aria-hidden="true" />
            ) : (
              <MoonStar size={15} aria-hidden="true" />
            )}
            <span className="wake-pill-text">{wakeLock.statusLabel}</span>
          </button>

          <button
            type="button"
            className={`icon-pill-btn ${soundMuted ? 'is-muted' : ''}`}
            onClick={handleToggleSound}
            aria-label={soundMuted ? 'בטל השתקת קול' : 'השתק קול'}
            title={soundMuted ? 'הקול מושתק — לחץ להפעלה' : 'עידוד קולי פעיל'}
          >
            {soundMuted ? (
              <VolumeX size={18} aria-hidden="true" />
            ) : (
              <Volume2 size={18} aria-hidden="true" />
            )}
          </button>
        </div>
      </header>

      {/* Main balanced companion + study timer layout (centers companion cleanly when timer hidden) */}
      <main className="main-workspace">
        <div className={`hero-grid ${isTimerHidden ? 'is-timer-hidden' : ''}`}>
          <div className="companion-column">
            <CompanionAvatar
              ref={avatarHandleRef}
              mood={companionMood}
              activeAvatar={activeAvatar}
              avatars={manifest.avatars}
              onSelectAvatar={handleSelectAvatar}
              audioLevel={reactiveAudioLevel}
              soundMuted={soundMuted}
              isFullscreen={fullscreen.isFullscreen}
              onToggleFullscreen={fullscreen.toggleFullscreen}
              isDocumentPipOpen={isDocumentPipOpen}
              isPipOpen={pip.isOpen}
              pipSupported={pip.isSupported}
              autoPipEnabled={autoPipEnabled}
              autoPipSupported={pip.isAutoPipSupported}
              pipError={pip.error}
              onTogglePip={() => {
                hebrewVoice.unlockAudio();
                void pip.togglePip();
              }}
              onReturnFromPip={pip.returnToTab}
              onToggleAutoPip={handleToggleAutoPip}
              isMicActive={voiceListener.isListening}
              isUserSpeaking={voiceListener.isUserSpeaking}
              isTamarSpeaking={isTamarSpeaking}
              speechBubbleText={speechBubbleText}
              micError={voiceListener.error}
              micSupported={voiceListener.isSupported}
              onToggleMic={() => {
                hebrewVoice.unlockAudio();
                void voiceListener.toggleListening();
              }}
            />

            {/* Compact peaceful study controls right below companion when timer is hidden */}
            {isTimerHidden && (
              <div className="hidden-timer-action-bar" role="region" aria-label="פקדי למידה מהירים">
                <button
                  type="button"
                  className={`hidden-bar-primary ${isTimerRunning ? 'is-running' : ''}`}
                  onClick={handlePrimaryTimerAction}
                >
                  {isTimerRunning ? (
                    <>
                      <Pause size={17} aria-hidden="true" />
                      <span>השהה</span>
                    </>
                  ) : isTimerPaused ? (
                    <>
                      <Play size={17} aria-hidden="true" />
                      <span>המשך</span>
                    </>
                  ) : (
                    <>
                      <Play size={17} aria-hidden="true" />
                      <span>{timer.status === 'completed' ? 'התחל שוב' : 'התחל'}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  className="hidden-bar-btn is-praise"
                  onClick={handleTestHalfHourPraise}
                >
                  <Clock3 size={15} aria-hidden="true" />
                  <span>בדיקת 30 דק׳</span>
                </button>

                <button
                  type="button"
                  className="hidden-bar-btn is-praise"
                  onClick={handleTestHourlyPraise}
                >
                  <Sparkles size={15} aria-hidden="true" />
                  <span>בדיקת שעה</span>
                </button>

                <button
                  type="button"
                  className="hidden-bar-btn is-show-timer"
                  onClick={handleToggleTimerHidden}
                >
                  <Eye size={15} aria-hidden="true" />
                  <span>הצג טיימר</span>
                </button>
              </div>
            )}
          </div>

          {!isTimerHidden && (
            <StudyTimerCard
              status={timer.status}
              totalDurationMs={timer.totalDurationMs}
              elapsedMs={timer.elapsedMs}
              remainingMs={timer.remainingMs}
              progress={timer.progress}
              completedHours={displayedCompletedHours}
              nextMilestoneRemainingMs={timer.nextMilestoneRemainingMs}
              nextMilestoneKind={timer.nextMilestoneKind}
              demoMode={demoMode}
              onSelectDurationMinutes={timer.setDurationMinutes}
              onStart={handleStart}
              onPause={handlePause}
              onResume={handleResume}
              onReset={handleReset}
              onHideTimer={handleToggleTimerHidden}
              onTestHalfHourPraise={handleTestHalfHourPraise}
              onTestHourlyPraise={handleTestHourlyPraise}
              onToggleDemoMode={handleToggleDemoMode}
            />
          )}
        </div>

        <AgentLogPanel entries={feedEntries} agentMode="local-stub" />
      </main>

      {/* Ultra-minimal translucent floating overlays in Video Fullscreen Mode */}
      {fullscreen.isFullscreen && (
        <>
          <div className="fullscreen-top-hud" role="toolbar" aria-label="פקדי מסך מלא">
            <button
              type="button"
              className="fullscreen-exit-btn"
              onClick={fullscreen.exitFullscreen}
              aria-label="יציאה ממסך מלא"
              title="יציאה ממסך מלא (Esc)"
            >
              <Minimize2 size={15} aria-hidden="true" />
              <span>יציאה</span>
            </button>

            <div className="fullscreen-top-end-actions">
              <button
                type="button"
                className={`fullscreen-wake-dot-btn ${isTimerHidden ? 'is-timer-off' : ''}`}
                onClick={handleToggleTimerHidden}
                aria-pressed={isTimerHidden}
                aria-label={isTimerHidden ? 'הצג טיימר' : 'הסתר טיימר'}
                title={isTimerHidden ? 'הצג טיימר' : 'הסתר טיימר'}
              >
                {isTimerHidden ? (
                  <Eye size={15} aria-hidden="true" />
                ) : (
                  <EyeOff size={15} aria-hidden="true" />
                )}
              </button>

              {pip.isSupported && (
                <button
                  type="button"
                  className="fullscreen-wake-dot-btn"
                  onClick={() => {
                    hebrewVoice.unlockAudio();
                    void pip.openPip();
                  }}
                  aria-label="חלון צף"
                  title="פתיחה בחלון צף (מעל כל החלונות)"
                >
                  <PictureInPicture2 size={15} aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                className={`fullscreen-wake-dot-btn ${wakeLock.isActive ? 'is-active' : ''}`}
                onClick={handleToggleKeepAwake}
                aria-pressed={keepAwakeEnabled}
                aria-label={wakeLock.statusLabel}
                title={wakeLock.detailLabel}
              >
                {keepAwakeEnabled ? (
                  <SunMedium size={15} aria-hidden="true" />
                ) : (
                  <MoonStar size={15} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>

          <div
            className={`fullscreen-bottom-pill ${isTimerHidden ? 'is-timer-hidden' : ''}`}
            role="region"
            aria-label="שליטה בטיימר במסך מלא"
          >
            {!isTimerHidden && (
              <div
                className="fullscreen-pill-clock tabular-clock"
                dir="ltr"
                aria-label={`זמן נותר ${formatClock(timer.remainingMs)}`}
              >
                {formatClock(timer.remainingMs)}
              </div>
            )}

            <div className="fullscreen-pill-actions">
              <button
                type="button"
                className={`fullscreen-pill-primary ${isTimerRunning ? 'is-running' : ''}`}
                onClick={handlePrimaryTimerAction}
                aria-label={isTimerRunning ? 'השהה' : isTimerPaused ? 'המשך' : 'התחל'}
              >
                {isTimerRunning ? (
                  <>
                    <Pause size={16} aria-hidden="true" />
                    <span>השהה</span>
                  </>
                ) : isTimerPaused ? (
                  <>
                    <Play size={16} aria-hidden="true" />
                    <span>המשך</span>
                  </>
                ) : (
                  <>
                    <Play size={16} aria-hidden="true" />
                    <span>התחל</span>
                  </>
                )}
              </button>

              <button
                type="button"
                className="fullscreen-pill-icon is-praise"
                onClick={handleTestHalfHourPraise}
                aria-label="בדיקת 30 דק׳"
                title="בדיקת עידוד 30 דק׳"
              >
                <Clock3 size={16} aria-hidden="true" />
              </button>

              <button
                type="button"
                className="fullscreen-pill-icon is-praise"
                onClick={handleTestHourlyPraise}
                aria-label="בדיקת שעה"
                title="בדיקת עידוד שעה"
              >
                <Sparkles size={16} aria-hidden="true" />
              </button>

              <button
                type="button"
                className={`fullscreen-pill-icon ${voiceListener.isListening ? 'is-mic-active' : ''}`}
                onClick={() => {
                  hebrewVoice.unlockAudio();
                  void voiceListener.toggleListening();
                }}
                disabled={!voiceListener.isSupported}
                aria-pressed={voiceListener.isListening}
                aria-label={voiceListener.isListening ? 'כיבוי מצב האזנה' : 'הפעלת מצב האזנה'}
                title={voiceListener.isListening ? 'מצב האזנה פעיל' : 'מצב האזנה'}
              >
                {voiceListener.isListening ? (
                  <Mic size={16} aria-hidden="true" />
                ) : (
                  <MicOff size={16} aria-hidden="true" />
                )}
              </button>

              <button
                type="button"
                className={`fullscreen-pill-icon ${soundMuted ? 'is-muted' : ''}`}
                onClick={handleToggleSound}
                aria-label={soundMuted ? 'בטל השתקת קול' : 'השתק קול'}
                title={soundMuted ? 'הקול מושתק' : 'עידוד קולי פעיל'}
              >
                {soundMuted ? (
                  <VolumeX size={16} aria-hidden="true" />
                ) : (
                  <Volume2 size={16} aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </>
      )}

      {/* Tier 1 Google Meet-style Document Picture-in-Picture React Portal */}
      {isDocumentPipOpen &&
        pip.pipPortalContainer &&
        createPortal(
          <FloatingCompanionPip
            ref={pipAvatarHandleRef}
            companionName={spokenCompanionName}
            mood={companionMood}
            activeAvatar={activeAvatar}
            audioLevel={reactiveAudioLevel}
            timerStatus={timer.status}
            remainingMs={timer.remainingMs}
            progress={timer.progress}
            completedHours={displayedCompletedHours}
            isTimerHidden={isTimerHidden}
            soundMuted={soundMuted}
            isMicActive={voiceListener.isListening}
            isUserSpeaking={voiceListener.isUserSpeaking}
            isTamarSpeaking={isTamarSpeaking}
            micSupported={voiceListener.isSupported}
            speechBubbleText={pipSpeechBubbleText}
            onReturnToTab={pip.returnToTab}
            onPrimaryTimerAction={handlePrimaryTimerAction}
            onToggleTimerHidden={handleToggleTimerHidden}
            onTestHalfHourPraise={handleTestHalfHourPraise}
            onTestHourlyPraise={handleTestHourlyPraise}
            onToggleMic={() => {
              hebrewVoice.unlockAudio();
              void voiceListener.toggleListening();
            }}
            onToggleSound={handleToggleSound}
          />,
          pip.pipPortalContainer,
        )}
    </div>
  );
}

export default App;
