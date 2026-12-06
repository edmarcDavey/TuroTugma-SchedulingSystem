/**
 * @file features/dashboard/faculty/FacultyCards.js
 * @module dashboard/faculty/FacultyCards
 * @description Faculty grid cards, table rows, searchable chip selectors, and confirmation modals.
 */

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  inputStyle,
  chipOverflowButtonStyle,
  chipStyle,
  chipRemoveStyle
} from "./workloadUtils";

export function getTeacherInitials(name) {
  if (!name || typeof name !== "string") return "FC";
  const cleaned = name.replace(/^(Mr\.|Ms\.|Mrs\.|Dr\.|Prof\.|Master\s+Teacher\s+[I|V|X]+)\s+/i, "").trim();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "FC";
  if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function formatSectionChip(sec) {
  if (!sec) return "";
  const name = String(sec.name || sec.id || "").trim();
  const rawId = String(sec.id || "").trim();

  // 1. Direct match for standard DepEd format like "9-Stravinsky" or "Grade 9 - Stravinsky"
  const gradeNamedMatch = name.match(/^(?:Grade\s*|G)?(\d{1,2})\s*[-_·\s:]+\s*([A-Za-z].*)$/i);
  if (gradeNamedMatch) {
    const grade = gradeNamedMatch[1];
    const rest = gradeNamedMatch[2].trim();
    if (!/^Section\s*\d+$/i.test(rest) && !/^\d+$/.test(rest)) {
      return `${grade}-${rest}`;
    }
  }

  // 2. Grade known separately and name is a custom word (e.g., "Stravinsky", "Diamond", "Rizal")
  let gradeNum = "";
  if (sec.grade) {
    const m = String(sec.grade).match(/\d+/);
    if (m) gradeNum = m[0];
  }
  if (!gradeNum && sec.id) {
    const m = String(sec.id).match(/(?:grade|g|jhs|shs|^)[-_·\s]*(\d{1,2})/i);
    if (m) gradeNum = m[1];
  }

  if (gradeNum && name && !/^(?:Section\s*\d+|\d+|jhs|shs)/i.test(name)) {
    const cleanName = name.replace(new RegExp(`^(?:Grade\\s*|G)?${gradeNum}\\s*[-_·]?\\s*`, "i"), "").trim();
    if (cleanName && !/^(?:Section\s*\d+|\d+)$/i.test(cleanName)) {
      return `${gradeNum}-${cleanName}`;
    }
  }

  // 3. Fallback for numeric sections: ensure 1-based indexing (never Section 0)
  const combined = `${name} ${rawId}`;
  const numMatch = combined.match(/\b(?:jhs|shs)?[-_·\s]*(\d{1,2})[-_·\s]+(\d+)\b/i) ||
    name.match(/^(?:Grade\s*|G)?(\d{1,2})\s*[-_·]\s*(?:Section\s*)?(\d+)$/i);
  if (numMatch) {
    const grade = numMatch[1];
    let secNum = parseInt(numMatch[2], 10);
    // If zero-based index (e.g. 0), convert to 1-based
    if (secNum === 0 || rawId.endsWith("-0") || name.endsWith(" 0")) {
      secNum = secNum + 1;
    }
    return `${grade}-Section ${secNum}`;
  }

  if (sec.label) {
    return String(sec.label).replace(/^Grade\s*/i, "").replace(/\s*[-·]\s*/, "-");
  }
  return name;
}

export function formatCompactGradeRange(rawGrades) {
  if (!Array.isArray(rawGrades) || rawGrades.length === 0) return "";
  const nums = Array.from(
    new Set(
      rawGrades
        .map((g) => {
          const m = String(g || "").match(/(\d{1,2})/);
          return m ? parseInt(m[1], 10) : null;
        })
        .filter((n) => n !== null && !Number.isNaN(n))
    )
  ).sort((a, b) => a - b);

  if (nums.length === 0) {
    return rawGrades
      .map((g) => String(g || "").replace(/^Grade\s*/i, "G").trim())
      .filter(Boolean)
      .join(", ");
  }

  const ranges = [];
  let start = nums[0];
  let end = nums[0];

  for (let i = 1; i < nums.length; i += 1) {
    if (nums[i] === end + 1) {
      end = nums[i];
    } else {
      ranges.push(start === end ? `G${start}` : `G${start}–G${end}`);
      start = nums[i];
      end = nums[i];
    }
  }
  ranges.push(start === end ? `G${start}` : `G${start}–G${end}`);
  return ranges.join(", ");
}

export function FacultyListRow({ member, isEditing, onEdit, onDelete, onToggleActive }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [showAllSections, setShowAllSections] = useState(false);
  const [showAllPreps, setShowAllPreps] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [menuOpen]);

  const loadStatus = member.assignedLoadStatus || "Unassigned";

  // Calibrate progress bar against the highest load in the directory (so highest load is always 100% regardless of status)
  const memberHours = Number.isFinite(member.assignedLoadHours) ? member.assignedLoadHours : 0;
  const barPercent = Number.isFinite(member.progressBarPercent)
    ? member.progressBarPercent
    : Math.max(0, Math.min(100, (memberHours / (member.progressBarCeilingHours || 30)) * 100));

  const fillColor = {
    Unassigned: "#cbd5e1",
    Underload: "#818cf8",
    "Part load": "#818cf8",
    Balanced: "#3B4197",
    "Full load": "#3B4197",
    Overload: "#ef4444",
  }[loadStatus] || "#cbd5e1";

  const statusColor = {
    Unassigned: "#64748b",
    Underload: "#4f46e5",
    "Part load": "#4f46e5",
    Balanced: "#3B4197",
    "Full load": "#3B4197",
    Overload: "#dc2626",
  }[loadStatus] || "#64748b";

  const formattedHours = memberHours ? `${memberHours.toFixed(1).replace(/\.0$/, "")}` : "0";
  const maxContactHours = Number.isFinite(member.maxTeachingContactHours) && member.maxTeachingContactHours > 0
    ? member.maxTeachingContactHours
    : 30;
  const formattedMaxHours = `${maxContactHours.toFixed(1).replace(/\.0$/, "")}`;
  const utilizationPct = Math.round((memberHours / maxContactHours) * 100);
  const diffHours = Math.round((maxContactHours - memberHours) * 10) / 10;
  const formattedDiffHours = `${Math.abs(diffHours).toFixed(1).replace(/\.0$/, "")}`;
  const overLimitSubtext =
    diffHours < 0
      ? `+${formattedDiffHours} ${Math.abs(diffHours) === 1 ? "hr" : "hrs"} over limit`
      : "";

  const appointmentStatus = member.appointmentStatus || member.employmentStatus || "Permanent";
  const workingArrangement = member.workingArrangement || (String(member.employmentStatus).toLowerCase().includes("part") ? "Part-Time" : "Full-Time");
  const isPartTimeArrangement = String(workingArrangement).toLowerCase().includes("part");
  const position = member.position || "Teacher I";
  const employeeId = member.employeeId || "—";
  const isActive = member.active !== false;
  const prepsCount = member.distinctPrepsCount || 0;
  const prepsList = Array.isArray(member.distinctPrepsList) ? member.distinctPrepsList : [];

  // Ancillaries list (automatically includes Class Adviser & section when assigned HGP)
  const ancillaries = [];
  if (
    member.isClassAdviser ||
    member.hasAdvisoryHGP ||
    (Array.isArray(member.ancillaryAssignments) &&
      member.ancillaryAssignments.some((a) => String(a).toLowerCase().includes("adviser")))
  ) {
    const advSecChip = member.autoAdvisorySection ? formatSectionChip({ name: member.autoAdvisorySection }) : "";
    ancillaries.push(advSecChip ? `Class Adviser (${advSecChip})` : "Class Adviser");
  }
  if (Array.isArray(member.ancillaryAssignments)) {
    member.ancillaryAssignments.forEach((anc) => {
      const text = String(anc).trim();
      if (text && !text.toLowerCase().includes("adviser") && !ancillaries.includes(text)) {
        ancillaries.push(text);
      }
    });
  }

  const sections = Array.isArray(member.assignedSections) ? member.assignedSections : [];
  const rawSubjects = Array.isArray(member.subjectExpertise) && member.subjectExpertise.length > 0
    ? member.subjectExpertise
    : Array.isArray(member.primaryExpertise)
      ? member.primaryExpertise
      : [];
  const formattedSubjects = rawSubjects
    .map((s) => {
      const str = String(s || "").trim();
      const parts = str.split("—");
      return parts.length > 1 ? parts.slice(1).join("—").trim() : str;
    })
    .filter(Boolean);
  const rawGrades = Array.isArray(member.gradeLevelAssignments) ? member.gradeLevelAssignments : [];
  const compactGradesLabel = formatCompactGradeRange(rawGrades);

  return (
    <div
      role="button"
      tabIndex={0}
      onClick={() => onEdit(member)}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onEdit(member);
        }
      }}
      style={{
        border: isEditing ? "2px solid #3B4197" : "1px solid #e2e8f0",
        borderRadius: 14,
        background: isEditing ? "#f8faff" : "#ffffff",
        padding: "14px 16px",
        cursor: "pointer",
        transition: "all 0.15s ease",
        boxShadow: isEditing ? "0 2px 8px rgba(59,65,151,0.12)" : "0 1px 3px rgba(15,23,42,0.03)",
        position: "relative",
      }}
    >
      {/* 1. Identity First: [Initials] Name, Position, EMP-ID · Regular | ● Active ⋮ */}
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 10, flex: 1, minWidth: 0 }}>
          <div
            style={{
              width: 38,
              height: 38,
              borderRadius: 8,
              background: "#eef2ff",
              border: "1px solid #c7d2fe",
              color: "#3B4197",
              fontWeight: 700,
              fontSize: 13,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              letterSpacing: "0.5px",
              flexShrink: 0,
              marginTop: 1,
            }}
          >
            {getTeacherInitials(member.name)}
          </div>

          <div style={{ flex: 1, minWidth: 0 }}>
            {/* Faculty name: Largest text in the card */}
            <h3
              style={{
                margin: 0,
                color: "#0f172a",
                fontSize: 15,
                fontWeight: 700,
                lineHeight: 1.25,
                wordBreak: "break-word",
              }}
              title={`${member.name} (${employeeId})`}
            >
              {member.name}
            </h3>

            {/* Position & Appointment: Clean single metadata line */}
            <div
              style={{
                marginTop: 2,
                fontSize: 12,
                fontWeight: 500,
                color: "#475569",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
              title={`Employee ID: ${employeeId} · ${position} · ${appointmentStatus} · ${workingArrangement}`}
            >
              {position} · {appointmentStatus}
              {isPartTimeArrangement ? " · Part-Time" : ""}
            </div>

            {/* Italicized Ancillary directly under Position · Permanent (never truncated) */}
            <div
              style={{
                marginTop: 2,
                fontSize: 11.5,
                fontStyle: "italic",
                color: ancillaries.length > 0 ? "#64748b" : "#94a3b8",
                lineHeight: 1.35,
                wordBreak: "break-word",
              }}
              title={ancillaries.length > 0 ? `Ancillary: ${ancillaries.join(", ")}` : "No ancillary assignment"}
            >
              {ancillaries.length > 0 ? ancillaries.join(", ") : "No ancillary role"}
            </div>
          </div>
        </div>

        {/* Active Status & Actions Menu */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
            <span
              style={{
                width: 7,
                height: 7,
                borderRadius: "50%",
                background: isActive ? "#10b981" : "#94a3b8",
                display: "inline-block",
              }}
            />
            <span
              style={{
                fontSize: 12,
                fontWeight: 500,
                color: isActive ? "#047857" : "#64748b",
              }}
            >
              {isActive ? "Active" : "Inactive"}
            </span>
          </div>

          {/* Action Menu (⋮) */}
          <div style={{ position: "relative" }} ref={menuRef}>
            <button
              type="button"
              aria-label="Faculty actions"
              onClick={(e) => {
                e.stopPropagation();
                setMenuOpen((prev) => !prev);
              }}
              style={{
                background: menuOpen ? "#f1f5f9" : "transparent",
                border: "none",
                borderRadius: 6,
                width: 26,
                height: 26,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                cursor: "pointer",
                color: "#64748b",
                fontSize: 16,
                lineHeight: 1,
                transition: "background 0.15s ease",
              }}
            >
              ⋮
            </button>
            {menuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  position: "absolute",
                  top: "100%",
                  right: 0,
                  marginTop: 4,
                  background: "#ffffff",
                  border: "1px solid #e2e8f0",
                  borderRadius: 8,
                  boxShadow: "0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -4px rgba(0, 0, 0, 0.1)",
                  zIndex: 50,
                  minWidth: 140,
                  padding: "4px 0",
                }}
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen(false);
                    onEdit?.(member);
                  }}
                  style={{
                    width: "100%",
                    padding: "8px 14px",
                    textAlign: "left",
                    background: "none",
                    border: "none",
                    fontSize: 12,
                    fontWeight: 500,
                    color: "#334155",
                    cursor: "pointer",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "#f8fafc")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
                >
                  Edit Profile
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen(false);
                    onToggleActive?.(member.id);
                  }}
                  style={{
                    width: "100%",
                    padding: "8px 14px",
                    textAlign: "left",
                    background: "none",
                    border: "none",
                    fontSize: 12,
                    fontWeight: 500,
                    color: "#334155",
                    cursor: "pointer",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "#f8fafc")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
                >
                  {isActive ? "Deactivate" : "Activate"}
                </button>
                <div style={{ height: 1, background: "#f1f5f9", margin: "4px 0" }} />
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuOpen(false);
                    onDelete?.(member.id);
                  }}
                  style={{
                    width: "100%",
                    padding: "8px 14px",
                    textAlign: "left",
                    background: "none",
                    border: "none",
                    fontSize: 12,
                    fontWeight: 500,
                    color: "#dc2626",
                    cursor: "pointer",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "#fef2f2")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
                >
                  Delete Member
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Divider */}
      <div style={{ height: 1, background: "#f1f5f9", margin: "10px 0" }} />

      {/* 2. Dominant Capacity & Status Row: 17 / 30 hrs (57%) | 13 hrs left · [Balanced] */}
      <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
        <div
          style={{ display: "flex", alignItems: "baseline", gap: 5 }}
          title={
            member.advisoryCreditAdded > 0
              ? `${member.classroomContactHours || 0}h academic contact + ${member.advisoryCreditAdded}h Class Adviser credit (includes 1h HGP) = ${formattedHours} / ${formattedMaxHours} hrs/wk`
              : `${formattedHours} / ${formattedMaxHours} contact hrs/wk`
          }
        >
          <span style={{ color: "#0f172a", fontSize: 13.5, fontWeight: 700 }}>
            {formattedHours} / {formattedMaxHours} hrs
          </span>
          <span
            style={{
              fontSize: 11,
              fontWeight: 700,
              color: loadStatus === "Overload" ? "#dc2626" : "#3B4197",
              background: loadStatus === "Overload" ? "#fef2f2" : "#eef2ff",
              border: loadStatus === "Overload" ? "1px solid #fecaca" : "1px solid #c7d2fe",
              borderRadius: 5,
              padding: "0px 5px",
            }}
          >
            {utilizationPct}%
          </span>
        </div>

        <div style={{ display: "flex", alignItems: "baseline", gap: 5, fontSize: 11.5 }}>
          {overLimitSubtext && (
            <>
              <span style={{ color: "#dc2626", fontWeight: 600 }}>{overLimitSubtext}</span>
              <span style={{ color: "#cbd5e1" }}>·</span>
            </>
          )}
          <span style={{ color: statusColor, fontWeight: 700 }}>[{loadStatus}]</span>
        </div>
      </div>

      {/* Progress bar: Thin ~6px, calibrated to highest directory load */}
      <div
        style={{
          height: 6,
          borderRadius: 999,
          background: "#f1f5f9",
          overflow: "hidden",
          marginTop: 6,
          marginBottom: 10,
        }}
      >
        <div
          style={{
            width: `${barPercent}%`,
            height: "100%",
            background: fillColor,
            borderRadius: 999,
            transition: "width 0.3s ease",
          }}
        />
      </div>

      {/* 3. Interactive Dropdown Strip: [ N Sections ▾ ]   [ N Preps ▾ ] */}
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 6,
          flexWrap: "wrap",
          marginBottom: showAllSections || showAllPreps ? 6 : 0,
        }}
      >
        {sections.length > 0 ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowAllSections((prev) => !prev);
            }}
            title={sections.map((s) => formatSectionChip(s)).join(", ")}
            style={{
              fontSize: 11,
              background: showAllSections ? "#eef2ff" : "#f8fafc",
              color: showAllSections ? "#3B4197" : "#1e293b",
              padding: "3px 10px",
              borderRadius: 6,
              border: showAllSections ? "1px solid #c7d2fe" : "1px solid #e2e8f0",
              fontWeight: 600,
              cursor: "pointer",
              lineHeight: 1.4,
              display: "inline-flex",
              alignItems: "center",
              gap: 5,
              transition: "all 0.15s ease",
            }}
          >
            <span>
              {sections.length} {sections.length === 1 ? "Section" : "Sections"}
            </span>
            <span style={{ fontSize: 10, color: showAllSections ? "#3B4197" : "#64748b" }}>
              {showAllSections ? "▴" : "▾"}
            </span>
          </button>
        ) : (
          <span
            style={{
              fontSize: 11,
              background: "#f8fafc",
              color: "#94a3b8",
              padding: "3px 10px",
              borderRadius: 6,
              border: "1px solid #e2e8f0",
              fontWeight: 500,
              lineHeight: 1.4,
            }}
          >
            0 Sections
          </span>
        )}

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setShowAllPreps((prev) => !prev);
          }}
          title={
            prepsList.length > 0
              ? `Preparations: ${prepsList.join(", ")}`
              : formattedSubjects.length > 0
                ? `Expertise: ${formattedSubjects.join(", ")}${compactGradesLabel ? ` (${compactGradesLabel})` : ""}`
                : "No preparations assigned"
          }
          style={{
            fontSize: 11,
            fontWeight: 600,
            color: showAllPreps || prepsCount > 0 ? "#3B4197" : "#64748b",
            background: showAllPreps || prepsCount > 0 ? "#eef2ff" : "#f8fafc",
            border: showAllPreps || prepsCount > 0 ? "1px solid #c7d2fe" : "1px solid #e2e8f0",
            borderRadius: 6,
            padding: "3px 10px",
            lineHeight: 1.4,
            cursor: "pointer",
            display: "inline-flex",
            alignItems: "center",
            gap: 5,
            transition: "all 0.15s ease",
          }}
        >
          <span>
            {prepsCount} {prepsCount === 1 ? "Prep" : "Preps"}
          </span>
          <span style={{ fontSize: 10, color: showAllPreps || prepsCount > 0 ? "#3B4197" : "#64748b" }}>
            {showAllPreps ? "▴" : "▾"}
          </span>
        </button>
      </div>

      {/* Inline Dropdown 1: Assigned Sections */}
      {showAllSections && sections.length > 0 && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 5,
            flexWrap: "wrap",
            padding: "7px 8px",
            marginTop: 6,
            background: "#f8fafc",
            border: "1px solid #e2e8f0",
            borderRadius: 8,
          }}
        >
          {sections.map((sec) => (
            <span
              key={sec.id}
              style={{
                fontSize: 10.5,
                background: "#ffffff",
                color: "#1e293b",
                padding: "2px 7px",
                borderRadius: 5,
                border: "1px solid #e2e8f0",
                fontWeight: 500,
                lineHeight: 1.35,
                display: "inline-flex",
                alignItems: "center",
              }}
            >
              {formatSectionChip(sec)}
            </span>
          ))}
        </div>
      )}

      {/* Inline Dropdown 2: Subject & Grade Preparations */}
      {showAllPreps && (
        <div
          onClick={(e) => e.stopPropagation()}
          style={{
            display: "flex",
            alignItems: "center",
            gap: 5,
            flexWrap: "wrap",
            padding: "7px 8px",
            marginTop: 6,
            background: "#f8faff",
            border: "1px solid #c7d2fe",
            borderRadius: 8,
          }}
        >
          {prepsList.length > 0 ? (
            prepsList.map((prep, idx) => (
              <span
                key={`${prep}-${idx}`}
                style={{
                  fontSize: 10.5,
                  background: "#ffffff",
                  color: "#3B4197",
                  padding: "2px 8px",
                  borderRadius: 5,
                  border: "1px solid #c7d2fe",
                  fontWeight: 600,
                  lineHeight: 1.35,
                  display: "inline-flex",
                  alignItems: "center",
                }}
              >
                {prep}
              </span>
            ))
          ) : formattedSubjects.length > 0 ? (
            <span
              style={{
                fontSize: 10.5,
                background: "#ffffff",
                color: "#475569",
                padding: "2px 8px",
                borderRadius: 5,
                border: "1px solid #e2e8f0",
                fontWeight: 600,
                lineHeight: 1.35,
              }}
            >
              Profiled Expertise: {formattedSubjects.join(", ")}
              {compactGradesLabel ? ` · ${compactGradesLabel}` : ""}
            </span>
          ) : (
            <span style={{ fontSize: 11, color: "#94a3b8", fontStyle: "italic" }}>
              No subject preparations assigned
            </span>
          )}
        </div>
      )}
    </div>
  );
}

