/**
 * @file features/dashboard/schedule-generator/uiParts.js
 * @module dashboard/schedule-generator/uiParts
 * @description Schedule Generator modals, generation summary overlay, drawer panel, and restriction editors.
 */

import { Fragment, memo, useEffect, useMemo, useRef, useState } from "react";
import TimeTables from "../timetables/TimeTables";
import SubjectDistributionChecklist from "../SubjectDistributionChecklist";
import {
  DRAFTS_STORAGE_KEY,
  DAYS,
  DAY_SHORT_LABELS,
  EMPTY_TEACHER_RESTRICTION_FORM,
  EMPTY_SUBJECT_RESTRICTION_FORM
} from "./constants";
import {
  getEnabledBreaks,
  matchesUnavailablePeriod,
  getSubjectBreakoutStreams,
  doesTeacherMatchSubject,
  isChecklistTeacherEligible,
  parseBoundedNumber,
  normalizeStringArray,
  sanitizeText,
  loadJson,
  saveJson,
  parseTimeToMinutes,
  minutesToTime,
  formatDateTime
} from "./scheduleHelpers";
import {
  evaluateSchedule
} from "./solverEngine";
import { getConflictResolutions } from "./autoFixEngine";

export function ConfirmationModal({ open, message, onConfirm, onCancel, title = "Confirmation", confirmLabel = "Confirm", confirmColor = "#2563eb" }) {
  if (!open) return null;
  return (
    <div style={{
      position: 'fixed',
      top: 0,
      left: 0,
      width: '100vw',
      height: '100vh',
      background: 'rgba(15, 23, 42, 0.45)',
      backdropFilter: 'blur(4px)',
      WebkitBackdropFilter: 'blur(4px)',
      zIndex: 10050,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
    }}>
      <div style={{
        background: '#fff',
        borderRadius: 14,
        boxShadow: '0 20px 40px rgba(15,23,42,0.2), 0 0 0 1px rgba(226,232,240,0.8)',
        padding: '28px 28px',
        minWidth: 400,
        maxWidth: 490,
        width: '100%',
        textAlign: 'center',
      }}>
        <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 14, color: '#1f2c6f', letterSpacing: '-0.01em' }}>{title}</div>
        <div style={{ fontSize: 14.5, lineHeight: 1.55, marginBottom: 24, color: '#334155' }}>{message}</div>
        <div style={{ display: 'flex', gap: 12, justifyContent: 'center' }}>
          <button
            type="button"
            onClick={onCancel}
            style={{
              padding: '10px 22px',
              borderRadius: 8,
              background: '#f1f5f9',
              color: '#334155',
              fontWeight: 700,
              border: '1px solid #cbd5e1',
              fontSize: 14,
              cursor: 'pointer',
              transition: 'background 0.15s ease',
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onConfirm}
            style={{
              padding: '10px 24px',
              borderRadius: 8,
              background: confirmColor,
              color: '#fff',
              fontWeight: 700,
              border: 'none',
              fontSize: 14,
              cursor: 'pointer',
              boxShadow: '0 4px 12px rgba(37,99,235,0.25)',
              transition: 'opacity 0.15s ease',
            }}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

export function GenerationSummaryOverlay({ summary, onClose, onPublish, canPublish }) {
  const [timeLeft, setTimeLeft] = useState(6);
  const [isPaused, setIsPaused] = useState(false);
  const totalDuration = 6;

  useEffect(() => {
    if (!summary) return;
    setTimeLeft(totalDuration);
    setIsPaused(false);
  }, [summary]);

  useEffect(() => {
    if (!summary || isPaused) return;

    const timer = setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          onClose();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [summary, isPaused, onClose]);

  if (!summary) return null;

  const progressPercent = Math.max(0, Math.min(100, (timeLeft / totalDuration) * 100));
  const hasConflicts = summary.conflictsCount > 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Schedule Generation Summary"
      style={{
        position: 'fixed',
        top: 0,
        left: 0,
        width: '100vw',
        height: '100vh',
        background: 'rgba(15, 23, 42, 0.45)',
        backdropFilter: 'blur(6px)',
        WebkitBackdropFilter: 'blur(6px)',
        zIndex: 100001,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        onMouseEnter={() => setIsPaused(true)}
        onMouseLeave={() => setIsPaused(false)}
        style={{
          background: '#ffffff',
          borderRadius: 18,
          boxShadow: '0 25px 60px -15px rgba(15, 23, 42, 0.35), 0 0 0 1px rgba(226, 232, 240, 0.8)',
          width: '100%',
          maxWidth: 540,
          overflow: 'hidden',
          position: 'relative',
        }}
      >
        {/* Top Accent Gradient Bar */}
        <div
          style={{
            height: 5,
            background: hasConflicts
              ? 'linear-gradient(90deg, #ea580c 0%, #3B4197 100%)'
              : 'linear-gradient(90deg, #1e247a 0%, #3B4197 50%, #2563eb 100%)',
            width: '100%',
          }}
        />

        <div style={{ padding: '22px 26px 18px' }}>
          {/* Header Row */}
          <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <div
                style={{
                  width: 44,
                  height: 44,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  background: 'transparent',
                }}
              >
                <img
                  src="/turotugma-logo.png"
                  alt="TuroTugma"
                  style={{ width: 44, height: 44, objectFit: 'contain', display: 'block' }}
                />
              </div>
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#1f2c6f', letterSpacing: '-0.01em' }}>
                    Schedule Generation Complete
                  </h3>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      fontSize: 10.5,
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: 99,
                      background: hasConflicts ? '#fef3c7' : '#e0e7ff',
                      color: hasConflicts ? '#b45309' : '#1e3a8a',
                      border: hasConflicts ? '1px solid #fde68a' : '1px solid #c7d2fe',
                    }}
                  >
                    <span
                      style={{
                        width: 6,
                        height: 6,
                        borderRadius: '50%',
                        background: hasConflicts ? '#f59e0b' : '#3B4197',
                      }}
                    />
                    {hasConflicts ? 'Review Conflicts' : 'Ready to Publish'}
                  </span>
                </div>
                <p style={{ margin: '3px 0 0', fontSize: 12, color: '#64748b' }}>
                  {summary.scheduleTypeLabel} • {summary.sectionsCount} Sections • Solved in <strong>{summary.elapsedMs ?? '—'} ms</strong> ({summary.elapsedSeconds ?? '—'}s)
                </p>
              </div>
            </div>

            {/* Close Button */}
            <button
              type="button"
              onClick={onClose}
              title="Close summary"
              style={{
                background: '#f1f5f9',
                border: 'none',
                borderRadius: 8,
                width: 28,
                height: 28,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                cursor: 'pointer',
                color: '#64748b',
                fontSize: 14,
                fontWeight: 700,
                transition: 'all 0.15s ease',
              }}
              onMouseEnter={(e) => { e.currentTarget.style.background = '#e2e8f0'; e.currentTarget.style.color = '#1f2c6f'; }}
              onMouseLeave={(e) => { e.currentTarget.style.background = '#f1f5f9'; e.currentTarget.style.color = '#64748b'; }}
            >
              ✕
            </button>
          </div>

          {/* Quick Metrics 4-Box Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: '1fr 1fr',
              gap: 12,
              marginTop: 18,
              marginBottom: 16,
            }}
          >
            {/* Box 1: Classroom Periods */}
            <div
              style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: 12,
                padding: '12px 14px',
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                Periods Scheduled
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 4 }}>
                <span style={{ fontSize: 24, fontWeight: 800, color: '#1f2c6f', lineHeight: 1 }}>
                  {summary.totalPeriodsAssigned}
                </span>
                <span style={{ fontSize: 11, fontWeight: 700, color: '#1d4ed8', background: '#eff6ff', border: '1px solid #bfdbfe', padding: '1px 6px', borderRadius: 6 }}>
                  100% placed
                </span>
              </div>
              <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
                Across {summary.sectionsCount} section templates
              </div>
            </div>

            {/* Box 2: Workload Balancing */}
            <div
              style={{
                background: '#f0f4ff',
                border: '1px solid #c7d2fe',
                borderRadius: 12,
                padding: '12px 14px',
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 700, color: '#3B4197', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                Balanced Load (DO 005)
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 4 }}>
                <span style={{ fontSize: 24, fontWeight: 800, color: '#1f2c6f', lineHeight: 1 }}>
                  {summary.balancedTeachers}
                </span>
                <span style={{ fontSize: 12, color: '#3B4197', fontWeight: 600 }}>
                  teachers
                </span>
              </div>
              <div style={{ fontSize: 11, color: '#3B4197', marginTop: 4, display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
                <span style={{ color: (summary.underloadTeachers || 0) === 0 ? '#3B4197' : '#b45309', fontWeight: (summary.underloadTeachers || 0) === 0 ? 500 : 700 }}>
                  {summary.underloadTeachers ?? 0} Underload
                </span>
                <span>•</span>
                <span style={{ color: (summary.overloadTeachers || 0) === 0 ? '#3B4197' : '#dc2626', fontWeight: (summary.overloadTeachers || 0) === 0 ? 500 : 700 }}>
                  {summary.overloadTeachers ?? 0} Overload
                </span>
              </div>
            </div>

            {/* Box 3: Anti-Conflict Check */}
            <div
              style={{
                background: hasConflicts ? '#fff7ed' : '#f8fafc',
                border: hasConflicts ? '1px solid #fed7aa' : '1px solid #e2e8f0',
                borderRadius: 12,
                padding: '12px 14px',
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 700, color: hasConflicts ? '#c2410c' : '#64748b', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                Conflict Engine
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 4 }}>
                <span
                  style={{
                    fontSize: 24,
                    fontWeight: 800,
                    color: hasConflicts ? '#ea580c' : '#1f2c6f',
                    lineHeight: 1,
                  }}
                >
                  {summary.conflictsCount}
                </span>
                <span style={{ fontSize: 12, color: hasConflicts ? '#c2410c' : '#2563eb', fontWeight: 600 }}>
                  {hasConflicts ? 'Unresolved' : 'Conflicts'}
                </span>
              </div>
              <div style={{ fontSize: 11, color: hasConflicts ? '#c2410c' : '#2563eb', marginTop: 4, fontWeight: 500 }}>
                {hasConflicts ? 'Review conflict drawer' : '✓ Zero double-bookings'}
              </div>
            </div>

            {/* Box 4: Faculty Deployment */}
            <div
              style={{
                background: '#f8fafc',
                border: '1px solid #e2e8f0',
                borderRadius: 12,
                padding: '12px 14px',
              }}
            >
              <div style={{ fontSize: 11, fontWeight: 700, color: '#64748b', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                Faculty Deployed
              </div>
              <div style={{ display: 'flex', alignItems: 'baseline', gap: 6, marginTop: 4 }}>
                <span style={{ fontSize: 24, fontWeight: 800, color: '#1f2c6f', lineHeight: 1 }}>
                  {summary.activeTeachersCount}
                </span>
                <span style={{ fontSize: 12, color: '#64748b' }}>
                  of {summary.totalTeachers} active
                </span>
              </div>
              <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
                {summary.unassignedTeachers} reserved for ancillary/admin
              </div>
            </div>
          </div>

          {/* Solver Telemetry & Usability Safeguards Strip */}
          <div
            style={{
              background: '#f8faff',
              border: '1px solid #dbe4ff',
              borderRadius: 10,
              padding: '10px 14px',
              marginBottom: 14,
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              gap: 10,
            }}
          >
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                Execution Speed
              </div>
              <div style={{ fontSize: 13, fontWeight: 800, color: '#1f2c6f', marginTop: 2 }}>
                {summary.elapsedMs ?? '—'} ms <span style={{ fontSize: 11, fontWeight: 600, color: '#64748b' }}>({summary.elapsedSeconds ?? '—'}s)</span>
              </div>
            </div>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                Same-Period Continuity
              </div>
              <div style={{ fontSize: 13, fontWeight: 800, color: '#3B4197', marginTop: 2 }}>
                {summary.horizontalContinuityPercent ?? 100}% <span style={{ fontSize: 11, fontWeight: 600, color: '#64748b' }}>row-aligned</span>
              </div>
            </div>
            <div>
              <div style={{ fontSize: 10, fontWeight: 700, color: '#475569', textTransform: 'uppercase' }}>
                Teacher Break Guard
              </div>
              <div style={{ fontSize: 12.5, fontWeight: 800, color: '#166534', marginTop: 2 }}>
                Max 3 Continuous
              </div>
            </div>
          </div>

          {/* Bottom Actions Row */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginTop: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#94a3b8' }}>
              <span>Auto-dismissing in {timeLeft}s</span>
              {isPaused && <span style={{ color: '#3B4197', fontWeight: 600 }}>(paused)</span>}
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <button
                type="button"
                onClick={onClose}
                style={{
                  background: '#f8fafc',
                  color: '#1f2c6f',
                  border: '1px solid #cbd5e1',
                  borderRadius: 8,
                  padding: '7px 14px',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                }}
                onMouseEnter={(e) => { e.currentTarget.style.background = '#f1f5f9'; }}
                onMouseLeave={(e) => { e.currentTarget.style.background = '#f8fafc'; }}
              >
                View Schedule Grid
              </button>

              {onPublish && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onPublish();
                  }}
                  disabled={!canPublish}
                  style={{
                    background: 'linear-gradient(135deg, #3B4197 0%, #1e247a 100%)',
                    color: '#ffffff',
                    border: 'none',
                    borderRadius: 8,
                    padding: '7px 16px',
                    fontSize: 12,
                    fontWeight: 700,
                    cursor: canPublish ? 'pointer' : 'not-allowed',
                    boxShadow: '0 3px 10px rgba(59, 65, 151, 0.35)',
                    opacity: canPublish ? 1 : 0.6,
                    transition: 'all 0.15s ease',
                  }}
                  onMouseEnter={(e) => { if (canPublish) e.currentTarget.style.boxShadow = '0 5px 14px rgba(59, 65, 151, 0.45)'; }}
                  onMouseLeave={(e) => { if (canPublish) e.currentTarget.style.boxShadow = '0 3px 10px rgba(59, 65, 151, 0.35)'; }}
                >
                  Publish Schedule
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Animated Countdown Progress Bar at Bottom */}
        <div style={{ height: 4, background: '#f1f5f9', width: '100%', overflow: 'hidden' }}>
          <div
            style={{
              height: '100%',
              width: `${progressPercent}%`,
              background: isPaused ? '#94a3b8' : 'linear-gradient(90deg, #1e247a 0%, #3B4197 50%, #2563eb 100%)',
              transition: isPaused ? 'none' : 'width 1s linear',
            }}
          />
        </div>
      </div>
    </div>
  );
}

export function DayCheckboxRow({ selectedDays, secondaryDays = [], onToggle }) {
  const activeLookup = new Set(selectedDays);
  const secondaryLookup = new Set(secondaryDays);

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 6 }}>
        {DAYS.map((day) => {
          const active = activeLookup.has(day);
          const secondary = !active && secondaryLookup.has(day);

          return (
            <button
              key={day}
              type="button"
              onClick={() => onToggle(day)}
              style={{
                border: active ? "1px solid #8da0ff" : secondary ? "1px solid #c2d2ff" : "1px solid #d8dfef",
                borderRadius: 999,
                background: active ? "#3B4197" : secondary ? "#dfe7ff" : "#ffffff",
                color: active ? "#ffffff" : secondary ? "#3f57a0" : "#4a5880",
                padding: "5px 8px",
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer",
                whiteSpace: "nowrap",
                width: "100%",
                textAlign: "center",
              }}
            >
              {DAY_SHORT_LABELS[day] || day}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function PeriodStructurePreview({ title, periodMinutes, totalPeriods, breaks, metaLabel }) {
  const timeline = buildPeriodStructureTimeline({ periodMinutes, totalPeriods, breaks });

  return (
    <div style={{ border: "1px solid #e3e7ef", borderRadius: 10, background: "#f8faff", padding: 10, display: "grid", gap: 8 }}>
      <div style={{ display: "grid", gap: 6 }}>
        {timeline.map((item) => {
          if (item.type === "break") {
            return (
              <div key={item.id} style={periodBreakRowStyle(item.key)}>
                <span style={{ fontWeight: 700 }}>{item.label}</span>
                <span>{`${item.duration} min`}</span>
              </div>
            );
          }

          return (
            <div key={item.id} style={periodCardStyle(item.tone)}>
              <span style={{ fontWeight: 800 }}>{`P${item.period}`}</span>
              <span>{`${item.start} - ${item.end}`}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function BreakRow({ label, value, onChange }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1.2fr 100px 1fr 1fr", gap: 8, alignItems: "center" }}>
      <span style={{ color: "#4f5d86", fontSize: 12, fontWeight: 600 }}>{label}</span>

      <label style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "#4f5d86", fontSize: 12 }}>
        <input
          type="checkbox"
          checked={value.enabled}
          onChange={(event) => onChange({ ...value, enabled: event.target.checked })}
        />
        Enabled
      </label>

      <label>
        <input
          type="number"
          min={5}
          max={90}
          value={value.duration}
          onChange={(event) => onChange({ ...value, duration: parseBoundedNumber(event.target.value, 5, 90, 20) })}
          aria-label={`${label} duration in minutes`}
          style={{ ...inputStyle(false), height: 32 }}
        />
      </label>

      <label>
        <input
          type="number"
          min={1}
          max={12}
          value={value.afterPeriod}
          onChange={(event) => onChange({ ...value, afterPeriod: parseBoundedNumber(event.target.value, 1, 12, 4) })}
          aria-label={`${label} after period`}
          style={{ ...inputStyle(false), height: 32 }}
        />
      </label>
    </div>
  );
}

export function BreakRowHeader() {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "1.2fr 100px 1fr 1fr", gap: 8, alignItems: "center" }}>
      <span aria-hidden="true" />
      <span aria-hidden="true" />
      <span style={{ color: "#5f6b90", fontSize: 11, fontWeight: 700 }}>Duration (min)</span>
      <span style={{ color: "#5f6b90", fontSize: 11, fontWeight: 700 }}>After Period</span>
    </div>
  );
}

export function buildPeriodStructureTimeline({ periodMinutes, totalPeriods, breaks }) {
  const safeMinutes = parseBoundedNumber(periodMinutes, 30, 90, 50);
  const safeTotal = parseBoundedNumber(totalPeriods, 4, 12, 8);
  const enabledBreaks = getEnabledBreaks(breaks).sort((left, right) => left.afterPeriod - right.afterPeriod);
  const breakLookup = new Map(enabledBreaks.map((entry) => [entry.afterPeriod, entry]));

  const timeline = [];
  let cursor = parseTimeToMinutes("07:30");

  for (let period = 1; period <= safeTotal; period += 1) {
    const start = minutesToTime(cursor);
    const endMinutes = cursor + safeMinutes;
    const end = minutesToTime(endMinutes);

    timeline.push({
      id: `period-${period}`,
      type: "period",
      period,
      start,
      end,
      tone: getPeriodTone(period, safeTotal, breaks),
    });

    cursor = endMinutes;

    const breakEntry = breakLookup.get(period);
    if (breakEntry) {
      timeline.push({
        id: `break-${breakEntry.key}-${period}`,
        type: "break",
        key: breakEntry.key,
        label: breakEntry.label,
        duration: breakEntry.duration,
      });

      cursor += breakEntry.duration;
    }
  }

  return timeline;
}

export function getPeriodTone(period, totalPeriods, breaks) {
  const morningAfter = breaks?.morning?.enabled ? parseBoundedNumber(breaks.morning.afterPeriod, 1, 12, 2) : null;
  const lunchAfter = breaks?.lunch?.enabled ? parseBoundedNumber(breaks.lunch.afterPeriod, 1, 12, 4) : null;

  if (morningAfter && period <= morningAfter) {
    return "morning";
  }

  if (lunchAfter && period <= lunchAfter) {
    return "midday";
  }

  if (!morningAfter && lunchAfter && period <= lunchAfter) {
    return "morning";
  }

  if (!morningAfter && !lunchAfter && period <= Math.ceil(totalPeriods / 2)) {
    return "morning";
  }

  return "afternoon";
}

export function periodCardStyle(tone) {
  const palette = {
    morning: {
      border: "#8cb7ff",
      background: "#eaf2ff",
      color: "#1f4a8f",
    },
    midday: {
      border: "#7ecdbf",
      background: "#e5f7f3",
      color: "#1f6b5f",
    },
    afternoon: {
      border: "#f2b2bd",
      background: "#fff0f3",
      color: "#8b3d4a",
    },
  };

  const toneStyle = palette[tone] || palette.morning;

  return {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 8,
    border: `1px solid ${toneStyle.border}`,
    background: toneStyle.background,
    color: toneStyle.color,
    fontSize: 11,
    padding: "7px 10px",
    fontWeight: 700,
  };
}

export function periodBreakRowStyle(key) {
  if (key === "morning") {
    return {
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      borderRadius: 8,
      border: "1px dashed #f2b63f",
      background: "#fff7df",
      color: "#8a6a21",
      fontSize: 11,
      padding: "6px 10px",
    };
  }

  if (key === "lunch") {
    return {
      display: "flex",
      alignItems: "center",
      justifyContent: "space-between",
      borderRadius: 8,
      border: "1px dashed #f1a24c",
      background: "#fff1e2",
      color: "#8f5a1d",
      fontSize: 11,
      padding: "6px 10px",
    };
  }

  return {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    borderRadius: 8,
    border: "1px dashed #c8cedd",
    background: "#f3f5fa",
    color: "#576387",
    fontSize: 11,
    padding: "6px 10px",
  };
}

export function ToggleField({ label, checked, onChange }) {
  return (
    <label style={{ display: "flex", alignItems: "center", gap: 8, color: "#50608a", fontSize: 12, fontWeight: 600 }}>
      <input type="checkbox" checked={checked} onChange={(event) => onChange(event.target.checked)} />
      {label}
    </label>
  );
}

export function Field({ label, children }) {
  return (
    <label style={{ display: "grid", gap: 6 }}>
      <span style={{ margin: 0, color: "#5f6b90", fontSize: 12, fontWeight: 700 }}>{label}</span>
      {children}
    </label>
  );
}

export function getBreakConfig(scheduleType, config, breakKey) {
  if (scheduleType === "jhs") {
    return config.jhs.breaks[breakKey];
  }

  return config.shs.breaks[breakKey];
}

export function setBreakConfig(scheduleType, setConfig, breakKey, nextBreak) {
  setConfig((prev) => {
    if (scheduleType === "jhs") {
      return {
        ...prev,
        jhs: {
          ...prev.jhs,
          breaks: {
            ...prev.jhs.breaks,
            [breakKey]: {
              ...nextBreak,
            },
          },
        },
      };
    }

    return {
      ...prev,
      shs: {
        ...prev.shs,
        breaks: {
          ...prev.shs.breaks,
          [breakKey]: {
            ...nextBreak,
          },
        },
      },
    };
  });
}

export function stickyHeaderCellStyle() {
  return {
    position: "sticky",
    left: 0,
    zIndex: 3,
    minWidth: 190,
    background: "#eff3ff",
    borderBottom: "1px solid #d9e0f0",
    borderRight: "1px solid #d9e0f0",
    padding: "8px 10px",
    textAlign: "left",
    color: "#2c3a74",
    fontSize: 12,
    fontWeight: 800,
  };
}

export function headerCellStyle() {
  return {
    minWidth: 160,
    borderBottom: "1px solid #d9e0f0",
    borderRight: "1px solid #e4e9f5",
    background: "#f7f9ff",
    color: "#2c3a74",
    fontSize: 12,
    fontWeight: 700,
    padding: 8,
    textAlign: "center",
    verticalAlign: "top",
  };
}

export function stickyRowHeaderCellStyle() {
  return {
    position: "sticky",
    left: 0,
    zIndex: 2,
    minWidth: 190,
    borderBottom: "1px solid #e7ecf6",
    borderRight: "1px solid #d9e0f0",
    background: "#ffffff",
    padding: "8px 10px",
    textAlign: "left",
    verticalAlign: "top",
  };
}

export function gridCellStyle(allowed, hasAssignment, hasConflict = false, hasValidAssignment = false) {
  return {
    borderBottom: "1px solid #e7ecf6",
    borderRight: hasConflict ? "1px solid #f0c9cf" : hasValidAssignment ? "1px solid #cde8d4" : "1px solid #edf1f9",
    background: !allowed ? "#f7f8fc" : hasConflict ? "#fff1f3" : hasValidAssignment ? "#edf8f0" : hasAssignment ? "#eef2ff" : "#ffffff",
    textAlign: "center",
    verticalAlign: "middle",
    padding: 6,
    minHeight: 56,
    boxShadow: hasConflict
      ? "inset 0 0 0 2px #e7a7b0"
      : hasValidAssignment
        ? "inset 0 0 0 1px #cde8d4"
        : "none",
  };
}

export function inputStyle(hasError = false) {
  return {
    width: "100%",
    height: 36,
    border: hasError ? "1px solid #b53f4e" : "1px solid #cfd7ef",
    borderRadius: 9,
    padding: "0 10px",
    fontSize: 13,
    color: "#1f2c6f",
    boxSizing: "border-box",
    background: "#ffffff",
  };
}

export function selectStyle(hasError = false) {
  return {
    ...inputStyle(hasError),
    appearance: "none",
  };
}

export function chipStyle() {
  return {
    display: "inline-flex",
    alignItems: "center",
    border: "1px solid #cdd5ff",
    background: "#e9edff",
    color: "#3B4197",
    borderRadius: 999,
    padding: "4px 8px",
    fontSize: 11,
    fontWeight: 700,
    whiteSpace: "nowrap",
  };
}

export function sessionToggleButtonStyle(active = false) {
  return {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    color: active ? "#2f3a73" : "#4f5d86",
    fontSize: 13,
    fontWeight: 700,
    border: active ? "1px solid #cdd5ff" : "1px solid #d8dfef",
    background: active ? "#eef2ff" : "#ffffff",
    borderRadius: 999,
    padding: "7px 14px",
    cursor: "pointer",
    userSelect: "none",
    whiteSpace: "nowrap",
  };
}

export function restrictionRowStyle() {
  return {
    border: "1px solid #e4e9f5",
    borderRadius: 10,
    padding: "8px 10px",
    background: "#ffffff",
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  };
}

export function configPanelButtonStyle(active) {
  return {
    border: active ? "1px solid #cdd5ff" : "1px solid #d8dfef",
    background: active ? "#e9edff" : "#ffffff",
    color: active ? "#3B4197" : "#4a5880",
    borderRadius: 9,
    padding: "8px 8px",
    fontSize: 12,
    fontWeight: 700,
    cursor: "pointer",
    whiteSpace: "nowrap",
    lineHeight: 1,
    textAlign: "center",
    minHeight: 40,
  };
}

export function saveStatusPillStyle(status) {
  const isSaving = status === "saving";

  return {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 999,
    border: isSaving ? "1px solid #d8dfef" : "1px solid #cde8d4",
    background: isSaving ? "#f4f6fb" : "#edf8f0",
    color: isSaving ? "#4f5d86" : "#2f5f3a",
    padding: "3px 9px",
    fontSize: 11,
    fontWeight: 700,
    whiteSpace: "nowrap",
  };
}

export function ActionButtonLabel({ icon, children }) {
  return (
    <span style={actionButtonLabelStyle()}>
      {icon}
      <span>{children}</span>
    </span>
  );
}

export function ActionIcon({ children }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      {children}
    </svg>
  );
}

export function GenerateIcon() {
  return (
    <ActionIcon>
      <path d="M12 4l1.75 4.25L18 10l-4.25 1.75L12 16l-1.75-4.25L6 10l4.25-1.75L12 4z" />
      <path d="M18.5 4.5l.85 1.95 1.95.85-1.95.85-.85 1.95-.85-1.95-1.95-.85 1.95-.85.85-1.95z" />
      <path d="M6 15.25l.7 1.6 1.6.7-1.6.7-.7 1.6-.7-1.6-1.6-.7 1.6-.7.7-1.6z" />
    </ActionIcon>
  );
}

export function SaveIcon() {
  return (
    <ActionIcon>
      <path d="M5 3h12l4 4v14H3V3h2z" />
      <path d="M7 3v6h10V3" />
      <path d="M7 21v-7h10v7" />
    </ActionIcon>
  );
}

export function DraftsIcon() {
  return (
    <ActionIcon>
      <path d="M7 3h10l4 4v14H7z" />
      <path d="M17 3v4h4" />
      <path d="M3 7h4" />
      <path d="M3 12h4" />
      <path d="M3 17h4" />
    </ActionIcon>
  );
}

export function WarningIcon() {
  return (
    <ActionIcon>
      <path d="M12 9v4" />
      <path d="M12 17h.01" />
      <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" />
    </ActionIcon>
  );
}

export function PublishIcon() {
  return (
    <ActionIcon>
      <path d="M12 15V3" />
      <path d="M8 7l4-4 4 4" />
      <path d="M4 14v5h16v-5" />
    </ActionIcon>
  );
}

export function ExportPdfIcon() {
  return (
    <ActionIcon>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <polyline points="14 2 14 8 20 8" />
      <line x1="12" y1="18" x2="12" y2="12" />
      <line x1="9" y1="15" x2="12" y2="18" />
      <line x1="15" y1="15" x2="12" y2="18" />
    </ActionIcon>
  );
}

export function RefreshIcon() {
  return (
    <ActionIcon>
      <path d="M19 7v4h-4" />
      <path d="M19 11a7 7 0 1 0 2.05 4.95" />
    </ActionIcon>
  );
}

export function HideConfigIcon() {
  return (
    <ActionIcon>
      <path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z" />
      <path d="M9 9l6 6" />
      <path d="M15 9l-6 6" />
    </ActionIcon>
  );
}

export function ShowConfigIcon() {
  return (
    <ActionIcon>
      <path d="M3 12s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z" />
      <circle cx="12" cy="12" r="2.5" />
    </ActionIcon>
  );
}

export function RestrictionIcon() {
  return (
    <ActionIcon>
      <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
      <path d="M7 11V7a5 5 0 0 1 10 0v4" />
    </ActionIcon>
  );
}

export function CheckCircleIcon() {
  return (
    <ActionIcon>
      <path d="M22 11.08V12a10 10 0 1 1-5.93-9.14" />
      <polyline points="22 4 12 14.01 9 11.01" />
    </ActionIcon>
  );
}

export function TeachersCardIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </svg>
  );
}

export function SectionsCardIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="3" width="7" height="7" rx="1" />
      <rect x="14" y="14" width="7" height="7" rx="1" />
      <rect x="3" y="14" width="7" height="7" rx="1" />
    </svg>
  );
}

