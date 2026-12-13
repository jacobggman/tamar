export type CompanionMood = 'idle' | 'studying' | 'listening' | 'thinking' | 'celebrating';

export type TimerStatus = 'idle' | 'running' | 'paused' | 'completed';

export type WakeLockMode = 'off' | 'standby' | 'wake-lock' | 'ios-video' | 'hybrid';

export type PipMode = 'closed' | 'document' | 'canvas-video' | 'native-video';

export type PipSupportLevel = 'document' | 'canvas-video' | 'native-video' | 'unsupported';

export type MilestoneKind = 'half-hour' | 'hour' | 'session-complete';

export type AgentSourceMode = 'local-stub' | 'local-llm' | 'realtime';

export type AddressTriggerMode = 'smart' | 'always' | 'name-only';

export type SttEngineMode = 'browser-he' | 'local-whisper';

export type LocalLlmTier = 'compact' | 'standard';

export type LocalComputeDevice = 'webgpu' | 'wasm';

export type LocalModelStatus = 'idle' | 'loading' | 'ready' | 'generating' | 'error';

export interface ConversationTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: number;
  source?: 'local-llm' | 'local-fallback';
  latencyMs?: number;
}

export interface AvatarPreset {
  id: string;
  type: 'photo' | 'video';
  name: string;
  subtitle?: string;
  idle: string | null;
  listening: string | null;
  celebrating: string | null;
  idleVideo?: string | null;
  halfHourVideo?: string | null;
  celebratingVideo?: string | null;
  poster?: string | null;
  aspectRatio?: string;
  objectPosition?: string;
  hasBuiltInAudio?: boolean;
}

export interface AssetManifest {
  idle: string | null;
  listening: string | null;
  celebrating: string | null;
  hourCompleteAudio: string | null;
  halfHourCompleteAudio: string | null;
  avatars: AvatarPreset[];
}

export interface MilestoneEvent {
  kind: MilestoneKind;
  hourNumber: number;
  halfHourCount?: number;
  elapsedMs: number;
  isDemo: boolean;
  isTest?: boolean;
  isSessionComplete?: boolean;
}

export interface AgentFeedback {
  id: string;
  timestamp: number;
  kind:
    | 'greeting'
    | 'milestone'
    | 'listening'
    | 'session-complete'
    | 'system'
    | 'user-speech'
    | 'ai-reply';
  message: string;
  source: AgentSourceMode;
}
