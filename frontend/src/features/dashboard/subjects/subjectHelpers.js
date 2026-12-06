/**
 * @file features/dashboard/subjects/subjectHelpers.js
 * @module dashboard/subjects/subjectHelpers
 * @description DepEd MATATAG/SHS constants, validation rules, normalization, and CSV/Excel parser.
 */

import {
  readStoredBellInfo,
  getDepEdSubjectRule as getSharedDepEdSubjectRule,
  auditSubjectAgainstBell,
} from "../../../utils/bellScheduleMath";

export const JHS_GRADES = [7, 8, 9, 10];
export const SHS_GRADES = [11, 12];
export const JHS_GRADE_BAND = "7-10";

export const JHS_PROGRAM_SCOPES = [
  { value: "Universal", label: "Universal (All Sections)" },
  { value: "Regular", label: "Regular Only" },
  { value: "Intervention", label: "Intervention / Targeted Remediation (ARAL)" },
  { value: "SP-STEM", label: "SP-STEM Only (Special Program in STEM)" },
  { value: "SPA", label: "SPA Only (Special Program in Arts)" },
  { value: "SPJ", label: "SPJ Only (Special Program in Journalism)" },
];

export const JHS_MULTI_SCOPES = [
  { value: "Regular", label: "Regular" },
  { value: "SP-STEM", label: "SP-STEM" },
  { value: "SPA", label: "SPA" },
  { value: "SPJ", label: "SPJ" },
  { value: "Intervention", label: "Intervention (ARAL)" },
];

export function parseScopeList(rawScope) {
  const text = String(rawScope || "").trim();
  if (!text || text.toLowerCase() === "universal") return ["Universal"];
  const parts = text
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => (p.toUpperCase() === "STE" ? "SP-STEM" : p));
  if (parts.length === 0 || parts.some((p) => p.toLowerCase() === "universal")) {
    return ["Universal"];
  }
  return Array.from(new Set(parts));
}

export function serializeScopeList(list) {
  if (!Array.isArray(list) || list.length === 0) return "";
  if (list.includes("Universal")) return "Universal";
  return list.join(", ");
}

export const CONFIG_STORAGE_KEY = "turotugma_schedule_configurations";

export function getBellInfoForLevel(schoolLevel = "jhs") {
  return readStoredBellInfo(schoolLevel);
}

export function getDepEdSubjectRule(sub, bellInfoOrDuration = 60) {
  return getSharedDepEdSubjectRule(sub, bellInfoOrDuration);
}

export function getSubjectTargetWeeklyMinutes(sub, bellInfoOrDuration = 60) {
  return getDepEdSubjectRule(sub, bellInfoOrDuration).targetWeeklyMinutes;
}

export function findSubjectDependencies(targetSubjects = [], facultyMembers = []) {
  if (!Array.isArray(targetSubjects) || targetSubjects.length === 0) {
    return { facultyNames: [], scheduleCount: 0 };
  }
  const targetIds = new Set(targetSubjects.map((s) => s.id).filter(Boolean));
  const targetCodes = new Set(targetSubjects.map((s) => String(s.subjectCode || "").trim().toUpperCase()).filter(Boolean));
  const targetNames = new Set(targetSubjects.map((s) => String(s.subjectName || "").trim().toLowerCase()).filter(Boolean));

  const facultyNames = [];
  (Array.isArray(facultyMembers) ? facultyMembers : []).forEach((fac) => {
    if (!fac) return;
    const assigned = Array.isArray(fac.assignedSubjects) ? fac.assignedSubjects : [];
    const matched = assigned.some((item) => {
      const code = String(item?.code || item?.subjectCode || "").trim().toUpperCase();
      const name = String(item?.name || item?.subjectName || "").trim().toLowerCase();
      return (code && targetCodes.has(code)) || (name && targetNames.has(name));
    });
    if (matched && fac.name) {
      facultyNames.push(fac.name);
    }
  });

  let scheduleCount = 0;
  if (typeof window !== "undefined") {
    const inspectAssignments = (assignments) => {
      if (!assignments || typeof assignments !== "object") return;
      Object.values(assignments).forEach((asgn) => {
        if (!asgn) return;
        const code = String(asgn.subjectCode || "").trim().toUpperCase();
        if ((asgn.subjectId && targetIds.has(asgn.subjectId)) || (code && targetCodes.has(code))) {
          scheduleCount++;
        }
      });
    };
    try {
      const pubRaw = window.localStorage.getItem("turotugma_published_schedules");
      const pubObj = pubRaw ? JSON.parse(pubRaw) : null;
      if (pubObj && typeof pubObj === "object") {
        Object.values(pubObj).forEach((sched) => inspectAssignments(sched?.assignments));
      }
      const draftRaw = window.localStorage.getItem("turotugma_schedule_drafts");
      const draftArr = draftRaw ? JSON.parse(draftRaw) : null;
      if (Array.isArray(draftArr)) {
        draftArr.forEach((d) => inspectAssignments(d?.schedule?.assignments || d?.assignments));
      }
    } catch {
      // ignore parse failures
    }
  }
  return { facultyNames: Array.from(new Set(facultyNames)), scheduleCount };
}

