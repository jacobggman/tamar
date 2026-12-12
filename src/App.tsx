import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { MoonStar, SunMedium, Volume2, VolumeX } from 'lucide-react';
import { AgentLogPanel } from './components/AgentLogPanel';
import { CompanionAvatar } from './components/CompanionAvatar';
import { StudyTimerCard } from './components/StudyTimerCard';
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
import { hebrewVoice } from './services/hebrewVoice';
import type {
  AgentFeedback,
  AssetManifest,
  AvatarPreset,
  CompanionMood,
  MilestoneEvent,
} from './types/companion';

const CELEBRATION_DURATION_MS = 6800;
const STORAGE_KEY_SELECTED_AVATAR = 'tamar_selected_avatar_v1';

function readStoredAvatarId(): string {
  if (typeof window === 'undefined') {
    return DEFAULT_AVATAR_PRESET.id;
  }
  try {
    return window.localStorage.getItem(STORAGE_KEY_SELECTED_AVATAR) || DEFAULT_AVATAR_PRESET.id;
  } catch {
    return DEFAULT_AVATAR_PRESET.id;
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
  const [selectedAvatarId, setSelectedAvatarId] = useState<string>(() => readStoredAvatarId());
  const [keepAwakeEnabled, setKeepAwakeEnabled] = useState(true);
  const [soundMuted, setSoundMuted] = useState(false);
  const [demoMode, setDemoMode] = useState(false);

  const [isCelebrating, setIsCelebrating] = useState(false);
  const [isTamarSpeaking, setIsTamarSpeaking] = useState(false);
  const [speakingLevel, setSpeakingLevel] = useState(0);
  const [customBubbleText, setCustomBubbleText] = useState<string | null>(null);
  const [showDefaultGreeting, setShowDefaultGreeting] = useState(true);
  const [feedEntries, setFeedEntries] = useState<AgentFeedback[]>([]);

  const agentRef = useRef<LocalStubCompanionAgent | null>(null);
  const celebrationTimeoutRef = useRef<number>(0);
  const bubbleTimeoutRef = useRef<number>(0);
  const soundMutedRef = useRef(soundMuted);

  useEffect(() => {
    soundMutedRef.current = soundMuted;
  }, [soundMuted]);

  // Load dynamic assets manifest (multiple photorealistic companion portraits + Hebrew voice MP3)
  useEffect(() => {
    let active = true;
    void loadAssetManifest().then((loaded) => {
      if (!active) {
        return;
      }
      setManifest(loaded);
      setManifestLoaded(true);
      hebrewVoice.setHourCompleteAudioUrl(loaded.hourCompleteAudio);

      // Warm image cache for all configured avatar presets so switching & mood crossfades are instant
      const urls: Array<string | null> = [];
      for (const preset of loaded.avatars) {
        urls.push(preset.idle, preset.listening, preset.celebrating);
      }
      void Promise.all(urls.map((url) => preloadImage(url)));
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
    return list.find((preset) => preset.id === selectedAvatarId) ?? list[0];
  }, [manifest.avatars, selectedAvatarId]);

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
      }

      setIsCelebrating(true);
      celebrationTimeoutRef.current = window.setTimeout(() => {
        setIsCelebrating(false);
      }, CELEBRATION_DURATION_MS);

      void agentRef.current?.onMilestone(event);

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
      // If the countdown finished on a full-hour mark (e.g., 60 min), the hourly milestone
      // celebration already fired with "כל הכבוד! עברנו שעה, בואו נמשיך!" — avoid doubling.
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

  // Clean up pending timers & voice on unmount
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

  // User-gesture-coupled controls (critical for iOS Safari audio unlock + Wake Lock fallback)
  const handleStart = useCallback(() => {
    hebrewVoice.unlockAudio();
    if (keepAwakeEnabled) {
      wakeLock.activateFromGesture();
    }
    timer.start();
    showBubbleTemporarily('יצאנו לדרך! אני לומדת איתך — אעודד אותך בכל שעה.', 4200);
  }, [keepAwakeEnabled, wakeLock, timer, showBubbleTemporarily]);

  const handleResume = useCallback(() => {
    hebrewVoice.unlockAudio();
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
      setSelectedAvatarId(avatarId);
      saveStoredAvatarId(avatarId);
      const chosen = manifest.avatars.find((preset) => preset.id === avatarId);
      if (chosen) {
        showBubbleTemporarily(`היי! אני ${chosen.name}. מוכנה ללמוד איתך!`, 3400);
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
    if (!manifestLoaded && selectedAvatarId !== DEFAULT_AVATAR_PRESET.id) {
      return 'מוכנה ללמוד איתך — לחץ "התחל" ונצא לדרך.';
    }
    return `היי! אני ${activeAvatar.name}. מוכנה ללמוד איתך — לחץ "התחל" ונצא לדרך.`;
  }, [showDefaultGreeting, customBubbleText, manifestLoaded, selectedAvatarId, activeAvatar.name]);

  const reactiveAudioLevel = Math.max(voiceListener.audioLevel, speakingLevel);
  const displayedCompletedHours = Math.max(timer.totalCompletedHours, timer.sessionCompletedHours);

  return (
    <div className="app-shell">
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
            <span>{wakeLock.statusLabel}</span>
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
            mood={companionMood}
            activeAvatar={activeAvatar}
            avatars={manifest.avatars}
            onSelectAvatar={handleSelectAvatar}
            audioLevel={reactiveAudioLevel}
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
    </div>
  );
}

export default App;