export function FacultyTableRow({ member, isEditing, onEdit, onDelete, onToggleActive }) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [menuOpen]);

  const loadStatus = member.assignedLoadStatus || "Unassigned";
  const memberHours = Number.isFinite(member.assignedLoadHours) ? member.assignedLoadHours : 0;
  const barPercent = Number.isFinite(member.progressBarPercent)
    ? member.progressBarPercent
    : Math.max(0, Math.min(100, (memberHours / (member.progressBarCeilingHours || 30)) * 100));

  const fillColor = {
    Unassigned: "#cbd5e1",
    Underload: "#818cf8",
    "Part load": "#818cf8",
    Balanced: "#3B4197",
    "Full load": "#3B4197",
    Overload: "#ef4444",
  }[loadStatus] || "#cbd5e1";

  const statusColor = {
    Unassigned: "#64748b",
    Underload: "#4f46e5",
    "Part load": "#4f46e5",
    Balanced: "#3B4197",
    "Full load": "#3B4197",
    Overload: "#dc2626",
  }[loadStatus] || "#64748b";

  const formattedHours = memberHours ? `${memberHours.toFixed(1).replace(/\.0$/, "")}` : "0";
  const appointmentStatus = member.appointmentStatus || member.employmentStatus || "Permanent";
  const workingArrangement = member.workingArrangement || (String(member.employmentStatus).toLowerCase().includes("part") ? "Part-Time" : "Full-Time");
  const position = member.position || "Teacher I";
  const employeeId = member.employeeId || "—";
  const isActive = member.active !== false;
  const prepsCount = member.distinctPrepsCount || 0;
  const prepsList = Array.isArray(member.distinctPrepsList) ? member.distinctPrepsList : [];

  const ancillaries = [];
  if (
    member.isClassAdviser ||
    member.hasAdvisoryHGP ||
    (Array.isArray(member.ancillaryAssignments) &&
      member.ancillaryAssignments.some((a) => String(a).toLowerCase().includes("adviser")))
  ) {
    const advSecChip = member.autoAdvisorySection ? formatSectionChip({ name: member.autoAdvisorySection }) : "";
    ancillaries.push(advSecChip ? `Class Adviser (${advSecChip})` : "Class Adviser");
  }
  if (Array.isArray(member.ancillaryAssignments)) {
    member.ancillaryAssignments.forEach((anc) => {
      const text = String(anc).trim();
      if (text && !text.toLowerCase().includes("adviser") && !ancillaries.includes(text)) {
        ancillaries.push(text);
      }
    });
  }

  const sections = Array.isArray(member.assignedSections) ? member.assignedSections : [];
  const rawSubjects = Array.isArray(member.subjectExpertise) && member.subjectExpertise.length > 0
    ? member.subjectExpertise
    : Array.isArray(member.primaryExpertise)
      ? member.primaryExpertise
      : [];
  const formattedSubjects = rawSubjects
    .map((s) => {
      const str = String(s || "").trim();
      const parts = str.split("—");
      return parts.length > 1 ? parts.slice(1).join("—").trim() : str;
    })
    .filter(Boolean);
  const rawGrades = Array.isArray(member.gradeLevelAssignments) ? member.gradeLevelAssignments : [];
  const compactGradesLabel = formatCompactGradeRange(rawGrades);

  return (
    <tr
      onClick={() => onEdit?.(member)}
      style={{
        borderBottom: "1px solid #f1f5f9",
        background: isEditing ? "#eef2ff" : "#ffffff",
        cursor: "pointer",
        transition: "background 0.15s ease",
      }}
      onMouseEnter={(e) => {
        if (!isEditing) e.currentTarget.style.background = "#f8faff";
      }}
      onMouseLeave={(e) => {
        if (!isEditing) e.currentTarget.style.background = "#ffffff";
      }}
    >
      {/* Teacher */}
      <td style={{ padding: "12px 16px", verticalAlign: "middle" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div
            style={{
              width: 34,
              height: 34,
              borderRadius: 8,
              background: "#eef2ff",
              border: "1px solid #c7d2fe",
              color: "#3B4197",
              fontWeight: 700,
              fontSize: 12,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              flexShrink: 0,
            }}
          >
            {getTeacherInitials(member.name)}
          </div>
          <div>
            <div style={{ fontWeight: 700, color: "#0f172a", fontSize: 13.5 }}>{member.name}</div>
            <div style={{ fontSize: 11.5, color: "#64748b", marginTop: 2 }}>{employeeId}</div>
          </div>
        </div>
      </td>

      {/* Position & Status */}
      <td style={{ padding: "12px 16px", verticalAlign: "middle" }}>
        <div style={{ fontWeight: 600, color: "#334155", fontSize: 12.5 }}>{position}</div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 3, flexWrap: "wrap" }}>
          <span style={{ fontSize: 11.5, color: "#64748b" }}>{appointmentStatus} · {workingArrangement}</span>
          <span style={{ color: "#cbd5e1" }}>•</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 11.5, color: isActive ? "#047857" : "#64748b", fontWeight: 500 }}>
            <span style={{ width: 6, height: 6, borderRadius: "50%", background: isActive ? "#10b981" : "#94a3b8" }} />
            {isActive ? "Active" : "Inactive"}
          </span>
        </div>
        {Array.isArray(member.subjectExpertise) && member.subjectExpertise.length > 0 && (
          <div style={{ display: "flex", alignItems: "center", gap: 4, marginTop: 4, flexWrap: "wrap" }}>
            <span style={{ fontSize: 10.5, fontWeight: 600, color: "#3B4197", background: "#eef2ff", border: "1px solid #c7d2fe", borderRadius: 4, padding: "1px 6px" }}>
              {member.subjectExpertise
                .map((s) => {
                  const parts = String(s || "").split("—");
                  return parts.length > 1 ? parts.slice(1).join("—").trim() : String(s || "").trim();
                })
                .join(", ")}
            </span>
            {Array.isArray(member.gradeLevelAssignments) && member.gradeLevelAssignments.length > 0 && (
              <span style={{ fontSize: 10, fontWeight: 600, color: "#475569", background: "#f1f5f9", border: "1px solid #e2e8f0", borderRadius: 4, padding: "1px 5px" }}>
                {formatCompactGradeRange(member.gradeLevelAssignments)}
              </span>
            )}
          </div>
        )}
      </td>

      {/* Weekly Load */}
      <td style={{ padding: "12px 16px", verticalAlign: "middle" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, maxWidth: 220 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: "#1e293b" }}>{formattedHours} hrs/wk</span>
            {prepsCount > 0 && (
              <span
                style={{
                  fontSize: 10,
                  fontWeight: 600,
                  color: "#3B4197",
                  background: "#eef2ff",
                  border: "1px solid #c7d2fe",
                  borderRadius: 4,
                  padding: "1px 5px",
                }}
                title={prepsList.length ? `Preparations: ${prepsList.join(", ")}` : ""}
              >
                {prepsCount} {prepsCount === 1 ? "Prep" : "Preps"}
              </span>
            )}
          </div>
          <span style={{ fontSize: 11, fontWeight: 700, color: statusColor }}>[{loadStatus}]</span>
        </div>
        <div style={{ height: 5, borderRadius: 99, background: "#f1f5f9", overflow: "hidden", marginTop: 5, maxWidth: 220 }}>
          <div style={{ width: `${barPercent}%`, height: "100%", background: fillColor, borderRadius: 99, transition: "width 0.3s ease" }} />
        </div>
      </td>

      {/* Sections Assigned */}
      <td style={{ padding: "12px 16px", verticalAlign: "middle", maxWidth: 240 }}>
        {sections.length > 0 ? (
          <div style={{ display: "flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
            {sections.slice(0, 4).map((sec) => (
              <span
                key={sec.id}
                style={{
                  fontSize: 10.5,
                  background: "#f8fafc",
                  color: "#1e293b",
                  padding: "2px 6px",
                  borderRadius: 4,
                  border: "1px solid #e2e8f0",
                  fontWeight: 500,
                  whiteSpace: "nowrap",
                }}
              >
                {formatSectionChip(sec)}
              </span>
            ))}
            {sections.length > 4 && (
              <span style={{ fontSize: 10.5, color: "#64748b", fontWeight: 600 }}>
                +{sections.length - 4} more
              </span>
            )}
          </div>
        ) : (
          <span style={{ fontSize: 11.5, color: "#94a3b8", fontStyle: "italic" }}>None</span>
        )}
      </td>

      {/* Ancillary */}
      <td style={{ padding: "12px 16px", verticalAlign: "middle", maxWidth: 180 }}>
        {ancillaries.length > 0 ? (
          <span style={{ fontSize: 12, color: "#334155", lineHeight: 1.3 }}>
            {ancillaries.join(", ")}
          </span>
        ) : (
          <span style={{ fontSize: 11.5, color: "#94a3b8", fontStyle: "italic" }}>None</span>
        )}
      </td>

      {/* Action Menu (⋮) */}
      <td style={{ padding: "12px 16px", verticalAlign: "middle", textAlign: "right" }}>
        <div style={{ position: "relative", display: "inline-block" }} ref={menuRef}>
          <button
            type="button"
            aria-label="Faculty actions"
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen((prev) => !prev);
            }}
            style={{
              background: menuOpen ? "#f1f5f9" : "transparent",
              border: "none",
              borderRadius: 6,
              width: 28,
              height: 28,
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              color: "#64748b",
              fontSize: 16,
              lineHeight: 1,
              transition: "background 0.15s ease",
            }}
          >
            ⋮
          </button>
          {menuOpen && (
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                position: "absolute",
                top: "100%",
                right: 0,
                marginTop: 4,
                background: "#ffffff",
                border: "1px solid #e2e8f0",
                borderRadius: 8,
                boxShadow: "0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -4px rgba(0, 0, 0, 0.1)",
                zIndex: 50,
                minWidth: 140,
                padding: "4px 0",
                textAlign: "left",
              }}
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen(false);
                  onEdit?.(member);
                }}
                style={{
                  width: "100%",
                  padding: "8px 14px",
                  textAlign: "left",
                  background: "none",
                  border: "none",
                  fontSize: 12,
                  fontWeight: 500,
                  color: "#334155",
                  cursor: "pointer",
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = "#f8fafc")}
                onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
              >
                Edit Profile
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen(false);
                  onToggleActive?.(member.id);
                }}
                style={{
                  width: "100%",
                  padding: "8px 14px",
                  textAlign: "left",
                  background: "none",
                  border: "none",
                  fontSize: 12,
                  fontWeight: 500,
                  color: "#334155",
                  cursor: "pointer",
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = "#f8fafc")}
                onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
              >
                {isActive ? "Deactivate" : "Activate"}
              </button>
              <div style={{ height: 1, background: "#f1f5f9", margin: "4px 0" }} />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setMenuOpen(false);
                  onDelete?.(member.id);
                }}
                style={{
                  width: "100%",
                  padding: "8px 14px",
                  textAlign: "left",
                  background: "none",
                  border: "none",
                  fontSize: 12,
                  fontWeight: 500,
                  color: "#dc2626",
                  cursor: "pointer",
                }}
                onMouseEnter={(e) => (e.currentTarget.style.background = "#fef2f2")}
                onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
              >
                Delete Member
              </button>
            </div>
          )}
        </div>
      </td>
    </tr>
  );
}

