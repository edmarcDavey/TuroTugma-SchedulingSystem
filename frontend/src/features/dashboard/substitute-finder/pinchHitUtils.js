/**
 * @file features/dashboard/substitute-finder/pinchHitUtils.js
 * @module dashboard/substitute-finder/pinchHitUtils
 * @description Date-keyed (YYYY-MM-DD) pinch-hit storage migration, calendar enumeration, and table styles.
 */

export const SUBSTITUTIONS_STORAGE_KEY = "turotugma_pinch_hit_assignments";
export const ABSENCES_STORAGE_KEY = "turotugma_pinch_hit_absences";
export const CANCELLED_HISTORY_STORAGE_KEY = "turotugma_pinch_hit_cancelled";
export const CO_TEACHERS_COVERAGE_ID = "CO_TEACHERS";
export const VALID_YMD_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const DATE_PINCH_KEY_REGEX = /^\d{4}-\d{2}-\d{2}\|P\d+\|.+$/;
export const WEEKDAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export const COMMON_ABSENCE_REASONS = [
  "Official Business / DepEd Seminar-Training",
  "Coaching Athletes in Division / Regional Competition",
  "Sick Leave / Medical Attention",
  "Personal / Emergency Leave",
  "Official Division / District Meeting",
];

export function getFromStorage(key, fallback) {
  try {
    const val = window.localStorage.getItem(key);
    return val ? JSON.parse(val) : fallback;
  } catch {
    return fallback;
  }
}

