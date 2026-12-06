/**
 * @file features/dashboard/subjects/SubjectRowParts.js
 * @module dashboard/subjects/SubjectRowParts
 * @description Subject catalog row cards, scope badges, level panels, and confirmation modal.
 */

import React, { useEffect, useMemo, useState } from "react";
import {
  auditSubjectAgainstBell,
  auditSubjectsCatalogAgainstBell,
  computeBlendedWeeklyMinutes,
} from "../../../utils/bellScheduleMath";
import {
  parseScopeList,
  getBellInfoForLevel,
  getDepEdSubjectRule,
  getStreamObj,
  formatSubjectPeriodSlot,
  getGradeSortValue,
} from "./subjectHelpers";

export function ConfirmationModal({ open, message, warningText = "", onConfirm, onCancel, title = "Confirmation", confirmLabel = "Confirm", confirmTone = "danger" }) {
  useEffect(() => {
    if (!open || !onCancel) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onCancel]);

  if (!open) return null;
  return (
    <div
      onClick={() => onCancel && onCancel()}
      style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.45)", backdropFilter: "blur(3px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 9999 }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 16, width: 440, maxWidth: "90%", padding: 24, boxShadow: "0 20px 25px -5px rgba(0,0,0,0.1), 0 10px 10px -5px rgba(0,0,0,0.04)" }}
      >
        <h3 style={{ margin: "0 0 10px", color: "#1e293b", fontSize: 18, fontWeight: 700 }}>{title}</h3>
        <p style={{ margin: "0 0 14px", color: "#475569", fontSize: 14, lineHeight: 1.5 }}>{message}</p>
        {warningText ? (
          <div style={{ marginBottom: 16, padding: "8px 10px", borderRadius: 8, background: "#fffbeb", border: "1px solid #fde68a", color: "#92400e", fontSize: 12, fontWeight: 600, lineHeight: 1.45 }}>
            {warningText}
          </div>
        ) : null}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 12 }}>
          <button type="button" onClick={onCancel} style={{ padding: "9px 18px", borderRadius: 8, background: "#f1f5f9", color: "#475569", fontWeight: 600, border: "1px solid #cbd5e1", cursor: "pointer" }}>Cancel</button>
          <button type="button" onClick={onConfirm} style={{ padding: "9px 18px", borderRadius: 8, background: confirmTone === "primary" ? "#3B4197" : "#b53f4e", color: "#fff", fontWeight: 700, border: "none", cursor: "pointer" }}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}