export const SHS_CLUSTERS = [
  "Arts, Social Sciences & Humanities",
  "Business & Entrepreneurship",
  "STEM",
  "Sports, Health & Wellness",
  "Field Experience / Research",
  "TechPro: ICT Support & Programming",
  "TechPro: Hospitality & Tourism",
  "TechPro: Industrial Technologies",
  "TechPro: Agri-Fishery & Food",
  "TechPro: Creative Arts & Design",
  "TechPro: Construction & Building",
  "ABM",
  "HUMSS",
  "TVL",
  "GAS",
];

export const JHS_SUBJECT_TYPES = ["Core", "Specialized", "Enrichment"];
export const SHS_SUBJECT_TYPES = ["Core", "Applied", "Specialized", "Enrichment"];
export const SHS_SEMESTERS = [
  "All 3 Terms",
  "Term 1",
  "Term 2",
  "Term 3",
  "First Semester",
  "Last Semester",
];
export const SUBJECTS_STORAGE_KEY = "turotugma_subjects";
export const FACULTY_STORAGE_KEY = "turotugma_faculty";

export function getInitialFaculty() {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(FACULTY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

export function getStreamObj(streamItem, idx) {
  if (typeof streamItem === "object" && streamItem !== null) {
    return {
      name: streamItem.name || "",
      requiredMajor: streamItem.requiredMajor || "",
      defaultTeacherId: streamItem.defaultTeacherId || "",
    };
  }
  return {
    name: streamItem ? String(streamItem) : "",
    requiredMajor: "",
    defaultTeacherId: "",
  };
}

export function formatSubjectPeriodSlot(slot) {
  if (!slot || slot === "any") return null;
  if (slot === "first" || slot === "1") return "1st Period";
  if (slot === "last") return "Last Period";
  if (slot === "morning") return "Morning Classes";
  if (slot === "afternoon") return "Afternoon Classes";
  if (slot.includes("-")) {
    const parts = slot.split("-").map(Number);
    const getOrd = (n) => {
      const mod100 = n % 100;
      const mod10 = n % 10;
      return `${n}${mod100 >= 11 && mod100 <= 13 ? "th" : mod10 === 1 ? "st" : mod10 === 2 ? "nd" : mod10 === 3 ? "rd" : "th"}`;
    };
    return `${getOrd(parts[0])} & ${getOrd(parts[1])} Periods`;
  }
  const n = Number(slot);
  if (!isNaN(n) && n > 0) {
    const mod100 = n % 100;
    const mod10 = n % 10;
    const suffix = mod100 >= 11 && mod100 <= 13 ? "th" : mod10 === 1 ? "st" : mod10 === 2 ? "nd" : mod10 === 3 ? "rd" : "th";
    return `${n}${suffix} Period`;
  }
  return slot;
}

export const EMPTY_FORM = {
  subjectName: "",
  subjectCode: "",
  schoolLevel: "jhs",
  gradeLevel: JHS_GRADE_BAND,
  subjectType: "Core",
  dailyMinutes: "60",
  classesPerWeek: "4",
  programScope: "Universal",
  strand: "",
  semester: "",
  curriculumVersion: "strengthened_2026",
  totalHours: "160",
  teachingMode: "single",
  requiredTeachers: "1",
  breakoutStreams: [],
  preferredDay: "any",
  preferredPeriodSlot: "any",
  isDoublePeriod: false,
};

export function createDefaultFormState(offeredLevels = "both", bellDuration = 60) {
  const schoolLevel = offeredLevels === "shs_only" ? "shs" : "jhs";
  return {
    ...EMPTY_FORM,
    schoolLevel,
    gradeLevel: schoolLevel === "shs" ? "11" : JHS_GRADE_BAND,
    dailyMinutes: String(bellDuration || 60),
  };
}

export function validateSubjectForm(formState, bellDuration = null) {
  const errors = validateSubjectFormAll(formState, bellDuration);
  return errors.length > 0 ? errors.join(" • ") : null;
}

export function validateSubjectFormAll(formState, bellDuration = null) {
  const errors = [];
  if (formState.schoolLevel !== "jhs" && formState.schoolLevel !== "shs") {
    errors.push("School Level must be JHS or SHS.");
  }

  if (!String(formState.subjectName || "").trim()) {
    errors.push("Subject Name is required.");
  }

  if (!String(formState.subjectCode || "").trim()) {
    errors.push("Subject Code is required.");
  }

  if (!formState.subjectType) {
    errors.push("Subject Type is required.");
  } else if (formState.schoolLevel === "jhs" || formState.schoolLevel === "shs") {
    const allowedTypes = getSubjectTypesForLevel(formState.schoolLevel);
    if (!allowedTypes.includes(formState.subjectType)) {
      errors.push(
        formState.schoolLevel === "jhs"
          ? "Junior High Subject Type must be Core, Specialized, or Enrichment."
          : "Senior High Subject Type must be Core, Applied, Specialized, or Enrichment."
      );
    }
  }

  const daily = Number.parseFloat(formState.dailyMinutes);
  const classes = Number.parseInt(String(formState.classesPerWeek), 10);
  const isDouble = Boolean(formState.isDoublePeriod);
  const maxAllowedDaily = isDouble ? 240 : 120;

  if (Number.isNaN(daily) || daily < 15 || daily > maxAllowedDaily) {
    errors.push(`Daily Duration must be between 15 and ${maxAllowedDaily} minutes.`);
  } else if (Number.isFinite(bellDuration) && bellDuration > 0) {
    const slotCap = isDouble ? bellDuration * 2 : bellDuration;
    if (daily > slotCap) {
      errors.push(
        `${Math.round(daily)}m/meeting exceeds the active ${bellDuration}m ${isDouble ? `Double Period (${slotCap}m)` : "single bell period"}.`
      );
    }
  }

  if (Number.isNaN(classes) || classes < 1 || classes > 8) {
    errors.push("Classes per Week must be between 1 and 8.");
  }

  if (formState.schoolLevel === "jhs" && !String(formState.programScope || "").trim()) {
    errors.push("Select at least one Program Target Scope.");
  }

  if (isDouble && !Number.isNaN(classes) && classes < 2) {
    errors.push("Double Period Block requires at least 2 classes per week.");
  }

  if (isDouble && formState.preferredPeriodSlot === "last") {
    errors.push("Double Period Block cannot start on the Last Period.");
  }

  if (formState.preferredDayError) {
    errors.push(formState.preferredDayError);
  }

  if (formState.preferredDay && formState.preferredDay !== "any" && !Number.isNaN(classes)) {
    const maxSingleDay = isDouble ? 2 : 1;
    if (classes > maxSingleDay) {
      errors.push(`A subject with ${classes} classes/week cannot be locked to ${formState.preferredDay} only; choose "Any Day (Flexible)".`);
    }
  }

  if (formState.schoolLevel === "shs" && !formState.semester) {
    errors.push("Term / Delivery period is required for Senior High School subjects.");
  }

  return errors;
}

export function normalizeSubject(formState, existingId = null) {
  const bellInfo = getBellInfoForLevel(formState.schoolLevel);
  const isDouble = Boolean(formState.isDoublePeriod);
  const syncedDaily = (bellInfo.regularDuration || 60) * (isDouble ? 2 : 1);
  const dailyMinutes = normalizeDailyMinutes(syncedDaily);
  const classesPerWeek = normalizeClassesPerWeek(formState.classesPerWeek);
  const blended = computeBlendedWeeklyMinutes(classesPerWeek, bellInfo, {
    isDoublePeriod: isDouble,
    preferredDay: formState.preferredDay || "any",
  });
  const hoursPerWeek = Math.round(((blended.minWeeklyMins || dailyMinutes * classesPerWeek) / 60) * 100) / 100;
  const now = new Date().toISOString();

  return {
    id: existingId || createSubjectId(),
    subjectName: formState.subjectName.trim(),
    subjectCode: formState.subjectCode.trim().toUpperCase(),
    schoolLevel: formState.schoolLevel,
    gradeLevel: formState.schoolLevel === "shs" ? Number.parseInt(formState.gradeLevel, 10) : (formState.gradeLevel || JHS_GRADE_BAND),
    subjectType: normalizeSubjectTypeByLevel(formState.subjectType, formState.schoolLevel),
    dailyMinutes,
    classesPerWeek,
    hoursPerWeek,
    targetWeeklyMinutes: getSubjectTargetWeeklyMinutes({ ...formState, dailyMinutes, classesPerWeek }, bellInfo),
    programScope: formState.schoolLevel === "jhs" ? (formState.programScope || "Universal") : "Universal",
    semester: formState.schoolLevel === "shs" ? formState.semester : "",
    strand: formState.schoolLevel === "shs" && formState.subjectType !== "Core" ? formState.strand : "",
    curriculumVersion: formState.schoolLevel === "shs" ? (formState.curriculumVersion || "strengthened_2026") : "matatag",
    totalHours: formState.schoolLevel === "shs" ? (Number.parseInt(formState.totalHours, 10) || 160) : null,
    completionPeriod: formState.schoolLevel === "shs" ? (formState.completionPeriod || formState.semester || "All 3 Terms") : "Full Academic Year",
    teachingMode: formState.teachingMode === "breakout" ? "breakout" : "single",
    requiredTeachers: formState.teachingMode === "breakout"
      ? Math.max(2, Math.min(6, Number.parseInt(formState.requiredTeachers, 10) || 2))
      : 1,
    breakoutStreams: formState.teachingMode === "breakout"
      ? (Array.isArray(formState.breakoutStreams)
          ? formState.breakoutStreams
              .slice(0, Math.max(2, Math.min(6, Number.parseInt(formState.requiredTeachers, 10) || 2)))
              .map((s, idx) => {
                const obj = getStreamObj(s, idx);
                return {
                  name: obj.name.trim() || `Stream ${idx + 1}`,
                  requiredMajor: obj.requiredMajor ? obj.requiredMajor.trim() : "",
                  defaultTeacherId: obj.defaultTeacherId ? obj.defaultTeacherId.trim() : "",
                };
              })
          : typeof formState.breakoutStreams === "string"
          ? formState.breakoutStreams.split(",").map((s, idx) => ({
              name: s.trim() || `Stream ${idx + 1}`,
              requiredMajor: "",
              defaultTeacherId: "",
            })).filter((s) => s.name)
          : [])
      : [],
    preferredDay: formState.preferredDay || "any",
    preferredPeriodSlot: formState.preferredPeriodSlot || "any",
    isDoublePeriod: Boolean(formState.isDoublePeriod),
    createdAt: now,
    updatedAt: now,
  };
}

export function getSubjectTypesForLevel(schoolLevel) {
  return schoolLevel === "shs" ? SHS_SUBJECT_TYPES : JHS_SUBJECT_TYPES;
}

export function normalizeSubjectTypeByLevel(subjectType, schoolLevel) {
  const normalized = String(subjectType || "").trim().toLowerCase();

  if (schoolLevel === "shs") {
    if (normalized === "applied") {
      return "Applied";
    }
    if (normalized === "specialized") {
      return "Specialized";
    }
    if (normalized === "enrichment") {
      return "Enrichment";
    }
    if (normalized === "core") {
      return "Core";
    }

    return "";
  }

  if (normalized === "specialized") {
    return "Specialized";
  }
  if (normalized === "enrichment") {
    return "Enrichment";
  }
  if (normalized === "core") {
    return "Core";
  }

  return "";
}

export function normalizeDailyMinutes(value) {
  const parsed = Number.parseFloat(value);
  if (Number.isNaN(parsed)) {
    return 0;
  }

  const rounded = Math.round(parsed);
  if (rounded <= 0) return 0;
  if (rounded > 120) return 120;
  return rounded;
}

export function normalizeClassesPerWeek(value) {
  const parsed = Number.parseInt(String(value), 10);
  if (Number.isNaN(parsed)) return 0;
  if (parsed <= 0) return 0;
  if (parsed > 8) return 8;
  return parsed;
}

export function computeHoursPerWeekFromWorkload(dailyMinutes, classesPerWeek) {
  if (Number.isNaN(dailyMinutes) || Number.isNaN(classesPerWeek) || dailyMinutes <= 0 || classesPerWeek <= 0) {
    return 0;
  }

  return Math.round((dailyMinutes * classesPerWeek / 60) * 100) / 100;
}

export function createSubjectId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function createContextKey(subject) {
  const schoolLevel = String(subject.schoolLevel || "").toLowerCase();
  const gradeLevel = schoolLevel === "shs" ? String(subject.gradeLevel || "") : String(subject.gradeLevel || JHS_GRADE_BAND);
  const semester = schoolLevel === "shs" ? String(subject.semester || "").toLowerCase() : "";
  const subjectType = String(subject.subjectType || "").toLowerCase();
  const programScope = schoolLevel === "jhs" ? String(subject.programScope || "universal").toLowerCase() : "universal";
  const strand = schoolLevel === "shs" && subjectType !== "core" ? String(subject.strand || "").toLowerCase() : "all";

  return [
    String(subject.subjectCode || "").trim().toLowerCase(),
    schoolLevel,
    gradeLevel,
    semester,
    programScope,
    strand,
  ].join("|");
}

export function parseBooleanFlag(value) {
  if (typeof value === "boolean") return value;
  const normalized = String(value || "").trim().toLowerCase();
  return normalized === "true" || normalized === "1" || normalized === "yes" || normalized === "y" || normalized === "double";
}

export function normalizePreferredDay(value) {
  const raw = String(value || "").trim().toLowerCase();
  if (!raw || raw === "any" || raw.includes("flexible")) return { day: "any", error: null };
  if (raw === "mon" || raw.includes("monday")) return { day: "Monday", error: null };
  if (raw === "tue" || raw.includes("tuesday")) return { day: "Tuesday", error: null };
  if (raw === "wed" || raw.includes("wednesday")) return { day: "Wednesday", error: null };
  if (raw === "thu" || raw.includes("thursday")) return { day: "Thursday", error: null };
  if (raw === "fri" || raw.includes("friday")) return { day: "Friday", error: null };
  return { day: "any", error: `Invalid Preferred Day "${value}" (use Any, Monday–Friday).` };
}

export function normalizePreferredSlot(value) {
  const raw = String(value || "").trim().toLowerCase();
  if (!raw || raw === "any" || raw.includes("flexible")) return "any";
  if (raw.includes("morning") || raw === "am" || raw.includes("before lunch")) return "morning";
  if (raw.includes("afternoon") || raw === "pm" || raw.includes("after lunch")) return "afternoon";
  if (raw.includes("last") || raw.includes("end of day")) return "last";
  if (raw === "first" || raw.startsWith("1st") || raw === "1") return "1";
  const numMatch = raw.match(/\b([1-9]|10)\b/);
  if (numMatch) return numMatch[1];
  return "any";
}

export function normalizeImportedProgramScope(value) {
  const raw = String(value || "").trim();
  if (!raw) return "Universal";
  const tokens = raw
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const low = part.toLowerCase();
      if (low.includes("universal") || low === "all") return "Universal";
      if (low === "regular") return "Regular";
      if (low === "ste" || low === "sp-stem" || low === "stem") return "SP-STEM";
      if (low === "spa") return "SPA";
      if (low === "spj") return "SPJ";
      if (low.includes("intervention") || low.includes("aral")) return "Intervention";
      return part;
    });
  return serializeScopeList(Array.from(new Set(tokens))) || "Universal";
}