export function ShieldCheckCardIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <polyline points="9 12 11 14 15 10" />
    </svg>
  );
}

export function ShieldAlertCardIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
      <line x1="12" y1="8" x2="12" y2="12" />
      <line x1="12" y1="16" x2="12.01" y2="16" />
    </svg>
  );
}

export function StatusCardIcon() {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
      <line x1="16" y1="2" x2="16" y2="6" />
      <line x1="8" y1="2" x2="8" y2="6" />
      <line x1="3" y1="10" x2="21" y2="10" />
      <path d="M9 16l2 2 4-4" />
    </svg>
  );
}

export function actionButtonLabelStyle() {
  return {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    width: "100%",
    lineHeight: 1,
  };
}

export function primaryActionStyle() {
  return {
    border: "none",
    background: "#3B4197",
    color: "#ffffff",
    borderRadius: 10,
    padding: "10px 14px",
    fontSize: 13,
    fontWeight: 700,
    cursor: "pointer",
    whiteSpace: "nowrap",
  };
}

export function secondaryActionStyle() {
  return {
    border: "1px solid #cfd7ef",
    background: "#ffffff",
    color: "#2f3a73",
    borderRadius: 10,
    padding: "10px 14px",
    fontSize: 13,
    fontWeight: 700,
    cursor: "pointer",
    whiteSpace: "nowrap",
  };
}

