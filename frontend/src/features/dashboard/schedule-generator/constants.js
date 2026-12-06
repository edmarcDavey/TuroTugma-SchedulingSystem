/**
 * @file features/dashboard/schedule-generator/constants.js
 * @module dashboard/schedule-generator/constants
 * @description Storage keys, scope definitions, default bell configs, and section badge helpers.
 */

import React from "react";

export const SECTIONS_STORAGE_KEY = "turotugma_sections_created";
export const SUBJECTS_STORAGE_KEY = "turotugma_subjects";
export const FACULTY_STORAGE_KEY = "turotugma_faculty";
export const DRAFTS_STORAGE_KEY = "turotugma_schedule_drafts";
export const PUBLISHED_STORAGE_KEY = "turotugma_published_schedules";
export const CONFIG_STORAGE_KEY = "turotugma_schedule_configurations";
export const SCHEDULE_PERIODS_KEY = "turotugma_schedule_unavailable_periods";

export const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const DAY_SHORT_LABELS = {
  Monday: "Mon",
  Tuesday: "Tue",
  Wednesday: "Wed",
  Thursday: "Thu",
  Friday: "Fri",
  Saturday: "Sat",
  Sunday: "Sun",
};
export const TRACKS = ["HUMSS", "STEM", "ABM", "TVL", "GAS"];
export const MAX_TEACHER_LOAD_BASE = 24;

export const SCHEDULE_OPTIONS = [
  { value: "jhs", label: "Junior High School (Full Year)" },
  { value: "shs-term1", label: "Senior High School — Term 1 (DO 017 Trimester)" },
  { value: "shs-term2", label: "Senior High School — Term 2 (DO 017 Trimester)" },
  { value: "shs-term3", label: "Senior High School — Term 3 (DO 017 Trimester)" },
  { value: "shs-first", label: "Senior High School — First Semester (Legacy)" },
  { value: "shs-last", label: "Senior High School — Second Semester (Legacy)" },
];

export const DEFAULT_CONFIG = {
  jhs: {
    schoolStartTime: "07:30",
    schoolEndTime: "17:00",
    flagCeremonyMinutes: 0,
    zoneImprovementMinutes: 0,
    periodStructureMode: "configured",
    periodCalculationMode: "manual",
    regularDays: ["Monday", "Tuesday", "Wednesday", "Thursday"],
    shortenedDays: ["Friday"],
    periodMinutes: { regular: 60, shortened: 45 },
    periods: { regular: 8, shortened: 6, special: 9 },
    breaks: {
      morning: { enabled: true, duration: 20, afterPeriod: 2 },
      lunch: { enabled: true, duration: 60, afterPeriod: 4 },
      afternoon: { enabled: false, duration: 15, afterPeriod: 6 },
    },
  },
  shs: {
    schoolStartTime: "07:30",
    schoolEndTime: "17:00",
    periodStructureMode: "configured",
    periodCalculationMode: "manual",
    regularDays: ["Monday", "Tuesday", "Wednesday", "Thursday"],
    shortenedDays: ["Friday"],
    periodMinutes: { regular: 60, shortened: 45 },
    periods: {
      default: 8,
      track: { HUMSS: 8, STEM: 8, ABM: 8, TVL: 8, GAS: 8 },
    },
    breaks: {
      morning: { enabled: true, duration: 20, afterPeriod: 2 },
      lunch: { enabled: true, duration: 60, afterPeriod: 4 },
      afternoon: { enabled: false, duration: 15, afterPeriod: 6 },
    },
  },
  constraints: {
    enforceNoDoubleBooking: true,
    enforceUnavailablePeriods: true,
    enforceExpertiseAndGradeMatch: true,
    enforceRestrictedPeriods: true,
    restrictedPeriodLabels: [],
    teacherRestrictions: [],
    subjectRestrictions: [],
  },
  spaSettings: {
    requiredCount: 3,
    specializations: [
      { name: "Media Arts", defaultTeacherId: "EMP-2026-051" },
      { name: "Dance Arts", defaultTeacherId: "EMP-2026-052" },
      { name: "Instrumental Music", defaultTeacherId: "EMP-2026-053" },
    ],
  },
};

export const EMPTY_TEACHER_RESTRICTION_FORM = {
  targetType: "",
  teacherId: "",
  ancillaryTask: "",
  periodLabels: [],
};

export const EMPTY_SUBJECT_RESTRICTION_FORM = {
  subjectId: "",
  subjectQuery: "",
  periodLabels: [],
  reason: "",
};