export function SubjectsLevelPanel({ title, subtitle, subjects, editingId, facultyMembers = [], bellInfo = null, onEdit, onDelete }) {
  const [searchQuery, setSearchQuery] = useState("");
  const [scopeFilter, setScopeFilter] = useState("ALL");

  const isJhsPanel = !subjects.some((s) => s.schoolLevel === "shs");
  const filteredSubjects = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return subjects.filter((sub) => {
      if (query) {
        const hay = `${sub.subjectName || ""} ${sub.subjectCode || ""} ${sub.programScope || ""} ${sub.strand || ""}`.toLowerCase();
        if (!hay.includes(query)) return false;
      }
      if (isJhsPanel && scopeFilter !== "ALL") {
        const tokens = parseScopeList(sub.programScope).map((t) => t.toLowerCase());
        if (scopeFilter === "Universal") return tokens.includes("universal");
        if (scopeFilter === "SP-STEM") return tokens.includes("sp-stem") || tokens.includes("ste");
        return tokens.includes(scopeFilter.toLowerCase());
      }
      return true;
    });
  }, [subjects, searchQuery, scopeFilter, isJhsPanel]);

  const typeOrder = { Core: 0, Applied: 1, Specialized: 2, Enrichment: 3 };

  return (
    <div style={{ background: "#ffffff", border: "1px solid #e3e7ef", borderRadius: 14, padding: 16, marginBottom: 16 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h2 style={{ margin: 0, color: "#1f2c6f", fontSize: 18 }}>
            {title} <span style={{ fontSize: 13, fontWeight: 600, color: "#64748b" }}>({filteredSubjects.length}/{subjects.length})</span>
          </h2>
          <p style={{ margin: "6px 0 0", color: "#5d698d", fontSize: 13 }}>{subtitle}</p>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <input
            type="search"
            placeholder="Search subject or code..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="tt-input" style={{ width: 210, height: 32, fontSize: 12.5 }}
          />
        </div>
      </div>

      {isJhsPanel && subjects.length > 0 ? (
        <div style={{ marginTop: 10, display: "flex", gap: 6, flexWrap: "wrap" }}>
          {[
            { value: "ALL", label: "All Programs" },
            { value: "Universal", label: "Universal" },
            { value: "Regular", label: "Regular" },
            { value: "SP-STEM", label: "SP-STEM" },
            { value: "SPA", label: "SPA" },
            { value: "SPJ", label: "SPJ" },
            { value: "Intervention", label: "Intervention" },
          ].map((pill) => {
            const active = scopeFilter === pill.value;
            return (
              <button
                key={pill.value}
                type="button"
                onClick={() => setScopeFilter(pill.value)}
                style={{
                  border: active ? "1.5px solid #3B4197" : "1px solid #d9dfea",
                  background: active ? "#eef2ff" : "#f8fafc",
                  color: active ? "#3B4197" : "#4d5a84",
                  fontWeight: active ? 700 : 600,
                  borderRadius: 999,
                  padding: "3px 10px",
                  fontSize: 11,
                  cursor: "pointer",
                }}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      ) : null}

      {filteredSubjects.length === 0 ? (
        <p style={{ margin: "12px 0 0", color: "#7a86a7", fontSize: 13 }}>
          {subjects.length === 0 ? "No subjects added yet." : "No subjects match your current search or program filter."}
        </p>
      ) : (
        <div style={{ marginTop: 12, display: "grid", gap: 8 }}>
          {filteredSubjects
            .slice()
            .sort((left, right) => {
              const byGrade = getGradeSortValue(left) - getGradeSortValue(right);
              if (byGrade !== 0) return byGrade;

              const byType = (typeOrder[left.subjectType] ?? 9) - (typeOrder[right.subjectType] ?? 9);
              if (byType !== 0) return byType;

              const bySemester = (left.semester || "").localeCompare(right.semester || "");
              if (bySemester !== 0) return bySemester;

              return left.subjectName.localeCompare(right.subjectName);
            })
            .map((subject) => (
              <SubjectRow
                key={subject.id}
                subject={subject}
                isEditing={editingId === subject.id}
                facultyMembers={facultyMembers}
                bellInfo={bellInfo}
                onEdit={onEdit}
                onDelete={onDelete}
              />
            ))}
        </div>
      )}
    </div>
  );
}

export function renderScopeBadge(subject) {
  if (subject.schoolLevel === "jhs") {
    const scope = subject.programScope || "Universal";
    const upper = scope.toUpperCase();
    let badgeStyle = { bg: "#f2f4f8", border: "#d9dfea", color: "#4d5a84" };

    if (upper === "STE" || upper === "SP-STEM") {
      badgeStyle = { bg: "#e6f4ea", border: "#a8dab5", color: "#137333" };
    } else if (upper === "SPA") {
      badgeStyle = { bg: "#f3e8ff", border: "#d8b4fe", color: "#6b21a8" };
    } else if (upper === "SPJ") {
      badgeStyle = { bg: "#fff7ed", border: "#ffedd5", color: "#c2410c" };
    } else if (upper === "INTERVENTION") {
      badgeStyle = { bg: "#fef3c7", border: "#fde68a", color: "#92400e" };
    } else if (scope.includes(",")) {
      badgeStyle = { bg: "#eef2ff", border: "#c7d2fe", color: "#3730a3" };
    }

    const displayScope =
      scope === "Universal"
        ? "Universal (All)"
        : upper === "STE" || upper === "SP-STEM"
        ? "SP-STEM Only"
        : upper === "SPA"
        ? "SPA Only"
        : upper === "SPJ"
        ? "SPJ Only"
        : scope;

    return (
      <span
        style={{
          color: badgeStyle.color,
          fontSize: 11,
          fontWeight: 700,
          whiteSpace: "nowrap",
          background: badgeStyle.bg,
          borderRadius: 999,
          border: `1px solid ${badgeStyle.border}`,
          padding: "3px 8px",
          display: "inline-flex",
          justifyContent: "center",
        }}
      >
        {displayScope}
      </span>
    );
  }

  const cluster = subject.strand || "";
  const isCore = subject.subjectType === "Core" || !cluster;

  return (
    <span
      style={{
        color: isCore ? "#4d5a84" : "#2a3778",
        fontSize: 11,
        fontWeight: 700,
        whiteSpace: "nowrap",
        background: isCore ? "#f2f4f8" : "#e9edff",
        borderRadius: 999,
        border: isCore ? "1px solid #d9dfea" : "1px solid #cdd5ff",
        padding: "3px 8px",
        display: "inline-flex",
        justifyContent: "center",
      }}
    >
      {isCore ? "All Clusters (Core)" : cluster.split(" (")[0]}
    </span>
  );
}

export function SubjectRow({ subject, isEditing, bellInfo = null, onEdit, onDelete }) {
  const isShs = subject.schoolLevel === "shs";
  const resolvedBell = bellInfo || readStoredBellInfo(isShs ? "shs" : "jhs");
  const audit = auditSubjectAgainstBell(subject, resolvedBell);
  const classCount = audit.classes;
  const isShortfall = audit.isShortfall;
  const isOverallocated = audit.isOverallocated;
  const hasShortened = (resolvedBell.shortenedDays || []).length > 0;
  const slotPillText = hasShortened
    ? `${audit.deliveredRegMinutes}m / ${audit.deliveredShortMinutes}m`
    : `${audit.deliveredRegMinutes} min`;
  const streamNames = Array.isArray(subject.breakoutStreams)
    ? subject.breakoutStreams.map((s) => (typeof s === "object" && s ? s.name : String(s || ""))).filter(Boolean)
    : [];

  return (
    <div
      style={{
        border: isShortfall ? "1px solid #fcd34d" : isEditing ? "1px solid #cdd5ff" : "1px solid #e3e7ef",
        borderRadius: 10,
        background: isShortfall ? "#fffbeb" : isEditing ? "#f3f6ff" : "#fbfcff",
        padding: "10px 12px",
        display: "grid",
        gridTemplateColumns: isShs ? "1.3fr 0.75fr 0.75fr 0.85fr 1.05fr 1.2fr 1.2fr auto" : "1.5fr 0.75fr 0.75fr 0.85fr 1.1fr 1.1fr auto",
        alignItems: "center",
        gap: 8,
      }}
    >
      <div>
        <p style={{ margin: 0, color: "#25336f", fontSize: 13, fontWeight: 700 }}>{subject.subjectName}</p>
        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginTop: 2 }}>
          <span style={{ color: "#5d698f", fontSize: 11 }}>{subject.subjectCode}</span>
          {isShortfall ? (
            <span style={{ fontSize: 10, fontWeight: 700, background: "#fef3c7", color: "#92400e", border: "1px solid #fcd34d", padding: "1px 6px", borderRadius: 4 }}>
              Shortfall ({audit.weeklyLabel} &lt; {audit.targetMins}m • Needs {audit.recommendedClasses}×)
            </span>
          ) : null}
          {isOverallocated ? (
            <span style={{ fontSize: 10, fontWeight: 700, background: "#eef2ff", color: "#3730a3", border: "1px solid #c7d2fe", padding: "1px 6px", borderRadius: 4 }}>
              Can optimize to {audit.recommendedClasses}×/wk
            </span>
          ) : null}
          {subject.isDoublePeriod ? (
            <span style={{ fontSize: 10, fontWeight: 700, background: "#e0e7ff", color: "#3730a3", border: "1px solid #c7d2fe", padding: "1px 6px", borderRadius: 4 }}>
              Double Period
            </span>
          ) : null}
          {subject.preferredDay && subject.preferredDay !== "any" ? (
            <span style={{ fontSize: 10, fontWeight: 700, background: "#eff6ff", color: "#1e40af", border: "1px solid #bfdbfe", padding: "1px 6px", borderRadius: 4 }}>
              {subject.preferredDay}
            </span>
          ) : null}
          {subject.preferredPeriodSlot && subject.preferredPeriodSlot !== "any" ? (
            <span style={{ fontSize: 10, fontWeight: 700, background: "#f4f7ff", color: "#1f2c6f", border: "1px solid #bfdbfe", padding: "1px 6px", borderRadius: 4 }}>
              {formatSubjectPeriodSlot(subject.preferredPeriodSlot)}
            </span>
          ) : null}
          {subject.teachingMode === "breakout" || Number(subject.requiredTeachers) > 1 ? (
            <span style={{ fontSize: 10, fontWeight: 700, background: "#f3e8ff", color: "#6b21a8", border: "1px solid #d8b4fe", padding: "1px 6px", borderRadius: 4 }}>
              Breakout ({subject.requiredTeachers || (streamNames.length || 2)} Teachers{streamNames.length > 0 ? `: ${streamNames.join(", ")}` : ""})
            </span>
          ) : null}
        </div>
      </div>

      <span className="tt-pill">{String(subject.gradeLevel || "").includes("7-10") ? "Grades 7–10" : `Grade ${subject.gradeLevel || 7}`}</span>
      <span className={subject.subjectType !== "Core" ? "tt-pill tt-pill--highlight" : "tt-pill"}>{subject.subjectType}</span>
      <span className="tt-pill" title={`Bell-synced slot duration (${resolvedBell.bellSummaryLabel})`}>{slotPillText}</span>
      <span
        className="tt-pill" style={{ background: isShortfall ? "#fffbeb" : isOverallocated ? "#eef2ff" : "#f2f4f8",
          borderColor: isShortfall ? "#fcd34d" : isOverallocated ? "#c7d2fe" : "#d9dfea",
          color: isShortfall ? "#92400e" : isOverallocated ? "#3730a3" : "#4d5a84",
        }}
        title={`${audit.weeklyLabel} blended week (DepEd target: ${audit.targetMins}m/wk)`}
      >
        {classCount ? `${classCount}× • ${audit.weeklyLabel.replace("/wk", "")}` : "—"}
      </span>

      {renderScopeBadge(subject)}

      {isShs ? (
        <span className="tt-pill">
          {subject.semester || "All 3 Terms"}{subject.totalHours ? ` (${subject.totalHours}h)` : ""}
        </span>
      ) : null}

      <div style={{ display: "flex", gap: 6, justifyContent: "flex-end" }}>
        <button type="button" onClick={() => onEdit(subject)} className="tt-btn-sm">
          Edit
        </button>
        <button type="button" onClick={() => onDelete(subject.id)} className="tt-btn-sm-danger">
          Delete
        </button>
      </div>
    </div>
  );
}

export function Field({ label, children, style, hint }) {
  return (
    <label style={{ display: "grid", gap: 6, ...style }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
        <span style={{ margin: 0, color: "#475569", fontSize: 12, fontWeight: 600 }}>{label}</span>
        {hint ? <span style={{ fontSize: 11, color: "#94a3b8" }}>{hint}</span> : null}
      </div>
      {children}
    </label>
  );
}

