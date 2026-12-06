/**
 * @file utils/teacherWorkloadEngine.js
 * @module utils/teacherWorkloadEngine
 * @description Single source of truth for DepEd DO 005, s. 2024 & RA 4670 faculty load calculations,
 * ancillary/advisory credit reliefs, multi-level JHS/SHS bell scaling, and solver capacity caps.
 */

import {
  extractBellInfoFromLevelConfig,
  getDepEdMaxPeriodsForBell,
  getSlotMinutesForDay,
  readStoredBellInfo,
} from "./bellScheduleMath";

const MAJOR_ANCILLARY_RE =
  /\bdrrm\b|\bict\b|lis\/ebeis|grade\s*(level|chair)|canteen|sbm|guidance\s*(desig|coord)|property\s*custodian|prefect\s*of\s*discipline|chairperson|coordinator|dept\.?\s*head|department\s*head/i;

export function isTeacherPartTime(teacher) {
  if (!teacher) return false;
  const empStatus = String(teacher.employmentStatus || "").toLowerCase();
  const arrangement = String(teacher.workingArrangement || "").toLowerCase();
  return (
    empStatus.includes("part-time") ||
    empStatus.includes("parttime") ||
    arrangement.includes("part-time") ||
    arrangement.includes("parttime")
  );
}

export function isTeacherClassAdviserProfile(teacher, hasAbsorbedHgp = false) {
  if (hasAbsorbedHgp) return true;
  if (!teacher) return false;
  if (teacher.isClassAdviser) return true;
  if (Array.isArray(teacher.ancillaryAssignments)) {
    return teacher.ancillaryAssignments.some((a) => String(a).toLowerCase().includes("adviser"));
  }
  return false;
}

export function isTeacherMajorAncillary(teacher) {
  if (!teacher) return false;
  const designation = String(teacher.designation || "");
  const ancillaries = Array.isArray(teacher.ancillaryAssignments)
    ? teacher.ancillaryAssignments.join(" ")
    : String(teacher.ancillaryAssignments || "");
  return MAJOR_ANCILLARY_RE.test(`${designation} ${ancillaries}`);
}

export function getTeacherAncillaryCreditHours(teacher, options = {}) {
  const {
    isClassAdviser = isTeacherClassAdviserProfile(teacher),
    isMajorAncillary = isTeacherMajorAncillary(teacher),
    hasAnyAssignment = true,
  } = options;

  if (!hasAnyAssignment) return 0;

  const rawExplicit = Number(teacher?.ancillaryCreditHours);
  const explicitCredit = Number.isFinite(rawExplicit) && rawExplicit > 0 ? Math.min(20, rawExplicit) : 0;
  const roleCredit = isClassAdviser ? 5 : isMajorAncillary ? 4 : 0;
  return Math.max(explicitCredit, roleCredit);
}

export function getTeacherStatutoryLimits(teacher) {
  const partTime = isTeacherPartTime(teacher);
  return {
    isPartTime: partTime,
    minBalancedHours: partTime ? 10 : 15,
    maxTeachingContactHours: partTime ? 20 : 30,
  };
}

export function collectUniqueCellTeacherIds(asgn) {
  const ids = [];
  const seen = new Set();
  const push = (id) => {
    if (id === null || id === undefined || id === "") return;
    const key = String(id);
    if (seen.has(key)) return;
    seen.add(key);
    ids.push(key);
  };

  if (!asgn || typeof asgn !== "object") return ids;
  push(asgn.teacherId);
  if (Array.isArray(asgn.coTeacherIds)) {
    asgn.coTeacherIds.forEach(push);
  }
  if (Array.isArray(asgn.breakoutAssignments)) {
    asgn.breakoutAssignments.forEach((b) => push(b?.teacherId));
  }
  return ids;
}

export function detectHgpAssignment(asgn, subjectsMap) {
  if (!asgn) return false;
  let sub = null;
  if (subjectsMap instanceof Map) {
    sub = asgn.subjectId ? subjectsMap.get(asgn.subjectId) : null;
  } else if (subjectsMap && typeof subjectsMap === "object" && asgn.subjectId) {
    sub = subjectsMap[asgn.subjectId] || null;
  }

  const subCode = String(sub?.subjectCode || sub?.code || "").toUpperCase();
  const subName = String(sub?.subjectName || sub?.name || asgn.subjectName || asgn.subjectId || "").toLowerCase();
  const subjIdLower = String(asgn.subjectId || "").toLowerCase();

  return (
    subCode === "HGP" ||
    subCode === "HRG" ||
    subCode === "ADV" ||
    subjIdLower === "hgp" ||
    subjIdLower === "hrg" ||
    subjIdLower.includes("homeroom") ||
    subName.includes("homeroom") ||
    subName.includes("guidance program") ||
    subName.includes("advisory")
  );
}