export function Field({ label, required = false, error = "", children }) {
  return (
    <label style={{ display: "grid", gap: 6 }}>
      <span style={{ margin: 0, color: "#5f6b90", fontSize: 12, fontWeight: 600 }}>
        {label}
        {required ? <span style={{ color: "#b53f4e" }}> *</span> : null}
      </span>
      {children}
      {error ? <span style={{ color: "#b53f4e", fontSize: 12 }}>{error}</span> : null}
    </label>
  );
}

export function SearchableMultiSelectChips({
  options,
  selected,
  onToggle,
  emptyLabel = "No options available.",
  placeholder = "Search options...",
  showSelectedChips = true,
  showEmptySelectionText = true,
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [showAllChips, setShowAllChips] = useState(false);

  if (!options.length) {
    return <p style={{ margin: 0, color: "#7a86a7", fontSize: 12 }}>{emptyLabel}</p>;
  }

  const filteredOptions = options.filter((option) => option.toLowerCase().includes(query.toLowerCase()));
  const visibleChips = showAllChips ? selected : selected.slice(0, 6);
  const hiddenChipCount = Math.max(0, selected.length - visibleChips.length);

  const commitToggle = (option) => {
    onToggle(option);
    setQuery("");
    setOpen(true);
    setHighlightedIndex(0);
  };

  const handleKeyDown = (event) => {
    if (!open) {
      if (event.key === "ArrowDown") {
        setOpen(true);
      }
      return;
    }

    if (!filteredOptions.length) {
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev + 1) % filteredOptions.length);
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      setHighlightedIndex((prev) => (prev - 1 + filteredOptions.length) % filteredOptions.length);
      return;
    }

    if (event.key === "Enter") {
      event.preventDefault();
      const next = filteredOptions[Math.min(highlightedIndex, filteredOptions.length - 1)];
      if (next) {
        commitToggle(next);
      }
    }
  };

  return (
    <div>
      <div style={{ position: "relative" }}>
        <input
          type="text"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            setHighlightedIndex(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            window.setTimeout(() => setOpen(false), 150);
          }}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          style={inputStyle(false)}
        />

        {open ? (
          <div
            style={{
              position: "absolute",
              left: 0,
              right: 0,
              top: "calc(100% + 4px)",
              border: "1px solid #d9dfea",
              borderRadius: 10,
              background: "#ffffff",
              maxHeight: 180,
              overflowY: "auto",
              boxShadow: "0 10px 24px rgba(15, 27, 45, 0.12)",
              zIndex: 30,
            }}
          >
            {filteredOptions.length === 0 ? (
              <p style={{ margin: 0, padding: "8px 10px", color: "#7a86a7", fontSize: 12 }}>No matching options.</p>
            ) : (
              filteredOptions.map((option, index) => {
                const isSelected = selected.includes(option);
                const isHighlighted = index === highlightedIndex;

                return (
                  <button
                    key={option}
                    type="button"
                    onMouseDown={(event) => {
                      event.preventDefault();
                      commitToggle(option);
                    }}
                    style={{
                      width: "100%",
                      textAlign: "left",
                      border: "none",
                      background: isHighlighted ? "#f1f4ff" : "#ffffff",
                      color: "#2f3a73",
                      padding: "8px 10px",
                      fontSize: 13,
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                    }}
                  >
                    <span>{option}</span>
                    <span style={{ color: isSelected ? "#3B4197" : "#9aa5c2", fontSize: 11, fontWeight: 700 }}>{isSelected ? "Selected" : "+"}</span>
                  </button>
                );
              })
            )}
          </div>
        ) : null}
      </div>

      {showSelectedChips && selected.length ? (
        <div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", gap: 6 }}>
          {visibleChips.map((item) => (
            <span key={item} style={chipStyle()}>
              {item}
              <button type="button" onClick={() => onToggle(item)} style={chipRemoveStyle()}>
                ×
              </button>
            </span>
          ))}

          {hiddenChipCount > 0 ? (
            <button type="button" onClick={() => setShowAllChips(true)} style={chipOverflowButtonStyle()}>
              +{hiddenChipCount} more
            </button>
          ) : null}

          {showAllChips && selected.length > 6 ? (
            <button type="button" onClick={() => setShowAllChips(false)} style={chipOverflowButtonStyle()}>
              Show less
            </button>
          ) : null}
        </div>
      ) : showSelectedChips && showEmptySelectionText ? (
        <p style={{ margin: "8px 0 0", color: "#7a86a7", fontSize: 12 }}>No selections yet.</p>
      ) : null}
    </div>
  );
}

