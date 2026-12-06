/**
 * @file features/dashboard/school-profile/PreviewComponents.js
 * @module dashboard/school-profile/PreviewComponents
 * @description Live DepEd letterhead preview, signatories block preview, and interactive bell visualizer.
 */

import React, { useState } from "react";
import {
  DepEdOfficialSeal,
  SchoolOfficialSeal,
  BagongPilipinasLogo,
  DepEdWordmarkLogo,
} from "../../../components/common/DepEdSeals";
import {
  getLevelBranding,
  getOrdinalPeriodLabel,
  clampPeriodDuration,
  clampBreakDuration,
  parseTimeStrToMins,
  DEFAULT_SIGNATORIES_BY_LEVEL,
  isBreakDropAllowed,
} from "./defaults";

export function SectionBlock({ title, children }) {
  return (
    <div style={{ border: "1px solid #e3e7ef", borderRadius: 12, padding: 14, marginBottom: 16, background: "#fbfcff" }}>
      <h3 style={{ margin: "0 0 12px", color: "#1f2c6f", fontSize: 15 }}>{title}</h3>
      {children}
    </div>
  );
}

export function BreakCard({ title, config, onChange, maxPeriods = 9, disabledSlots = [] }) {
  const isEnabled = config?.enabled ?? true;
  const dur = config?.duration ?? 15;
  const durNum = Number(dur);
  const isDurInvalid = dur === "" || !Number.isFinite(durNum) || durNum < 5 || durNum > 90;
  const afterP = Math.min(maxPeriods, Math.max(1, config?.afterPeriod ?? 2));
  const slotOptions = Array.from({ length: maxPeriods }, (_, idx) => idx + 1);
  const disabledSet = new Set(disabledSlots);

  return (
    <div style={{ border: "1px solid #e3e7ef", borderRadius: 10, padding: 12, background: isEnabled ? "#ffffff" : "#f8fafc" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: isEnabled ? 8 : 4 }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: "#1f2c6f" }}>{title}</span>
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: "#334155", cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={isEnabled}
            onChange={(e) => onChange({ ...config, enabled: e.target.checked })}
          />
          Enabled
        </label>
      </div>

      {isEnabled ? (
        <div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <Field label="Duration (mins)">
              <input
                type="number"
                min={5}
                max={90}
                value={dur}
                onChange={(e) => {
                  const raw = e.target.value;
                  onChange({ ...config, duration: raw === "" ? "" : Number(raw) });
                }}
                onBlur={(e) => {
                  const clamped = clampBreakDuration(e.target.value);
                  if (Number(e.target.value) !== clamped) {
                    onChange({ ...config, duration: clamped });
                  }
                }}
                className="tt-input" style={{ border: isDurInvalid ? "1.5px solid #dc2626" : "1px solid #cfd7ef",
                  background: isDurInvalid ? "#fef2f2" : "#ffffff",
                }}
              />
            </Field>

            <Field label="Placement">
              <select
                value={afterP}
                onChange={(e) => {
                  const val = Math.min(maxPeriods, Math.max(1, Number(e.target.value) || 1));
                  onChange({ ...config, afterPeriod: val });
                }}
                className="tt-input"
              >
                {slotOptions.map((slot) => (
                  <option key={slot} value={slot} disabled={disabledSet.has(slot) && slot !== afterP}>
                    After {getOrdinalPeriodLabel(slot)}
                    {disabledSet.has(slot) && slot !== afterP ? " (Out of order)" : ""}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {isDurInvalid && (
            <div style={{ marginTop: 4, fontSize: 10.5, fontWeight: 700, color: "#dc2626" }}>
              Break duration must be between 5 and 90 minutes.
            </div>
          )}
        </div>
      ) : (
        <p style={{ margin: 0, color: "#8a96b6", fontSize: 12 }}>Break disabled for this session.</p>
      )}
    </div>
  );
}

export function CheckboxRule({ label, description, checked, onChange }) {
  return (
    <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer" }}>
      <input
        type="checkbox"
        checked={checked ?? false}
        onChange={(e) => onChange(e.target.checked)}
        style={{ marginTop: 3 }}
      />
      <div>
        <span style={{ color: "#1f2c6f", fontSize: 13, fontWeight: 700 }}>{label}</span>
        <p style={{ margin: "2px 0 0", color: "#5d698d", fontSize: 12 }}>{description}</p>
      </div>
    </label>
  );
}

export function Field({ label, children }) {
  return (
    <label style={{ display: "grid", gap: 4 }}>
      <span style={{ margin: 0, color: "#5f6b90", fontSize: 12, fontWeight: 600 }}>{label}</span>
      {children}
    </label>
  );
}

export function inputStyle() {
  return {
    width: "100%",
    height: 36,
    border: "1px solid #cfd7ef",
    borderRadius: 9,
    padding: "0 10px",
    fontSize: 13,
    color: "#1f2c6f",
    boxSizing: "border-box",
    background: "#ffffff",
  };
}

export function selectStyle() {
  return {
    ...inputStyle(),
    appearance: "none",
  };
}

export function subTabButtonStyle(active) {
  return {
    border: active ? "1.5px solid #3B4197" : "1px solid #dce5ff",
    background: active ? "#3B4197" : "#ffffff",
    color: active ? "#ffffff" : "#475569",
    borderRadius: 10,
    padding: "9px 15px",
    fontSize: 13,
    fontWeight: active ? 700 : 600,
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: 7,
    boxShadow: active ? "0 4px 12px rgba(59, 65, 151, 0.2)" : "0 1px 3px rgba(0,0,0,0.02)",
    transition: "all 0.15s ease",
  };
}

export function levelPillStyle(active) {
  return {
    border: "none",
    background: active ? "#3B4197" : "transparent",
    color: active ? "#ffffff" : "#4d5a84",
    borderRadius: 8,
    padding: "6px 12px",
    fontSize: 12,
    fontWeight: 700,
    cursor: "pointer",
  };
}

export function sessionTabStyle(active) {
  return {
    border: "none",
    background: active ? "#ffffff" : "transparent",
    color: active ? "#2c3886" : "#5d698d",
    borderRadius: 999,
    padding: "6px 16px",
    fontSize: 13,
    fontWeight: active ? 700 : 500,
    cursor: "pointer",
    boxShadow: active ? "0 2px 6px rgba(44, 56, 134, 0.15)" : "none",
  };
}

export function dayPillStyle(isActiveSession, isOtherSession) {
  if (isActiveSession) {
    return {
      border: "1.5px solid #1d4ed8",
      background: "#2563eb",
      color: "#ffffff",
      borderRadius: 999,
      padding: "6px 18px",
      fontSize: 13,
      fontWeight: 700,
      cursor: "pointer",
      boxShadow: "0 2px 6px rgba(37, 99, 235, 0.25)",
      transition: "all 0.15s ease",
    };
  }

  if (isOtherSession) {
    return {
      border: "1.5px solid #0891b2",
      background: "#ecfeff",
      color: "#0e7490",
      borderRadius: 999,
      padding: "6px 18px",
      fontSize: 13,
      fontWeight: 700,
      cursor: "pointer",
      transition: "all 0.15s ease",
    };
  }

  // Not selected (off day) - greyed out
  return {
    border: "1px solid #cbd5e1",
    background: "#f1f5f9",
    color: "#94a3b8",
    borderRadius: 999,
    padding: "6px 18px",
    fontSize: 13,
    fontWeight: 500,
    cursor: "pointer",
    opacity: 0.85,
    transition: "all 0.15s ease",
  };
}

export function primaryActionStyle(variant = "primary") {
  const isSuccess = variant === "success";
  return {
    border: "none",
    background: isSuccess ? "#16a34a" : "#3B4197",
    color: "#ffffff",
    borderRadius: 10,
    minHeight: 48,
    padding: "12px 26px",
    fontSize: 14,
    fontWeight: 700,
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    boxShadow: isSuccess ? "0 4px 14px rgba(22, 163, 74, 0.28)" : "0 4px 14px rgba(59, 65, 151, 0.28)",
    transition: "all 0.18s ease",
  };
}

export function BellTimelineVisualizer({
  levelConfig,
  activeSession,
  activeLevel,
  onBreakMove,
  onApplyPreset,
  onSyncOperatingHours,
  onAdjustStartTime,
}) {
  const sessionConfig = levelConfig?.sessions?.[activeSession] || {};
  const startTimeStr = levelConfig?.schoolStartTime || "07:30";
  const duration = clampPeriodDuration(sessionConfig.duration);
  const periodCount = Math.max(1, Math.min(10, Number(sessionConfig.manualPeriodCount || levelConfig?.manualPeriodCount) || 8));
  const breaks = sessionConfig.breaks || {};
  const constraints = levelConfig?.constraints || {};

  const [draggedBreakKey, setDraggedBreakKey] = useState(null);
  const [hoveredPeriodNum, setHoveredPeriodNum] = useState(null);

  const [startH, startM] = (startTimeStr || "07:30").split(":").map(Number);
  const parsedStartH = Number.isFinite(startH) ? startH : 7;
  const parsedStartM = Number.isFinite(startM) ? startM : 30;
  let currentMins = parsedStartH * 60 + parsedStartM;
  const dayStartMins = currentMins;

  const formatTime = (totalMins) => {
    let hrs = Math.floor(totalMins / 60) % 24;
    let mins = totalMins % 60;
    const ampm = hrs >= 12 ? "PM" : "AM";
    let displayH = hrs % 12;
    if (displayH === 0) displayH = 12;
    const strH = String(displayH).padStart(2, "0");
    const strM = String(mins).padStart(2, "0");
    return `${strH}:${strM} ${ampm}`;
  };

  const format24Time = (totalMins) => {
    const hrs = Math.floor(totalMins / 60) % 24;
    const mins = totalMins % 60;
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
  };

  const items = [];
  const activeBreaks = [
    { key: "morning", name: "Morning Recess", color: "#b45309", bg: "#fffbeb", border: "#f59e0b", ...(breaks.morning || {}) },
    { key: "lunch", name: "Lunch Break", color: "#b45309", bg: "#fffbeb", border: "#f59e0b", ...(breaks.lunch || {}) },
    { key: "afternoon", name: "Afternoon Break", color: "#b45309", bg: "#fffbeb", border: "#f59e0b", ...(breaks.afternoon || {}) },
  ];

  const lunchAfterPeriod = breaks.lunch?.enabled ? Number(breaks.lunch.afterPeriod) : 4;
  const flagPeriod = constraints.enforceFixedPeriods ? Number(constraints.flagCeremonyPeriod) : null;

  for (let p = 1; p <= periodCount; p++) {
    const periodStart = currentMins;
    const periodEnd = currentMins + duration;
    items.push({
      type: "period",
      num: p,
      label: getOrdinalPeriodLabel(p),
      duration,
      startMins: periodStart,
      endMins: periodEnd,
      startTimeStr: formatTime(periodStart),
      endTimeStr: formatTime(periodEnd),
    });
    currentMins = periodEnd;

    activeBreaks.forEach((brk) => {
      if (brk.enabled && Number(brk.afterPeriod) === p) {
        const brkDuration = clampBreakDuration(brk.duration);
        const brkStart = currentMins;
        const brkEnd = currentMins + brkDuration;
        items.push({
          type: "break",
          key: brk.key,
          name: brk.name,
          duration: brkDuration,
          startMins: brkStart,
          endMins: brkEnd,
          afterPeriod: p,
          startTimeStr: formatTime(brkStart),
          endTimeStr: formatTime(brkEnd),
          color: brk.color,
          bg: brk.bg,
          border: brk.border,
        });
        currentMins = brkEnd;
      }
    });
  }

  const dayEndMins = currentMins;
  const totalScheduleMins = Math.max(1, dayEndMins - dayStartMins);
  const totalInstructionalMins = periodCount * duration;
  const totalBreakMins = totalScheduleMins - totalInstructionalMins;
  const efficiencyRatio = Math.round((totalInstructionalMins / totalScheduleMins) * 100);

  const dayMap = levelConfig?.dayAssignments || {};
  const regDaysCount = Object.values(dayMap).filter((v) => v === "regular").length;
  const shortDaysCount = Object.values(dayMap).filter((v) => v === "shortened").length;
  const regPeriodsCount = Number(levelConfig?.sessions?.regular?.manualPeriodCount || levelConfig?.manualPeriodCount) || 8;
  const shortPeriodsCount = Number(levelConfig?.sessions?.shortened?.manualPeriodCount || levelConfig?.manualPeriodCount) || 6;
  const regDurMins = clampPeriodDuration(levelConfig?.sessions?.regular?.duration);
  const shortDurMins = clampPeriodDuration(levelConfig?.sessions?.shortened?.duration || 45);
  const weeklyPeriodsTotal = regDaysCount * regPeriodsCount + shortDaysCount * shortPeriodsCount;
  const weeklyContactHrs = Math.round(((regDaysCount * regPeriodsCount * regDurMins + shortDaysCount * shortPeriodsCount * shortDurMins) / 60) * 10) / 10;

  return (
    <div
      style={{
        border: "1px solid #dce5ff",
        borderRadius: 14,
        padding: 18,
        background: "#ffffff",
        boxShadow: "0 4px 14px rgba(31, 44, 111, 0.05)",
      }}
    >
      {/* Header: Interactive Period Timeline */}
      <div style={{ marginBottom: 10, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <h4 style={{ margin: 0, color: "#1f2c6f", fontSize: 15, fontWeight: 800 }}>
            Interactive Period Schedule
          </h4>
          <span style={{ fontSize: 11, fontWeight: 700, color: "#1e40af", background: "#eff6ff", border: "1px solid #bfdbfe", padding: "2px 8px", borderRadius: 6 }}>
            {activeLevel.toUpperCase()} • {activeSession === "regular" ? "Regular Session" : "Shortened Session"} ({periodCount} Periods)
          </span>
        </div>
        <span style={{ fontSize: 11.5, color: "#64748b" }}>
          {formatTime(dayStartMins)} – {formatTime(dayEndMins)} • Drag or use arrows (▲/▼) to reposition breaks
        </span>
      </div>

      {/* Weekly Capacity & Timeline Color Legend */}
      <div
        style={{
          marginBottom: 12,
          padding: "7px 12px",
          background: "#f8fafc",
          border: "1px solid #e2e8f0",
          borderRadius: 8,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 8,
          fontSize: 11,
          color: "#475569",
        }}
      >
        <div>
          <strong style={{ color: "#1f2c6f" }}>Weekly Capacity:</strong>{" "}
          {regDaysCount}d Regular ({regPeriodsCount}p × {regDurMins}m)
          {shortDaysCount > 0 ? ` + ${shortDaysCount}d Shortened (${shortPeriodsCount}p × ${shortDurMins}m)` : ""}{" "}
          ={" "}
          <strong style={{ color: "#1e40af" }}>
            {weeklyPeriodsTotal} periods/wk ({weeklyContactHrs} contact hrs)
          </strong>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <span style={{ width: 9, height: 9, borderRadius: 3, background: "#eff6ff", border: "1px solid #60a5fa" }} />
            AM Session
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <span style={{ width: 9, height: 9, borderRadius: 3, background: "#f0fdf4", border: "1px solid #4ade80" }} />
            PM Session
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <span style={{ width: 9, height: 9, borderRadius: 3, background: "#fffbeb", border: "1px dashed #f59e0b" }} />
            Breaks ({totalBreakMins}m)
          </span>
        </div>
      </div>

      {/* Overflow Alert if schedule exceeds Daily End Time */}
      {(() => {
        const configuredEndStr = levelConfig?.schoolEndTime || "17:00";
        const [endH, endM] = configuredEndStr.split(":").map(Number);
        const configuredEndMins = (isNaN(endH) ? 17 : endH) * 60 + (isNaN(endM) ? 0 : endM);
        const clashMins = dayEndMins - configuredEndMins;

        if (clashMins > 0) {
          return (
            <div style={{ marginBottom: 12, background: "#fff7ed", border: "1px solid #fdba74", borderRadius: 8, padding: "8px 12px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <span style={{ fontSize: 11.5, color: "#9a3412" }}>
                <strong>Schedule Overflow (+{clashMins} mins):</strong> Schedule finishes at <strong>{formatTime(dayEndMins)}</strong>, exceeding Daily End Time ({formatTime(configuredEndMins)}).
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                {onAdjustStartTime && dayStartMins > 450 && (
                  <button
                    type="button"
                    onClick={() => onAdjustStartTime("07:30")}
                    style={{
                      background: "#ffffff",
                      color: "#9a3412",
                      border: "1px solid #fdba74",
                      borderRadius: 6,
                      padding: "4px 10px",
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Start at 07:30 AM
                  </button>
                )}
                {onSyncOperatingHours && (
                  <button
                    type="button"
                    onClick={() => onSyncOperatingHours(format24Time(dayEndMins))}
                    style={{
                      background: "#ea580c",
                      color: "#ffffff",
                      border: "none",
                      borderRadius: 6,
                      padding: "4px 10px",
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Sync End Time to {formatTime(dayEndMins)}
                  </button>
                )}
              </div>
            </div>
          );
        }
        return null;
      })()}

      {/* Vertical Interactive Periods & Breaks List */}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {items.map((item, idx) => {
          if (item.type === "break") {
            const isBeingDragged = draggedBreakKey === item.key;
            return (
              <div
                key={`break-${item.key}-${idx}`}
                draggable={true}
                onDragStart={(e) => {
                  e.dataTransfer.setData("text/plain", item.key);
                  e.dataTransfer.effectAllowed = "move";
                  setDraggedBreakKey(item.key);
                }}
                onDragEnd={() => {
                  setDraggedBreakKey(null);
                  setHoveredPeriodNum(null);
                }}
                style={{
                  border: isBeingDragged ? "2px solid #d97706" : `1.5px dashed ${item.border || "#f59e0b"}`,
                  background: isBeingDragged ? "#fef3c7" : item.bg || "#fffbeb",
                  borderRadius: 10,
                  padding: "9px 14px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  color: item.color || "#92400e",
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: "grab",
                  opacity: isBeingDragged ? 0.6 : 1,
                  userSelect: "none",
                  transition: "all 0.15s ease",
                }}
                title="Drag to reposition break or click buttons to adjust"
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ cursor: "grab", color: item.color || "#b45309", fontSize: 12, fontWeight: 800 }}>
                    :::
                  </span>
                  <span>{item.name}</span>
                  <span style={{ fontSize: 11, fontWeight: 600, opacity: 0.85 }}>
                    (After {getOrdinalPeriodLabel(item.afterPeriod)})
                  </span>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>
                    {item.startTimeStr} – {item.endTimeStr} ({item.duration}m)
                  </span>

                  <div style={{ display: "inline-flex", gap: 4 }}>
                    <button
                      type="button"
                      disabled={item.afterPeriod <= 1}
                      onClick={() => onBreakMove && onBreakMove(item.key, item.afterPeriod - 1)}
                      style={{
                        border: "1px solid #cbd5e1",
                        background: "#ffffff",
                        borderRadius: 4,
                        padding: "1px 6px",
                        fontSize: 10,
                        fontWeight: 700,
                        cursor: item.afterPeriod <= 1 ? "not-allowed" : "pointer",
                        opacity: item.afterPeriod <= 1 ? 0.4 : 1,
                      }}
                      title="Move break 1 period earlier"
                    >
                      ▲
                    </button>
                    <button
                      type="button"
                      disabled={item.afterPeriod >= periodCount - 1}
                      onClick={() => onBreakMove && onBreakMove(item.key, item.afterPeriod + 1)}
                      style={{
                        border: "1px solid #cbd5e1",
                        background: "#ffffff",
                        borderRadius: 4,
                        padding: "1px 6px",
                        fontSize: 10,
                        fontWeight: 700,
                        cursor: item.afterPeriod >= periodCount - 1 ? "not-allowed" : "pointer",
                        opacity: item.afterPeriod >= periodCount - 1 ? 0.4 : 1,
                      }}
                      title="Move break 1 period later"
                    >
                      ▼
                    </button>
                  </div>
                </div>
              </div>
            );
          }

          const isDropTarget = hoveredPeriodNum === item.num;
          const isMorningPeriod = item.num <= lunchAfterPeriod;
          const isAllowedSlot = isBreakDropAllowed(draggedBreakKey, item.num, breaks);

          let pillStyle = isMorningPeriod
            ? {
              border: isDropTarget
                ? isAllowedSlot ? "2px dashed #2563eb" : "2px dashed #ef4444"
                : "1px solid #bfdbfe",
              background: isDropTarget
                ? isAllowedSlot ? "#dbeafe" : "#fef2f2"
                : "#eff6ff",
              color: isDropTarget && !isAllowedSlot ? "#991b1b" : "#1e40af",
            }
            : {
              border: isDropTarget
                ? isAllowedSlot ? "2px dashed #059669" : "2px dashed #ef4444"
                : "1px solid #bbf7d0",
              background: isDropTarget
                ? isAllowedSlot ? "#bbf7d0" : "#fef2f2"
                : "#f0fdf4",
              color: isDropTarget && !isAllowedSlot ? "#991b1b" : "#15803d",
            };

          if (draggedBreakKey && !isAllowedSlot && !isDropTarget) {
            pillStyle = {
              ...pillStyle,
              opacity: 0.45,
              border: "1.5px dashed #fca5a5",
            };
          }

          const isFlagSlot = item.num === flagPeriod;

          return (
            <div
              key={`period-${item.num}`}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = isAllowedSlot ? "move" : "none";
                setHoveredPeriodNum(item.num);
              }}
              onDragLeave={() => {
                setHoveredPeriodNum(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                const breakKey = e.dataTransfer.getData("text/plain") || draggedBreakKey;
                setHoveredPeriodNum(null);
                setDraggedBreakKey(null);
                if (breakKey && onBreakMove) {
                  onBreakMove(breakKey, item.num);
                }
              }}
              style={{
                ...pillStyle,
                borderRadius: 10,
                padding: "10px 14px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                fontSize: 13,
                fontWeight: 700,
                transition: "all 0.15s ease",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span>{item.label}</span>
                {item.num === 1 && (
                  <span style={{ fontSize: 9.5, fontWeight: 800, background: "#ffffff", color: "#2563eb", border: "1px solid #bfdbfe", padding: "1px 6px", borderRadius: 999 }}>
                    AM Session
                  </span>
                )}
                {item.num === lunchAfterPeriod + 1 && (
                  <span style={{ fontSize: 9.5, fontWeight: 800, background: "#ffffff", color: "#15803d", border: "1px solid #bbf7d0", padding: "1px 6px", borderRadius: 999 }}>
                    PM Session
                  </span>
                )}
                {isFlagSlot ? (
                  <span style={{ fontSize: 10, fontWeight: 700, background: "#dbeafe", color: "#1e40af", padding: "2px 6px", borderRadius: 4 }}>
                    Mon Flag Ceremony / HGP Slot
                  </span>
                ) : null}
              </div>
              <span style={{ fontSize: 12, fontWeight: 600 }}>
                {isDropTarget
                  ? isAllowedSlot
                    ? `Drop break after ${item.label}`
                    : `Cannot drop here (Must keep chronological order)`
                  : `${item.startTimeStr} – ${item.endTimeStr}`}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Backward compatibility alias
export function VisualSchedulePreview(props) {
  return <BellTimelineVisualizer {...props} />;
}

export function LiveLetterheadPreview({ profile, targetLevel = "jhs" }) {
  const isShs = targetLevel === "shs";
  const branding = getLevelBranding(profile, targetLevel);
  const showDepEd = branding.showDepEdSeal !== false;
  const depedLogo = branding.depedSealUrl || branding.depedLogoUrl;

  const levelData = (profile?.signatoriesByLevel && profile?.signatoriesByLevel[targetLevel])
    ? profile.signatoriesByLevel[targetLevel]
    : (DEFAULT_SIGNATORIES_BY_LEVEL[targetLevel] || DEFAULT_SIGNATORIES_BY_LEVEL.jhs);

  const preparedByList = (Array.isArray(levelData.preparedBy) && levelData.preparedBy.length > 0)
    ? levelData.preparedBy
    : (profile?.signatories?.preparedBy || DEFAULT_PROFILE.signatories.preparedBy);
  const conformed = levelData.conformed || profile?.signatories?.conformed || DEFAULT_PROFILE.signatories.conformed;
  const recommending = levelData.recommendingApproval || profile?.signatories?.recommendingApproval || DEFAULT_PROFILE.signatories.recommendingApproval;
  const approved = levelData.approved || profile?.signatories?.approved || DEFAULT_PROFILE.signatories.approved;
  const showConformed = levelData.showConformed !== false && Boolean(conformed?.name?.trim());

  return (
    <div
      style={{
        background: "#ffffff",
        border: "1.5px solid #000",
        borderRadius: 8,
        padding: "20px 24px",
        boxShadow: "0 4px 18px rgba(15, 23, 42, 0.08)",
        position: "relative",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: 10,
          right: 14,
          fontSize: 10,
          fontWeight: 800,
          background: isShs ? "#ecfdf5" : "#eff6ff",
          color: isShs ? "#065f46" : "#1e40af",
          border: isShs ? "1px solid #a7f3d0" : "1px solid #bfdbfe",
          padding: "2px 8px",
          borderRadius: 4,
          letterSpacing: 0.5,
          textTransform: "uppercase",
        }}
      >
        {isShs ? "Senior High School (SHS) Preview" : "Junior High School (JHS) Preview"}
      </div>

      {/* 1. TOP MASTHEAD (Circular Seal + Blackletter Headings) */}
      <div style={{ textAlign: "center", marginBottom: 6, paddingTop: 4 }}>
        {showDepEd && (
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 4 }}>
            {depedLogo ? (
              <img src={depedLogo} alt="DepEd Seal" style={{ width: 48, height: 48, objectFit: "contain", borderRadius: "50%" }} />
            ) : (
              <DepEdOfficialSeal size={48} />
            )}
          </div>
        )}

        <div
          style={{
            fontSize: 13,
            fontFamily: "'Old English Text MT', 'UnifrakturMaguntia', 'Cloister Black', 'Times New Roman', serif",
            fontWeight: 700,
            color: "#000",
            lineHeight: 1.15,
          }}
        >
          Republic of the Philippines
        </div>
        <div
          style={{
            fontSize: 17,
            fontFamily: "'Old English Text MT', 'UnifrakturMaguntia', 'Cloister Black', 'Times New Roman', serif",
            fontWeight: 800,
            color: "#000",
            marginTop: 1,
            lineHeight: 1.15,
          }}
        >
          Department of Education
        </div>

        {/* Region line: included in JHS, omitted in SHS */}
        {!isShs && (
          <div
            style={{
              fontSize: 11.5,
              fontFamily: "Arial, 'Times New Roman', sans-serif",
              fontWeight: 600,
              color: "#111",
              marginTop: 2,
              lineHeight: 1.2,
            }}
          >
            {profile?.region || "Region II – Cagayan Valley"}
          </div>
        )}

        <div
          style={{
            fontSize: 11.5,
            fontFamily: "Arial, 'Times New Roman', sans-serif",
            fontWeight: 600,
            color: "#111",
            marginTop: isShs ? 2 : 1,
            lineHeight: 1.2,
          }}
        >
          {profile?.division || "Schools Division of Nueva Vizcaya"}
        </div>

        <div
          style={{
            fontSize: 13,
            fontFamily: "Arial, 'Times New Roman', sans-serif",
            fontWeight: isShs ? 700 : 800,
            color: "#000",
            marginTop: 2,
            lineHeight: 1.2,
            textTransform: isShs ? "none" : "uppercase",
          }}
        >
          {isShs
            ? (profile?.schoolName || "Diadi National High School")
            : (profile?.schoolName || "DIADI NATIONAL HIGH SCHOOL").toUpperCase()}
        </div>

        {/* Both after header is a horizontal line */}
        <hr style={{ border: "none", borderTop: "1.5px solid #000", margin: "10px 0 8px 0" }} />

        {/* Document Program Title & Metadata */}
        <div
          style={{
            fontFamily: "Georgia, 'Times New Roman', serif",
            fontWeight: 800,
            fontSize: 13.5,
            letterSpacing: 0.8,
            color: "#000",
            textTransform: "uppercase",
            lineHeight: 1.15,
          }}
        >
          CLASSROOM PROGRAM
        </div>
        <div
          style={{
            fontFamily: "Georgia, 'Times New Roman', serif",
            fontWeight: 700,
            fontSize: 11,
            color: "#222",
            marginTop: 2,
            lineHeight: 1.15,
          }}
        >
          S.Y. {profile?.academicYear || "2026 - 2027"}
        </div>
        <div
          style={{
            fontFamily: "Arial, sans-serif",
            fontWeight: 800,
            fontSize: 14,
            letterSpacing: 0.6,
            color: "#000",
            textTransform: "uppercase",
            marginTop: 3,
            lineHeight: 1.15,
          }}
        >
          {isShs ? "11 STEM - ALBERT EINSTEIN" : "7 ALBERT EINSTEIN"}
        </div>
      </div>

      {/* 2. DOCUMENT BODY MOCKUP */}
      <div
        style={{
          border: "1px dashed #cbd5e1",
          borderRadius: 6,
          background: "#f8fafc",
          padding: "8px 12px",
          marginBottom: 12,
          fontSize: 10,
          color: "#64748b",
          textAlign: "center",
        }}
      >
        <span style={{ fontWeight: 700, color: "#1e293b" }}>[Timetable Grid / Teaching Load Schedule]</span>
        <div style={{ display: "flex", justifyContent: "space-around", marginTop: 4, fontSize: 9.5 }}>
          <span>07:30 - 08:30 English</span>
          <span>08:30 - 09:30 Mathematics</span>
          <span>09:50 - 10:50 Science</span>
          <span>10:50 - 11:50 Filipino</span>
        </div>
      </div>

      {/* 3. SIGNATORIES ROW PREVIEW (Unified with Header & Timetable - Live Level Synced) */}
      <div style={{ marginTop: 10, marginBottom: 12, borderTop: "1px dashed #cbd5e1", paddingTop: 10 }}>
        {isShs ? (
          <div>
            <div style={{ fontSize: 9, fontWeight: 800, color: "#1e3a8a", textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 6, textAlign: "left" }}>
              SDO Statutory Approval Hierarchy (Grades 11 & 12 • DepEd Order No. 017 / Form 7):
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10, textAlign: "center" }}>
              <div>
                <div style={{ fontSize: 9, fontWeight: 700, color: "#475569", marginBottom: 14 }}>Prepared by:</div>
                <div style={{ borderBottom: "1px solid #000", margin: "0 auto", width: "90%" }} />
                <div style={{ fontSize: 9.5, fontWeight: 800, textTransform: "uppercase", marginTop: 4 }}>
                  {preparedByList?.[0]?.name || "ROBERTO D. CUTILLON"}
                </div>
                <div style={{ fontSize: 8.5, color: "#334155" }}>
                  {preparedByList?.[0]?.title || "School Principal IV"}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 9, fontWeight: 700, color: "#475569", marginBottom: 14 }}>Reviewed:</div>
                <div style={{ borderBottom: "1px solid #000", margin: "0 auto", width: "90%" }} />
                <div style={{ fontSize: 9.5, fontWeight: 800, textTransform: "uppercase", marginTop: 4 }}>
                  {conformed?.name || "MARICEL S. FRANCO PhD, CESE"}
                </div>
                <div style={{ fontSize: 8.5, color: "#334155" }}>
                  {conformed?.title || "Chief Education Supervisor, CID"}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 9, fontWeight: 700, color: "#475569", marginBottom: 14 }}>Recommending Approval:</div>
                <div style={{ borderBottom: "1px solid #000", margin: "0 auto", width: "90%" }} />
                <div style={{ fontSize: 9.5, fontWeight: 800, textTransform: "uppercase", marginTop: 4 }}>
                  {recommending?.name || "ADONIS C. CEPEREZ EdD, CESE"}
                </div>
                <div style={{ fontSize: 8.5, color: "#334155" }}>
                  {recommending?.title || "Assistant Schools Division Superintendent"}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 9, fontWeight: 700, color: "#475569", marginBottom: 14 }}>Approved:</div>
                <div style={{ borderBottom: "1px solid #000", margin: "0 auto", width: "90%" }} />
                <div style={{ fontSize: 9.5, fontWeight: 800, textTransform: "uppercase", marginTop: 4 }}>
                  {approved?.name || "ORLANDO E. MANUEL PhD, CESO V"}
                </div>
                <div style={{ fontSize: 8.5, color: "#334155" }}>
                  {approved?.title || "Schools Division Superintendent"}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div>
            <div style={{ fontSize: 9, fontWeight: 800, color: "#1e3a8a", textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 6, textAlign: "left" }}>
              School & District Operational Approval Hierarchy (Grades 7–10):
            </div>
            {/* Prepared by Coordinators */}
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 8.5, fontWeight: 700, color: "#64748b", marginBottom: 4, textAlign: "left" }}>
                Prepared by (Timetable Committee / Subject Coordinators):
              </div>
              <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(4, Math.max(1, preparedByList.length))}, 1fr)`, gap: 8, textAlign: "center" }}>
                {preparedByList.map((sig, idx) => (
                  <div key={idx} style={{ padding: "0 4px" }}>
                    <div style={{ borderBottom: "1px solid #000", margin: "14px auto 0", width: "90%" }} />
                    <div style={{ fontSize: 9, fontWeight: 800, textTransform: "uppercase", marginTop: 3, lineHeight: 1.2 }}>
                      {sig.name || "—"}
                    </div>
                    <div style={{ fontSize: 8, color: "#334155", marginTop: 1, lineHeight: 1.2 }}>
                      {sig.title || "—"}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Conformed, Recommending, Approved */}
            <div style={{ display: "grid", gridTemplateColumns: showConformed ? "repeat(3, 1fr)" : "repeat(2, 1fr)", gap: 12, textAlign: "center", marginTop: 6 }}>
              {showConformed && (
                <div>
                  <div style={{ fontSize: 9, fontWeight: 700, color: "#475569", marginBottom: 14 }}>Conformed:</div>
                  <div style={{ borderBottom: "1px solid #000", margin: "0 auto", width: "90%" }} />
                  <div style={{ fontSize: 9.5, fontWeight: 800, textTransform: "uppercase", marginTop: 4 }}>
                    {conformed?.name || "FREDIRICK R. VICMUDO, HT III"}
                  </div>
                  <div style={{ fontSize: 8.5, color: "#334155" }}>
                    {conformed?.title || "Asst. Principal Designate"}
                  </div>
                </div>
              )}
              <div>
                <div style={{ fontSize: 9, fontWeight: 700, color: "#475569", marginBottom: 14 }}>Recommending Approval:</div>
                <div style={{ borderBottom: "1px solid #000", margin: "0 auto", width: "90%" }} />
                <div style={{ fontSize: 9.5, fontWeight: 800, textTransform: "uppercase", marginTop: 4 }}>
                  {recommending?.name || "GABRIEL C. ULLANI EdD"}
                </div>
                <div style={{ fontSize: 8.5, color: "#334155" }}>
                  {recommending?.title || "Secondary School Principal II"}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 9, fontWeight: 700, color: "#475569", marginBottom: 14 }}>Approved:</div>
                <div style={{ borderBottom: "1px solid #000", margin: "0 auto", width: "90%" }} />
                <div style={{ fontSize: 9.5, fontWeight: 800, textTransform: "uppercase", marginTop: 4 }}>
                  {approved?.name || "CARMELITA L. PALE EdD"}
                </div>
                <div style={{ fontSize: 8.5, color: "#334155" }}>
                  {approved?.title || "District In-Charge"}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 4. OFFICIAL FOOTER BAR (Logos on Left + Contact Coordinates) */}
      <div
        style={{
          borderTop: "1.5px solid #000",
          paddingTop: 8,
          display: "flex",
          alignItems: "center",
          justifyContent: "flex-start",
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        {/* Footer Logos for target level */}
        {(() => {
          const footerMode = branding.footerLogoFormat || "tri_logo";
          if (footerMode === "text_only") return null;

          const showDepEdWordmark = branding.showDepEdWordmark !== false && footerMode !== "school_only";
          const showBagongPilipinas = (Boolean(branding.showBagongPilipinas) || isShs) && footerMode === "tri_logo";
          const showSchoolSeal = branding.showSchoolSeal !== false;

          const schoolLogo = (branding.schoolLogoUrl && branding.schoolLogoUrl.startsWith("data:"))
            ? branding.schoolLogoUrl
            : (profile?.schoolLogoUrl && profile.schoolLogoUrl.startsWith("data:"))
              ? profile.schoolLogoUrl
              : "/diadi-nhs-logo.png?v=1980";
          const bagongPilipinasLogo = branding.bagongPilipinasLogoUrl || profile?.bagongPilipinasLogoUrl;
          const depedWordmark = branding.depedWordmarkUrl;

          return (
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
              {showDepEdWordmark && (
                depedWordmark ? (
                  <img src={depedWordmark} alt="DepEd Wordmark" style={{ height: 32, width: "auto", objectFit: "contain" }} />
                ) : (
                  <DepEdWordmarkLogo size={32} />
                )
              )}
              {showBagongPilipinas && (
                bagongPilipinasLogo ? (
                  <img src={bagongPilipinasLogo} alt="Bagong Pilipinas" style={{ width: 34, height: 34, objectFit: "contain" }} />
                ) : (
                  <BagongPilipinasLogo size={34} />
                )
              )}
              {showSchoolSeal && (
                schoolLogo ? (
                  <img
                    src={schoolLogo}
                    alt={`${profile?.schoolName || "Diadi National High School"} Crest`}
                    style={{ width: 40, height: 40, objectFit: "contain", borderRadius: "50%" }}
                  />
                ) : (
                  <SchoolOfficialSeal size={40} schoolName={profile?.schoolName} />
                )
              )}
            </div>
          );
        })()}

        {/* School Coordinates */}
        <div style={{ fontSize: 9.5, lineHeight: 1.35, color: "#000" }}>
          <div><strong>Address:</strong> {profile?.address || "Poblacion, Diadi, Nueva Vizcaya"}</div>
          <div><strong>E-mail:</strong> <span style={{ color: "#002b7f", textDecoration: "underline" }}>{profile?.email || "300627@deped.gov.ph"}</span></div>
          {profile?.website && <div><strong>Website:</strong> {profile.website}</div>}
        </div>
      </div>
    </div>
  );
}

export function LiveSignatoriesPreview({ profile, targetLevel = "jhs" }) {
  const isShs = targetLevel === "shs";
  const levelData = (profile?.signatoriesByLevel && profile?.signatoriesByLevel[targetLevel])
    ? profile.signatoriesByLevel[targetLevel]
    : (DEFAULT_SIGNATORIES_BY_LEVEL[targetLevel] || DEFAULT_SIGNATORIES_BY_LEVEL.jhs);

  const preparedByList = (Array.isArray(levelData.preparedBy) && levelData.preparedBy.length > 0)
    ? levelData.preparedBy
    : (profile?.signatories?.preparedBy || DEFAULT_PROFILE.signatories.preparedBy);
  const conformed = levelData.conformed || profile?.signatories?.conformed || DEFAULT_PROFILE.signatories.conformed;
  const recommending = levelData.recommendingApproval || profile?.signatories?.recommendingApproval || DEFAULT_PROFILE.signatories.recommendingApproval;
  const approved = levelData.approved || profile?.signatories?.approved || DEFAULT_PROFILE.signatories.approved;

  const showConformed = levelData.showConformed !== false && Boolean(conformed?.name?.trim());

  return (
    <div
      style={{
        background: "#ffffff",
        border: "1px solid #1e293b",
        borderRadius: 10,
        padding: "18px 20px",
        boxShadow: "0 4px 14px rgba(15, 23, 42, 0.06)",
        fontFamily: "'Segoe UI', Arial, sans-serif",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, borderBottom: "1.5px solid #0f172a", paddingBottom: 8 }}>
        <div>
          <span style={{ fontSize: 12, fontWeight: 800, color: "#1f2c6f", textTransform: "uppercase", letterSpacing: 0.6 }}>
            {isShs ? "Official SHS Division Print Preview" : "Official JHS District Print Preview"}
          </span>
          <div style={{ fontSize: 10.5, color: "#64748b" }}>
            {isShs
              ? "Division Office SDO Statutory Approval • Grades 11 & 12 Form 7"
              : "School & District Operational Approval • Grades 7 to 10 Timetables"}
          </div>
        </div>
        <span
          style={{
            fontSize: 10,
            fontWeight: 800,
            background: isShs ? "#eff6ff" : "#f1f5f9",
            color: isShs ? "#1d4ed8" : "#334155",
            padding: "3px 8px",
            borderRadius: 4,
            border: isShs ? "1px solid #bfdbfe" : "1px solid #cbd5e1",
          }}
        >
          {isShs ? "SDO Endorsed (DO 017)" : "District Level Format"}
        </span>
      </div>

      {/* Section 1: Prepared by */}
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 10.5, fontWeight: 800, color: "#1e293b", textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 8 }}>
          {isShs ? "Prepared by:" : "Prepared by (Timetable Committee / Subject Coordinators):"}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.max(1, preparedByList.length)}, 1fr)`, gap: 12, textAlign: "center" }}>
          {preparedByList.map((sig, idx) => (
            <div key={idx} style={{ padding: "0 4px" }}>
              <div style={{ borderBottom: "1px solid #000000", height: 26 }} />
              <div style={{ fontSize: 10.5, fontWeight: 800, color: "#000000", marginTop: 4, textTransform: "uppercase", lineHeight: 1.2 }}>
                {sig.name || "—"}
              </div>
              <div style={{ fontSize: 9, color: "#334155", marginTop: 2, lineHeight: 1.2 }}>
                {sig.title || "—"}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Section 2: Conformed / Reviewed (Optional) */}
      {showConformed && (
        <div style={{ marginBottom: 16, borderTop: "1px dashed #e2e8f0", paddingTop: 12 }}>
          <div style={{ fontSize: 10.5, fontWeight: 800, color: "#1e293b", textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 6 }}>
            {isShs ? "Reviewed:" : "Conformed:"}
          </div>
          <div style={{ maxWidth: 280, margin: "0 auto", textAlign: "center" }}>
            <div style={{ borderBottom: "1px solid #000000", height: 24 }} />
            <div style={{ fontSize: 11, fontWeight: 800, color: "#000000", marginTop: 4, textTransform: "uppercase" }}>
              {conformed?.name || "—"}
            </div>
            <div style={{ fontSize: 9.5, color: "#334155", marginTop: 2 }}>
              {conformed?.title || "—"}
            </div>
          </div>
        </div>
      )}

      {/* Section 3: Recommending Approval & Approved */}
      <div style={{ borderTop: "1px dashed #e2e8f0", paddingTop: 12, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 10, fontWeight: 800, color: "#1e293b", textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 6, textAlign: "left" }}>
            Recommending Approval:
          </div>
          <div style={{ borderBottom: "1px solid #000000", height: 24 }} />
          <div style={{ fontSize: 10.5, fontWeight: 800, color: "#000000", marginTop: 4, textTransform: "uppercase" }}>
            {recommending?.name || "—"}
          </div>
          <div style={{ fontSize: 9, color: "#334155", marginTop: 2 }}>
            {recommending?.title || "—"}
          </div>
        </div>

        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 10, fontWeight: 800, color: "#1e293b", textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 6, textAlign: "left" }}>
            Approved:
          </div>
          <div style={{ borderBottom: "1px solid #000000", height: 24 }} />
          <div style={{ fontSize: 10.5, fontWeight: 800, color: "#000000", marginTop: 4, textTransform: "uppercase" }}>
            {approved?.name || "—"}
          </div>
          <div style={{ fontSize: 9, color: "#334155", marginTop: 2 }}>
            {approved?.title || "—"}
          </div>
        </div>
      </div>
    </div>
  );
}
