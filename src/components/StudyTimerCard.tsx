import {
  Award,
  Clock3,
  EyeOff,
  Minus,
  Pause,
  Play,
  Plus,
  RotateCcw,
  SlidersHorizontal,
  Sparkles,
  Timer,
} from 'lucide-react';
import { useState } from 'react';
import type { TimerStatus } from '../types/companion';
import { formatClock, formatElapsedClock } from '../utils/formatTime';

export interface StudyTimerCardProps {
  status: TimerStatus;
  totalDurationMs: number;
  elapsedMs: number;
  remainingMs: number;
  progress: number;
  completedHours: number;
  nextMilestoneRemainingMs: number;
  nextMilestoneKind: 'half-hour' | 'hour';
  demoMode: boolean;
  onSelectDurationMinutes: (minutes: number) => void;
  onStart: () => void;
  onPause: () => void;
  onResume: () => void;
  onReset: () => void;
  onHideTimer: () => void;
  onTestHalfHourPraise: () => void;
  onTestHourlyPraise: () => void;
  onToggleDemoMode: () => void;
}

const PRESETS: Array<{ label: string; minutes: number }> = [
  { label: '30 דק׳', minutes: 30 },
  { label: 'שעה', minutes: 60 },
  { label: 'שעה וחצי', minutes: 90 },
  { label: 'שעתיים', minutes: 120 },
  { label: '3 שעות', minutes: 180 },
];