export function dangerActionStyle() {
  return {
    border: "1px solid #e7c4cb",
    background: "#fff6f7",
    color: "#b53f4e",
    borderRadius: 10,
    padding: "10px 14px",
    fontSize: 13,
    fontWeight: 700,
    cursor: "pointer",
    whiteSpace: "nowrap",
  };
}

export function smallActionStyle() {
  return {
    border: "1px solid #d3daf0",
    background: "#ffffff",
    color: "#2f3a73",
    borderRadius: 8,
    padding: "6px 8px",
    fontSize: 12,
    fontWeight: 700,
    cursor: "pointer",
  };
}

export function cellEditorSelectStyle() {
  return {
    width: "100%",
    height: 24,
    border: "1px solid #cfd7ef",
    borderRadius: 6,
    padding: "0 6px",
    fontSize: 10,
    color: "#1f2c6f",
    background: "#ffffff",
    boxSizing: "border-box",
  };
}

export function smallDangerStyle() {
  return {
    ...smallActionStyle(),
    color: "#b53f4e",
    border: "1px solid #e7c4cb",
    background: "#fff6f7",
  };
}

export const ScheduleDrawerPanel = memo(function ScheduleDrawerPanel({
  activeDrawerTab,
  setActiveDrawerTab,
  draftsForCurrentSchedule,
  publishedSchedules = {},
  setDrafts,
  handleLoadDraft,
  handleDeleteDraft,
  setPreviewDraftModal,
  formatDateTime,
  smallActionStyle,
  smallDangerStyle,
  schedule,
  conflictsForDisplay,
  conflictDetailsForDisplay = [],
  conflictMessagesByCell = new Map(),
  subjectChecklistMetrics = { totalRequired: 0, totalAssigned: 0, percentage: 100, incompleteCount: 0, isComplete: true },
  isAutoFixing = false,
  sections = [],
  slots = [],
  subjects = [],
  activeTeachers = [],
  facultyById = new Map(),
  subjectsById = new Map(),
  slotsById = new Map(),
  sectionsById = new Map(),
  config = {},
  scheduleType = "jhs",
  cellEditorDrafts = {},
  setCellEditorDrafts,
  setSchedule,
  showNotice = () => {},
  clearNotice = () => {},
  handleAutoFixAllConflicts,
  handleAutoDistributeFromChecklist,
  secondaryActionStyle,
  effectiveTeacherRestrictions,
  showTeacherRestrictionEditor,
  setShowTeacherRestrictionEditor,
  teacherRestrictionForm,
  setTeacherRestrictionForm,
  ancillaryTaskOptions,
  teacherRestrictionOptions,
  restrictionPeriodOptions,
  addTeacherRestriction,
  removeTeacherRestriction,
  subjectRestrictionsForDisplay,
  showSubjectRestrictionEditor,
  setShowSubjectRestrictionEditor,
  subjectRestrictionForm,
  setSubjectRestrictionForm,
  subjectRestrictionOptions,
  addSubjectRestriction,
  removeSubjectRestriction,
  EMPTY_TEACHER_RESTRICTION_FORM,
  EMPTY_SUBJECT_RESTRICTION_FORM,
  notice,
  capacityIssues = [],
  handleQuickIncreasePeriods,
  handleSaveSpaSettings,
}) {
  const [conflictOptionIndex, setConflictOptionIndex] = useState({});
  const [applyingConflictIndex, setApplyingConflictIndex] = useState(null);
  const [confirmDeleteDraftId, setConfirmDeleteDraftId] = useState(null);
  const [renderedTab, setRenderedTab] = useState(activeDrawerTab);
  const [isDrawerVisible, setIsDrawerVisible] = useState(false);

  useEffect(() => {
    let raf1 = null;
    let raf2 = null;
    let closeTimer = null;

    if (activeDrawerTab) {
      setRenderedTab(activeDrawerTab);
      raf1 = window.requestAnimationFrame(() => {
        raf2 = window.requestAnimationFrame(() => {
          setIsDrawerVisible(true);
        });
      });
    } else {
      setIsDrawerVisible(false);
      closeTimer = window.setTimeout(() => {
        setRenderedTab(null);
      }, 240);
    }

    return () => {
      if (raf1 !== null) window.cancelAnimationFrame(raf1);
      if (raf2 !== null) window.cancelAnimationFrame(raf2);
      if (closeTimer !== null) window.clearTimeout(closeTimer);
    };
  }, [activeDrawerTab]);

  useEffect(() => {
    if (!activeDrawerTab) return;
    const onKeyDown = (event) => {
      if (event.key === "Escape") {
        setActiveDrawerTab(null);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeDrawerTab, setActiveDrawerTab]);

  useEffect(() => {
    if (activeDrawerTab !== "drafts") {
      setConfirmDeleteDraftId(null);
    }
  }, [activeDrawerTab]);

  const currentTab = activeDrawerTab || renderedTab;
  if (!currentTab) return null;

  const conflictCount = conflictsForDisplay ? conflictsForDisplay.length : (schedule?.conflicts?.length || 0);
  const restrictionCount = (effectiveTeacherRestrictions?.length || 0) + (subjectRestrictionsForDisplay?.length || 0);
  const checklistIncompleteCount = subjectChecklistMetrics?.incompleteCount || 0;
  const checklistNeedsAttention = Boolean(schedule) && checklistIncompleteCount > 0;
  const hasAssignments = Boolean(schedule?.assignments && Object.keys(schedule.assignments).length > 0);

  return (
    <>
      {/* Animated backdrop overlay (no full-table backdrop blur for smooth 60fps transitions) */}
      <div
        onClick={() => setActiveDrawerTab(null)}
        style={{
          position: "fixed",
          top: 0,
          left: 0,
          width: "100vw",
          height: "100vh",
          background: "rgba(15, 23, 42, 0.32)",
          opacity: isDrawerVisible ? 1 : 0,
          transition: "opacity 220ms cubic-bezier(0.22, 1, 0.36, 1)",
          pointerEvents: isDrawerVisible ? "auto" : "none",
          zIndex: 9998,
        }}
      />

      {/* Right sliding drawer container */}
      <div
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          width: 600,
          maxWidth: "100vw",
          height: "100vh",
          background: "#ffffff",
          boxShadow: "-8px 0 32px rgba(15, 23, 42, 0.18)",
          zIndex: 9999,
          display: "flex",
          flexDirection: "column",
          transform: isDrawerVisible ? "translateX(0)" : "translateX(100%)",
          transition: "transform 240ms cubic-bezier(0.22, 1, 0.36, 1)",
          willChange: "transform",
        }}
      >
        {/* Uniform Header Bar */}
        <div
          style={{
            padding: "16px 20px 0 20px",
            background: "#f8fafc",
            borderBottom: "1px solid #e2e8f0",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <h3 style={{ margin: 0, color: "#1f2c6f", fontSize: 16, fontWeight: 700 }}>
                Schedule Side Panel
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setActiveDrawerTab(null)}
              style={{
                border: "none",
                background: "#cbd5e1",
                color: "#1e293b",
                width: 28,
                height: 28,
                borderRadius: "50%",
                fontSize: 15,
                fontWeight: 700,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              ×
            </button>
          </div>

          {/* Uniform 4 Tabs Bar */}
          <div style={{ display: "flex", gap: 4 }}>
            <button
              type="button"
              onClick={() => setActiveDrawerTab("drafts")}
              style={{
                flex: 1,
                padding: "8px 10px",
                borderRadius: "8px 8px 0 0",
                border: "1px solid",
                borderColor: currentTab === "drafts" ? "#cbd5e1" : "transparent",
                borderBottom: currentTab === "drafts" ? "2px solid #3B4197" : "none",
                background: currentTab === "drafts" ? "#ffffff" : "transparent",
                color: currentTab === "drafts" ? "#1f2c6f" : "#64748b",
                fontSize: 12.5,
                fontWeight: 700,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                whiteSpace: "nowrap",
              }}
            >
              <span>Drafts</span>
              <span style={{ background: "#e0e7ff", color: "#3730a3", fontSize: 11, padding: "1px 6px", borderRadius: 99 }}>{draftsForCurrentSchedule.length}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveDrawerTab("conflicts")}
              style={{
                flex: 1,
                padding: "8px 10px",
                borderRadius: "8px 8px 0 0",
                border: "1px solid",
                borderColor: currentTab === "conflicts" ? (conflictCount > 0 ? "#fecdd3" : "#bfdbfe") : "transparent",
                borderBottom: currentTab === "conflicts" ? (conflictCount > 0 ? "2px solid #e11d48" : "2px solid #2563eb") : "none",
                background: currentTab === "conflicts" ? "#ffffff" : "transparent",
                color: currentTab === "conflicts" ? (conflictCount > 0 ? "#be123c" : "#1f2c6f") : (conflictCount > 0 ? "#dc2626" : "#64748b"),
                fontSize: 12.5,
                fontWeight: 700,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                whiteSpace: "nowrap",
              }}
            >
              <span>Conflicts</span>
              <span style={{ background: conflictCount > 0 ? "#ffe4e6" : "#f1f5f9", color: conflictCount > 0 ? "#9f1239" : "#475569", fontSize: 11, padding: "1px 6px", borderRadius: 99 }}>{conflictCount}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveDrawerTab("restrictions")}
              style={{
                flex: 1,
                padding: "8px 10px",
                borderRadius: "8px 8px 0 0",
                border: "1px solid",
                borderColor: currentTab === "restrictions" ? "#bfdbfe" : "transparent",
                borderBottom: currentTab === "restrictions" ? "2px solid #2563eb" : "none",
                background: currentTab === "restrictions" ? "#ffffff" : "transparent",
                color: currentTab === "restrictions" ? "#1d4ed8" : "#64748b",
                fontSize: 12.5,
                fontWeight: 700,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                whiteSpace: "nowrap",
              }}
            >
              <span>Restrictions</span>
              <span style={{ background: "#dbeafe", color: "#1e40af", fontSize: 11, padding: "1px 6px", borderRadius: 99 }}>{restrictionCount}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveDrawerTab("checklist")}
              style={{
                flex: 1,
                padding: "8px 10px",
                borderRadius: "8px 8px 0 0",
                border: "1px solid",
                borderColor: currentTab === "checklist" ? (checklistNeedsAttention ? "#fecdd3" : "#c7d2fe") : "transparent",
                borderBottom: currentTab === "checklist" ? (checklistNeedsAttention ? "2px solid #e11d48" : "2px solid #3B4197") : "none",
                background: currentTab === "checklist" ? "#ffffff" : "transparent",
                color: currentTab === "checklist" ? (checklistNeedsAttention ? "#be123c" : "#3B4197") : (checklistNeedsAttention ? "#dc2626" : "#64748b"),
                fontSize: 12.5,
                fontWeight: 700,
                cursor: "pointer",
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                gap: 6,
                whiteSpace: "nowrap",
              }}
            >
              <span>Checklist</span>
              <span
                style={{
                  background: checklistNeedsAttention ? "#ffe4e6" : schedule ? "#dcfce7" : "#f1f5f9",
                  color: checklistNeedsAttention ? "#9f1239" : schedule ? "#166534" : "#475569",
                  fontSize: 11,
                  padding: "1px 6px",
                  borderRadius: 99,
                }}
              >
                {checklistIncompleteCount}
              </span>
            </button>
          </div>
        </div>

        {/* Sticky Drawer Feedback Banner (visible across all tabs regardless of scroll position) */}
        {notice?.text ? (
          <div
            style={{
              padding: "10px 16px",
              background: notice.type === "error" ? "#fef2f2" : notice.type === "info" ? "#fffbeb" : "#f0fdf4",
              borderBottom: notice.type === "error" ? "1px solid #fecdd3" : notice.type === "info" ? "1px solid #fcd34d" : "1px solid #bbf7d0",
              color: notice.type === "error" ? "#991b1b" : notice.type === "info" ? "#92400e" : "#166534",
              fontSize: 12.5,
              fontWeight: 700,
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 10,
            }}
          >
            <span>{notice.text}</span>
            <button
              type="button"
              onClick={clearNotice}
              aria-label="Dismiss notification"
              style={{
                border: "none",
                background: "transparent",
                color: "inherit",
                fontSize: 16,
                fontWeight: 700,
                cursor: "pointer",
                lineHeight: 1,
                padding: "0 4px",
              }}
            >
              ×
            </button>
          </div>
        ) : null}

        {/* Tab Content Body */}
        <div style={{ flex: 1, overflowY: "auto", padding: "18px 20px" }}>
          {currentTab === "drafts" && (
            <div>
              <h3 style={{ margin: "0 0 4px", color: "#1f2c6f", fontSize: 16, fontWeight: 700 }}>Saved Schedule Drafts</h3>
              <p style={{ margin: "0 0 14px", color: "#64748b", fontSize: 12 }}>
                Load, preview, or delete saved drafts and published timetables for this grade level.
              </p>

              {draftsForCurrentSchedule.length === 0 ? (
                <div style={{ textAlign: "center", padding: "30px 10px", background: "#f8fafc", borderRadius: 12, border: "1px dashed #cbd5e1" }}>
                  <p style={{ margin: 0, color: "#64748b", fontSize: 13, fontWeight: 600 }}>No saved drafts found.</p>
                  <p style={{ margin: "4px 0 0", color: "#94a3b8", fontSize: 12 }}>Click "Save Draft" on the main toolbar to store current draft.</p>
                </div>
              ) : (
                <div style={{ display: "grid", gap: 10 }}>
                  {draftsForCurrentSchedule.map((draft) => {
                    const draftConflictCount = Array.isArray(draft.schedule?.conflicts) ? draft.schedule.conflicts.length : 0;
                    const isPublishedDraft =
                      draft.status === "published" ||
                      draft.schedule?.status === "published" ||
                      publishedSchedules?.[scheduleType]?.id === draft.id;
                    const isCurrentlyLoaded = Boolean(schedule?.id && schedule.id === draft.id);
                    const assignedSlotsCount = Object.keys(draft.schedule?.assignments || {}).length;

                    return (
                      <div
                        key={draft.id}
                        style={{
                          border: isCurrentlyLoaded ? "1.5px solid #3B4197" : "1px solid #e2e8f0",
                          borderRadius: 12,
                          padding: 12,
                          background: isCurrentlyLoaded ? "#f8faff" : "#f8fafc",
                          display: "grid",
                          gap: 8,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 8 }}>
                          <div>
                            <p style={{ margin: 0, color: "#1e293b", fontSize: 14, fontWeight: 700 }}>{draft.name}</p>
                            <p style={{ margin: "2px 0 0", color: "#64748b", fontSize: 11 }}>
                              Updated: {formatDateTime(draft.updatedAt)} • {assignedSlotsCount} assigned slots
                            </p>
                          </div>
                          <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                            <span
                              style={{
                                fontSize: 11,
                                fontWeight: 700,
                                padding: "2px 8px",
                                borderRadius: 99,
                                background: draftConflictCount > 0 ? "#fee2e2" : "#dcfce7",
                                border: draftConflictCount > 0 ? "1px solid #fca5a5" : "1px solid #86efac",
                                color: draftConflictCount > 0 ? "#991b1b" : "#166534",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {draftConflictCount} {draftConflictCount === 1 ? "Conflict" : "Conflicts"}
                            </span>
                            {isPublishedDraft ? (
                              <span
                                style={{
                                  fontSize: 11,
                                  fontWeight: 700,
                                  padding: "2px 8px",
                                  borderRadius: 99,
                                  background: "#dcfce7",
                                  border: "1px solid #86efac",
                                  color: "#166534",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                Published
                              </span>
                            ) : (
                              <span
                                style={{
                                  fontSize: 11,
                                  fontWeight: 700,
                                  padding: "2px 8px",
                                  borderRadius: 99,
                                  background: "#e0e7ff",
                                  color: "#3730a3",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                Draft
                              </span>
                            )}
                            {isCurrentlyLoaded ? (
                              <span
                                style={{
                                  fontSize: 11,
                                  fontWeight: 700,
                                  padding: "2px 8px",
                                  borderRadius: 99,
                                  background: "#dbeafe",
                                  color: "#1e40af",
                                  whiteSpace: "nowrap",
                                }}
                              >
                                Loaded
                              </span>
                            ) : null}
                          </div>
                        </div>
                        <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                          <button type="button" onClick={() => handleLoadDraft(draft.id)} className="tt-btn-sm" style={{ flex: 1, padding: "6px" }}>
                            {isCurrentlyLoaded ? "Reload Schedule" : "Load Schedule"}
                          </button>
                          <button
                            type="button"
                            onClick={() => setPreviewDraftModal(draft)}
                            className="tt-btn-sm" style={{ flex: 1.2,
                              background: "#eff6ff",
                              color: "#1d4ed8",
                              border: "1px solid #bfdbfe",
                              padding: "6px",
                              fontWeight: 700,
                            }}
                            title="Preview timetable and export as landscape A4 PDF"
                          >
                            Preview & Export PDF
                          </button>
                          <button
                            type="button"
                            disabled={isPublishedDraft}
                            onClick={() =>
                              setConfirmDeleteDraftId((prev) => (prev === draft.id ? null : draft.id))
                            }
                            className="tt-btn-sm-danger" style={{ padding: "6px 12px",
                              opacity: isPublishedDraft ? 0.5 : 1,
                              cursor: isPublishedDraft ? "not-allowed" : "pointer",
                              background: confirmDeleteDraftId === draft.id ? "#fee2e2" : undefined,
                            }}
                            title={
                              isPublishedDraft
                                ? "Live published schedule cannot be deleted until replaced by a newer published schedule"
                                : "Delete this draft"
                            }
                          >
                            Delete
                          </button>
                        </div>

                        {confirmDeleteDraftId === draft.id && !isPublishedDraft ? (
                          <div
                            style={{
                              marginTop: 4,
                              padding: "8px 10px",
                              borderRadius: 8,
                              background: "#fef2f2",
                              border: "1px solid #fecaca",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 8,
                              flexWrap: "wrap",
                            }}
                          >
                            <span style={{ fontSize: 12, fontWeight: 700, color: "#991b1b" }}>
                              {isCurrentlyLoaded
                                ? "Delete this currently loaded draft permanently?"
                                : "Delete this draft permanently?"}
                            </span>
                            <div style={{ display: "flex", gap: 6 }}>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteDraftId(null)}
                                style={{
                                  padding: "4px 10px",
                                  borderRadius: 6,
                                  border: "1px solid #cbd5e1",
                                  background: "#ffffff",
                                  color: "#334155",
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  cursor: "pointer",
                                }}
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setConfirmDeleteDraftId(null);
                                  handleDeleteDraft(draft.id, true);
                                }}
                                style={{
                                  padding: "4px 10px",
                                  borderRadius: 6,
                                  border: "1px solid #dc2626",
                                  background: "#dc2626",
                                  color: "#ffffff",
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  cursor: "pointer",
                                }}
                              >
                                Confirm Delete
                              </button>
                            </div>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {currentTab === "conflicts" && (
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <div>
                  <h3 style={{ margin: 0, color: conflictCount > 0 ? "#991b1b" : "#166534", fontSize: 16, fontWeight: 700 }}>
                    Schedule Conflicts ({conflictCount})
                  </h3>
                  <p style={{ margin: "2px 0 0", color: "#64748b", fontSize: 12 }}>
                    Conflicting cells are highlighted in red on grid.
                  </p>
                </div>
                {conflictCount > 0 ? (
                  <button
                    type="button"
                    disabled={isAutoFixing || applyingConflictIndex !== null}
                    onClick={handleAutoFixAllConflicts}
                    className="tt-btn-secondary" style={{ background: isAutoFixing ? "#f1f5f9" : "#fee2e2",
                      borderColor: isAutoFixing ? "#cbd5e1" : "#fca5a5",
                      color: isAutoFixing ? "#64748b" : "#991b1b",
                      fontSize: 12,
                      padding: "6px 12px",
                      cursor: isAutoFixing || applyingConflictIndex !== null ? "wait" : "pointer",
                      opacity: isAutoFixing || applyingConflictIndex !== null ? 0.75 : 1,
                    }}
                  >
                    {isAutoFixing ? "Fixing..." : "Auto-Fix All"}
                  </button>
                ) : null}
              </div>

              {/* Timetable Capacity Deficit Diagnostic Card */}
              {hasAssignments && capacityIssues.length > 0 && conflictsForDisplay.some((c) => c.includes("required recurring daily period")) && (
                <div
                  style={{
                    background: "#f0f4ff",
                    border: "1px solid #bfdbfe",
                    borderRadius: 12,
                    padding: "14px 16px",
                    marginBottom: 14,
                    boxShadow: "0 2px 8px rgba(59, 65, 151, 0.08)",
                  }}
                >
                  <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                    <div style={{ flex: 1 }}>
                      <h4 style={{ margin: "0 0 6px", fontSize: 13, fontWeight: 700, color: "#1f2c6f" }}>
                        Timetable Capacity Shortfall Detected
                      </h4>
                      {capacityIssues.map((issue) => (
                        <p
                          key={issue.section.id}
                          style={{ margin: "0 0 8px", fontSize: 12, color: "#334155", lineHeight: 1.45 }}
                        >
                          <strong>{issue.sectionName}</strong> requires <strong>{issue.totalRequired} weekly periods</strong> across its subjects, but the timetable physically only has <strong>{issue.availableSlots} available slots</strong> (<span style={{ color: "#1e40af", fontWeight: 700, background: "#dbeafe", padding: "1px 6px", borderRadius: 4 }}>{issue.deficit} slot shortage</span>). Auto-Fix cannot place subjects beyond available timetable capacity.
                        </p>
                      ))}

                      <div style={{ display: "grid", gap: 8, marginTop: 12 }}>
                        <button
                          type="button"
                          onClick={handleQuickIncreasePeriods}
                          style={{
                            padding: "9px 14px",
                            background: "linear-gradient(135deg, #3B4197 0%, #2563eb 100%)",
                            color: "#ffffff",
                            border: "none",
                            borderRadius: 8,
                            fontWeight: 700,
                            fontSize: 12,
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "center",
                            gap: 6,
                            boxShadow: "0 2px 6px rgba(59, 65, 151, 0.28)",
                          }}
                        >
                          Expand to 9 Periods & Populate (45 Slots Quick Fix)
                        </button>
                        <div style={{ display: "flex", gap: 6 }}>
                          <button
                            type="button"
                            onClick={() => {
                              window.location.href = "/dashboard?tab=school-profile&subtab=config";
                            }}
                            style={{
                              flex: 1,
                              padding: "7px 10px",
                              background: "#ffffff",
                              color: "#3B4197",
                              border: "1px solid #bfdbfe",
                              borderRadius: 6,
                              fontWeight: 600,
                              fontSize: 11,
                              cursor: "pointer",
                              textAlign: "center",
                            }}
                          >
                            Adjust Daily Periods (Scheduling Configurations)
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              window.location.href = "/dashboard?tab=subjects";
                            }}
                            style={{
                              flex: 1,
                              padding: "7px 10px",
                              background: "#ffffff",
                              color: "#3B4197",
                              border: "1px solid #bfdbfe",
                              borderRadius: 6,
                              fontWeight: 600,
                              fontSize: 11,
                              cursor: "pointer",
                              textAlign: "center",
                            }}
                          >
                            Adjust Subject Workload (Subjects)
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {conflictCount === 0 ? (
                !hasAssignments ? (
                  <div style={{ textAlign: "center", padding: "32px 16px", background: "#f8fafc", borderRadius: 12, border: "1px dashed #cbd5e1" }}>
                    <p style={{ margin: 0, color: "#1e293b", fontSize: 14, fontWeight: 700 }}>Grid Cleared (Empty Schedule)</p>
                    <p style={{ margin: "4px 0 0", color: "#64748b", fontSize: 12 }}>
                      All assignments have been cleared. Click &quot;Re-Generate&quot; to populate conflict-free slots.
                    </p>
                  </div>
                ) : (
                  <div style={{ textAlign: "center", padding: "32px 16px", background: "#f0fdf4", borderRadius: 12, border: "1px solid #bbf7d0" }}>
                    <span style={{ fontSize: 24, display: "block", marginBottom: 6 }}>✓</span>
                    <p style={{ margin: 0, color: "#166534", fontSize: 14, fontWeight: 700 }}>No conflicts detected!</p>
                    <p style={{ margin: "4px 0 0", color: "#15803d", fontSize: 12 }}>All section & teacher assignments are valid.</p>
                  </div>
                )
              ) : (
                <div style={{ display: "grid", gap: 12 }}>
                  {conflictsForDisplay.map((conflict, index) => {
                    const conflictDetail = (conflictDetailsForDisplay || []).find(
                      (entry) => sanitizeText(entry?.message) === sanitizeText(conflict)
                    );
                    const currentOptionIdx = conflictOptionIndex[index] || 0;
                    const resolution = getConflictResolutions({
                      conflict,
                      conflictDetail,
                      index,
                      optionIndex: currentOptionIdx,
                      sections,
                      slots,
                      subjects,
                      activeTeachers,
                      facultyById,
                      subjectsById,
                      slotsById,
                      sectionsById,
                      config,
                      scheduleType,
                      schedule,
                      cellEditorDrafts,
                    });

                    const handleApplyThisFix = () => {
                      if (!resolution.activeOption || !resolution.activeOption.apply) return;
                      if (applyingConflictIndex !== null || isAutoFixing) return;

                      const beforeCount = conflictsForDisplay.length;
                      setApplyingConflictIndex(index);

                      window.setTimeout(() => {
                        try {
                          const { nextAssignments, nextDrafts } = resolution.activeOption.apply();
                          const evaluation = evaluateSchedule({
                            assignments: nextAssignments,
                            sections,
                            slots,
                            subjects,
                            teachers: activeTeachers,
                            scheduleType,
                            config,
                          });
                          const afterCount = (evaluation.conflicts || []).length;
                          const nowIso = new Date().toISOString();
                          if (setCellEditorDrafts) setCellEditorDrafts(nextDrafts);
                          if (setSchedule) {
                            const nextSchedObj = {
                              ...(schedule || {}),
                              assignments: nextAssignments,
                              conflicts: evaluation.conflicts,
                              conflictDetails: evaluation.conflictDetails,
                              teacherLoadPercent: evaluation.teacherLoadPercent,
                              updatedAt: nowIso,
                            };
                            setSchedule(nextSchedObj);
                            try {
                              const currentDrafts = loadJson(DRAFTS_STORAGE_KEY, []);
                              if (nextSchedObj.id && Array.isArray(currentDrafts) && currentDrafts.length > 0) {
                                let matched = false;
                                const updatedDrafts = currentDrafts.map((d) => {
                                  if (d.id === nextSchedObj.id) {
                                    matched = true;
                                    return {
                                      ...d,
                                      updatedAt: nowIso,
                                      schedule: {
                                        ...(d.schedule || {}),
                                        ...nextSchedObj,
                                      },
                                    };
                                  }
                                  return d;
                                });
                                if (matched) {
                                  if (setDrafts) setDrafts(updatedDrafts);
                                  saveJson(DRAFTS_STORAGE_KEY, updatedDrafts);
                                }
                              }
                            } catch (e) {
                              console.warn("Could not persist individual conflict fix to drafts:", e);
                            }
                          }
                          if (showNotice) {
                            if (afterCount < beforeCount) {
                              showNotice(
                                `Applied "${resolution.activeOption.label}" — resolved ${beforeCount - afterCount} conflict(s) (${beforeCount} -> ${afterCount}).`,
                                "success"
                              );
                            } else if (afterCount === 0) {
                              showNotice(`Applied "${resolution.activeOption.label}" — 0 conflicts remaining.`, "success");
                            } else {
                              showNotice(
                                `Re-evaluated "${resolution.activeOption.label}", but ${afterCount} conflict(s) remain. Try "See Other Option" or edit the cell manually.`,
                                "info"
                              );
                            }
                          }
                        } finally {
                          setApplyingConflictIndex(null);
                        }
                      }, 20);
                    };

                    return (
                      <div
                        key={index}
                        style={{
                          border: "1px solid " + (resolution.severity === "critical" ? "#fca5a5" : "#fcd34d"),
                          borderRadius: 12,
                          padding: "14px 16px",
                          background: resolution.severity === "critical" ? "#fff5f5" : "#fffbeb",
                          boxShadow: "0 2px 6px rgba(0,0,0,0.04)",
                          display: "flex",
                          flexDirection: "column",
                          gap: 10,
                        }}
                      >
                        {/* Header: Chip + Category */}
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                          <span
                            style={{
                              fontSize: 11,
                              fontWeight: 700,
                              padding: "2px 8px",
                              borderRadius: 6,
                              background: resolution.severity === "critical" ? "#fee2e2" : "#fef3c7",
                              color: resolution.severity === "critical" ? "#991b1b" : "#92400e",
                              textTransform: "uppercase",
                              letterSpacing: "0.5px",
                            }}
                          >
                            {resolution.category}
                          </span>
                          {resolution.optionCount > 1 ? (
                            <span style={{ fontSize: 11, color: "#64748b", fontWeight: 600 }}>
                              Option {resolution.activeOptionIndex + 1} of {resolution.optionCount}
                            </span>
                          ) : null}
                        </div>

                        {/* Conflict description */}
                        <p style={{ margin: 0, color: "#1e293b", fontSize: 13, fontWeight: 600, lineHeight: 1.45 }}>
                          {conflict}
                        </p>

                        {/* Recommended Solution Card */}
                        {resolution.activeOption ? (
                          <div
                            style={{
                              background: "#ffffff",
                              border: "1px solid #e2e8f0",
                              borderRadius: 8,
                              padding: "10px 12px",
                              fontSize: 12,
                              color: "#334155",
                              lineHeight: 1.4,
                            }}
                          >
                            <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
                              <span style={{ color: "#3B4197", fontWeight: 700 }}>Recommended Solution:</span>
                              <span style={{ fontWeight: 700, color: "#1e293b" }}>{resolution.activeOption.label}</span>
                            </div>
                            <p style={{ margin: 0, color: "#475569" }}>{resolution.activeOption.description}</p>
                          </div>
                        ) : null}

                        {/* Action Buttons */}
                        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 2 }}>
                          {resolution.optionCount > 1 ? (
                            <button
                              type="button"
                              onClick={() =>
                                setConflictOptionIndex((prev) => ({
                                  ...prev,
                                  [index]: (prev[index] || 0) + 1,
                                }))
                              }
                              style={{
                                padding: "6px 12px",
                                background: "#ffffff",
                                border: "1px solid #cbd5e1",
                                borderRadius: 6,
                                color: "#334155",
                                fontSize: 12,
                                fontWeight: 600,
                                cursor: "pointer",
                              }}
                            >
                              See Other Option ({resolution.optionCount})
                            </button>
                          ) : null}

                          <button
                            type="button"
                            disabled={applyingConflictIndex !== null || isAutoFixing}
                            onClick={handleApplyThisFix}
                            style={{
                              padding: "6px 14px",
                              background:
                                applyingConflictIndex === index
                                  ? "#64748b"
                                  : "linear-gradient(135deg, #3B4197 0%, #2563eb 100%)",
                              color: "#ffffff",
                              border: "none",
                              borderRadius: 6,
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: applyingConflictIndex !== null || isAutoFixing ? "wait" : "pointer",
                              opacity: applyingConflictIndex !== null || isAutoFixing ? 0.75 : 1,
                              boxShadow: "0 2px 4px rgba(59, 65, 151, 0.2)",
                            }}
                          >
                            {applyingConflictIndex === index ? "Applying..." : "Apply Fix"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

            </div>
          )}

          {currentTab === "restrictions" && (
            <PeriodRestrictionsContent
              effectiveTeacherRestrictions={effectiveTeacherRestrictions}
              showTeacherRestrictionEditor={showTeacherRestrictionEditor}
              setShowTeacherRestrictionEditor={setShowTeacherRestrictionEditor}
              teacherRestrictionForm={teacherRestrictionForm}
              setTeacherRestrictionForm={setTeacherRestrictionForm}
              ancillaryTaskOptions={ancillaryTaskOptions}
              teacherRestrictionOptions={teacherRestrictionOptions}
              restrictionPeriodOptions={restrictionPeriodOptions}
              addTeacherRestriction={addTeacherRestriction}
              removeTeacherRestriction={removeTeacherRestriction}
              subjectRestrictionsForDisplay={subjectRestrictionsForDisplay}
              showSubjectRestrictionEditor={showSubjectRestrictionEditor}
              setShowSubjectRestrictionEditor={setShowSubjectRestrictionEditor}
              subjectRestrictionForm={subjectRestrictionForm}
              setSubjectRestrictionForm={setSubjectRestrictionForm}
              subjectRestrictionOptions={subjectRestrictionOptions}
              addSubjectRestriction={addSubjectRestriction}
              removeSubjectRestriction={removeSubjectRestriction}
              EMPTY_TEACHER_RESTRICTION_FORM={EMPTY_TEACHER_RESTRICTION_FORM}
              EMPTY_SUBJECT_RESTRICTION_FORM={EMPTY_SUBJECT_RESTRICTION_FORM}
              notice={notice}
            />
          )}

          {currentTab === "checklist" && (
            <SubjectDistributionChecklist
              scheduleType={scheduleType}
              sections={sections}
              subjects={subjects}
              activeTeachers={activeTeachers}
              facultyById={facultyById}
              subjectsById={subjectsById}
              sectionsById={sectionsById}
              conflictMessagesByCell={conflictMessagesByCell}
              schedule={schedule}
              setSchedule={setSchedule}
              cellEditorDrafts={cellEditorDrafts}
              setCellEditorDrafts={setCellEditorDrafts}
              showNotice={showNotice}
              slots={slots}
              config={config}
              isTeacherEligibleForSubject={isChecklistTeacherEligible}
              onAutoDistribute={handleAutoDistributeFromChecklist}
              isAutoDistributing={isAutoFixing}
            />
          )}
        </div>
      </div>
    </>
  );
});

export function PeriodRestrictionsContent({
  effectiveTeacherRestrictions,
  showTeacherRestrictionEditor,
  setShowTeacherRestrictionEditor,
  teacherRestrictionForm,
  setTeacherRestrictionForm,
  ancillaryTaskOptions,
  teacherRestrictionOptions,
  restrictionPeriodOptions,
  addTeacherRestriction,
  removeTeacherRestriction,
  subjectRestrictionsForDisplay,
  showSubjectRestrictionEditor,
  setShowSubjectRestrictionEditor,
  subjectRestrictionForm,
  setSubjectRestrictionForm,
  subjectRestrictionOptions,
  addSubjectRestriction,
  removeSubjectRestriction,
  EMPTY_TEACHER_RESTRICTION_FORM,
  EMPTY_SUBJECT_RESTRICTION_FORM,
  notice,
}) {
  const [activeTab, setActiveTab] = useState("faculty");
  const [targetSearchQuery, setTargetSearchQuery] = useState("");
  const [showTargetDropdown, setShowTargetDropdown] = useState(false);
  const [hoveredTargetId, setHoveredTargetId] = useState(null);
  const comboboxRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      if (comboboxRef.current && !comboboxRef.current.contains(event.target)) {
        setShowTargetDropdown(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const allGroupRoles = useMemo(() => {
    const list = [
      { id: "all-with-ancillary", name: "All Teachers with Ancillary Tasks", type: "all-with-ancillary" },
    ];

    (ancillaryTaskOptions || []).forEach((task) => {
      list.push({ id: `ancillary:${task}`, name: task, type: "ancillary-task" });
    });

    return list;
  }, [ancillaryTaskOptions]);

  const filteredGroupRoles = useMemo(() => {
    const query = targetSearchQuery.toLowerCase().trim();
    if (!query) return allGroupRoles;
    return allGroupRoles.filter((item) => item.name.toLowerCase().includes(query));
  }, [targetSearchQuery, allGroupRoles]);

  const filteredTeachers = useMemo(() => {
    const query = targetSearchQuery.toLowerCase().trim();
    if (!query) return teacherRestrictionOptions;
    return teacherRestrictionOptions.filter((item) =>
      (item.label || item.name || "").toLowerCase().includes(query)
    );
  }, [targetSearchQuery, teacherRestrictionOptions]);



  return (
    <div>
      <div style={{ display: "flex", borderBottom: "1px solid #eef2f7", background: "#ffffff", marginBottom: 16 }}>
        <button
          type="button"
          onClick={() => setActiveTab("faculty")}
          style={{
            padding: "10px 14px",
            border: "none",
            background: "transparent",
            borderBottom: activeTab === "faculty" ? "2.5px solid #1e40af" : "2.5px solid transparent",
            color: activeTab === "faculty" ? "#1e40af" : "#64748b",
            fontWeight: activeTab === "faculty" ? 700 : 600,
            fontSize: 13,
            cursor: "pointer",
          }}
        >
          Faculty Restrictions ({effectiveTeacherRestrictions.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("subject")}
          style={{
            padding: "10px 14px",
            border: "none",
            background: "transparent",
            borderBottom: activeTab === "subject" ? "2.5px solid #1e40af" : "2.5px solid transparent",
            color: activeTab === "subject" ? "#1e40af" : "#64748b",
            fontWeight: activeTab === "subject" ? 700 : 600,
            fontSize: 13,
            cursor: "pointer",
          }}
        >
          Subject Constraints ({subjectRestrictionsForDisplay.length})
        </button>
      </div>

      <div>
        {activeTab === "faculty" ? (
          <div style={{ display: "grid", gap: 14 }}>
            {!showTeacherRestrictionEditor ? (
              <button
                type="button"
                onClick={() => {
                  setShowTeacherRestrictionEditor(true);
                  setTeacherRestrictionForm(EMPTY_TEACHER_RESTRICTION_FORM);
                  setTargetSearchQuery("");
                }}
                style={{
                  padding: "10px 16px",
                  borderRadius: 8,
                  background: "#1e40af",
                  color: "#ffffff",
                  border: "none",
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: "pointer",
                  alignSelf: "start",
                }}
              >
                + Add Faculty Restriction
              </button>
            ) : (
              <div style={{ border: "1px solid #cbd5e1", borderRadius: 12, padding: 16, background: "#f8fafc", display: "grid", gap: 12 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span style={{ fontSize: 14, fontWeight: 700, color: "#1e293b" }}>New Faculty Restriction</span>
                  <button
                    type="button"
                    onClick={() => setShowTeacherRestrictionEditor(false)}
                    style={{ border: "none", background: "transparent", color: "#64748b", fontSize: 18, cursor: "pointer" }}
                  >
                    ×
                  </button>
                </div>

                <Field label="Who to restrict? (Type teacher name or ancillary role)">
                  <div ref={comboboxRef} style={{ position: "relative" }}>
                    <input
                      type="text"
                      placeholder="Type teacher name (e.g. Ana Manalastas) or role (e.g. Head Teacher)..."
                      value={targetSearchQuery}
                      onChange={(e) => {
                        setTargetSearchQuery(e.target.value);
                        setShowTargetDropdown(true);
                      }}
                      onFocus={() => setShowTargetDropdown(true)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") setShowTargetDropdown(false);
                      }}
                      style={inputStyle(false)}
                    />

                    {showTargetDropdown && (
                      <div
                        onMouseDown={(e) => e.preventDefault()}
                        style={{
                          position: "absolute",
                          top: "100%",
                          left: 0,
                          right: 0,
                          maxHeight: 240,
                          overflowY: "auto",
                          background: "#ffffff",
                          border: "1px solid #cbd5e1",
                          borderRadius: 10,
                          boxShadow: "0 12px 30px rgba(15, 23, 42, 0.18)",
                          zIndex: 9999,
                          marginTop: 4,
                        }}
                      >
                        {filteredGroupRoles.length > 0 && (
                          <div>
                            <div style={{ padding: "6px 12px", background: "#f1f5f9", fontSize: 11, fontWeight: 800, color: "#475569", textTransform: "uppercase" }}>
                              Ancillary Roles & Group Targets
                            </div>
                            {filteredGroupRoles.map((role) => {
                              const isHovered = hoveredTargetId === role.id;
                              return (
                                <div
                                  key={role.id}
                                  onMouseEnter={() => setHoveredTargetId(role.id)}
                                  onMouseLeave={() => setHoveredTargetId(null)}
                                  onClick={() => {
                                    if (role.type === "all-with-ancillary") {
                                      setTeacherRestrictionForm((prev) => ({
                                        ...prev,
                                        targetType: "all-with-ancillary",
                                        ancillaryTask: "",
                                        teacherId: "",
                                      }));
                                      setTargetSearchQuery("All Teachers with Ancillary Tasks");
                                    } else {
                                      setTeacherRestrictionForm((prev) => ({
                                        ...prev,
                                        targetType: "ancillary-task",
                                        ancillaryTask: role.name,
                                        teacherId: "",
                                      }));
                                      setTargetSearchQuery(role.name);
                                    }
                                    setShowTargetDropdown(false);
                                  }}
                                  style={{
                                    padding: "9px 12px",
                                    fontSize: 12,
                                    fontWeight: 600,
                                    color: "#1e40af",
                                    background: isHovered ? "#eff6ff" : "#ffffff",
                                    cursor: "pointer",
                                    borderBottom: "1px solid #f1f5f9",
                                    display: "flex",
                                    alignItems: "center",
                                    justifyContent: "space-between",
                                    transition: "background 0.1s ease",
                                  }}
                                >
                                  <span>{role.name}</span>
                                  <span style={{ fontSize: 10, background: isHovered ? "#bfdbfe" : "#dbeafe", color: "#1e40af", padding: "2px 6px", borderRadius: 4, fontWeight: 700 }}>Group Role</span>
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {filteredTeachers.length > 0 && (
                          <div>
                            <div style={{ padding: "6px 12px", background: "#f1f5f9", fontSize: 11, fontWeight: 800, color: "#475569", textTransform: "uppercase" }}>
                              Individual Faculty Members
                            </div>
                            {filteredTeachers.map((teacher) => {
                              const isHovered = hoveredTargetId === teacher.id;
                              return (
                                <div
                                  key={teacher.id}
                                  onMouseEnter={() => setHoveredTargetId(teacher.id)}
                                  onMouseLeave={() => setHoveredTargetId(null)}
                                  onClick={() => {
                                    setTeacherRestrictionForm((prev) => ({
                                      ...prev,
                                      targetType: "specific-teacher",
                                      teacherId: teacher.id,
                                      ancillaryTask: "",
                                    }));
                                    setTargetSearchQuery(teacher.name);
                                    setShowTargetDropdown(false);
                                  }}
                                  style={{
                                    padding: "9px 12px",
                                    fontSize: 12,
                                    fontWeight: 500,
                                    color: isHovered ? "#0f172a" : "#334155",
                                    background: isHovered ? "#f1f5f9" : "#ffffff",
                                    cursor: "pointer",
                                    borderBottom: "1px solid #f1f5f9",
                                    transition: "background 0.1s ease",
                                  }}
                                >
                                  {teacher.name}
                                </div>
                              );
                            })}
                          </div>
                        )}

                        {filteredGroupRoles.length === 0 && filteredTeachers.length === 0 && (
                          <div style={{ padding: "14px", fontSize: 12, color: "#94a3b8", textAlign: "center" }}>
                            No matching teacher or ancillary role found
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </Field>

                <div>
                  <div style={{ marginBottom: 6 }}>
                    <label style={{ margin: 0, fontSize: 12, fontWeight: 700, color: "#334155" }}>
                      Cannot teach during these periods:
                    </label>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(100px, 1fr))", gap: 6 }}>
                    {restrictionPeriodOptions.map((periodLabel) => {
                      const checked = teacherRestrictionForm.periodLabels.includes(periodLabel);
                      return (
                        <label
                          key={periodLabel}
                          style={{
                            border: checked ? "1.5px solid #2563eb" : "1px solid #cbd5e1",
                            background: checked ? "#eff6ff" : "#ffffff",
                            borderRadius: 6,
                            padding: "6px 8px",
                            fontSize: 12,
                            fontWeight: 600,
                            color: checked ? "#1e40af" : "#334155",
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              setTeacherRestrictionForm((prev) => {
                                const current = Array.isArray(prev.periodLabels) ? prev.periodLabels : [];
                                const next = current.includes(periodLabel)
                                  ? current.filter((item) => item !== periodLabel)
                                  : [...current, periodLabel];
                                return { ...prev, periodLabels: normalizeStringArray(next) };
                              });
                            }}
                          />
                          {periodLabel}
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
                  <button
                    type="button"
                    onClick={() => setShowTeacherRestrictionEditor(false)}
                    style={{ padding: "8px 16px", borderRadius: 6, background: "#f1f5f9", border: "none", color: "#475569", fontWeight: 600, cursor: "pointer" }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={addTeacherRestriction}
                    style={{ padding: "8px 16px", borderRadius: 6, background: "#1e40af", border: "none", color: "#ffffff", fontWeight: 700, cursor: "pointer" }}
                  >
                    Save Restriction
                  </button>
                </div>
              </div>
            )}

            <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
              {effectiveTeacherRestrictions.length === 0 ? (
                <p style={{ color: "#64748b", fontSize: 13, margin: 0 }}>No faculty restrictions configured yet.</p>
              ) : (
                effectiveTeacherRestrictions.map((entry) => (
                  <div
                    key={entry.teacherId}
                    style={{
                      padding: "10px 14px",
                      borderRadius: 10,
                      border: "1px solid #e2e8f0",
                      background: "#ffffff",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <div>
                      <span style={{ fontSize: 13, fontWeight: 700, color: "#1e293b", display: "block" }}>
                        {entry.teacherName || entry.teacherId}
                      </span>
                      <span style={{ fontSize: 12, color: "#64748b" }}>
                        Restricted: {(entry.periodLabels || []).join(", ") || "—"}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeTeacherRestriction(entry.teacherId)}
                      style={{
                        padding: "4px 10px",
                        borderRadius: 6,
                        background: "#fef2f2",
                        border: "1px solid #fca5a5",
                        color: "#991b1b",
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      Remove
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : (
          <div style={{ display: "grid", gap: 14 }}>
            {!showSubjectRestrictionEditor ? (
              <button
                type="button"
                onClick={() => {
                  setShowSubjectRestrictionEditor(true);
                  setSubjectRestrictionForm(EMPTY_SUBJECT_RESTRICTION_FORM);
                }}
                style={{
                  padding: "10px 16px",
                  borderRadius: 8,
                  background: "#1e40af",
                  color: "#ffffff",
                  border: "none",
                  fontWeight: 700,
                  fontSize: 13,
                  cursor: "pointer",
                  alignSelf: "start",
                }}
              >
                + Add Subject Constraint
              </button>
            ) : (
              <div style={{ border: "1px solid #cbd5e1", borderRadius: 12, padding: 16, background: "#f8fafc", display: "grid", gap: 12 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                  <span style={{ fontSize: 14, fontWeight: 700, color: "#1e293b" }}>New Subject Constraint</span>
                  <button
                    type="button"
                    onClick={() => setShowSubjectRestrictionEditor(false)}
                    style={{ border: "none", background: "transparent", color: "#64748b", fontSize: 18, cursor: "pointer" }}
                  >
                    ×
                  </button>
                </div>

                <Field label="Select Subject">
                  <select
                    value={subjectRestrictionForm.subjectId}
                    onChange={(event) => setSubjectRestrictionForm((prev) => ({ ...prev, subjectId: event.target.value }))}
                    style={selectStyle(false)}
                  >
                    <option value="">-- Select Subject --</option>
                    {subjectRestrictionOptions.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.subjectName || item.label}
                        {item.subjectCode || item.gradeLevel
                          ? ` (${[item.subjectCode, item.gradeLevel ? `Grade ${item.gradeLevel}` : ""].filter(Boolean).join(" - ")})`
                          : ""}
                      </option>
                    ))}
                  </select>
                </Field>

                <div>
                  <label style={{ display: "block", fontSize: 12, fontWeight: 700, color: "#334155", marginBottom: 6 }}>
                    Forbidden / Blocked Periods (Subject will NOT be scheduled here):
                  </label>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(100px, 1fr))", gap: 6 }}>
                    {restrictionPeriodOptions.map((periodLabel) => {
                      const checked = subjectRestrictionForm.periodLabels.includes(periodLabel);
                      return (
                        <label
                          key={periodLabel}
                          style={{
                            border: checked ? "1.5px solid #2563eb" : "1px solid #cbd5e1",
                            background: checked ? "#eff6ff" : "#ffffff",
                            borderRadius: 6,
                            padding: "6px 8px",
                            fontSize: 12,
                            fontWeight: 600,
                            color: checked ? "#1e40af" : "#334155",
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            gap: 6,
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => {
                              setSubjectRestrictionForm((prev) => {
                                const current = Array.isArray(prev.periodLabels) ? prev.periodLabels : [];
                                const next = current.includes(periodLabel)
                                  ? current.filter((item) => item !== periodLabel)
                                  : [...current, periodLabel];
                                return { ...prev, periodLabels: normalizeStringArray(next) };
                              });
                            }}
                          />
                          {periodLabel}
                        </label>
                      );
                    })}
                  </div>
                </div>

                <Field label="Reason / Notes">
                  <input
                    type="text"
                    placeholder="e.g. Physical Education should not be scheduled at 1st Period or last period"
                    value={subjectRestrictionForm.reason}
                    onChange={(event) => setSubjectRestrictionForm((prev) => ({ ...prev, reason: event.target.value }))}
                    style={inputStyle(false)}
                  />
                </Field>

                <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", marginTop: 8 }}>
                  <button
                    type="button"
                    onClick={() => setShowSubjectRestrictionEditor(false)}
                    style={{ padding: "8px 16px", borderRadius: 6, background: "#f1f5f9", border: "none", color: "#475569", fontWeight: 600, cursor: "pointer" }}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={addSubjectRestriction}
                    style={{ padding: "8px 16px", borderRadius: 6, background: "#1e40af", border: "none", color: "#ffffff", fontWeight: 700, cursor: "pointer" }}
                  >
                    Save Constraint
                  </button>
                </div>
              </div>
            )}

            <div style={{ display: "grid", gap: 8, marginTop: 8 }}>
              {subjectRestrictionsForDisplay.length === 0 ? (
                <p style={{ color: "#64748b", fontSize: 13, margin: 0 }}>No subject constraints configured yet.</p>
              ) : (
                subjectRestrictionsForDisplay.map((entry) => (
                  <div
                    key={entry.subjectId}
                    style={{
                      padding: "10px 14px",
                      borderRadius: 10,
                      border: "1px solid #e2e8f0",
                      background: "#ffffff",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <div>
                      <span style={{ fontSize: 13, fontWeight: 700, color: "#1e293b", display: "block" }}>
                        {entry.subjectName || entry.subjectId}
                      </span>
                      <span style={{ fontSize: 12, color: "#64748b" }}>
                        Restricted: {(entry.periodLabels || []).join(", ") || "—"} {entry.reason ? `(${entry.reason})` : ""}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => removeSubjectRestriction(entry.subjectId)}
                      style={{
                        padding: "4px 10px",
                        borderRadius: 6,
                        background: "#fef2f2",
                        border: "1px solid #fca5a5",
                        color: "#991b1b",
                        fontSize: 12,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      Remove
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        
      </div>
    </div>
  );
}

export function DraftTimetablePreviewModal({ open, draft, onClose, onLoad }) {
  if (!open || !draft) return null;

  return (
    <TimeTables
      initialData={draft}
      isModal={true}
      modalTitle={`Draft Timetable Preview: ${draft.name || "Saved Draft"}`}
      onClose={onClose}
      onLoadDraft={onLoad}
    />
  );
}

export function SpaSpecializationDrawerContent({ config, activeTeachers = [], facultyById = new Map(), onSave }) {
  const initialSpecializations = (config?.spaSettings?.specializations && Array.isArray(config.spaSettings.specializations) && config.spaSettings.specializations.length > 0)
    ? config.spaSettings.specializations
    : [
        { name: "Media Arts", defaultTeacherId: "EMP-2026-051" },
        { name: "Dance Arts", defaultTeacherId: "EMP-2026-052" },
        { name: "Instrumental Music", defaultTeacherId: "EMP-2026-053" },
      ];

  const [specializations, setSpecializations] = useState(initialSpecializations);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Group teachers: MAPEH/SPA specialists first, then others
  const mapehTeachers = activeTeachers.filter((t) => {
    const dept = String(t.department || "").toLowerCase();
    const spec = String(t.specialization || "").toLowerCase();
    return dept.includes("mapeh") || dept.includes("art") || dept.includes("music") ||
           spec.includes("mapeh") || spec.includes("art") || spec.includes("music") || spec.includes("dance");
  });
  const otherTeachers = activeTeachers.filter((t) => !mapehTeachers.some((m) => m.id === t.id));

  const handleNameChange = (index, newName) => {
    setSpecializations((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], name: newName };
      return next;
    });
    setSaveSuccess(false);
  };

  const handleTeacherChange = (index, newTeacherId) => {
    setSpecializations((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], defaultTeacherId: newTeacherId };
      return next;
    });
    setSaveSuccess(false);
  };

  const handleAddStream = () => {
    setSpecializations((prev) => [
      ...prev,
      { name: `Specialization ${prev.length + 1}`, defaultTeacherId: "" },
    ]);
    setSaveSuccess(false);
  };

  const handleRemoveStream = (index) => {
    if (specializations.length <= 1) return;
    setSpecializations((prev) => prev.filter((_, i) => i !== index));
    setSaveSuccess(false);
  };

  const handleResetDefaults = () => {
    setSpecializations([
      { name: "Media Arts", defaultTeacherId: "EMP-2026-051" },
      { name: "Dance Arts", defaultTeacherId: "EMP-2026-052" },
      { name: "Instrumental Music", defaultTeacherId: "EMP-2026-053" },
    ]);
    setSaveSuccess(false);
  };

  // Check duplicate teachers among configured defaults
  const teacherIds = specializations.map((s) => s.defaultTeacherId).filter(Boolean);
  const hasDuplicateDefaults = new Set(teacherIds).size !== teacherIds.length;
  const hasEmptyNames = specializations.some((s) => !s.name.trim());

  const handleSave = () => {
    if (hasEmptyNames || hasDuplicateDefaults) return;
    onSave({
      requiredCount: specializations.length,
      specializations: specializations.map((s) => ({
        name: s.name.trim(),
        defaultTeacherId: s.defaultTeacherId || "",
      })),
    });
    setSaveSuccess(true);
    setTimeout(() => setSaveSuccess(false), 3000);
  };

  return (
    <div style={{ display: "grid", gap: 16 }}>
      <div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
          <h3 style={{ margin: 0, color: "#1f2c6f", fontSize: 16, fontWeight: 700 }}>
            SPA Specialization Curriculum Setup
          </h3>
          <span
            style={{
              padding: "2px 8px",
              borderRadius: 99,
              background: "#ede9fe",
              color: "#6d28d9",
              fontSize: 12,
              fontWeight: 700,
            }}
          >
            {specializations.length} Streams Active
          </span>
        </div>
        <p style={{ margin: 0, color: "#64748b", fontSize: 12, lineHeight: 1.5 }}>
          Under DepEd Special Program in the Arts (SPA), multiple specialization arts streams run concurrently during the single scheduled SPA Specialization period. Configure your school's specialization streams and preferred default faculty below.
        </p>
      </div>

      <div
        style={{
          background: "#faf5ff",
          border: "1px solid #e9d5ff",
          borderRadius: 10,
          padding: "12px 14px",
          display: "flex",
          gap: 10,
          alignItems: "flex-start",
        }}
      >
        <div style={{ fontSize: 12, color: "#581c87", lineHeight: 1.4 }}>
          <strong>Zero Double-Booking Guarantee:</strong> When auto-generating or manually plotting schedules, each stream is allocated a distinct teacher. The generator checks both slot busy-states across all sections and teacher restrictions so no teacher is double-booked.
        </div>
      </div>

      <div style={{ display: "grid", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: "#1e293b" }}>Specialization Streams & Faculty:</span>
          <button
            type="button"
            onClick={handleAddStream}
            style={{
              padding: "5px 12px",
              borderRadius: 6,
              background: "#7c3aed",
              border: "none",
              color: "#ffffff",
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              gap: 4,
            }}
          >
            + Add Stream
          </button>
        </div>

        {specializations.map((stream, idx) => (
          <div
            key={idx}
            style={{
              padding: "12px 14px",
              borderRadius: 10,
              border: "1px solid #e2e8f0",
              background: "#ffffff",
              display: "grid",
              gap: 8,
              boxShadow: "0 1px 3px rgba(0,0,0,0.04)",
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: "#7c3aed", textTransform: "uppercase", letterSpacing: "0.5px" }}>
                Stream #{idx + 1}
              </span>
              {specializations.length > 1 && (
                <button
                  type="button"
                  onClick={() => handleRemoveStream(idx)}
                  style={{
                    padding: "3px 8px",
                    borderRadius: 4,
                    background: "#fef2f2",
                    border: "1px solid #fecaca",
                    color: "#dc2626",
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                  title="Remove this stream"
                >
                  ✕ Remove
                </button>
              )}
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1.3fr", gap: 10 }}>
              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#475569", marginBottom: 3 }}>
                  Stream Name
                </label>
                <input
                  type="text"
                  value={stream.name}
                  onChange={(e) => handleNameChange(idx, e.target.value)}
                  placeholder="e.g. Media Arts, Dance Arts"
                  style={{
                    width: "100%",
                    padding: "7px 10px",
                    borderRadius: 6,
                    border: "1px solid #cbd5e1",
                    fontSize: 12,
                    fontWeight: 600,
                    color: "#1e293b",
                    boxSizing: "border-box",
                  }}
                />
              </div>

              <div>
                <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#475569", marginBottom: 3 }}>
                  Default Assigned Faculty
                </label>
                <select
                  value={stream.defaultTeacherId}
                  onChange={(e) => handleTeacherChange(idx, e.target.value)}
                  style={{
                    width: "100%",
                    padding: "7px 10px",
                    borderRadius: 6,
                    border: "1px solid #cbd5e1",
                    fontSize: 12,
                    color: "#1e293b",
                    boxSizing: "border-box",
                  }}
                >
                  <option value="">-- Auto-Assign Available Faculty --</option>
                  <optgroup label="MAPEH / Arts Specialists (Recommended)">
                    {mapehTeachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} {t.specialization ? `(${t.specialization})` : `(${t.department || "MAPEH"})`}
                      </option>
                    ))}
                  </optgroup>
                  <optgroup label="Other Faculty">
                    {otherTeachers.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.department || "General"})
                      </option>
                    ))}
                  </optgroup>
                </select>
              </div>
            </div>
          </div>
        ))}
      </div>

      {hasDuplicateDefaults && (
        <div style={{ padding: "8px 12px", borderRadius: 6, background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", fontSize: 12 }}>
          Notice: The same default teacher is selected for multiple streams. While auto-generation will automatically pick an alternative teacher to avoid double-booking, it is recommended to assign distinct default teachers.
        </div>
      )}

      {hasEmptyNames && (
        <div style={{ padding: "8px 12px", borderRadius: 6, background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", fontSize: 12 }}>
          Error: All stream names must be filled out before saving.
        </div>
      )}

      {saveSuccess && (
        <div style={{ padding: "8px 12px", borderRadius: 6, background: "#f0fdf4", border: "1px solid #bbf7d0", color: "#166534", fontSize: 12, fontWeight: 700 }}>
          ✓ SPA Specialization configuration saved successfully!
        </div>
      )}

      <div style={{ display: "flex", gap: 10, justifyContent: "space-between", marginTop: 8 }}>
        <button
          type="button"
          onClick={handleResetDefaults}
          style={{
            padding: "8px 14px",
            borderRadius: 6,
            background: "#f1f5f9",
            border: "1px solid #cbd5e1",
            color: "#475569",
            fontSize: 12,
            fontWeight: 600,
            cursor: "pointer",
          }}
        >
          Reset to 3 Streams Default
        </button>

        <button
          type="button"
          onClick={handleSave}
          disabled={hasEmptyNames}
          style={{
            padding: "8px 20px",
            borderRadius: 6,
            background: hasEmptyNames ? "#cbd5e1" : "linear-gradient(135deg, #7c3aed, #4f46e5)",
            border: "none",
            color: "#ffffff",
            fontSize: 13,
            fontWeight: 700,
            cursor: hasEmptyNames ? "not-allowed" : "pointer",
            boxShadow: hasEmptyNames ? "none" : "0 4px 12px rgba(124, 58, 237, 0.3)",
          }}
        >
          Save SPA Configuration
        </button>
      </div>
    </div>
  );
}

export function SpaBreakoutModal({
  open,
  modalData,
  onClose,
  activeTeachers = [],
  teacherBusyBySlot = new Map(),
  teacherLoadMap = null,
  sectionsById = new Map(),
  facultyById = new Map(),
  subjectsById = new Map(),
  config = {},
  onApply,
  onRemove,
}) {
  if (!open || !modalData) return null;

  const { section, slot, cellKey, subjectId, assignment } = modalData;
  const subject = subjectsById.get(subjectId);
  const subjectName = subject?.subjectName || subject?.subjectCode || "Specialization Breakout";

  // Initial streams from assignment, subject definition, or config
  const defaultStreams = getSubjectBreakoutStreams(subject, config);

  const getInitialStreams = () => {
    if (assignment?.breakoutAssignments && Array.isArray(assignment.breakoutAssignments) && assignment.breakoutAssignments.length > 0) {
      return assignment.breakoutAssignments.map((b, idx) => ({
        id: `stream-${idx}-${Date.now()}`,
        name: b.stream || `Specialization ${idx + 1}`,
        teacherId: b.teacherId || "",
      }));
    }

    const assignedIds = new Set();
    return defaultStreams.map((s, idx) => {
      let tId = "";
      if (s.defaultTeacherId && !assignedIds.has(s.defaultTeacherId)) {
        const busySec = teacherBusyBySlot.get(s.defaultTeacherId)?.get(slot.id);
        const isBusyElsewhere = busySec && busySec !== section.id;
        const tObj = facultyById.get(s.defaultTeacherId);
        const isRestricted = tObj ? matchesUnavailablePeriod(slot, tObj.unavailablePeriods) : false;
        if (!isBusyElsewhere && !isRestricted) {
          tId = s.defaultTeacherId;
          assignedIds.add(tId);
        }
      }
      return {
        id: `stream-${idx}-${Date.now()}`,
        name: s.name,
        teacherId: tId,
      };
    });
  };

  const [streams, setStreams] = useState(getInitialStreams);

  // Group teachers into qualified specialists and other faculty
  const qualifiedTeachers = activeTeachers.filter((t) => doesTeacherMatchSubject(t, subject));
  const otherTeachers = activeTeachers.filter((t) => !qualifiedTeachers.some((m) => m.id === t.id));

  const handleStreamNameChange = (index, newName) => {
    setStreams((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], name: newName };
      return next;
    });
  };

  const handleStreamTeacherChange = (index, newTeacherId) => {
    setStreams((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], teacherId: newTeacherId };
      return next;
    });
  };

  const handleAddStream = () => {
    setStreams((prev) => [
      ...prev,
      {
        id: `stream-${prev.length}-${Date.now()}`,
        name: `Specialization ${prev.length + 1}`,
        teacherId: "",
      },
    ]);
  };

  const handleRemoveStream = (index) => {
    if (streams.length <= 1) return;
    setStreams((prev) => prev.filter((_, i) => i !== index));
  };

  // Validation
  const selectedTeacherIds = streams.map((s) => s.teacherId).filter(Boolean);
  const hasDuplicates = new Set(selectedTeacherIds).size !== selectedTeacherIds.length;
  const allStreamsHaveTeacher = streams.every((s) => !!s.teacherId);
  const allStreamNamesValid = streams.every((s) => s.name.trim().length > 0);

  // Check double-booking across sections for each stream
  const doubleBookedStreams = streams.map((s, idx) => {
    if (!s.teacherId) return null;
    const busySecId = teacherBusyBySlot.get(s.teacherId)?.get(slot.id);
    if (busySecId && busySecId !== section.id) {
      const busySec = sectionsById.get(busySecId);
      const tObj = facultyById.get(s.teacherId);
      return {
        streamName: s.name,
        teacherName: tObj?.name || s.teacherId,
        sectionName: busySec?.name || busySecId,
      };
    }
    return null;
  }).filter(Boolean);

  const canApply = allStreamsHaveTeacher && allStreamNamesValid && !hasDuplicates && doubleBookedStreams.length === 0;

  const handleApplyClick = () => {
    if (!canApply) return;

    const breakoutAssignments = streams.map((s) => {
      const t = facultyById.get(s.teacherId) || activeTeachers.find((item) => item.id === s.teacherId);
      return {
        stream: s.name.trim(),
        teacherId: s.teacherId,
        teacherName: t?.name || s.teacherId,
      };
    });

    const primaryTeacherId = breakoutAssignments[0].teacherId;
    const coTeacherIds = breakoutAssignments.slice(1).map((b) => b.teacherId);
    const breakoutNote = breakoutAssignments.map((b) => `${b.stream.toUpperCase()} – ${b.teacherName}`).join("; ");

    onApply({
      primaryTeacherId,
      coTeacherIds,
      breakoutAssignments,
      breakoutNote,
    });
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 99999,
        background: "rgba(15, 23, 42, 0.65)",
        backdropFilter: "blur(4px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 20,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{
          background: "#ffffff",
          borderRadius: 16,
          boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
          width: "100%",
          maxWidth: 680,
          maxHeight: "90vh",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        {/* Header */}
        <div
          style={{
            padding: "18px 24px",
            background: "linear-gradient(135deg, #1e1b4b 0%, #312e81 100%)",
            color: "#ffffff",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: "#ffffff" }}>
                {subjectName} Breakout Assignment
              </h2>
            </div>
            <div style={{ display: "flex", gap: 8, fontSize: 12, color: "#c7d2fe" }}>
              <span style={{ fontWeight: 600 }}>{section.name} (Grade {section.grade})</span>
              <span>•</span>
              <span>{slot.label} ({slot.startTime} – {slot.endTime})</span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            style={{
              background: "rgba(255, 255, 255, 0.15)",
              border: "none",
              color: "#ffffff",
              width: 32,
              height: 32,
              borderRadius: "50%",
              fontSize: 16,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            ✕
          </button>
        </div>

        {/* Info Banner */}
        <div style={{ padding: "12px 24px", background: "#f8fafc", borderBottom: "1px solid #e2e8f0" }}>
          <p style={{ margin: 0, fontSize: 12, color: "#475569", lineHeight: 1.45 }}>
            Under DepEd curriculum guidelines, this subject divides into concurrent streams running simultaneously in this period. Assign <strong>one distinct teacher per stream</strong>. Double-booking between streams or across sections is strictly blocked.
          </p>
        </div>

        {/* Body */}
        <div style={{ padding: "20px 24px", overflowY: "auto", flex: 1, display: "grid", gap: 14 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <span style={{ fontSize: 13, fontWeight: 700, color: "#1e293b" }}>
              Specialization Streams ({streams.length} Total):
            </span>
            <button
              type="button"
              onClick={handleAddStream}
              style={{
                padding: "5px 12px",
                borderRadius: 6,
                background: "#f3e8ff",
                border: "1px solid #d8b4fe",
                color: "#7e22ce",
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              + Add Stream
            </button>
          </div>

          {streams.map((stream, idx) => (
            <div
              key={stream.id || idx}
              style={{
                padding: "12px 14px",
                borderRadius: 10,
                border: "1px solid #e2e8f0",
                background: "#fafafa",
                display: "grid",
                gap: 8,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span style={{ fontSize: 11, fontWeight: 700, color: "#6366f1", textTransform: "uppercase" }}>
                  Stream #{idx + 1}
                </span>
                {streams.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleRemoveStream(idx)}
                    style={{
                      padding: "2px 8px",
                      borderRadius: 4,
                      background: "#fef2f2",
                      border: "1px solid #fecaca",
                      color: "#dc2626",
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: "pointer",
                    }}
                  >
                    ✕ Remove
                  </button>
                )}
              </div>

              <div style={{ display: "grid", gridTemplateColumns: "1fr 1.4fr", gap: 10 }}>
                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#475569", marginBottom: 3 }}>
                    Stream Name
                  </label>
                  <input
                    type="text"
                    value={stream.name}
                    onChange={(e) => handleStreamNameChange(idx, e.target.value)}
                    placeholder="e.g. Media Arts, Dance Arts"
                    style={{
                      width: "100%",
                      padding: "7px 10px",
                      borderRadius: 6,
                      border: "1px solid #cbd5e1",
                      fontSize: 12,
                      fontWeight: 600,
                      color: "#1e293b",
                      boxSizing: "border-box",
                    }}
                  />
                </div>

                <div>
                  <label style={{ display: "block", fontSize: 11, fontWeight: 600, color: "#475569", marginBottom: 3 }}>
                    Assigned Teacher
                  </label>
                  <select
                    value={stream.teacherId}
                    onChange={(e) => handleStreamTeacherChange(idx, e.target.value)}
                    style={{
                      width: "100%",
                      padding: "7px 10px",
                      borderRadius: 6,
                      border: "1px solid #cbd5e1",
                      fontSize: 12,
                      color: "#1e293b",
                      boxSizing: "border-box",
                    }}
                  >
                    <option value="">-- Select Teacher --</option>
                    <optgroup label={`${subject?.subjectName || "Subject"} Specialists`}>
                      {qualifiedTeachers.map((t) => {
                        const isUsedInOtherStream = streams.some((s, si) => si !== idx && s.teacherId === t.id);
                        const busySecId = teacherBusyBySlot.get(t.id)?.get(slot.id);
                        const isDoubleBooked = busySecId && busySecId !== section.id;
                        const isRestricted = matchesUnavailablePeriod(slot, t.unavailablePeriods);
                        const isDisabled = isUsedInOtherStream || isDoubleBooked || isRestricted;

                        let note = "";
                        if (isUsedInOtherStream) {
                          const otherS = streams.find((s, si) => si !== idx && s.teacherId === t.id);
                          note = `Selected in ${otherS?.name || "another stream"}`;
                        } else if (isDoubleBooked) {
                          note = `Double-booked in ${sectionsById.get(busySecId)?.name || busySecId}`;
                        } else if (isRestricted) {
                          note = "Unavailable / Restricted";
                        }

                        const loadRow = teacherLoadMap && typeof teacherLoadMap.get === "function" ? teacherLoadMap.get(String(t.id)) : null;
                        const loadTag = loadRow
                          ? ` [${loadRow.totalHours}h/${loadRow.maxTeachingContactHours}h${loadRow.totalHours > loadRow.maxTeachingContactHours + 0.05 ? " OVERLOAD" : loadRow.totalHours >= loadRow.maxTeachingContactHours - 2 ? " Near Limit" : ""}]`
                          : "";

                        return (
                          <option key={t.id} value={t.id} disabled={isDisabled}>
                            {t.name} {t.specialization ? `(${t.specialization})` : ""}{loadTag} {note ? `— [${note}]` : ""}
                          </option>
                        );
                      })}
                    </optgroup>
                    <optgroup label="Other Faculty">
                      {otherTeachers.map((t) => {
                        const isUsedInOtherStream = streams.some((s, si) => si !== idx && s.teacherId === t.id);
                        const busySecId = teacherBusyBySlot.get(t.id)?.get(slot.id);
                        const isDoubleBooked = busySecId && busySecId !== section.id;
                        const isRestricted = matchesUnavailablePeriod(slot, t.unavailablePeriods);
                        const isDisabled = isUsedInOtherStream || isDoubleBooked || isRestricted;

                        let note = "";
                        if (isUsedInOtherStream) {
                          const otherS = streams.find((s, si) => si !== idx && s.teacherId === t.id);
                          note = `Selected in ${otherS?.name || "another stream"}`;
                        } else if (isDoubleBooked) {
                          note = `Double-booked in ${sectionsById.get(busySecId)?.name || busySecId}`;
                        } else if (isRestricted) {
                          note = "Unavailable / Restricted";
                        }

                        const loadRow = teacherLoadMap && typeof teacherLoadMap.get === "function" ? teacherLoadMap.get(String(t.id)) : null;
                        const loadTag = loadRow
                          ? ` [${loadRow.totalHours}h/${loadRow.maxTeachingContactHours}h${loadRow.totalHours > loadRow.maxTeachingContactHours + 0.05 ? " OVERLOAD" : loadRow.totalHours >= loadRow.maxTeachingContactHours - 2 ? " Near Limit" : ""}]`
                          : "";

                        return (
                          <option key={t.id} value={t.id} disabled={isDisabled}>
                            {t.name} ({t.department || "Faculty"}){loadTag} {note ? `— [${note}]` : ""}
                          </option>
                        );
                      })}
                    </optgroup>
                  </select>
                </div>
              </div>
            </div>
          ))}

          {/* Real-time Status / Validation Messages */}
          {hasDuplicates && (
            <div style={{ padding: "8px 12px", borderRadius: 6, background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", fontSize: 12, fontWeight: 600 }}>
              Duplicate Teacher Error: Each specialization stream must have a different teacher during this period.
            </div>
          )}

          {doubleBookedStreams.length > 0 && (
            <div style={{ padding: "8px 12px", borderRadius: 6, background: "#fef2f2", border: "1px solid #fecaca", color: "#b91c1c", fontSize: 12, fontWeight: 600 }}>
              Double-Booking Detected: {doubleBookedStreams.map((d) => `${d.teacherName} (${d.streamName}) is already teaching ${d.sectionName} at this time.`).join(" ")}
            </div>
          )}

          {!allStreamsHaveTeacher && (
            <div style={{ padding: "8px 12px", borderRadius: 6, background: "#fffbeb", border: "1px solid #fef3c7", color: "#b45309", fontSize: 12, fontWeight: 600 }}>
              Please assign a dedicated teacher to each of the {streams.length} specialization streams.
            </div>
          )}

          {canApply && (
            <div style={{ padding: "8px 12px", borderRadius: 6, background: "#f0fdf4", border: "1px solid #bbf7d0", color: "#166534", fontSize: 12, fontWeight: 700 }}>
              ✓ All {streams.length} streams assigned with distinct, conflict-free faculty. Ready to apply!
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            padding: "16px 24px",
            background: "#f8fafc",
            borderTop: "1px solid #e2e8f0",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
          }}
        >
          {assignment ? (
            <button
              type="button"
              onClick={onRemove}
              style={{
                padding: "8px 16px",
                borderRadius: 6,
                background: "#fef2f2",
                border: "1px solid #fecaca",
                color: "#dc2626",
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer",
              }}
            >
              Clear Assignment
            </button>
          ) : <div />}

          <div style={{ display: "flex", gap: 10 }}>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: "8px 16px",
                borderRadius: 6,
                background: "#ffffff",
                border: "1px solid #cbd5e1",
                color: "#475569",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleApplyClick}
              disabled={!canApply}
              style={{
                padding: "8px 20px",
                borderRadius: 6,
                background: canApply ? "linear-gradient(135deg, #4f46e5, #7c3aed)" : "#cbd5e1",
                border: "none",
                color: "#ffffff",
                fontSize: 13,
                fontWeight: 700,
                cursor: canApply ? "pointer" : "not-allowed",
                boxShadow: canApply ? "0 4px 12px rgba(79, 70, 229, 0.3)" : "none",
              }}
            >
              Apply Breakout Assignment ({streams.length} Teachers)
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
