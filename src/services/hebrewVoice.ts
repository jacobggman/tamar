import type { MilestoneKind } from '../types/companion';

export interface SpeakEncouragementOptions {
  kind?: MilestoneKind;
  hourNumber: number;
  isDemo?: boolean;
  isTest?: boolean;
  isSessionComplete?: boolean;
  muted?: boolean;
  onSpeakingStart?: () => void;
  onSpeakingLevel?: (level: number) => void;
  onSpeakingEnd?: () => void;
}

export interface SpeakResult {
  phrase: string;
  channel: 'mp3-webaudio' | 'mp3-element' | 'speech-synthesis' | 'chime-only' | 'muted';
}

const DEFAULT_HOURLY_PHRASE = 'כל הכבוד! עברנו שעה, בואו נמשיך!';
const DEFAULT_HALF_HOUR_PHRASE = 'חצי שעה מאחורינו! ממשיכים ככה!';

export function buildHourlyPhrase(options: {
  kind?: MilestoneKind;
  hourNumber: number;
  isTest?: boolean;
  isSessionComplete?: boolean;
}): string {
  const { kind, hourNumber, isTest, isSessionComplete } = options;

  if (kind === 'half-hour') {
    return DEFAULT_HALF_HOUR_PHRASE;
  }

  if (kind === 'session-complete' || (isSessionComplete && hourNumber <= 0)) {
    return 'סיימנו את הסשן! כל הכבוד על ההתמדה!';
  }

  if (isTest || hourNumber <= 1) {
    return DEFAULT_HOURLY_PHRASE;
  }

  if (hourNumber === 2) {
    return 'כל הכבוד! עברנו כבר שעתיים של למידה, בואו נמשיך!';
  }

  if (hourNumber === 3) {
    return 'מדהים! עברנו שלוש שעות של למידה, בואו נמשיך!';
  }

  return `כל הכבוד! עברנו ${hourNumber} שעות של למידה, בואו נמשיך!`;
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

function scoreHebrewFemaleVoice(voice: SpeechSynthesisVoice): number {
  const lang = (voice.lang || '').toLowerCase();
  const name = (voice.name || '').toLowerCase();

  const isHebrew =
    lang === 'he-il' ||
    lang.startsWith('he') ||
    lang.startsWith('iw') ||
    name.includes('hebrew') ||
    name.includes('עברית');

  if (!isHebrew) {
    return -1;
  }

  let score = 100;

  if (lang === 'he-il') {
    score += 20;
  }

  const femaleKeywords = ['hila', 'carmit', 'sara', 'noa', 'tamar', 'maya', 'female', 'woman', 'הילה', 'כרמית'];
  const maleKeywords = ['avri', 'asaf', 'dan', 'male', 'man', 'אברי', 'אסף'];

  if (femaleKeywords.some((kw) => name.includes(kw))) {
    score += 60;
  }
  if (name.includes('hila') || name.includes('carmit')) {
    score += 25;
  }
  if (name.includes('enhanced') || name.includes('premium') || name.includes('neural') || name.includes('natural')) {
    score += 18;
  }
  if (!voice.localService) {
    score += 8;
  }
  if (maleKeywords.some((kw) => name.includes(kw))) {
    score -= 50;
  }

  return score;
}

type ClipSlotKey = 'hour' | 'half-hour';

interface ClipSlot {
  url: string | null;
  rawBytes: ArrayBuffer | null;
  decodedBuffer: AudioBuffer | null;
  htmlAudio: HTMLAudioElement | null;
}

function createEmptySlot(): ClipSlot {
  return {
    url: null,
    rawBytes: null,
    decodedBuffer: null,
    htmlAudio: null,
  };
}

class HebrewVoiceService {
  private audioCtx: AudioContext | null = null;
  private clips: Record<ClipSlotKey, ClipSlot> = {
    hour: createEmptySlot(),
    'half-hour': createEmptySlot(),
  };
  private audioUnlocked = false;
  private speechUnlocked = false;
  private activeSource: AudioBufferSourceNode | null = null;
  private activeLevelRaf = 0;
  private syntheticTimer = 0;

  public setHourCompleteAudioUrl(url: string | null): void {
    this.setClipUrl('hour', url);
  }

  public setHalfHourCompleteAudioUrl(url: string | null): void {
    this.setClipUrl('half-hour', url);
  }

  private setClipUrl(key: ClipSlotKey, url: string | null): void {
    const slot = this.clips[key];
    if (slot.url === url) {
      return;
    }

    slot.url = url;
    slot.decodedBuffer = null;
    slot.rawBytes = null;

    if (!url || typeof window === 'undefined') {
      slot.htmlAudio = null;
      return;
    }

    const audio = new Audio();
    audio.preload = 'auto';
    audio.src = url;
    audio.setAttribute('playsinline', 'true');
    audio.setAttribute('webkit-playsinline', 'true');
    slot.htmlAudio = audio;

    void this.prefetchAndDecode(key, url);
  }

  private async prefetchAndDecode(key: ClipSlotKey, url: string): Promise<void> {
    try {
      const response = await fetch(url, { cache: 'force-cache' });
      if (!response.ok) {
        return;
      }
      const bytes = await response.arrayBuffer();
      const slot = this.clips[key];
      if (slot.url !== url) {
        return;
      }
      slot.rawBytes = bytes;
      await this.tryDecodeBuffer(key);
    } catch {
      // Fallback to HTMLAudioElement or speechSynthesis if fetch fails.
    }
  }

  private async tryDecodeBuffer(key: ClipSlotKey): Promise<AudioBuffer | null> {
    const slot = this.clips[key];
    if (slot.decodedBuffer) {
      return slot.decodedBuffer;
    }
    if (!slot.rawBytes) {
      return null;
    }
    const ctx = this.ensureAudioContext();
    if (!ctx) {
      return null;
    }
    try {
      const copy = slot.rawBytes.slice(0);
      slot.decodedBuffer = await ctx.decodeAudioData(copy);
      return slot.decodedBuffer;
    } catch {
      return null;
    }
  }

  private ensureAudioContext(): AudioContext | null {
    if (this.audioCtx && this.audioCtx.state !== 'closed') {
      return this.audioCtx;
    }
    const Ctor = getAudioContextCtor();
    if (!Ctor) {
      return null;
    }
    try {
      this.audioCtx = new Ctor();
      return this.audioCtx;
    } catch {
      return null;
    }
  }

  /**
   * MUST be invoked synchronously inside a user tap/click handler (Start, Resume, Test)
   * so iOS Safari unlocks Web Audio, both HTMLAudioElements, and speechSynthesis for
   * 30-minute and 60-minute milestone callbacks.
   */
  public unlockAudio(): void {
    const ctx = this.ensureAudioContext();
    if (ctx) {
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => undefined);
      }

      if (!this.audioUnlocked) {
        try {
          const silentBuffer = ctx.createBuffer(1, 1, 22050);
          const source = ctx.createBufferSource();
          source.buffer = silentBuffer;
          source.connect(ctx.destination);
          source.start(0);
          this.audioUnlocked = true;
        } catch {
          // Ignore unlock failure in restricted browsers
        }
      }

      for (const key of ['hour', 'half-hour'] as const) {
        const slot = this.clips[key];
        if (slot.rawBytes && !slot.decodedBuffer) {
          void this.tryDecodeBuffer(key);
        }
      }
    }

    // Prime both HTMLAudioElement fallbacks silently during user gesture
    for (const key of ['hour', 'half-hour'] as const) {
      const audio = this.clips[key].htmlAudio;
      if (audio && audio.paused && audio.currentTime === 0) {
        const prevMuted = audio.muted;
        audio.muted = true;
        const playPromise = audio.play();
        if (playPromise && typeof playPromise.then === 'function') {
          playPromise
            .then(() => {
              audio.pause();
              audio.currentTime = 0;
              audio.muted = prevMuted;
            })
            .catch(() => {
              audio.muted = prevMuted;
            });
        } else {
          audio.muted = prevMuted;
        }
      }
    }

    // Prime Web Speech API on iOS Safari without producing audible output
    if (!this.speechUnlocked && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.getVoices();
        if (!window.speechSynthesis.speaking) {
          const primer = new SpeechSynthesisUtterance(' ');
          primer.lang = 'he-IL';
          primer.volume = 0;
          primer.rate = 2;
          window.speechSynthesis.speak(primer);
        }
        this.speechUnlocked = true;
      } catch {
        // Ignore if blocked
      }
    }
  }

  public stopSpeaking(): void {
    if (this.activeLevelRaf) {
      cancelAnimationFrame(this.activeLevelRaf);
      this.activeLevelRaf = 0;
    }
    if (this.syntheticTimer) {
      window.clearInterval(this.syntheticTimer);
      this.syntheticTimer = 0;
    }
    if (this.activeSource) {
      try {
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {
        // Already ended
      }
      this.activeSource = null;
    }
    for (const key of ['hour', 'half-hour'] as const) {
      const audio = this.clips[key].htmlAudio;
      if (audio && !audio.paused) {
        try {
          audio.pause();
          audio.currentTime = 0;
        } catch {
          // Ignore
        }
      }
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore
      }
    }
  }

  /**
   * Plays a warm, pleasant musical celebration chime via Web Audio API.
   */
  public async playCelebrationChime(): Promise<boolean> {
    const ctx = this.ensureAudioContext();
    if (!ctx) {
      return false;
    }

    try {
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }

      const now = ctx.currentTime + 0.02;
      const notes = [
        { freq: 523.25, delay: 0.0, duration: 0.42, gain: 0.12 },
        { freq: 659.25, delay: 0.09, duration: 0.45, gain: 0.13 },
        { freq: 783.99, delay: 0.18, duration: 0.52, gain: 0.14 },
        { freq: 1046.5, delay: 0.28, duration: 0.72, gain: 0.15 },
      ];

      const masterGain = ctx.createGain();
      masterGain.gain.setValueAtTime(0.85, now);
      masterGain.connect(ctx.destination);

      for (const note of notes) {
        const start = now + note.delay;
        const end = start + note.duration;

        const oscMain = ctx.createOscillator();
        const oscHarmonic = ctx.createOscillator();
        const noteGain = ctx.createGain();

        oscMain.type = 'sine';
        oscMain.frequency.setValueAtTime(note.freq, start);

        oscHarmonic.type = 'triangle';
        oscHarmonic.frequency.setValueAtTime(note.freq * 2, start);

        const harmonicGain = ctx.createGain();
        harmonicGain.gain.setValueAtTime(0.18, start);

        noteGain.gain.setValueAtTime(0.0001, start);
        noteGain.gain.exponentialRampToValueAtTime(note.gain, start + 0.025);
        noteGain.gain.exponentialRampToValueAtTime(0.0001, end);

        oscMain.connect(noteGain);
        oscHarmonic.connect(harmonicGain);
        harmonicGain.connect(noteGain);
        noteGain.connect(masterGain);

        oscMain.start(start);
        oscHarmonic.start(start);
        oscMain.stop(end + 0.03);
        oscHarmonic.stop(end + 0.03);
      }

      return true;
    } catch {
      return false;
    }
  }

  public pickBestHebrewVoice(): SpeechSynthesisVoice | null {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return null;
    }

    const voices = window.speechSynthesis.getVoices();
    if (!voices.length) {
      return null;
    }

    let best: SpeechSynthesisVoice | null = null;
    let bestScore = -1;

    for (const voice of voices) {
      const score = scoreHebrewFemaleVoice(voice);
      if (score > bestScore) {
        bestScore = score;
        best = voice;
      }
    }

    return best;
  }

  public async speakHourlyEncouragement(
    options: SpeakEncouragementOptions,
  ): Promise<SpeakResult> {
    const kind: MilestoneKind =
      options.kind ??
      (options.isSessionComplete && options.hourNumber <= 0 ? 'session-complete' : 'hour');

    const phrase = buildHourlyPhrase({
      kind,
      hourNumber: options.hourNumber,
      isTest: options.isTest,
      isSessionComplete: options.isSessionComplete,
    });

    this.stopSpeaking();

    if (options.muted) {
      options.onSpeakingStart?.();
      this.startSyntheticSpeakingPulse(2600, options.onSpeakingLevel, options.onSpeakingEnd);
      return { phrase, channel: 'muted' };
    }

    // Always play the warm celebratory chime immediately
    void this.playCelebrationChime();

    await new Promise<void>((resolve) => window.setTimeout(resolve, 260));

    const clipKey: ClipSlotKey | null =
      kind === 'half-hour' ? 'half-hour' : kind === 'hour' ? 'hour' : null;

    if (clipKey && this.clips[clipKey].url) {
      const playedWebAudio = await this.playDecodedMp3WithAnalyser(clipKey, options);
      if (playedWebAudio) {
        return { phrase, channel: 'mp3-webaudio' };
      }

      const playedElement = await this.playHtmlAudioFallback(clipKey, options);
      if (playedElement) {
        return { phrase, channel: 'mp3-element' };
      }
    }

    // Fallback to browser Web Speech API picking the best female he-IL voice
    const spokeWithSynthesis = await this.speakWithSpeechSynthesis(phrase, options);
    if (spokeWithSynthesis) {
      return { phrase, channel: 'speech-synthesis' };
    }

    options.onSpeakingStart?.();
    this.startSyntheticSpeakingPulse(2800, options.onSpeakingLevel, options.onSpeakingEnd);
    return { phrase, channel: 'chime-only' };
  }

  private async playDecodedMp3WithAnalyser(
    key: ClipSlotKey,
    options: SpeakEncouragementOptions,
  ): Promise<boolean> {
    const ctx = this.ensureAudioContext();
    if (!ctx) {
      return false;
    }

    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch {
        return false;
      }
    }

    const buffer = await this.tryDecodeBuffer(key);
    if (!buffer) {
      return false;
    }

    return new Promise<boolean>((resolve) => {
      try {
        const source = ctx.createBufferSource();
        source.buffer = buffer;

        const gainNode = ctx.createGain();
        gainNode.gain.setValueAtTime(1.0, ctx.currentTime);

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.72;

        source.connect(gainNode);
        gainNode.connect(analyser);
        analyser.connect(ctx.destination);

        this.activeSource = source;
        options.onSpeakingStart?.();

        const dataArray = new Uint8Array(analyser.frequencyBinCount);
        let settled = false;

        const sampleLevel = () => {
          if (settled) {
            return;
          }
          analyser.getByteTimeDomainData(dataArray);
          let sumSq = 0;
          for (let i = 0; i < dataArray.length; i += 1) {
            const norm = (dataArray[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / dataArray.length);
          const scaled = Math.min(1, rms * 3.4);
          options.onSpeakingLevel?.(scaled);
          this.activeLevelRaf = requestAnimationFrame(sampleLevel);
        };

        source.onended = () => {
          settled = true;
          if (this.activeLevelRaf) {
            cancelAnimationFrame(this.activeLevelRaf);
            this.activeLevelRaf = 0;
          }
          this.activeSource = null;
          options.onSpeakingLevel?.(0);
          options.onSpeakingEnd?.();
        };

        source.start(0);
        this.activeLevelRaf = requestAnimationFrame(sampleLevel);
        resolve(true);
      } catch {
        resolve(false);
      }
    });
  }

  private async playHtmlAudioFallback(
    key: ClipSlotKey,
    options: SpeakEncouragementOptions,
  ): Promise<boolean> {
    const audio = this.clips[key].htmlAudio;
    if (!audio) {
      return false;
    }

    try {
      audio.muted = false;
      audio.volume = 1;
      audio.currentTime = 0;
      await audio.play();

      options.onSpeakingStart?.();
      const durationMs =
        Number.isFinite(audio.duration) && audio.duration > 0
          ? Math.round(audio.duration * 1000)
          : 3400;

      const clearPulse = () => {
        if (this.syntheticTimer) {
          window.clearInterval(this.syntheticTimer);
          this.syntheticTimer = 0;
        }
        options.onSpeakingLevel?.(0);
        options.onSpeakingEnd?.();
      };

      audio.onended = clearPulse;
      audio.onerror = clearPulse;
      this.startSyntheticSpeakingPulse(durationMs + 400, options.onSpeakingLevel, () => {
        if (audio.paused || audio.ended) {
          clearPulse();
        }
      });

      return true;
    } catch {
      return false;
    }
  }

  private speakWithSpeechSynthesis(
    phrase: string,
    options: SpeakEncouragementOptions,
  ): Promise<boolean> {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      return Promise.resolve(false);
    }

    return new Promise<boolean>((resolve) => {
      try {
        const synth = window.speechSynthesis;
        const utterance = new SpeechSynthesisUtterance(phrase);
        const voice = this.pickBestHebrewVoice();

        utterance.lang = voice?.lang || 'he-IL';
        if (voice) {
          utterance.voice = voice;
        }
        utterance.rate = 0.98;
        utterance.pitch = 1.06;
        utterance.volume = 1;

        let started = false;
        let finished = false;

        const finish = () => {
          if (finished) {
            return;
          }
          finished = true;
          if (this.syntheticTimer) {
            window.clearInterval(this.syntheticTimer);
            this.syntheticTimer = 0;
          }
          options.onSpeakingLevel?.(0);
          options.onSpeakingEnd?.();
        };

        utterance.onstart = () => {
          started = true;
          options.onSpeakingStart?.();
          this.startSyntheticSpeakingPulse(6500, options.onSpeakingLevel, undefined);
          resolve(true);
        };

        utterance.onend = () => {
          if (!started) {
            resolve(true);
          }
          finish();
        };

        utterance.onerror = () => {
          if (!started) {
            resolve(false);
          }
          finish();
        };

        window.setTimeout(() => {
          if (!started && !finished) {
            if (synth.speaking) {
              started = true;
              options.onSpeakingStart?.();
              this.startSyntheticSpeakingPulse(3600, options.onSpeakingLevel, finish);
              resolve(true);
            } else {
              resolve(false);
            }
          }
        }, 700);

        synth.speak(utterance);
      } catch {
        resolve(false);
      }
    });
  }

  private startSyntheticSpeakingPulse(
    maxDurationMs: number,
    onLevel?: (level: number) => void,
    onEnd?: () => void,
  ): void {
    if (this.syntheticTimer) {
      window.clearInterval(this.syntheticTimer);
    }
    const startMs = Date.now();
    this.syntheticTimer = window.setInterval(() => {
      const elapsed = Date.now() - startMs;
      if (elapsed >= maxDurationMs) {
        window.clearInterval(this.syntheticTimer);
        this.syntheticTimer = 0;
        onLevel?.(0);
        onEnd?.();
        return;
      }
      const wave =
        0.38 +
        0.28 * Math.sin(elapsed / 95) +
        0.18 * Math.sin(elapsed / 47) +
        0.12 * Math.cos(elapsed / 160);
      onLevel?.(Math.max(0.08, Math.min(0.95, wave)));
    }, 65);
  }
}

export const hebrewVoice = new HebrewVoiceService();
