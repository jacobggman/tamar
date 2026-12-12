import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Minimize2,
  MoonStar,
  Pause,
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
} from './components/CompanionAvatar';
import { StudyTimerCard } from './components/StudyTimerCard';
import { useFullscreenMode } from './hooks/useFullscreenMode';
import { useStudyTimer } from './hooks/useStudyTimer';
import { useVoiceListener } from './hooks/useVoiceListener';
import { useWakeLock } from './hooks/useWakeLock';
import { formatClock } from './utils/formatTime';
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

const CELEBRATION_DURATION_MS = 6800;
// Bumped to v2 so returning users default to the new live video companion (first entry in manifest.avatars)
const STORAGE_KEY_SELECTED_AVATAR = 'tamar_selected_avatar_v2';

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

export function App() {
  const [manifest, setManifest] = useState<AssetManifest>(EMPTY_MANIFEST);
  const [manifestLoaded, setManifestLoaded] = useState(false);
  const [selectedAvatarId, setSelectedAvatarId] = useState<string | null>(() =>
    readStoredAvatarId(),
  );
  const [keepAwakeEnabled, setKeepAwakeEnabled] = useState(true);
  const [soundMuted, setSoundMuted] = useState(false);
  const [demoMode, setDemoMode] = useState(false);

  const [isCelebrating, setIsCelebrating] = useState(false);
  const [isTamarSpeaking, setIsTamarSpeaking] = useState(false);
  const [speakingLevel, setSpeakingLevel] = useState(0);
  const [customBubbleText, setCustomBubbleText] = useState<string | null>(null);
  const [showDefaultGreeting, setShowDefaultGreeting] = useState(true);
  const [feedEntries, setFeedEntries] = useState<AgentFeedback[]>([]);

  const avatarHandleRef = useRef<CompanionAvatarHandle | null>(null);
  const agentRef = useRef<LocalStubCompanionAgent | null>(null);
  const celebrationTimeoutRef = useRef<number>(0);
  const bubbleTimeoutRef = useRef<number>(0);
  const soundMutedRef = useRef(soundMuted);

  useEffect(() => {
    soundMutedRef.current = soundMuted;
  }, [soundMuted]);

  // Load dynamic assets manifest (live video companion + photorealistic portraits + Hebrew MP3)
  useEffect(() => {
    let active = true;
    void loadAssetManifest().then((loaded) => {
      if (!active) {
        return;
      }
      setManifest(loaded);
      setManifestLoaded(true);
      hebrewVoice.setHourCompleteAudioUrl(loaded.hourCompleteAudio);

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
      const shouldUseBuiltInVideoAudio =
        currentAvatar.type === 'video' &&
        Boolean(currentAvatar.celebratingVideo) &&
        Boolean(currentAvatar.hasBuiltInAudio) &&
        !(event.isSessionComplete && event.hourNumber <= 0);

      void agentRef.current?.onMilestone(event);

      const phrase = buildHourlyPhrase({
        hourNumber: event.hourNumber,
        isTest: event.isTest,
        isSessionComplete: event.isSessionComplete,
      });

      if (shouldUseBuiltInVideoAudio && avatarHandleRef.current) {
        // Stop any external voice synth so there is NEVER double audio over the real video!
        hebrewVoice.stopSpeaking();
        setIsCelebrating(true);
        showBubbleTemporarily(phrase, 16_000);

        void avatarHandleRef.current
          .playCelebrationVideo({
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
            // Graceful fallback to hebrewVoice if video failed to load or play
            celebrationTimeoutRef.current = window.setTimeout(() => {
              setIsCelebrating(false);
            }, CELEBRATION_DURATION_MS);

            void hebrewVoice
              .speakHourlyEncouragement({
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

      // Photo companion (or non-hourly sub-hour session completion): chime + Hebrew voice clip
      setIsCelebrating(true);
      celebrationTimeoutRef.current = window.setTimeout(() => {
        setIsCelebrating(false);
      }, CELEBRATION_DURATION_MS);

      void hebrewVoice
        .speakHourlyEncouragement({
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
    [showBubbleTemporarily],
  );

  const handleSessionComplete = useCallback(
    (info: { elapsedMs: number; hitHourBoundary: boolean }) => {
      if (info.hitHourBoundary) {
        return;
      }

      triggerEncouragement({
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

  // User-gesture-coupled controls (critical for iOS Safari audio + celebration video + Wake Lock unlock)
  const handleStart = useCallback(() => {
    hebrewVoice.unlockAudio();
    avatarHandleRef.current?.primeCelebrationVideo();
    if (keepAwakeEnabled) {
      wakeLock.activateFromGesture();
    }
    timer.start();
    showBubbleTemporarily('יצאנו לדרך! אני לומדת איתך — אעודד אותך בכל שעה.', 4200);
  }, [keepAwakeEnabled, wakeLock, timer, showBubbleTemporarily]);

  const handleResume = useCallback(() => {
    hebrewVoice.unlockAudio();
    avatarHandleRef.current?.primeCelebrationVideo();
    if (keepAwakeEnabled) {
      wakeLock.activateFromGesture();
    }
    timer.resume();
    showBubbleTemporarily('ממשיכים! את הקצב הזה אני אוהבת.', 3400);
  }, [keepAwakeEnabled, wakeLock, timer, showBubbleTemporarily]);

  const handlePause = useCallback(() => {
    timer.pause();
    wakeLock.deactivate();
  }, [timer, wakeLock]);

  const handleReset = useCallback(() => {
    timer.reset();
    wakeLock.deactivate();
    hebrewVoice.stopSpeaking();
    avatarHandleRef.current?.stopCelebrationVideo();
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

  const handleTestHourlyPraise = useCallback(() => {
    // Unlock audio context synchronously, then start celebration directly inside user tap
    // (for video companion, playCelebrationVideo() plays unmuted immediately inside this gesture!)
    hebrewVoice.unlockAudio();
    triggerEncouragement({
      hourNumber: Math.max(1, timer.sessionCompletedHours + 1),
      elapsedMs: timer.elapsedMs,
      isDemo: demoMode,
      isTest: true,
    });
  }, [demoMode, timer.elapsedMs, timer.sessionCompletedHours, triggerEncouragement]);

  const handleToggleDemoMode = useCallback(() => {
    hebrewVoice.unlockAudio();
    avatarHandleRef.current?.primeCelebrationVideo();
    setDemoMode((prev) => {
      const next = !prev;
      showBubbleTemporarily(
        next
          ? 'מצב הדגמה הופעל: אעודד אותך כל 20 שניות כדי שתוכל לנסות מיד!'
          : 'חזרנו למצב רגיל: עידוד קולי בכל שעה עגולה.',
        4000,
      );
      return next;
    });
  }, [showBubbleTemporarily]);

  const handleSelectAvatar = useCallback(
    (avatarId: string) => {
      hebrewVoice.stopSpeaking();
      avatarHandleRef.current?.stopCelebrationVideo();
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

  const speechBubbleText = useMemo(() => {
    if (!showDefaultGreeting) {
      return customBubbleText;
    }
    // Keep fullscreen video 90%+ unobstructed until she actively speaks/celebrates
    if (fullscreen.isFullscreen) {
      return null;
    }
    if (!manifestLoaded) {
      return 'מוכנה ללמוד איתך — לחץ "התחל" ונצא לדרך.';
    }
    const spokenName = cleanCompanionName(activeAvatar.name);
    return `היי! אני ${spokenName}. מוכנה ללמוד איתך — לחץ "התחל" ונצא לדרך.`;
  }, [
    showDefaultGreeting,
    customBubbleText,
    fullscreen.isFullscreen,
    manifestLoaded,
    activeAvatar.name,
  ]);

  const reactiveAudioLevel = Math.max(voiceListener.audioLevel, speakingLevel);
  const displayedCompletedHours = Math.max(timer.totalCompletedHours, timer.sessionCompletedHours);
  const isTimerRunning = timer.status === 'running';
  const isTimerPaused = timer.status === 'paused';

  const handleFullscreenPrimaryTimerAction = useCallback(() => {
    if (isTimerRunning) {
      handlePause();
    } else if (isTimerPaused) {
      handleResume();
    } else {
      handleStart();
    }
  }, [isTimerRunning, isTimerPaused, handlePause, handleResume, handleStart]);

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
            className={`status-pill-btn wake-pill ${wakeLock.isActive ? 'is-active' : ''} ${
              keepAwakeEnabled && !wakeLock.isActive ? 'is-standby' : ''
            }`}
            onClick={handleToggleKeepAwake}
            aria-pressed={keepAwakeEnabled}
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

      {/* Main balanced companion + study timer layout */}
      <main className="main-workspace">
        <div className="hero-grid">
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

          <StudyTimerCard
            status={timer.status}
            totalDurationMs={timer.totalDurationMs}
            elapsedMs={timer.elapsedMs}
            remainingMs={timer.remainingMs}
            progress={timer.progress}
            completedHours={displayedCompletedHours}
            nextMilestoneRemainingMs={timer.nextMilestoneRemainingMs}
            demoMode={demoMode}
            onSelectDurationMinutes={timer.setDurationMinutes}
            onStart={handleStart}
            onPause={handlePause}
            onResume={handleResume}
            onReset={handleReset}
            onTestHourlyPraise={handleTestHourlyPraise}
            onToggleDemoMode={handleToggleDemoMode}
          />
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

          <div className="fullscreen-bottom-pill" role="region" aria-label="שליטה בטיימר במסך מלא">
            <div
              className="fullscreen-pill-clock tabular-clock"
              dir="ltr"
              aria-label={`זמן נותר ${formatClock(timer.remainingMs)}`}
            >
              {formatClock(timer.remainingMs)}
            </div>

            <div className="fullscreen-pill-actions">
              <button
                type="button"
                className={`fullscreen-pill-primary ${isTimerRunning ? 'is-running' : ''}`}
                onClick={handleFullscreenPrimaryTimerAction}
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
                onClick={handleTestHourlyPraise}
                aria-label="בדיקת עידוד שעה"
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
    </div>
  );
}

export default App;