export function formatDayGroupLabel(days) {
  if (!days || days.length === 0) return "";
  const shortMap = {
    Monday: "M",
    Tuesday: "T",
    Wednesday: "W",
    Thursday: "Th",
    Friday: "F",
    Saturday: "Sa",
    Sunday: "Su",
  };

  const sortedDays = [...days].sort((a, b) => DAYS.indexOf(a) - DAYS.indexOf(b));
  const dayIndices = sortedDays.map((d) => DAYS.indexOf(d));

  let isContiguous = dayIndices.length >= 3;
  for (let i = 0; i < dayIndices.length - 1; i++) {
    if (dayIndices[i + 1] !== dayIndices[i] + 1) {
      isContiguous = false;
      break;
    }
  }

  if (isContiguous) {
    const startDay = sortedDays[0];
    const endDay = sortedDays[sortedDays.length - 1];
    return `${DAY_SHORT_LABELS[startDay] || startDay} – ${DAY_SHORT_LABELS[endDay] || endDay}`;
  }

  if (sortedDays.length === 1) {
    return DAY_SHORT_LABELS[sortedDays[0]] || sortedDays[0];
  }

  return sortedDays.map((d) => shortMap[d] || d).join(", ");
}

export function renderScheduleSectionBadge(section) {
  if (!section) return null;
  const level = section.level || (Number(section.grade) <= 10 ? "jhs" : "shs");

  if (level === "jhs") {
    let cls = section.classification || "Regular";
    if (cls === "Special" || cls === "STE") cls = "SP-STEM";

    let badgeStyle = { bg: "#f1f5f9", border: "#cbd5e1", color: "#475569" };

    if (cls === "SP-STEM") {
      badgeStyle = { bg: "#e0f2fe", border: "#38bdf8", color: "#0369a1" };
    } else if (cls === "SPA") {
      badgeStyle = { bg: "#f3e8ff", border: "#c084fc", color: "#7e22ce" };
    } else if (cls === "SPJ") {
      badgeStyle = { bg: "#fff7ed", border: "#fb923c", color: "#c2410c" };
    }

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
          padding: "2px 8px",
          display: "inline-block",
        }}
      >
        {cls === "SP-STEM" ? "SP-STEM" : cls === "SPA" ? "SPA" : cls === "SPJ" ? "SPJ" : "Regular"}
      </span>
    );
  }

  const track = section.track || "Academic";
  const cluster = section.cluster || section.strand || "";
  let clusterStyle = { bg: "#f1f5f9", border: "#cbd5e1", color: "#475569" };
  const lowerCluster = (cluster || "").toLowerCase();
  if (lowerCluster.includes("stem")) {
    clusterStyle = { bg: "#ecfeff", border: "#67e8f9", color: "#0e7490" };
  } else if (lowerCluster.includes("abm") || lowerCluster.includes("business")) {
    clusterStyle = { bg: "#ecfdf5", border: "#6ee7b7", color: "#047857" };
  } else if (lowerCluster.includes("humss") || lowerCluster.includes("social")) {
    clusterStyle = { bg: "#fff1f2", border: "#fda4af", color: "#be123c" };
  } else if (lowerCluster.includes("ict") || lowerCluster.includes("industrial") || lowerCluster.includes("tech") || track === "TechPro") {
    clusterStyle = { bg: "#f5f3ff", border: "#c4b5fd", color: "#6d28d9" };
  }

  return (
    <div style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
      <span
        style={{
          color: track === "TechPro" ? "#7c2d12" : "#1e40af",
          fontSize: 11,
          fontWeight: 700,
          whiteSpace: "nowrap",
          background: track === "TechPro" ? "#ffedd5" : "#dbeafe",
          borderRadius: 999,
          border: track === "TechPro" ? "1px solid #fed7aa" : "1px solid #bfdbfe",
          padding: "2px 8px",
        }}
      >
        {track}
      </span>
      {cluster ? (
        <span
          style={{
            color: clusterStyle.color,
            fontSize: 11,
            fontWeight: 600,
            whiteSpace: "nowrap",
            background: clusterStyle.bg,
            borderRadius: 999,
            border: `1px solid ${clusterStyle.border}`,
            padding: "2px 8px",
          }}
        >
          {cluster.split(" (")[0]}
        </span>
      ) : null}
      {section.grade ? (
        <span
          style={{
            color: "#475569",
            fontSize: 11,
            fontWeight: 600,
            whiteSpace: "nowrap",
            background: "#f1f5f9",
            borderRadius: 999,
            border: "1px solid #cbd5e1",
            padding: "2px 8px",
          }}
        >
          Grade {section.grade}
        </span>
      ) : null}
    </div>
  );
}
