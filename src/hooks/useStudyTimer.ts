import { useCallback, useEffect, useRef, useState } from 'react';
import type { MilestoneEvent, TimerStatus } from '../types/companion';

const HALF_HOUR_MS = 30 * 60 * 1000;
const DEMO_INTERVAL_MS = 20 * 1000;
const STORAGE_KEY_COMPLETED_HOURS = 'tamar_completed_hours_v1';

export interface StudyTimerOptions {
  initialDurationMinutes?: number;
  demoMode: boolean;
  onMilestone: (event: MilestoneEvent) => void;
  onSessionComplete: (event: { elapsedMs: number; hitMilestoneBoundary: boolean }) => void;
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
  nextMilestoneKind: 'half-hour' | 'hour';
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
 * Fires alternating 30-minute ('half-hour') and 60-minute ('hour') milestones
 * (or alternating every 20s in Demo Mode: 20s -> half-hour, 40s -> hour, 60s -> half-hour...).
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
  // Counts 30-min blocks (or 20s blocks in demo mode): odd = half-hour, even = full hour
  const lastTriggeredBlockRef = useRef<number>(0);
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
    const blockIntervalMs = demoMode ? DEMO_INTERVAL_MS : HALF_HOUR_MS;
    lastTriggeredBlockRef.current = Math.floor(currentElapsed / blockIntervalMs);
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

    const blockIntervalMs = demoModeRef.current ? DEMO_INTERVAL_MS : HALF_HOUR_MS;
    const reachedBlockCount = Math.floor(clampedElapsed / blockIntervalMs);
    const isFinished = clampedElapsed >= targetDuration;

    let hitMilestoneBoundary = false;

    if (reachedBlockCount > lastTriggeredBlockRef.current) {
      const prevBlockCount = lastTriggeredBlockRef.current;
      lastTriggeredBlockRef.current = reachedBlockCount;
      hitMilestoneBoundary = true;

      const prevFullHours = Math.floor(prevBlockCount / 2);
      const nextFullHours = Math.floor(reachedBlockCount / 2);
      const newlyCompletedHours = Math.max(0, nextFullHours - prevFullHours);

      if (newlyCompletedHours > 0) {
        setSessionCompletedHours((prev) => prev + newlyCompletedHours);
        if (!demoModeRef.current) {
          setTotalCompletedHours((prev) => {
            const next = prev + newlyCompletedHours;
            saveStoredCompletedHours(next);
            return next;
          });
        }
      }

      const isHourMilestone = reachedBlockCount % 2 === 0;
      const hourNumber = isHourMilestone ? reachedBlockCount / 2 : Math.floor(reachedBlockCount / 2);

      onMilestoneRef.current({
        kind: isHourMilestone ? 'hour' : 'half-hour',
        hourNumber,
        halfHourCount: reachedBlockCount,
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
        hitMilestoneBoundary,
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
      lastTriggeredBlockRef.current = 0;
      statusRef.current = 'idle';
      setStatus('idle');
      setElapsedMs(0);
      setSessionCompletedHours(0);
    }
  }, []);

  const start = useCallback(() => {
    if (statusRef.current === 'completed') {
      accumulatedElapsedMsRef.current = 0;
      lastTriggeredBlockRef.current = 0;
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
    lastTriggeredBlockRef.current = 0;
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
  const blockIntervalMs = demoMode ? DEMO_INTERVAL_MS : HALF_HOUR_MS;
  const completedBlocks = Math.floor(elapsedMs / blockIntervalMs);
  const elapsedIntoCurrentBlock = elapsedMs % blockIntervalMs;
  const nextMilestoneRemainingMs =
    status === 'completed'
      ? 0
      : Math.min(remainingMs, blockIntervalMs - elapsedIntoCurrentBlock);
  const nextMilestoneKind: 'half-hour' | 'hour' =
    (completedBlocks + 1) % 2 === 0 ? 'hour' : 'half-hour';

  return {
    status,
    totalDurationMs,
    elapsedMs,
    remainingMs,
    progress,
    sessionCompletedHours,
    totalCompletedHours,
    nextMilestoneRemainingMs,
    nextMilestoneKind,
    setDurationMinutes,
    start,
    pause,
    resume,
    reset,
    incrementCompletedHours,
    resetCompletedHoursHistory,
  };
}