export function resolveAssignmentDay(asgn) {
  if (!asgn) return "";
  if (asgn.day) return String(asgn.day);
  if (asgn.dayName) return String(asgn.dayName);
  const rawKey = String(asgn.cellKey || "");
  const keySlot = rawKey.includes("|") ? rawKey.split("|")[1] : rawKey.split("_").slice(1).join("_");
  const slotSource = String(asgn.slotId || keySlot || "");
  return slotSource.split(/[-_]/)[0].trim();
}

export function resolveAssignmentBellInfo(asgn, defaultBellInfo, jhsBellInfo, shsBellInfo) {
  const schedType = String(asgn?.scheduleType || asgn?.schoolLevel || asgn?.level || "").toLowerCase();
  if (schedType.includes("shs") || schedType.includes("senior")) {
    return shsBellInfo || defaultBellInfo || readStoredBellInfo("shs");
  }
  if (schedType.includes("jhs") || schedType.includes("junior")) {
    return jhsBellInfo || defaultBellInfo || readStoredBellInfo("jhs");
  }
  return defaultBellInfo || jhsBellInfo || shsBellInfo || readStoredBellInfo("jhs");
}

/**
 * Returns the effective weekly classroom period cap for solver planning & load evaluation,
 * accounting for DO 012/005 bell scaling, part-time, Class Adviser, major/custom ancillary credits,
 * and optional teacher availability restrictions.
 */
export function getTeacherEffectivePeriodCap(teacher, bellInfo, customMaxCap = 24, options = {}) {
  const info = typeof bellInfo === "object" && bellInfo !== null ? bellInfo : readStoredBellInfo("jhs");
  const isPartTime = isTeacherPartTime(teacher);
  const isAdviser = isTeacherClassAdviserProfile(teacher);
  const isMajorAncillary = isTeacherMajorAncillary(teacher);

  const bellScaledCap = getDepEdMaxPeriodsForBell(
    { isAdviser, isPartTime, isMajorAncillary },
    info,
    customMaxCap
  );

  // Respect explicit custom ancillaryCreditHours (e.g. 6h or 8h special designation)
  const potentialCredit = getTeacherAncillaryCreditHours(teacher, {
    isClassAdviser: isAdviser,
    isMajorAncillary,
    hasAnyAssignment: true,
  });
  const avgMins = Number(info?.avgSlotMinutes) || 60;
  const maxTotalHours = isPartTime ? 20 : 30;
  const maxClassroomHours = Math.max(4, maxTotalHours - (isPartTime ? 0 : potentialCredit));
  const statutoryClassroomPeriodCap = Math.max(1, Math.floor((maxClassroomHours * 60 + 0.01) / avgMins));

  let effectiveCap = Math.min(bellScaledCap, statutoryClassroomPeriodCap);

  if (Number.isFinite(options?.availableSlotsCount)) {
    const existingPeriods = Math.max(0, Number(options.existingPeriods) || 0);
    effectiveCap = Math.min(effectiveCap, Math.max(0, options.availableSlotsCount + existingPeriods));
  }

  return Math.max(0, effectiveCap);
}

/**
 * Normalizes an assignments collection (Array or Record<cellKey, assignmentObj>) and computes
 * per-teacher load metrics aligned with DO 005, s. 2024 & RA 4670.
 */