export function mapImportedRowToForm(row, defaultSchoolLevel = "jhs", bellDurations = { jhs: 60, shs: 50 }) {
  if (!row || typeof row !== "object") {
    return null;
  }

  const normalizedRow = Object.entries(row).reduce((accumulator, [key, value]) => {
    accumulator[normalizeHeaderKey(key)] = String(value ?? "").trim();
    return accumulator;
  }, {});

  const subjectName = pickValue(normalizedRow, ["subjectname", "subject", "name"]);
  const subjectCode = pickValue(normalizedRow, ["subjectcode", "code"]);
  const schoolLevel = normalizeSchoolLevel(pickValue(normalizedRow, ["schoollevel", "level"])) || (defaultSchoolLevel === "shs" ? "shs" : "jhs");
  const subjectType = normalizeSubjectType(pickValue(normalizedRow, ["subjecttype", "type"]), schoolLevel) || "Core";
  const defaultBellDuration = String((schoolLevel === "shs" ? bellDurations?.shs : bellDurations?.jhs) || 60);
  const dailyMinutesRaw = pickValue(normalizedRow, ["dailymintutes", "dailyminutes", "dailyduration", "dailymins"]) || defaultBellDuration;
  const classesPerWeekRaw = pickValue(normalizedRow, ["classesperweek", "classesweekly", "sessionsperweek", "classes"]) || "4";
  const gradeLevelRaw = pickValue(normalizedRow, ["gradelevel", "grade"]);
  const semester = normalizeSemester(pickValue(normalizedRow, ["semester", "term"])) || (schoolLevel === "shs" ? "All 3 Terms" : "");
  const programScopeRaw = pickValue(normalizedRow, ["programscope", "scope", "program"]);
  const strand = pickValue(normalizedRow, ["strand", "cluster"]);
  const totalHours = pickValue(normalizedRow, ["totalhours", "requiredhours"]);
  const isDoublePeriod = pickValue(normalizedRow, ["isdoubleperiod", "doubleperiod"]);
  const preferredDayRaw = pickValue(normalizedRow, ["preferredday", "day"]);
  const preferredPeriodSlotRaw = pickValue(normalizedRow, ["preferredperiodslot", "preferredslot", "slot"]);
  const teachingModeRaw = pickValue(normalizedRow, ["teachingmode", "mode"]).toLowerCase();
  const breakoutStreamsRaw = pickValue(normalizedRow, ["breakoutstreams", "streams"]);

  if (!subjectName && !subjectCode) {
    return null;
  }

  // Keep raw parsed numbers so invalid out-of-range values fail validation instead of silently clamping
  const parsedDaily = Number.parseFloat(dailyMinutesRaw);
  const parsedClasses = Number.parseInt(String(classesPerWeekRaw), 10);
  const rawDailyMinutes = Number.isNaN(parsedDaily) ? NaN : Math.round(parsedDaily);
  const rawClassesPerWeek = Number.isNaN(parsedClasses) ? NaN : parsedClasses;
  const derivedHoursPerWeek =
    Number.isFinite(rawDailyMinutes) && Number.isFinite(rawClassesPerWeek) && rawDailyMinutes > 0 && rawClassesPerWeek > 0
      ? computeHoursPerWeekFromWorkload(rawDailyMinutes, rawClassesPerWeek)
      : 0;

  let cleanName = subjectName;
  let cleanCode = subjectCode;
  if (schoolLevel === "jhs" && subjectType === "Core") {
    cleanName = subjectName.replace(/\s+\d+$/g, "").trim();
    cleanCode = subjectCode.replace(/\d+$/g, "").trim();
  }

  const dayCheck = normalizePreferredDay(preferredDayRaw);
  const normalizedStreams = breakoutStreamsRaw
    ? breakoutStreamsRaw
        .split(/[;|]/u)
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 6)
        .map((name) => ({ name, requiredMajor: "", defaultTeacherId: "" }))
    : [];
  const isBreakout = teachingModeRaw.includes("breakout") || normalizedStreams.length >= 2;

  return {
    id: `SUBJ-${cleanCode || "x"}-${Math.floor(Math.random() * 100000)}`,
    subjectName: cleanName,
    subjectCode: cleanCode,
    schoolLevel,
    gradeLevel: schoolLevel === "shs" ? normalizeShsGrade(gradeLevelRaw) : (normalizeJhsGrade(gradeLevelRaw) || "7-10"),
    subjectType,
    dailyMinutes: rawDailyMinutes,
    classesPerWeek: rawClassesPerWeek,
    hoursPerWeek: derivedHoursPerWeek,
    programScope: schoolLevel === "jhs" ? normalizeImportedProgramScope(programScopeRaw) : "Universal",
    semester: schoolLevel === "shs" ? semester : "",
    strand: schoolLevel === "shs" && subjectType !== "Core" ? strand : "",
    totalHours: schoolLevel === "shs" ? (Number.parseInt(totalHours, 10) || 160) : null,
    isDoublePeriod: parseBooleanFlag(isDoublePeriod),
    preferredDay: dayCheck.day,
    preferredDayError: dayCheck.error,
    preferredPeriodSlot: normalizePreferredSlot(preferredPeriodSlotRaw),
    teachingMode: isBreakout ? "breakout" : "single",
    requiredTeachers: isBreakout ? Math.max(2, normalizedStreams.length || 2) : 1,
    breakoutStreams: isBreakout ? normalizedStreams : [],
  };
}

