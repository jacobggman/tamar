import type { AgentFeedback, AgentSourceMode, MilestoneEvent } from '../types/companion';
import { buildHourlyPhrase } from './hebrewVoice';

/**
 * Clean adapter contract so a local in-browser AI agent (Qwen3 ONNX + Hebrew STT)
 * or a future live cloud voice agent (Gemini Live / OpenAI Realtime / Pipecat)
 * can plug directly into Tamar without refactoring the UI or timer engine.
 */
export interface CompanionAgentAdapter {
  readonly name: string;
  readonly mode: AgentSourceMode;
  connect(): Promise<void>;
  onAudioLevel(level: number, isSpeaking: boolean): void;
  onMilestone(event: MilestoneEvent): Promise<AgentFeedback | null>;
  recordConversationTurn(
    role: 'user' | 'assistant',
    message: string,
    source?: AgentSourceMode,
  ): AgentFeedback;
  onFeedback(listener: (feedback: AgentFeedback) => void): () => void;
  disconnect(): Promise<void>;
}

const LISTENING_NOTES = [
  'שמעתי אותך מסביר בקול — שיטת פיינמן מצוינת להטמעת חומר!',
  'אני כאן ומקשיבה. לדבר את החומר בקול מחדד את ההבנה.',
  'איזה יופי של ריכוז — תמשיך בדיוק בקצב הזה.',
];

function createFeedbackId(): string {
  return `tamar-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

/**
 * Lightweight local adapter shipped today.
 * Emits encouraging milestone notes and detects sustained user speech locally in-browser
 * with zero network traffic or audio upload.
 */
export class LocalStubCompanionAgent implements CompanionAgentAdapter {
  public readonly name = 'Tamar Local Companion';
  public readonly mode = 'local-stub' as const;

  private listeners = new Set<(feedback: AgentFeedback) => void>();
  private connected = false;
  private speechStartedAtMs: number | null = null;
  private lastListeningNoteAtMs = 0;
  private listeningNoteIdx = 0;

  public async connect(): Promise<void> {
    if (this.connected) {
      return;
    }
    this.connected = true;
    this.emit({
      id: createFeedbackId(),
      timestamp: Date.now(),
      kind: 'greeting',
      message: 'מוכנה ללמוד איתך! בחר זמן לימוד ולחץ "התחל" — אעודד אותך בכל שעה עגולה.',
      source: this.mode,
    });
  }

  public onAudioLevel(_level: number, isSpeaking: boolean): void {
    if (!this.connected) {
      return;
    }

    const now = Date.now();

    if (isSpeaking) {
      if (this.speechStartedAtMs === null) {
        this.speechStartedAtMs = now;
      }

      // If the user speaks continuously for 4.5s+ (e.g., explaining a concept aloud),
      // log a gentle non-intrusive encouragement at most once every 45 seconds.
      const sustainedMs = now - this.speechStartedAtMs;
      const cooldownElapsed = now - this.lastListeningNoteAtMs > 45_000;

      if (sustainedMs >= 4_500 && cooldownElapsed) {
        this.lastListeningNoteAtMs = now;
        const message = LISTENING_NOTES[this.listeningNoteIdx % LISTENING_NOTES.length];
        this.listeningNoteIdx += 1;
        this.emit({
          id: createFeedbackId(),
          timestamp: now,
          kind: 'listening',
          message,
          source: this.mode,
        });
      }
    } else {
      this.speechStartedAtMs = null;
    }
  }

  public async onMilestone(event: MilestoneEvent): Promise<AgentFeedback | null> {
    const phrase = buildHourlyPhrase({
      kind: event.kind,
      hourNumber: event.hourNumber,
      isTest: event.isTest,
      isSessionComplete: event.isSessionComplete,
    });

    const suffix = event.isTest
      ? event.kind === 'half-hour'
        ? ' (בדיקת 30 דק׳)'
        : ' (בדיקת שעה)'
      : event.isDemo
        ? ' (מצב הדגמה)'
        : '';

    const feedback: AgentFeedback = {
      id: createFeedbackId(),
      timestamp: Date.now(),
      kind: event.kind === 'session-complete' ? 'session-complete' : 'milestone',
      message: `${phrase}${suffix}`,
      source: this.mode,
    };

    this.emit(feedback);
    return feedback;
  }

  public onFeedback(listener: (feedback: AgentFeedback) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public recordConversationTurn(
    role: 'user' | 'assistant',
    message: string,
    source: AgentSourceMode = 'local-llm',
  ): AgentFeedback {
    const feedback: AgentFeedback = {
      id: createFeedbackId(),
      timestamp: Date.now(),
      kind: role === 'user' ? 'user-speech' : 'ai-reply',
      message,
      source,
    };
    this.emit(feedback);
    return feedback;
  }

  public async disconnect(): Promise<void> {
    this.connected = false;
    this.speechStartedAtMs = null;
    this.listeners.clear();
  }

  private emit(feedback: AgentFeedback): void {
    for (const listener of this.listeners) {
      listener(feedback);
    }
  }
}