export function computeUnifiedTeacherLoads({
  facultyList = [],
  assignments = [],
  subjectsMap = null,
  sectionsMap = null,
  jhsBellInfo = null,
  shsBellInfo = null,
  defaultBellInfo = null,
} = {}) {
  const resolvedJhsBell = jhsBellInfo || defaultBellInfo || readStoredBellInfo("jhs");
  const resolvedShsBell = shsBellInfo || defaultBellInfo || readStoredBellInfo("shs");
  const fallbackBell = defaultBellInfo || resolvedJhsBell;

  const assignmentList = Array.isArray(assignments)
    ? assignments
    : Object.entries(assignments || {}).map(([cellKey, asgn]) => {
        const rawKey = String(cellKey || "");
        const parts = rawKey.includes("|") ? rawKey.split("|") : rawKey.split("_");
        return {
          ...(asgn || {}),
          cellKey,
          sectionId: asgn?.sectionId || parts[0] || "",
          slotId: asgn?.slotId || (rawKey.includes("|") ? parts[1] : parts.slice(1).join("_")) || "",
        };
      });

  const teacherStats = new Map();
  const ensureStat = (tid) => {
    const key = String(tid);
    if (!teacherStats.has(key)) {
      teacherStats.set(key, {
        periodCount: 0,
        totalMinutes: 0,
        hasAdvisoryHGP: false,
      });
    }
    return teacherStats.get(key);
  };

  assignmentList.forEach((asgn) => {
    if (!asgn) return;
    const isHGP = detectHgpAssignment(asgn, subjectsMap);
    const cellTeachers = collectUniqueCellTeacherIds(asgn);
    if (cellTeachers.length === 0) return;

    const bell = resolveAssignmentBellInfo(asgn, fallbackBell, resolvedJhsBell, resolvedShsBell);
    const dayName = resolveAssignmentDay(asgn);
    const explicitDur = Number(asgn.durationMinutes);
    const slotMinutes =
      Number.isFinite(explicitDur) && explicitDur > 0
        ? explicitDur
        : getSlotMinutesForDay(dayName, bell);

    cellTeachers.forEach((tid) => {
      const stat = ensureStat(tid);
      if (isHGP && !stat.hasAdvisoryHGP) {
        stat.hasAdvisoryHGP = true;
        return;
      }
      stat.periodCount += 1;
      stat.totalMinutes += slotMinutes;
    });
  });

  const adviserSectionMap = new Map();
  if (sectionsMap instanceof Map) {
    sectionsMap.forEach((sec) => {
      if (sec?.adviserId) adviserSectionMap.set(String(sec.adviserId), sec.id);
    });
  } else if (Array.isArray(sectionsMap)) {
    sectionsMap.forEach((sec) => {
      if (sec?.adviserId) adviserSectionMap.set(String(sec.adviserId), sec.id);
    });
  }

  const byId = new Map();
  const rows = (Array.isArray(facultyList) ? facultyList : []).map((faculty) => {
    const stat = teacherStats.get(String(faculty.id)) || {
      periodCount: 0,
      totalMinutes: 0,
      hasAdvisoryHGP: false,
    };

    const periodCount = stat.periodCount;
    const totalMinutes = stat.totalMinutes;
    const classroomContactHours = Math.round((totalMinutes / 60) * 10) / 10;

    const isClassAdviser = isTeacherClassAdviserProfile(faculty, stat.hasAdvisoryHGP);
    const isMajorAncillary = isTeacherMajorAncillary(faculty);
    const hasAnyAssignment = periodCount > 0 || stat.hasAdvisoryHGP;

    // Potential vs credited hours: unassigned teachers keep 0 earned credit until assigned.
    const ancillaryCreditHours = getTeacherAncillaryCreditHours(faculty, {
      isClassAdviser,
      isMajorAncillary,
      hasAnyAssignment: true,
    });
    const earnedCreditHours = getTeacherAncillaryCreditHours(faculty, {
      isClassAdviser,
      isMajorAncillary,
      hasAnyAssignment,
    });

    const limits = getTeacherStatutoryLimits(faculty);
    // Part-time ceiling is strictly 20h total; full-time credits DO 005 reliefs (+5h adviser / +4h major / custom).
    const creditAdded = limits.isPartTime ? 0 : earnedCreditHours;
    const totalHours = Math.round((classroomContactHours + creditAdded) * 10) / 10;
    const dailyHours = Math.round((totalHours / 5) * 10) / 10;
    const percent = Math.round((totalHours / limits.maxTeachingContactHours) * 100);

    let status = "Unassigned";
    if (!hasAnyAssignment && totalHours === 0) {
      status = "Unassigned";
    } else if (totalHours < limits.minBalancedHours) {
      status = "Underload";
    } else if (totalHours <= limits.maxTeachingContactHours) {
      status = "Balanced";
    } else {
      status = "Overload";
    }

    const statutoryTier =
      !hasAnyAssignment && totalHours === 0
        ? "Unassigned"
        : totalHours >= limits.maxTeachingContactHours
        ? "Full load"
        : "Part load";

    const row = {
      teacherId: faculty.id,
      faculty,
      periodCount,
      totalMinutes,
      classroomContactHours,
      hasAdvisoryHGP: stat.hasAdvisoryHGP,
      isClassAdviser,
      isMajorAncillary,
      isPartTime: limits.isPartTime,
      ancillaryCreditHours,
      advisoryCreditAdded: creditAdded,
      totalHours,
      dailyHours,
      minBalancedHours: limits.minBalancedHours,
      maxTeachingContactHours: limits.maxTeachingContactHours,
      percent,
      status,
      statutoryTier,
      advisorySectionId:
        adviserSectionMap.get(String(faculty.id)) || faculty.advisorySectionId || null,
    };

    byId.set(String(faculty.id), row);
    return row;
  });

  return { rows, byId };
}

export function extractTeacherLoadMapForLevel(levelConfig, schoolLevel, facultyList, assignments, subjectsMap) {
  const bell = extractBellInfoFromLevelConfig(levelConfig || {}, schoolLevel || "jhs");
  return computeUnifiedTeacherLoads({
    facultyList,
    assignments,
    subjectsMap,
    jhsBellInfo: bell,
    shsBellInfo: bell,
    defaultBellInfo: bell,
  });
}