export function formatLocalYMD(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, "0");
  const d = String(dateObj.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseLocalYMD(ymd) {
  if (!ymd || typeof ymd !== "string") return null;
  const parts = ymd.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  const dt = new Date(parts[0], parts[1] - 1, parts[2]);
  dt.setHours(0, 0, 0, 0);
  return dt;
}

export function getDefaultSchoolDate(validDays = []) {
  const activeDays =
    Array.isArray(validDays) && validDays.length > 0
      ? validDays
      : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
  const cursor = new Date();
  cursor.setHours(0, 0, 0, 0);
  for (let i = 0; i < 14; i++) {
    const dayName = WEEKDAY_NAMES[cursor.getDay()];
    if (activeDays.includes(dayName)) {
      return formatLocalYMD(cursor);
    }
    cursor.setDate(cursor.getDate() + 1);
  }
  return formatLocalYMD(new Date());
}

export function enumerateSchoolDates(startYMD, endYMD, validDays = [], maxSchoolDays = 15) {
  const start = parseLocalYMD(startYMD);
  const end = parseLocalYMD(endYMD || startYMD);
  if (!start || !end) return [];

  const activeSet = new Set(
    Array.isArray(validDays) && validDays.length > 0
      ? validDays
      : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]
  );
  const from = start <= end ? new Date(start) : new Date(end);
  const to = start <= end ? new Date(end) : new Date(start);
  const results = [];
  const cursor = new Date(from);

  for (let step = 0; step < 45 && cursor <= to && results.length < maxSchoolDays; step++) {
    const dayName = WEEKDAY_NAMES[cursor.getDay()];
    if (activeSet.has(dayName)) {
      results.push({
        date: formatLocalYMD(cursor),
        day: dayName,
        shortLabel: cursor.toLocaleDateString("en-US", { month: "short", day: "numeric" }),
        longLabel: cursor.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" }),
      });
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  return results;
}

export function formatDateLongText(ymd) {
  const dt = parseLocalYMD(ymd);
  if (!dt) return ymd || "";
  return dt.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
}

export function formatDateRangeSummary(startYMD, endYMD) {
  const start = parseLocalYMD(startYMD);
  const end = parseLocalYMD(endYMD || startYMD);
  if (!start) return startYMD || "";
  if (!end || startYMD === endYMD) {
    const dayName = WEEKDAY_NAMES[start.getDay()];
    return `${formatDateLongText(startYMD)} (${dayName})`;
  }
  const s = start <= end ? start : end;
  const e = start <= end ? end : start;
  if (s.getFullYear() === e.getFullYear() && s.getMonth() === e.getMonth()) {
    const monthStr = s.toLocaleDateString("en-US", { month: "long" });
    return `${monthStr} ${s.getDate()} - ${e.getDate()}, ${s.getFullYear()}`;
  }
  if (s.getFullYear() === e.getFullYear()) {
    const startPart = s.toLocaleDateString("en-US", { month: "long", day: "numeric" });
    const endPart = e.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
    return `${startPart} - ${endPart}`;
  }
  return `${formatDateLongText(formatLocalYMD(s))} - ${formatDateLongText(formatLocalYMD(e))}`;
}

export function normalizeAndMigratePinchHitMap(rawMap) {
  if (!rawMap || typeof rawMap !== "object" || Array.isArray(rawMap)) {
    return { map: {}, migrated: false };
  }
  const normalized = {};
  let migrated = false;

  Object.entries(rawMap).forEach(([key, entry]) => {
    if (!entry || typeof entry !== "object") {
      migrated = true;
      return;
    }
    if (DATE_PINCH_KEY_REGEX.test(key)) {
      normalized[key] = entry;
      return;
    }

    // Legacy weekday-only key (e.g. "Monday|P1|FAC-001"): migrate to exact date key if valid date exists,
    // otherwise purge so past weekday entries never auto-fill new dates when selecting a teacher.
    migrated = true;
    const entryDate = String(entry.date || "").trim();
    const entryPeriod = Number(entry.period);
    const absentId = String(entry.absentTeacherId || key.split("|")[2] || "").trim();
    if (VALID_YMD_REGEX.test(entryDate) && entryPeriod > 0 && absentId && entry.substituteTeacherId) {
      const parsed = parseLocalYMD(entryDate);
      const derivedDay = parsed ? WEEKDAY_NAMES[parsed.getDay()] : entry.day || "";
      const canonicalKey = `${entryDate}|P${entryPeriod}|${absentId}`;
      if (!normalized[canonicalKey]) {
        normalized[canonicalKey] = {
          ...entry,
          id: entry.id || canonicalKey,
          date: entryDate,
          day: derivedDay,
          period: entryPeriod,
          absentTeacherId: absentId,
        };
      }
    }
  });

  return { map: normalized, migrated };
}

export function getOrdinal(n) {
  const s = ["th", "st", "nd", "rd"];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function normalizeSubjectAreaKey(rawName) {
  if (!rawName) return "";
  const lower = String(rawName)
    .toLowerCase()
    .replace(/\b(grade|gr\.?|jhs|shs|i|ii|iii|iv|1|2|3|4|5|6|7|8|9|10|11|12)\b/gi, "")
    .replace(/[^a-z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (
    /\bspa\b/.test(lower) ||
    lower.includes("special program in the arts") ||
    lower.includes("dance arts") ||
    lower.includes("media arts") ||
    lower.includes("instrumental music") ||
    lower.includes("visual arts") ||
    lower.includes("theater arts") ||
    lower.includes("theatre arts") ||
    lower.includes("creative writing")
  ) {
    return "SPA Specialization";
  }
  if (lower.includes("math") || lower.includes("algebra") || lower.includes("calculus") || lower.includes("stat")) {
    return "Mathematics";
  }
  if (lower.includes("sci") || lower.includes("bio") || lower.includes("chem") || lower.includes("phys") || lower.includes("earth")) {
    return "Science";
  }
  if (lower.includes("eng") || lower.includes("reading") || lower.includes("literature") || lower.includes("oral comm")) {
    return "English";
  }
  if (lower.includes("fil") || lower.includes("komunikasyon") || lower.includes("pananaliksik") || lower.includes("pagbasa")) {
    return "Filipino";
  }
  if (
    lower.includes("araling") ||
    /\bap\b/.test(lower) ||
    lower.includes("social") ||
    lower.includes("kasaysayan") ||
    lower.includes("ekonomiks") ||
    lower.includes("philippine") ||
    lower.includes("history")
  ) {
    return "Araling Panlipunan";
  }
  if (/\bmapeh\b|\bmusic\b|\barts?\b|\bphysical education\b|\bp\s*e\b|\bhealth\b/.test(lower)) {
    return "MAPEH";
  }
  if (/\btle\b|\btvl\b|\bict\b/.test(lower) || lower.includes("livelihood") || lower.includes("cookery") || lower.includes("computer") || lower.includes("technology")) {
    return "TLE / TVL";
  }
  if (/\besp\b|\bhgp\b/.test(lower) || lower.includes("pagpapakatao") || lower.includes("values") || lower.includes("homeroom") || lower.includes("guidance") || lower.includes("philosophy")) {
    return "EsP / Values";
  }
  return lower ? lower.charAt(0).toUpperCase() + lower.slice(1) : "";
}

export function extractGradeNumber(secObj, sectionId, sectionName) {
  if (secObj?.grade && !Number.isNaN(Number(secObj.grade))) {
    return Number(secObj.grade);
  }
  const combined = `${sectionId || ""} ${sectionName || ""}`;
  const m = combined.match(/\b(7|8|9|10|11|12)\b/);
  return m ? Number(m[1]) : null;
}

export const compactLabelStyle = {
  display: "block",
  fontSize: 11,
  fontWeight: 700,
  color: "#64748b",
  textTransform: "uppercase",
  marginBottom: 4,
};

export const compactSelectStyle = {
  padding: "7px 10px",
  borderRadius: 8,
  border: "1px solid #cbd5e1",
  background: "#f8fafc",
  color: "#0f172a",
  fontSize: 13.5,
  fontWeight: 600,
  cursor: "pointer",
};

export const slipThStyle = {
  border: "1px solid #000",
  padding: "4px 5px",
  fontSize: 9.5,
  lineHeight: 1.2,
  fontWeight: 800,
  textAlign: "left",
  textTransform: "uppercase",
};

export const slipTdStyle = {
  border: "1px solid #000",
  padding: "4px 5px",
  fontSize: 10,
  lineHeight: 1.25,
  verticalAlign: "middle",
  wordBreak: "break-word",
};

export const historyThStyle = {
  padding: "9px 12px",
  fontSize: 11,
  fontWeight: 800,
  textTransform: "uppercase",
  letterSpacing: "0.04em",
  color: "#475569",
  borderBottom: "1px solid #e2e8f0",
  textAlign: "left",
  whiteSpace: "nowrap",
};

export const historyTdStyle = {
  padding: "8px 12px",
  fontSize: 12.5,
  color: "#1e293b",
  borderBottom: "1px solid #f1f5f9",
  verticalAlign: "top",
};