export function normalizeHeaderKey(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/gu, "");
}

export function pickValue(row, keys) {
  for (const key of keys) {
    if (row[key]) {
      return row[key];
    }
  }

  return "";
}

export function normalizeSchoolLevel(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (!normalized) {
    return "";
  }

  if (normalized.includes("senior") || normalized === "shs") {
    return "shs";
  }

  if (normalized.includes("junior") || normalized === "jhs") {
    return "jhs";
  }

  return "";
}

export function normalizeSubjectType(value, schoolLevel) {
  const normalized = String(value || "").trim().toLowerCase();

  if (schoolLevel === "shs") {
    if (normalized === "applied") {
      return "Applied";
    }
    if (normalized === "specialized") {
      return "Specialized";
    }
    if (normalized === "enrichment") {
      return "Enrichment";
    }
    if (normalized === "core") {
      return "Core";
    }

    return "";
  }

  if (normalized === "specialized") {
    return "Specialized";
  }
  if (normalized === "enrichment") {
    return "Enrichment";
  }
  if (normalized === "core") {
    return "Core";
  }

  return "";
}

export function normalizeSemester(value) {
  const normalized = String(value || "").trim().toLowerCase();
  if (!normalized) {
    return "";
  }

  if (normalized.includes("all") || normalized.includes("3") || normalized.includes("year")) {
    return "All 3 Terms";
  }
  if (normalized.includes("term 1") || normalized === "t1" || normalized === "term1") {
    return "Term 1";
  }
  if (normalized.includes("term 2") || normalized === "t2" || normalized === "term2") {
    return "Term 2";
  }
  if (normalized.includes("term 3") || normalized === "t3" || normalized === "term3") {
    return "Term 3";
  }
  if (normalized.includes("first") || normalized === "1" || normalized === "1st" || normalized === "sem 1" || normalized === "sem1") {
    return "First Semester";
  }
  if (normalized.includes("last") || normalized.includes("second") || normalized === "2" || normalized === "2nd" || normalized === "sem 2" || normalized === "sem2") {
    return "Last Semester";
  }

  return value;
}

