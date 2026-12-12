import { useCallback, useEffect, useRef, useState } from 'react';
import type { MilestoneEvent, TimerStatus } from '../types/companion';

const ONE_HOUR_MS = 60 * 60 * 1000;
const DEMO_INTERVAL_MS = 20 * 1000;
const STORAGE_KEY_COMPLETED_HOURS = 'tamar_completed_hours_v1';

export interface StudyTimerOptions {
  initialDurationMinutes?: number;
  demoMode: boolean;
  onMilestone: (event: MilestoneEvent) => void;
  onSessionComplete: (event: { elapsedMs: number; hitHourBoundary: boolean }) => void;
}

export interface StudyTimerState {
  status: TimerStatus;
  totalDurationMs: number;
  elapsedMs: number;
  remainingMs: number;
  progress: number;
  sessionCompletedHours: number;
  totalCompletedHours: number;
  nextMilestoneRemainingMs: number;
  setDurationMinutes: (minutes: number) => void;
  start: () => void;
  pause: () => void;
  resume: () => void;
  reset: () => void;
  incrementCompletedHours: () => void;
  resetCompletedHoursHistory: () => void;
}

function readStoredCompletedHours(): number {
  if (typeof window === 'undefined') {
    return 0;
  }
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY_COMPLETED_HOURS);
    const parsed = raw ? Number.parseInt(raw, 10) : 0;
    return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
  } catch {
    return 0;
  }
}

function saveStoredCompletedHours(hours: number): void {
  if (typeof window === 'undefined') {
    return;
  }
  try {
    window.localStorage.setItem(STORAGE_KEY_COMPLETED_HOURS, String(hours));
  } catch {
    // Ignore private-mode storage restrictions
  }
}

/**
 * Wall-clock (Date.now()) countdown study timer.
 * Immune to iOS Safari / background tab timer throttling drift.
 */
