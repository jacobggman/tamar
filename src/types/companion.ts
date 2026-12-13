export type CompanionMood = 'idle' | 'studying' | 'listening' | 'celebrating';

export type TimerStatus = 'idle' | 'running' | 'paused' | 'completed';

export type WakeLockMode = 'off' | 'standby' | 'wake-lock' | 'ios-video' | 'hybrid';

export type PipMode = 'closed' | 'document' | 'canvas-video' | 'native-video';

export type PipSupportLevel = 'document' | 'canvas-video' | 'native-video' | 'unsupported';

export interface AvatarPreset {
  id: string;
  type: 'photo' | 'video';
  name: string;
  subtitle?: string;
  idle: string | null;
  listening: string | null;
  celebrating: string | null;
  idleVideo?: string | null;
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
  avatars: AvatarPreset[];
}

export interface MilestoneEvent {
  hourNumber: number;
  elapsedMs: number;
  isDemo: boolean;
  isTest?: boolean;
  isSessionComplete?: boolean;
}

export interface AgentFeedback {
  id: string;
  timestamp: number;
  kind: 'greeting' | 'milestone' | 'listening' | 'session-complete' | 'system';
  message: string;
  source: 'local-stub' | 'realtime';
}