const RING_SIZE = 236;
const STROKE_WIDTH = 10;
const RADIUS = (RING_SIZE - STROKE_WIDTH) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function StudyTimerCard({
  status,
  totalDurationMs,
  elapsedMs,
  remainingMs,
  progress,
  completedHours,
  nextMilestoneRemainingMs,
  nextMilestoneKind,
  demoMode,
  onSelectDurationMinutes,
  onStart,
  onPause,
  onResume,
  onReset,
  onHideTimer,
  onTestHalfHourPraise,
  onTestHourlyPraise,
  onToggleDemoMode,
}: StudyTimerCardProps) {
  const [showCustomPicker, setShowCustomPicker] = useState(false);

  const selectedTotalMinutes = Math.max(1, Math.round(totalDurationMs / 60_000));
  const customHours = Math.floor(selectedTotalMinutes / 60);
  const customMinutes = selectedTotalMinutes % 60;

  const isRunning = status === 'running';
  const isPaused = status === 'paused';
  const isCompleted = status === 'completed';
  const canEditDuration = !isRunning;

  const dashOffset = CIRCUMFERENCE * (1 - progress);

  const updateCustomDuration = (nextHours: number, nextMinutes: number) => {
    const safeH = Math.max(0, Math.min(12, nextHours));
    const safeM = safeH === 12 ? 0 : Math.max(0, Math.min(59, nextMinutes));
    const combined = safeH * 60 + safeM;
    onSelectDurationMinutes(Math.max(1, combined));
  };

  const handlePrimaryClick = () => {
    if (isRunning) {
      onPause();
    } else if (isPaused) {
      onResume();
    } else {
      onStart();
    }
  };

  return (
    <section className="timer-card" aria-label="טיימר לימודים">
      {/* Top stats row + Hide Timer button */}
      <div className="timer-meta-row">
        <div className="completed-hours-badge" title="שעות למידה מלאות שהושלמו">
          <Award size={16} aria-hidden="true" />
          <span>שעות שהושלמו: {completedHours}</span>
        </div>

        <div className="timer-meta-end">
          <div className="elapsed-pill">
            <Timer size={15} aria-hidden="true" />
            <span>נלמדו</span>
            <strong dir="ltr" className="tabular-clock">
              {formatElapsedClock(elapsedMs)}
            </strong>
          </div>

          <button
            type="button"
            className="hide-timer-inline-btn"
            onClick={onHideTimer}
            aria-label="הסתר טיימר"
            title="הסתר את הטיימר ולמד בשקט מול מלוות הלמידה"
          >
            <EyeOff size={15} aria-hidden="true" />
            <span>הסתר טיימר</span>
          </button>
        </div>
      </div>

      {/* Circular progress ring & main countdown */}
      <div className={`timer-ring-wrap status-${status}`}>
        <svg
          className="timer-ring-svg"
          viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="tamarTimerGradient" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#fbbf24" />
              <stop offset="52%" stopColor="#f97316" />
              <stop offset="100%" stopColor="#fb7185" />
            </linearGradient>
          </defs>

          <circle
            className="timer-ring-track"
            cx={RING_SIZE / 2}
            cy={RING_SIZE / 2}
            r={RADIUS}
            strokeWidth={STROKE_WIDTH}
          />
          <circle
            className="timer-ring-progress"
            cx={RING_SIZE / 2}
            cy={RING_SIZE / 2}
            r={RADIUS}
            strokeWidth={STROKE_WIDTH}
            stroke="url(#tamarTimerGradient)"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={dashOffset}
          />
        </svg>

        <div className="timer-ring-center">
          <span className="timer-status-caption">
            {isCompleted
              ? 'הסשן הושלם!'
              : isRunning
                ? 'זמן שנותר'
                : isPaused
                  ? 'מושהה'
                  : 'מוכן להתחלה'}
          </span>

          <div
            className="timer-digits tabular-clock"
            dir="ltr"
            aria-label={`זמן נותר ${formatClock(remainingMs)}`}
          >
            {formatClock(remainingMs)}
          </div>

          <span className="next-milestone-caption">
            {isCompleted ? (
              'כל הכבוד על ההתמדה!'
            ) : (
              <>
                {nextMilestoneKind === 'half-hour' ? 'עידוד 30 דק׳ בעוד ' : 'עידוד שעה בעוד '}
                <strong dir="ltr" className="tabular-clock">
                  {formatClock(nextMilestoneRemainingMs)}
                </strong>
              </>
            )}
          </span>
        </div>
      </div>

      {/* Primary controls */}
      <div className="timer-actions-row">
        <button
          type="button"
          className={`btn-primary ${isRunning ? 'is-running' : ''}`}
          onClick={handlePrimaryClick}
        >
          {isRunning ? (
            <>
              <Pause size={20} aria-hidden="true" />
              <span>השהה</span>
            </>
          ) : isPaused ? (
            <>
              <Play size={20} aria-hidden="true" />
              <span>המשך</span>
            </>
          ) : (
            <>
              <Play size={20} aria-hidden="true" />
              <span>{isCompleted ? 'התחל שוב' : 'התחל'}</span>
            </>
          )}
        </button>

        <button
          type="button"
          className="btn-secondary"
          onClick={onReset}
          disabled={status === 'idle' && elapsedMs === 0}
          aria-label="איפוס הטיימר"
        >
          <RotateCcw size={18} aria-hidden="true" />
          <span>איפוס</span>
        </button>
      </div>

      {/* Quick duration presets */}
      <div className="presets-section">
        <div className="presets-header">
          <span className="presets-label">משך סשן הלמידה</span>
          <button
            type="button"
            className={`custom-toggle-btn ${showCustomPicker ? 'is-open' : ''}`}
            onClick={() => setShowCustomPicker((prev) => !prev)}
            disabled={!canEditDuration}
            aria-expanded={showCustomPicker}
          >
            <SlidersHorizontal size={14} aria-hidden="true" />
            <span>זמן מותאם</span>
          </button>
        </div>

        <div className="presets-grid" role="group" aria-label="זמני למידה מהירים">
          {PRESETS.map((preset) => {
            const isSelected = selectedTotalMinutes === preset.minutes;
            return (
              <button
                key={preset.minutes}
                type="button"
                className={`preset-chip ${isSelected ? 'is-selected' : ''}`}
                disabled={!canEditDuration}
                onClick={() => onSelectDurationMinutes(preset.minutes)}
                aria-pressed={isSelected}
              >
                {preset.label}
              </button>
            );
          })}
        </div>

        {/* Custom hours & minutes stepper */}
        {showCustomPicker && (
          <div className="custom-duration-box">
            <div className="stepper-field">
              <span className="stepper-label">שעות</span>
              <div className="stepper-controls">
                <button
                  type="button"
                  className="stepper-btn"
                  disabled={!canEditDuration || customHours <= 0}
                  onClick={() => updateCustomDuration(customHours - 1, customMinutes)}
                  aria-label="הפחת שעה"
                >
                  <Minus size={16} aria-hidden="true" />
                </button>
                <input
                  type="number"
                  min={0}
                  max={12}
                  inputMode="numeric"
                  className="stepper-input tabular-clock"
                  dir="ltr"
                  disabled={!canEditDuration}
                  value={customHours}
                  onChange={(e) => {
                    const parsed = Number.parseInt(e.target.value, 10);
                    updateCustomDuration(Number.isNaN(parsed) ? 0 : parsed, customMinutes);
                  }}
                  aria-label="מספר שעות"
                />
                <button
                  type="button"
                  className="stepper-btn"
                  disabled={!canEditDuration || customHours >= 12}
                  onClick={() => updateCustomDuration(customHours + 1, customMinutes)}
                  aria-label="הוסף שעה"
                >
                  <Plus size={16} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="stepper-field">
              <span className="stepper-label">דקות</span>
              <div className="stepper-controls">
                <button
                  type="button"
                  className="stepper-btn"
                  disabled={!canEditDuration || (customHours === 0 && customMinutes <= 1)}
                  onClick={() => {
                    const nextMin = customMinutes - 5;
                    if (nextMin < 0 && customHours > 0) {
                      updateCustomDuration(customHours - 1, 55);
                    } else {
                      updateCustomDuration(customHours, Math.max(customHours === 0 ? 1 : 0, nextMin));
                    }
                  }}
                  aria-label="הפחת 5 דקות"
                >
                  <Minus size={16} aria-hidden="true" />
                </button>
                <input
                  type="number"
                  min={0}
                  max={59}
                  inputMode="numeric"
                  className="stepper-input tabular-clock"
                  dir="ltr"
                  disabled={!canEditDuration || customHours >= 12}
                  value={customMinutes}
                  onChange={(e) => {
                    const parsed = Number.parseInt(e.target.value, 10);
                    updateCustomDuration(customHours, Number.isNaN(parsed) ? 0 : parsed);
                  }}
                  aria-label="מספר דקות"
                />
                <button
                  type="button"
                  className="stepper-btn"
                  disabled={!canEditDuration || customHours >= 12}
                  onClick={() => {
                    const nextMin = customMinutes + 5;
                    if (nextMin >= 60) {
                      updateCustomDuration(customHours + 1, nextMin - 60);
                    } else {
                      updateCustomDuration(customHours, nextMin);
                    }
                  }}
                  aria-label="הוסף 5 דקות"
                >
                  <Plus size={16} aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Test 30m & 60m praise + Demo mode controls */}
      <div className="demo-tools-row">
        <div className="test-praise-group">
          <button type="button" className="btn-test-praise" onClick={onTestHalfHourPraise}>
            <Clock3 size={15} aria-hidden="true" />
            <span>בדיקת 30 דק׳</span>
          </button>

          <button type="button" className="btn-test-praise" onClick={onTestHourlyPraise}>
            <Sparkles size={15} aria-hidden="true" />
            <span>בדיקת שעה</span>
          </button>
        </div>

        <label className="demo-toggle">
          <input type="checkbox" checked={demoMode} onChange={onToggleDemoMode} />
          <span className="demo-switch" aria-hidden="true" />
          <span className="demo-toggle-text">מצב הדגמה (20 שניות)</span>
        </label>
      </div>
    </section>
  );
}