export function useStudyTimer(options: StudyTimerOptions): StudyTimerState {
  const { initialDurationMinutes = 60, demoMode, onMilestone, onSessionComplete } = options;

  const [status, setStatus] = useState<TimerStatus>('idle');
  const [totalDurationMs, setTotalDurationMs] = useState<number>(
    initialDurationMinutes * 60 * 1000,
  );
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [sessionCompletedHours, setSessionCompletedHours] = useState<number>(0);
  const [totalCompletedHours, setTotalCompletedHours] = useState<number>(() =>
    readStoredCompletedHours(),
  );

  // Wall-clock refs so calculations stay exact even if JS timers throttle
  const startedAtMsRef = useRef<number | null>(null);
  const accumulatedElapsedMsRef = useRef<number>(0);
  const totalDurationMsRef = useRef<number>(totalDurationMs);
  const lastTriggeredMilestoneRef = useRef<number>(0);
  const statusRef = useRef<TimerStatus>(status);
  const demoModeRef = useRef<boolean>(demoMode);
  const onMilestoneRef = useRef(onMilestone);
  const onSessionCompleteRef = useRef(onSessionComplete);

  useEffect(() => {
    totalDurationMsRef.current = totalDurationMs;
  }, [totalDurationMs]);

  useEffect(() => {
    statusRef.current = status;
  }, [status]);

  useEffect(() => {
    onMilestoneRef.current = onMilestone;
  }, [onMilestone]);

  useEffect(() => {
    onSessionCompleteRef.current = onSessionComplete;
  }, [onSessionComplete]);

  // Keep milestone tracking coherent if user toggles demo mode mid-session
  useEffect(() => {
    demoModeRef.current = demoMode;
    const currentElapsed =
      statusRef.current === 'running' && startedAtMsRef.current !== null
        ? accumulatedElapsedMsRef.current + (Date.now() - startedAtMsRef.current)
        : accumulatedElapsedMsRef.current;
    const intervalMs = demoMode ? DEMO_INTERVAL_MS : ONE_HOUR_MS;
    lastTriggeredMilestoneRef.current = Math.floor(currentElapsed / intervalMs);
  }, [demoMode]);

  const incrementCompletedHours = useCallback(() => {
    setSessionCompletedHours((prev) => prev + 1);
    setTotalCompletedHours((prev) => {
      const next = prev + 1;
      saveStoredCompletedHours(next);
      return next;
    });
  }, []);

  const syncClock = useCallback(() => {
    if (statusRef.current !== 'running' || startedAtMsRef.current === null) {
      return;
    }

    const now = Date.now();
    const rawElapsed = accumulatedElapsedMsRef.current + (now - startedAtMsRef.current);
    const targetDuration = totalDurationMsRef.current;
    const clampedElapsed = Math.min(rawElapsed, targetDuration);

    setElapsedMs(clampedElapsed);

    const intervalMs = demoModeRef.current ? DEMO_INTERVAL_MS : ONE_HOUR_MS;
    const reachedMilestoneCount = Math.floor(clampedElapsed / intervalMs);
    const isFinished = clampedElapsed >= targetDuration;

    let hitHourBoundary = false;

    if (reachedMilestoneCount > lastTriggeredMilestoneRef.current) {
      const newlyCompleted = reachedMilestoneCount - lastTriggeredMilestoneRef.current;
      lastTriggeredMilestoneRef.current = reachedMilestoneCount;
      hitHourBoundary = true;

      setSessionCompletedHours((prev) => prev + newlyCompleted);
      if (!demoModeRef.current) {
        setTotalCompletedHours((prev) => {
          const next = prev + newlyCompleted;
          saveStoredCompletedHours(next);
          return next;
        });
      }

      onMilestoneRef.current({
        hourNumber: reachedMilestoneCount,
        elapsedMs: clampedElapsed,
        isDemo: demoModeRef.current,
        isSessionComplete: isFinished,
      });
    }

    if (isFinished) {
      accumulatedElapsedMsRef.current = targetDuration;
      startedAtMsRef.current = null;
      statusRef.current = 'completed';
      setStatus('completed');
      onSessionCompleteRef.current({
        elapsedMs: targetDuration,
        hitHourBoundary,
      });
    }
  }, []);

  useEffect(() => {
    if (status !== 'running') {
      return;
    }

    syncClock();
    const timerId = window.setInterval(syncClock, 250);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncClock();
      }
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', syncClock);

    return () => {
      window.clearInterval(timerId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', syncClock);
    };
  }, [status, syncClock]);

  const setDurationMinutes = useCallback((minutes: number) => {
    const safeMinutes = Math.max(1, Math.min(12 * 60, Math.round(minutes)));
    const nextMs = safeMinutes * 60 * 1000;
    totalDurationMsRef.current = nextMs;
    setTotalDurationMs(nextMs);

    if (statusRef.current !== 'running') {
      accumulatedElapsedMsRef.current = 0;
      startedAtMsRef.current = null;
      lastTriggeredMilestoneRef.current = 0;
      statusRef.current = 'idle';
      setStatus('idle');
      setElapsedMs(0);
      setSessionCompletedHours(0);
    }
  }, []);

  const start = useCallback(() => {
    if (statusRef.current === 'completed') {
      accumulatedElapsedMsRef.current = 0;
      lastTriggeredMilestoneRef.current = 0;
      setElapsedMs(0);
      setSessionCompletedHours(0);
    }
    startedAtMsRef.current = Date.now();
    statusRef.current = 'running';
    setStatus('running');
  }, []);

  const pause = useCallback(() => {
    if (statusRef.current !== 'running') {
      return;
    }
    if (startedAtMsRef.current !== null) {
      const elapsed = accumulatedElapsedMsRef.current + (Date.now() - startedAtMsRef.current);
      accumulatedElapsedMsRef.current = Math.min(elapsed, totalDurationMsRef.current);
      setElapsedMs(accumulatedElapsedMsRef.current);
    }
    startedAtMsRef.current = null;
    statusRef.current = 'paused';
    setStatus('paused');
  }, []);

  const resume = useCallback(() => {
    if (statusRef.current !== 'paused') {
      return;
    }
    startedAtMsRef.current = Date.now();
    statusRef.current = 'running';
    setStatus('running');
  }, []);

  const reset = useCallback(() => {
    startedAtMsRef.current = null;
    accumulatedElapsedMsRef.current = 0;
    lastTriggeredMilestoneRef.current = 0;
    statusRef.current = 'idle';
    setStatus('idle');
    setElapsedMs(0);
    setSessionCompletedHours(0);
  }, []);

  const resetCompletedHoursHistory = useCallback(() => {
    setSessionCompletedHours(0);
    setTotalCompletedHours(0);
    saveStoredCompletedHours(0);
  }, []);

  const remainingMs = Math.max(0, totalDurationMs - elapsedMs);
  const progress = totalDurationMs > 0 ? Math.min(1, elapsedMs / totalDurationMs) : 0;
  const milestoneIntervalMs = demoMode ? DEMO_INTERVAL_MS : ONE_HOUR_MS;
  const elapsedIntoCurrentBlock = elapsedMs % milestoneIntervalMs;
  const nextMilestoneRemainingMs =
    status === 'completed'
      ? 0
      : Math.min(remainingMs, milestoneIntervalMs - elapsedIntoCurrentBlock);

  return {
    status,
    totalDurationMs,
    elapsedMs,
    remainingMs,
    progress,
    sessionCompletedHours,
    totalCompletedHours,
    nextMilestoneRemainingMs,
    setDurationMinutes,
    start,
    pause,
    resume,
    reset,
    incrementCompletedHours,
    resetCompletedHoursHistory,
  };
}
