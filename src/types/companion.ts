export type CompanionMood = 'idle' | 'studying' | 'listening' | 'celebrating';

export type TimerStatus = 'idle' | 'running' | 'paused' | 'completed';

export type WakeLockMode = 'off' | 'standby' | 'wake-lock' | 'ios-video' | 'hybrid';

export interface AvatarPreset {
  id: string;
  name: string;
  subtitle?: string;
  idle: string | null;
  listening: string | null;
  celebrating: string | null;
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
