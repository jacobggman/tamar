import { useCallback, useEffect, useRef, useState } from 'react';

export interface VoiceListenerState {
  isListening: boolean;
  isUserSpeaking: boolean;
  audioLevel: number;
  error: string | null;
  isSupported: boolean;
  toggleListening: () => Promise<void>;
  stopListening: () => void;
}

type AudioContextCtor = typeof AudioContext;

function getAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

/**
 * Local opt-in microphone listener using Web Audio AnalyserNode.
 * Computes live smoothed audio level (0..1) and local Voice Activity Detection (VAD)
 * completely in-browser so Tamar reacts smoothly when the learner speaks aloud.
 */
export function useVoiceListener(
  onAudioSample?: (level: number, isSpeaking: boolean) => void,
): VoiceListenerState {
  const [isListening, setIsListening] = useState(false);
  const [isUserSpeaking, setIsUserSpeaking] = useState(false);
  const [audioLevel, setAudioLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const isSupported =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia) &&
    getAudioContextCtor() !== null;

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number>(0);
  const smoothedLevelRef = useRef<number>(0);
  const speakingStateRef = useRef<boolean>(false);
  const lastVoiceAboveThresholdAtRef = useRef<number>(0);
  const voiceStartedAtRef = useRef<number>(0);
  const onAudioSampleRef = useRef(onAudioSample);

  useEffect(() => {
    onAudioSampleRef.current = onAudioSample;
  }, [onAudioSample]);

  const stopListening = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }

    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => undefined);
      audioCtxRef.current = null;
    }

    analyserRef.current = null;
    smoothedLevelRef.current = 0;
    speakingStateRef.current = false;
    voiceStartedAtRef.current = 0;
    lastVoiceAboveThresholdAtRef.current = 0;

    setIsListening(false);
    setIsUserSpeaking(false);
    setAudioLevel(0);
    onAudioSampleRef.current?.(0, false);
  }, []);

  const startListening = useCallback(async () => {
    setError(null);

    if (typeof window !== 'undefined' && !window.isSecureContext) {
      setError('מצב האזנה דורש חיבור HTTPS מאובטח (או localhost).');
      return;
    }

    if (!isSupported) {
      setError('הדפדפן אינו תומך בגישה למיקרופון.');
      return;
    }

    const Ctor = getAudioContextCtor();
    if (!Ctor) {
      setError('מנוע האודיו של הדפדפן אינו זמין.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        video: false,
      });

      const ctx = new Ctor();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.smoothingTimeConstant = 0.78;
      source.connect(analyser);

      streamRef.current = stream;
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;

      // Handle unexpected hardware mute/disconnect cleanly
      const primaryTrack = stream.getAudioTracks()[0];
      if (primaryTrack) {
        primaryTrack.onended = () => {
          stopListening();
        };
      }

      setIsListening(true);

      const timeData = new Uint8Array(analyser.fftSize);

      const loop = () => {
        if (!analyserRef.current) {
          return;
        }

        analyserRef.current.getByteTimeDomainData(timeData);
        let sumSq = 0;
        for (let i = 0; i < timeData.length; i += 1) {
          const sample = (timeData[i] - 128) / 128;
          sumSq += sample * sample;
        }
        const rms = Math.sqrt(sumSq / timeData.length);
        // Normalize voice RMS cleanly into [0, 1]
        const rawLevel = Math.min(1, Math.max(0, (rms - 0.012) * 5.2));

        // Fast attack, smooth release
        const prev = smoothedLevelRef.current;
        const alpha = rawLevel > prev ? 0.36 : 0.14;
        const nextLevel = prev + (rawLevel - prev) * alpha;
        smoothedLevelRef.current = nextLevel < 0.004 ? 0 : nextLevel;

        const now = performance.now();
        const START_THRESHOLD = 0.095;
        const HOLD_THRESHOLD = 0.055;
        const MIN_SPEECH_MS = 90;
        const HANGOVER_MS = 680;

        if (smoothedLevelRef.current >= START_THRESHOLD) {
          lastVoiceAboveThresholdAtRef.current = now;
          if (voiceStartedAtRef.current === 0) {
            voiceStartedAtRef.current = now;
          }
          if (!speakingStateRef.current && now - voiceStartedAtRef.current >= MIN_SPEECH_MS) {
            speakingStateRef.current = true;
            setIsUserSpeaking(true);
          }
        } else if (smoothedLevelRef.current >= HOLD_THRESHOLD && speakingStateRef.current) {
          lastVoiceAboveThresholdAtRef.current = now;
        } else {
          voiceStartedAtRef.current = 0;
          if (
            speakingStateRef.current &&
            now - lastVoiceAboveThresholdAtRef.current > HANGOVER_MS
          ) {
            speakingStateRef.current = false;
            setIsUserSpeaking(false);
          }
        }

        setAudioLevel(smoothedLevelRef.current);
        onAudioSampleRef.current?.(smoothedLevelRef.current, speakingStateRef.current);
        rafRef.current = requestAnimationFrame(loop);
      };

      rafRef.current = requestAnimationFrame(loop);
    } catch (err) {
      stopListening();
      const domError = err as DOMException | undefined;
      if (domError?.name === 'NotAllowedError' || domError?.name === 'PermissionDeniedError') {
        setError('הגישה למיקרופון נדחתה. ניתן לאשר בהגדרות הדפדפן כדי להפעיל מצב האזנה.');
      } else if (domError?.name === 'NotFoundError' || domError?.name === 'DevicesNotFoundError') {
        setError('לא נמצא מיקרופון זמין במכשיר.');
      } else {
        setError('לא הצלחנו להפעיל את המיקרופון כרגע. נסה שוב.');
      }
    }
  }, [isSupported, stopListening]);

  const toggleListening = useCallback(async () => {
    if (isListening) {
      stopListening();
    } else {
      await startListening();
    }
  }, [isListening, startListening, stopListening]);

  useEffect(() => {
    return () => {
      stopListening();
    };
  }, [stopListening]);

  return {
    isListening,
    isUserSpeaking,
    audioLevel,
    error,
    isSupported,
    toggleListening,
    stopListening,
  };
}