export function normalizeShsGrade(value) {
  const parsed = Number.parseInt(String(value || "").trim(), 10);
  if (parsed === 11 || parsed === 12) {
    return String(parsed);
  }

  return "";
}

export function normalizeJhsGrade(value) {
  const text = String(value || "").trim();
  if (!text) return "7-10";

  const lower = text.toLowerCase();
  if (
    text.includes("7-10") ||
    text.includes("7–10") ||
    lower.includes("7-10") ||
    lower.includes("7–10") ||
    lower.includes("universal") ||
    lower.includes("shared") ||
    lower.includes("all")
  ) {
    return "7-10";
  }

  if (text === "7" || lower === "grade 7") return "7";
  if (text === "8" || lower === "grade 8") return "8";
  if (text === "9" || lower === "grade 9") return "9";
  if (text === "10" || lower === "grade 10") return "10";

  const matched = text.match(/\b(7|8|9|10)\b/);
  if (matched && !text.includes("-") && !text.includes("–")) {
    return matched[1];
  }

  return "7-10";
}

export function stripAuditFields(subject) {
  const { createdAt, updatedAt, ...rest } = subject;
  return rest;
}

export function getGradeSortValue(subject) {
  if (subject.schoolLevel === "jhs") {
    const raw = String(subject.gradeLevel || "7-10").trim();
    if (raw.includes("7-10") || raw.includes("7–10")) return 7.0;
    const n = Number.parseInt(raw, 10);
    return Number.isNaN(n) ? 7.9 : 7 + n * 0.01;
  }

  const parsed = Number.parseInt(String(subject.gradeLevel), 10);
  return Number.isNaN(parsed) ? 99 : parsed;
}