export function ChipList({ items, onRemove, emptyText }) {
  if (!items.length) {
    return <p style={{ margin: "8px 0 0", color: "#7a86a7", fontSize: 12 }}>{emptyText}</p>;
  }

  return (
    <div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", gap: 6 }}>
      {items.map((item) => (
        <span key={item} style={chipStyle()}>
          {item}
          <button type="button" onClick={() => onRemove(item)} style={chipRemoveStyle()}>
            ×
          </button>
        </span>
      ))}
    </div>
  );
}

export function ConfirmationModal({ open, message, onConfirm, onCancel, title = "Confirmation", confirmLabel = "Confirm" }) {
  if (!open) return null;
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.45)", backdropFilter: "blur(3px)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 999999 }}>
      <div style={{ background: "#fff", border: "1px solid #e2e8f0", borderRadius: 16, width: 440, maxWidth: "90%", padding: 24, boxShadow: "0 20px 25px -5px rgba(0,0,0,0.1), 0 10px 10px -5px rgba(0,0,0,0.04)" }}>
        <h3 style={{ margin: "0 0 10px", color: "#1e293b", fontSize: 18, fontWeight: 700 }}>{title}</h3>
        <p style={{ margin: "0 0 20px", color: "#64748b", fontSize: 14, lineHeight: 1.5 }}>{message}</p>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 12 }}>
          <button type="button" onClick={onCancel} style={{ padding: "9px 18px", borderRadius: 8, background: "#f1f5f9", color: "#475569", fontWeight: 600, border: "none", cursor: "pointer" }}>Cancel</button>
          <button type="button" onClick={onConfirm} style={{ padding: "9px 18px", borderRadius: 8, background: "#b53f4e", color: "#fff", fontWeight: 700, border: "none", cursor: "pointer" }}>{confirmLabel}</button>
        </div>
      </div>
    </div>
  );
}