export function getInitialSubjects() {
  if (typeof window === "undefined") {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(SUBJECTS_STORAGE_KEY);
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }

    let needsSync = false;
    const synchronized = parsed.map((subject) => {
      const schoolLevel = subject.schoolLevel === "shs" ? "shs" : "jhs";
      const normalizedType = normalizeSubjectTypeByLevel(subject.subjectType, schoolLevel);
      const code = String(subject.subjectCode || "").trim().toUpperCase();
      const scope = String(subject.programScope || "").toLowerCase();

      const hasDaily = Number(subject.dailyMinutes) > 0;
      const hasClasses = Number(subject.classesPerWeek) > 0;
      const dailyMinutes = hasDaily ? Number(subject.dailyMinutes) : 60;

      let fallbackClasses = 4;
      if (code === "DEVREAD" || code === "HGP" || code === "ARAL" || normalizedType === "Enrichment") {
        fallbackClasses = 1;
      } else if (code === "ELEMALG" || code === "ENVSCI" || code === "ICT-STEM" || (code === "ICT" && scope.includes("stem") && !scope.includes("spj"))) {
        fallbackClasses = 3;
      }
      const classesPerWeek = hasClasses ? Number(subject.classesPerWeek) : fallbackClasses;
      const computedHours = Math.round(((dailyMinutes * classesPerWeek) / 60) * 100) / 100;
      let hoursPerWeek = Number(subject.hoursPerWeek);
      if (Number.isNaN(hoursPerWeek) || hoursPerWeek <= 0) {
        hoursPerWeek = computedHours;
        needsSync = true;
      }
      if (!hasDaily || !hasClasses) {
        needsSync = true;
      }

      const targetWeeklyMinutes = Number(subject.targetWeeklyMinutes) > 0
        ? Number(subject.targetWeeklyMinutes)
        : getSubjectTargetWeeklyMinutes({ ...subject, schoolLevel, subjectType: normalizedType });

      let teachingMode = subject.teachingMode || (code === "SPASPEC" ? "breakout" : "single");
      let requiredTeachers = subject.requiredTeachers != null ? Number(subject.requiredTeachers) : (code === "SPASPEC" ? 3 : 1);
      let breakoutStreams = subject.breakoutStreams || (code === "SPASPEC" ? ["Media Arts", "Dance Arts", "Instrumental Music"] : []);
      if (!subject.teachingMode && code === "SPASPEC") {
        needsSync = true;
      }

      if (schoolLevel === "jhs") {
        let cleanName = subject.subjectName || "";
        let cleanCode = subject.subjectCode || "";
        if (normalizedType === "Core") {
          cleanName = cleanName.replace(/\s+\d+$/g, "").trim();
          cleanCode = cleanCode.replace(/\d+$/g, "").trim();
        }
        return {
          ...subject,
          subjectName: cleanName,
          subjectCode: cleanCode,
          schoolLevel,
          subjectType: normalizedType,
          dailyMinutes,
          classesPerWeek,
          hoursPerWeek,
          targetWeeklyMinutes,
          programScope: subject.programScope || "Universal",
          gradeLevel: subject.gradeLevel || JHS_GRADE_BAND,
          semester: "",
          strand: "",
          teachingMode,
          requiredTeachers,
          breakoutStreams,
        };
      }

      return {
        ...subject,
        schoolLevel,
        subjectType: normalizedType,
        dailyMinutes,
        classesPerWeek,
        hoursPerWeek,
        targetWeeklyMinutes,
        strand: normalizedType !== "Core" ? subject.strand || "" : "",
        teachingMode,
        requiredTeachers,
        breakoutStreams,
      };
    });

    if (needsSync && typeof window !== "undefined") {
      try {
        window.localStorage.setItem(SUBJECTS_STORAGE_KEY, JSON.stringify(synchronized));
      } catch {
        // ignore quota error during initial hydration
      }
    }

    return synchronized;
  } catch {
    return [];
  }
}

export function getOfferedLevels() {
  if (typeof window === "undefined") return "both";
  try {
    const raw = window.localStorage.getItem("turotugma_school_profile");
    if (!raw) return "both";
    const parsed = JSON.parse(raw);
    return parsed.offeredLevels || "both";
  } catch {
    return "both";
  }
}

