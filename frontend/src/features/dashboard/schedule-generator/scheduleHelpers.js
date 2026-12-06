/**
 * @file features/dashboard/schedule-generator/scheduleHelpers.js
 * @module dashboard/schedule-generator/scheduleHelpers
 * @description Slot builders, placement lock matching, break/compaction utilities, and SPA breakout logic.
 */

import {
  extractBellInfoFromLevelConfig,
  getSlotMinutesForDay,
  getDepEdMaxPeriodsForBell,
} from "../../../utils/bellScheduleMath";
import {
  FACULTY_STORAGE_KEY,
  DRAFTS_STORAGE_KEY,
  CONFIG_STORAGE_KEY,
  DAYS,
  SCHEDULE_OPTIONS,
  DEFAULT_CONFIG
} from "./constants";

export function getSubjectsForSection(section, subjects, scheduleType) {
  if (!section || !Array.isArray(subjects)) {
    return [];
  }

  if (scheduleType === "jhs") {
    const sectionGrade = parseGrade(section.grade);
    const rawClassification = String(section.classification || "").trim();

    let classification = "Regular";
    const lowerClass = rawClassification.toLowerCase();
    if (lowerClass.includes("spa")) {
      classification = "SPA";
    } else if (lowerClass.includes("spj")) {
      classification = "SPJ";
    } else if (lowerClass.includes("stem") || lowerClass.includes("ste") || lowerClass.includes("special science")) {
      classification = "SP-STEM";
    } else if (lowerClass.includes("regular")) {
      classification = "Regular";
    }

    const jhsSubjects = subjects.filter((s) => s.schoolLevel === "jhs");

    const matched = jhsSubjects.filter((subject) => {
      const name = String(subject.subjectName || "").trim();
      const code = String(subject.subjectCode || "").trim().toUpperCase();
      const scope = String(subject.programScope || "").trim();
      const lowerScope = scope.toLowerCase();
      const type = String(subject.subjectType || "").trim().toLowerCase();
      const subjectGradeStr = String(subject.gradeLevel || "").trim();

      // STRICT GRADE EXCLUSIVITY:
      // If a subject is strictly exclusive to a grade level (e.g., Grade 7 exclusive subjects like DEVREAD, ELEMALG, ENVSCI, or subjects with explicit grade), it MUST match sectionGrade!
      if (!doesJhsSubjectMatchGrade(subject, sectionGrade)) {
        return false;
      }

      // Check for SP-STEM enhanced / specialized subjects
      const isEnhancedStem =
        code === "DEVREAD" || name.toLowerCase().includes("developmental reading") ||
        code === "ELEMALG" || name.toLowerCase().includes("elementary algebra") ||
        code === "ENVSCI" || name.toLowerCase().includes("environmental science") ||
        code.includes("RESEARCH") || name.toLowerCase().includes("research") ||
        code.includes("BIOTECH") || name.toLowerCase().includes("biotechnology") ||
        lowerScope.includes("stem") || lowerScope.includes("ste");

      if (isEnhancedStem) {
        // EXCLUSIVELY for SP-STEM sections ONLY
        if (classification !== "SP-STEM") {
          return false;
        }
        if (!doesJhsSubjectMatchGrade(subject, sectionGrade)) {
          return false;
        }
        return true;
      }

      // 1. HGP (Homeroom Guidance Program): ALL sections
      if (code === "HGP" || name.toUpperCase() === "HGP" || name.toLowerCase().includes("homeroom guidance")) {
        return true;
      }

      // 2. Aral Program: Regular sections (or targeted intervention sections if configured as Intervention scope)
      if (code === "ARAL" || name.toLowerCase().includes("aral program")) {
        if (lowerScope.includes("intervention")) {
          return Boolean(section.isInterventionSection || section.needsRemediation);
        }
        return classification === "Regular";
      }

      // 3. TLE: Regular and SPA sections ONLY (No TLE subject for SPJ and SP-STEM)
      if (code === "TLE" || name.toUpperCase().includes("TLE") || name.toLowerCase().includes("technology and livelihood")) {
        return classification === "Regular" || classification === "SPA";
      }

      // 4. SPA Specialization: SPA sections ONLY
      if (code === "SPASPEC" || name.toLowerCase().includes("spa specialization") || lowerScope.includes("spa")) {
        return classification === "SPA";
      }

      // 5. ICT: SPJ and SP-STEM sections ONLY (differentiated: 4x for SPJ, 3x for SP-STEM)
      if (code.startsWith("ICT") || name.toUpperCase().includes("ICT")) {
        const isSpjOnly = lowerScope.includes("spj") && !lowerScope.includes("stem");
        const isStemOnly = (lowerScope.includes("stem") || lowerScope.includes("ste")) && !lowerScope.includes("spj");
        if (isSpjOnly) return classification === "SPJ";
        if (isStemOnly) return classification === "SP-STEM";
        return classification === "SPJ" || classification === "SP-STEM";
      }

      // 6. Core Subjects (Mathematics, Science, Filipino, English, Values Education, Araling Panlipunan, MAPEH)
      const isCoreSubjectName = [
        "MATHEMATICS", "SCIENCE", "FILIPINO", "ENGLISH",
        "VALUES EDUCATION", "ARALING PANLIPUNAN", "MAPEH", "ESP", "EDUKASYON SA PAGPAPAKAKATAO"
      ].some((cName) => name.toUpperCase().includes(cName) || code.includes(cName));

      if (isCoreSubjectName) {
        return true;
      }

      // Direct Section-Specific Match:
      // If a subject is explicitly assigned to this section by ID, section name, or program scope:
      const sectionNameLower = String(section.name || "").trim().toLowerCase();
      const isExplicitForThisSection =
        (subject.sectionId && String(subject.sectionId) === String(section.id)) ||
        (subject.sectionName && String(subject.sectionName).trim().toLowerCase() === sectionNameLower) ||
        (subject.exclusiveToSection && String(subject.exclusiveToSection).trim().toLowerCase() === sectionNameLower) ||
        (lowerScope && (lowerScope === sectionNameLower || lowerScope === String(section.id).toLowerCase())) ||
        (Array.isArray(subject.applicableSections) && (
          subject.applicableSections.includes(section.id) ||
          subject.applicableSections.map((s) => String(s).toLowerCase()).includes(sectionNameLower)
        ));

      if (isExplicitForThisSection) {
        return true;
      }

      // Fallback matching based on programScope / subjectType for custom subjects
      if (type === "core" || lowerScope === "universal" || lowerScope === "all") {
        return true;
      }
      if (lowerScope.includes("regular") && classification === "Regular") {
        return true;
      }
      if (lowerScope.includes("spa") && classification === "SPA") {
        return true;
      }
      if (lowerScope.includes("spj") && classification === "SPJ") {
        return true;
      }
      if ((lowerScope.includes("stem") || lowerScope.includes("ste")) && classification === "SP-STEM") {
        return true;
      }

      return false;
    });

    return sortSubjectsByTypeAndName(matched);
  }

  const isTrimester = scheduleType.startsWith("shs-term");
  let targetTerm = "";
  if (scheduleType === "shs-term1") targetTerm = "term 1";
  else if (scheduleType === "shs-term2") targetTerm = "term 2";
  else if (scheduleType === "shs-term3") targetTerm = "term 3";
  else if (scheduleType === "shs-first") targetTerm = "first semester";
  else targetTerm = "last semester";

  const filtered = subjects.filter((subject) => {
    if (subject.schoolLevel !== "shs") {
      return false;
    }

    const subjectSemester = String(subject.semester || "").toLowerCase();
    const isYearRound = subjectSemester.includes("all") || subjectSemester.includes("3 term") || subjectSemester.includes("year");

    let isTermMatch = false;
    if (isYearRound) {
      isTermMatch = true;
    } else if (isTrimester) {
      isTermMatch = subjectSemester.includes(targetTerm);
    } else {
      isTermMatch = subjectSemester.includes(targetTerm) || (targetTerm === "last semester" && (subjectSemester.includes("second") || subjectSemester.includes("2")));
    }

    if (!isTermMatch) {
      return false;
    }

    const grade = parseGrade(subject.gradeLevel);
    if (grade !== section.grade) {
      return false;
    }

    const subjectType = String(subject.subjectType || "").toLowerCase();
    if (subjectType === "core") {
      return true;
    }

    const strand = String(subject.strand || "").toUpperCase().trim();
    const secTrack = String(section.track || "").toUpperCase().trim();
    const secCluster = String(section.cluster || "").toUpperCase().trim();
    const isStrandMatch = !strand || (
      strand === secTrack ||
      secCluster.includes(strand) ||
      strand.includes(secCluster.split(" ")[0]) ||
      secTrack.includes(strand) ||
      (secTrack === "TECHPRO" && (strand.includes("TECHPRO") || strand.includes("TVL"))) ||
      (secTrack === "ACADEMIC" && !strand.includes("TECHPRO") && !strand.includes("TVL"))
    );

    const sectionNameLower = String(section.name || "").trim().toLowerCase();
    const isExplicitForThisSection =
      (subject.sectionId && String(subject.sectionId) === String(section.id)) ||
      (subject.sectionName && String(subject.sectionName).trim().toLowerCase() === sectionNameLower) ||
      (subject.exclusiveToSection && String(subject.exclusiveToSection).trim().toLowerCase() === sectionNameLower);

    return isStrandMatch || isExplicitForThisSection;
  });

  return sortSubjectsByTypeAndName(filtered);
}

export function calculateGeneratorPeriodsForSection(section, subjects, scheduleType) {
  // Calculate total periods needed for a section based on subject requirements
  if (!section) {
    return 0;
  }

  const eligibleSubjects = getSubjectsForSection(section, subjects, scheduleType);
  const totalPeriods = eligibleSubjects.reduce((sum, subject) => {
    const classesPerWeek = parseBoundedNumber(subject?.classesPerWeek, 1, 12, 0);
    if (classesPerWeek > 0) {
      return sum + classesPerWeek;
    }

    const hoursPerWeek = parseBoundedDecimal(subject?.hoursPerWeek, 1, 12, 1);
    return sum + Math.max(1, Math.round(hoursPerWeek));
  }, 0);

  return Math.max(1, totalPeriods);
}

export function calculateMaxGeneratorPeriodsForSections(sections, subjects, scheduleType) {
  // Calculate maximum periods needed across all visible sections
  if (!Array.isArray(sections) || sections.length === 0) {
    return 0;
  }

  return Math.max(...sections.map((section) => calculateGeneratorPeriodsForSection(section, subjects, scheduleType)));
}

export function sortSubjectsByTypeAndName(subjectList) {
  return [...subjectList].sort((left, right) => {
    const typeOrder = compareSubjectTypeRank(left?.subjectType, right?.subjectType);
    if (typeOrder !== 0) {
      return typeOrder;
    }

    const leftName = sanitizeText(left?.subjectName).toLowerCase();
    const rightName = sanitizeText(right?.subjectName).toLowerCase();
    const nameOrder = leftName.localeCompare(rightName);
    if (nameOrder !== 0) {
      return nameOrder;
    }

    const leftCode = sanitizeText(left?.subjectCode).toLowerCase();
    const rightCode = sanitizeText(right?.subjectCode).toLowerCase();
    return leftCode.localeCompare(rightCode);
  });
}

export function compareSubjectTypeRank(leftType, rightType) {
  return getSubjectTypeRank(leftType) - getSubjectTypeRank(rightType);
}

export function getSubjectTypeRank(type) {
  const normalized = sanitizeText(type).toLowerCase();
  if (normalized === "core" || normalized === "") {
    return 0;
  }

  if (normalized === "specialized") {
    return 1;
  }

  return 2;
}

export function getGeneratorPeriodMinutes(subjects, scheduleType, fallbackMinutes) {
  if (scheduleType !== "jhs") {
    return parseBoundedNumber(fallbackMinutes, 30, 120, 50);
  }

  const counts = new Map();
  (Array.isArray(subjects) ? subjects : [])
    .filter((subject) => subject?.schoolLevel === "jhs")
    .forEach((subject) => {
      const dailyMinutes = parseBoundedNumber(subject?.dailyMinutes, 1, 480, 0);
      if (dailyMinutes > 0) {
        counts.set(dailyMinutes, (counts.get(dailyMinutes) || 0) + 1);
      }
    });

  if (counts.size === 0) {
    return parseBoundedNumber(fallbackMinutes, 30, 120, 50);
  }

  let selectedMinutes = parseBoundedNumber(fallbackMinutes, 30, 120, 50);
  let selectedCount = -1;

  counts.forEach((count, minutes) => {
    if (count > selectedCount || (count === selectedCount && minutes > selectedMinutes)) {
      selectedMinutes = minutes;
      selectedCount = count;
    }
  });

  return parseBoundedNumber(selectedMinutes, 30, 120, 50);
}

export function extractDaysFromLevelConfig(levelConfig) {
  if (!levelConfig) {
    return {
      regularDays: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
      shortenedDays: [],
      daySequence: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
    };
  }

  if (levelConfig.dayAssignments && typeof levelConfig.dayAssignments === "object") {
    const regularDays = [];
    const shortenedDays = [];
    DAYS.forEach((day) => {
      const assignment = levelConfig.dayAssignments[day];
      if (assignment === "regular") regularDays.push(day);
      else if (assignment === "shortened") shortenedDays.push(day);
    });
    const daySequence = DAYS.filter((day) => regularDays.includes(day) || shortenedDays.includes(day));
    if (daySequence.length > 0) {
      return { regularDays, shortenedDays, daySequence };
    }
  }

  const regularDays = normalizeDays(levelConfig.regularDays);
  const shortenedDays = normalizeDays(levelConfig.shortenedDays);
  const daySequence = DAYS.filter((day) => regularDays.includes(day) || shortenedDays.includes(day));
  return {
    regularDays: regularDays.length ? regularDays : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
    shortenedDays,
    daySequence: daySequence.length ? daySequence : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"],
  };
}

export function buildSlots(scheduleType, config, options = {}) {
  const levelConfig = scheduleType === "jhs" ? config.jhs : config.shs;
  const { shortenedDays, daySequence } = extractDaysFromLevelConfig(levelConfig);

  if (scheduleType === "jhs") {
    // Bell Config is authoritative: always honor sessions.regular / sessions.shortened durations
    const regularPeriodMinutes =
      Number(levelConfig?.sessions?.regular?.duration) ||
      Number(levelConfig?.periodMinutes?.regular) ||
      60;
    const shortenedPeriodMinutes =
      Number(levelConfig?.sessions?.shortened?.duration) ||
      Number(levelConfig?.periodMinutes?.shortened) ||
      45;

    const isAutomated = (levelConfig?.periodStructureMode || levelConfig?.periodCalculationMode || "automated") === "automated";
    const regPeriodsCount = !isAutomated
      ? Math.max(1, Math.min(10, Number(levelConfig?.sessions?.regular?.manualPeriodCount || levelConfig?.periods?.regular || levelConfig?.manualPeriodCount || 8)))
      : getDerivedJhsPeriodCount(levelConfig, "regular", regularPeriodMinutes, options.subjects);
    const shortPeriodsCount = !isAutomated
      ? Math.max(1, Math.min(10, Number(levelConfig?.sessions?.shortened?.manualPeriodCount || levelConfig?.periods?.shortened || levelConfig?.periods?.special || levelConfig?.manualPeriodCount || 6)))
      : getDerivedJhsPeriodCount(levelConfig, "shortened", shortenedPeriodMinutes, options.subjects);
    const maxPeriods = Math.max(regPeriodsCount, shortPeriodsCount, 1);
    const result = [];
    const baseCursor = parseTimeToMinutes(levelConfig.schoolStartTime || "07:30");

    if (options.deriveJhsPeriods) {
      const days = daySequence.length ? daySequence : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
      const regBreaks = levelConfig?.sessions?.regular?.breaks || levelConfig?.breaks;
      const shortBreaks = levelConfig?.sessions?.shortened?.breaks || levelConfig?.breaks;

      days.forEach((day) => {
        const isShortenedDay = shortenedDays.includes(day);
        const periodMinutes = isShortenedDay ? shortenedPeriodMinutes : regularPeriodMinutes;
        const dayPeriodCount = isShortenedDay ? shortPeriodsCount : regPeriodsCount;
        const dayBreaks = isShortenedDay ? shortBreaks : regBreaks;
        let dayCursor = baseCursor;

        for (let period = 1; period <= dayPeriodCount; period += 1) {
          const start = minutesToTime(dayCursor);
          const endMinutes = dayCursor + periodMinutes;
          const end = minutesToTime(endMinutes);

          result.push({
            id: `${day}-P${period}`,
            label: `${day} P${period}`,
            day,
            period,
            start,
            end,
            sessionType: isShortenedDay ? "shortened" : "regular",
          });

          dayCursor = endMinutes;

          getEnabledBreaks(dayBreaks).forEach((entry) => {
            if (entry.afterPeriod === period) {
              dayCursor += entry.duration;
            }
          });
        }
      });

      return result;
    }

    for (let period = 1; period <= maxPeriods; period += 1) {
      const start = minutesToTime(baseCursor);
      const endMinutes = baseCursor + regularPeriodMinutes;
      const end = minutesToTime(endMinutes);

      result.push({
        id: `JHS-P${period}`,
        label: `P${period}`,
        day: "All Days",
        period,
        start,
        end,
        sessionType: "all-days",
      });

      baseCursor = endMinutes;

      getEnabledBreaks(levelConfig?.sessions?.regular?.breaks || levelConfig.breaks).forEach((entry) => {
        if (entry.afterPeriod === period) {
          baseCursor += entry.duration;
        }
      });
    }

    return result;
  }

  const isShsAutomated = (levelConfig?.periodStructureMode || levelConfig?.periodCalculationMode || "automated") === "automated";
  const shsRegDur = Number(levelConfig?.sessions?.regular?.duration || levelConfig?.periodMinutes?.regular || 50);
  const shsShortDur = Number(levelConfig?.sessions?.shortened?.duration || levelConfig?.periodMinutes?.shortened || 45);
  const shsRegPeriods = !isShsAutomated
    ? Math.max(1, Math.min(10, Number(levelConfig?.sessions?.regular?.manualPeriodCount || levelConfig?.periods?.regular || levelConfig?.periods?.default || 7)))
    : Math.max(levelConfig.periods?.default || 7, ...Object.values(levelConfig.periods?.track || {}));
  const shsShortPeriods = !isShsAutomated
    ? Math.max(1, Math.min(10, Number(levelConfig?.sessions?.shortened?.manualPeriodCount || levelConfig?.periods?.shortened || 6)))
    : shsRegPeriods;

  const result = [];
  const shsStartCursor = parseTimeToMinutes(levelConfig?.schoolStartTime || "07:30");
  const shsRegBreaks = levelConfig?.sessions?.regular?.breaks || levelConfig?.breaks;
  const shsShortBreaks = levelConfig?.sessions?.shortened?.breaks || levelConfig?.breaks;

  daySequence.forEach((day) => {
    const sessionType = shortenedDays.includes(day) ? "shortened" : "regular";
    const periodMinutes = sessionType === "shortened" ? shsShortDur : shsRegDur;
    const dayPeriodCount = sessionType === "shortened" ? shsShortPeriods : shsRegPeriods;
    const dayBreaks = sessionType === "shortened" ? shsShortBreaks : shsRegBreaks;
    let cursor = shsStartCursor;

    for (let period = 1; period <= dayPeriodCount; period += 1) {
      const start = minutesToTime(cursor);
      const endMinutes = cursor + periodMinutes;
      const end = minutesToTime(endMinutes);

      result.push({
        id: `${day}-P${period}`,
        label: `${day} P${period}`,
        day,
        period,
        start,
        end,
        sessionType,
      });

      cursor = endMinutes;

      getEnabledBreaks(dayBreaks).forEach((entry) => {
        if (entry.afterPeriod === period) {
          cursor += entry.duration;
        }
      });
    }
  });

  return result;
}

export function buildBreakSummary(scheduleType, config) {
  const levelConfig = scheduleType === "jhs" ? config.jhs : config.shs;

  return getEnabledBreaks(levelConfig.breaks)
    .map((entry) => `${entry.label}: ${entry.duration} min after P${entry.afterPeriod}`)
    .sort((left, right) => left.localeCompare(right));
}

export function getEnabledBreaks(breakConfig) {
  const entries = [
    { key: "morning", label: "Morning Break" },
    { key: "lunch", label: "Lunch Break" },
    { key: "afternoon", label: "Afternoon Break" },
  ];

  return entries
    .map((entry) => ({ ...entry, ...(breakConfig?.[entry.key] || {}) }))
    .filter((entry) => entry.enabled)
    .map((entry) => ({
      ...entry,
      duration: parseBoundedNumber(entry.duration, 5, 90, entry.key === "lunch" ? 60 : 20),
      afterPeriod: parseBoundedNumber(entry.afterPeriod, 1, 12, 4),
    }));
}

export function getSectionDayMaxPeriod(section, day, scheduleType, config, slot = null) {
  if (scheduleType === "jhs") {
    const isSpecial = String(section?.classification || "").toLowerCase() === "special";
    const levelCfg = config?.jhs;
    const targetDay = day || slot?.day;
    const isShortenedSlot =
      slot?.sessionType === "shortened" ||
      (Array.isArray(levelCfg?.shortenedDays) && targetDay && levelCfg.shortenedDays.includes(targetDay)) ||
      (targetDay && levelCfg?.dayAssignments?.[targetDay] === "shortened");

    const regularMax = Number(
      levelCfg?.sessions?.regular?.manualPeriodCount ??
      levelCfg?.sessions?.regular?.periodCount ??
      (typeof levelCfg?.periods === "number" ? levelCfg.periods : levelCfg?.periods?.regular) ??
      levelCfg?.manualPeriodCount ??
      8
    );

    const shortenedMax = Number(
      levelCfg?.sessions?.shortened?.manualPeriodCount ??
      levelCfg?.sessions?.shortened?.periodCount ??
      (typeof levelCfg?.periods === "object" ? (levelCfg?.periods?.shortened ?? levelCfg?.periods?.special) : undefined) ??
      (typeof levelCfg?.periods === "number" ? levelCfg.periods : undefined) ??
      levelCfg?.manualPeriodCount ??
      6
    );

    const configuredMax = isShortenedSlot
      ? shortenedMax
      : isSpecial
        ? Number(levelCfg?.periods?.special || regularMax)
        : regularMax;

    return Math.min(Math.max(1, configuredMax || 8), 10);
  }

  const trackPeriods = config?.shs?.periods?.track?.[String(section?.track || "").toUpperCase()];
  const configuredMax = Number.isFinite(trackPeriods)
    ? trackPeriods
    : Number(
        config?.shs?.sessions?.regular?.manualPeriodCount ??
        config?.shs?.periods?.default ??
        (typeof config?.shs?.periods === "number" ? config.shs.periods : config.shs?.periods?.regular) ??
        8
      );
  return Math.min(Math.max(1, configuredMax || 8), 10);
}

export function isSlotValidForSection(section, slot, scheduleType, config) {
  if (!section || !slot) {
    return false;
  }

  const maxPeriod = getSectionDayMaxPeriod(section, slot.day, scheduleType, config, slot);
  return slot.period <= maxPeriod;
}

export function hasWholeWordToken(haystack, needle) {
  const text = sanitizeText(haystack).toLowerCase();
  const token = sanitizeText(needle).toLowerCase();
  if (!text || !token) return false;
  const escaped = token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i").test(text);
}

export function isDynamicLastPeriodSubject(subject, placementRules = []) {
  if (!subject) return false;
  const rule = Array.isArray(placementRules) && placementRules.length > 0
    ? findPlacementRuleForSubject(subject, placementRules)
    : null;
  const effective = rule ? { ...subject, ...rule } : subject;
  return String(effective?.preferredPeriodSlot || "").trim().toLowerCase() === "last";
}

export function isPlacementLockedSubject(subject, placementRules = []) {
  if (!subject) return false;
  const rule = Array.isArray(placementRules) && placementRules.length > 0
    ? findPlacementRuleForSubject(subject, placementRules)
    : null;
  const effective = rule ? { ...subject, ...rule } : subject;
  const hasDay = Boolean(effective?.preferredDay && effective.preferredDay !== "any");
  const hasSlot = Boolean(effective?.preferredPeriodSlot && effective.preferredPeriodSlot !== "any");
  const hasSpecific = Array.isArray(effective?.specificPeriods) && effective.specificPeriods.length > 0;
  return Boolean(rule || hasDay || hasSlot || hasSpecific);
}

export function getDynamicLastPeriodInfo({
  sectionId,
  day,
  assignments,
  slotsById,
  subjectsById,
  placementRules = [],
  excludeCellKey = null,
  excludeSubjectId = null,
  dayMaxPeriod = 8,
}) {
  const nonLastPeriods = [];
  const otherLastPeriods = [];

  Object.entries(assignments || {}).forEach(([cellKey, asgn]) => {
    if (excludeCellKey && cellKey === excludeCellKey) return;
    if (!asgn || !asgn.subjectId) return;
    const [secId, slotId] = splitCellKey(cellKey);
    if (secId !== sectionId) return;
    const slotObj = slotsById?.get ? slotsById.get(slotId) : null;
    if (!slotObj || slotObj.day !== day) return;
    const pNum = Number(slotObj.period || extractPeriodNumberFromSlotOrLabel(slotObj) || 0);
    if (!pNum) return;

    const subj = subjectsById?.get ? subjectsById.get(asgn.subjectId) : null;
    if (isDynamicLastPeriodSubject(subj, placementRules)) {
      if (!excludeSubjectId || asgn.subjectId !== excludeSubjectId) {
        otherLastPeriods.push(pNum);
      }
    } else {
      nonLastPeriods.push(pNum);
    }
  });

  const highestNonLast = nonLastPeriods.length > 0 ? Math.max(...nonLastPeriods) : 0;
  const highestLast = otherLastPeriods.length > 0 ? Math.max(...otherLastPeriods) : 0;
  const highestOccupied = Math.max(highestNonLast, highestLast);
  const otherLastSet = new Set(otherLastPeriods);
  let expectedPeriod = highestNonLast + 1;
  while (otherLastSet.has(expectedPeriod) && expectedPeriod <= dayMaxPeriod) {
    expectedPeriod += 1;
  }

  return {
    highestNonLast,
    highestOccupied,
    expectedPeriod,
    dayMaxPeriod,
    isDayFull: expectedPeriod > dayMaxPeriod,
    nonLastPeriods,
    otherLastPeriods,
  };
}

export function isTeacherEligible({
  teacher,
  subject,
  section,
  slot,
  constraints,
  teacherBusyBySlot,
  excludedSectionId,
  ignoreDoubleBooking = false,
}) {
  if (!teacher || !subject || !section || !slot) {
    return false;
  }

  if (teacher.active === false) {
    return false;
  }

  const effectiveConstraints = constraints || {};

  if (effectiveConstraints.enforceExpertiseAndGradeMatch) {
    if (!doesTeacherMatchGrade(teacher, section.grade)) {
      return false;
    }

    if (!doesTeacherMatchSubject(teacher, subject)) {
      return false;
    }
  }

  if (effectiveConstraints.enforceUnavailablePeriods) {
    const unavailable = matchesUnavailablePeriod(slot, teacher.unavailablePeriods);
    if (unavailable) {
      return false;
    }
  }

  const teacherRestrictedPeriods = getTeacherRestrictedPeriods(teacher.id, effectiveConstraints, teacher);
  if (matchesRestrictedPeriod(slot, teacherRestrictedPeriods)) {
    return false;
  }

  const subjectRestrictedPeriods = getSubjectRestrictedPeriods(subject.id, effectiveConstraints);
  if (matchesRestrictedPeriod(slot, subjectRestrictedPeriods)) {
    return false;
  }

  if (effectiveConstraints.enforceNoDoubleBooking && !ignoreDoubleBooking) {
    const teacherBusySlots = teacherBusyBySlot?.get(teacher.id);
    if (teacherBusySlots && teacherBusySlots.has(slot.id)) {
      const existingSectionId = teacherBusySlots.get(slot.id);
      if (existingSectionId && existingSectionId !== excludedSectionId) {
        return false;
      }
    }
  }

  return true;
}

export function extractPeriodNumberFromSlotOrLabel(slotOrValue) {
  if (typeof slotOrValue === "number" && Number.isFinite(slotOrValue)) {
    return slotOrValue;
  }
  if (!slotOrValue) return 0;
  const raw = typeof slotOrValue === "object"
    ? String(slotOrValue?.period ?? slotOrValue?.label ?? slotOrValue?.id ?? "")
    : String(slotOrValue);
  const digits = raw.replace(/\D/g, "");
  const parsed = Number.parseInt(digits, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function getTeacherRestrictedPeriods(teacherId, constraints, teacher = null) {
  const restrictions = Array.isArray(constraints?.teacherRestrictions) ? constraints.teacherRestrictions : [];
  const matched = restrictions.find((entry) => entry.teacherId === teacherId);
  const configPeriods = matched ? normalizeStringArray(matched.periodLabels) : [];
  const teacherUnavailable = teacher ? normalizeStringArray(teacher.unavailablePeriods) : [];
  return Array.from(new Set([...configPeriods, ...teacherUnavailable]));
}

export function matchesRestrictedPeriod(slot, restrictedPeriods) {
  const restrictions = normalizeStringArray(restrictedPeriods).map((entry) => sanitizeText(entry).toLowerCase());
  if (!restrictions.length) {
    return false;
  }

  const slotPeriodNum = extractPeriodNumberFromSlotOrLabel(slot);
  const slotLabel = sanitizeText(slot?.label).toLowerCase();
  const slotId = sanitizeText(slot?.id).toLowerCase();

  return restrictions.some((entry) => {
    if (entry === slotLabel || entry === slotId) {
      return true;
    }
    const entryNum = extractPeriodNumberFromSlotOrLabel(entry);
    if (entryNum > 0 && slotPeriodNum > 0 && entryNum === slotPeriodNum) {
      return true;
    }
    return false;
  });
}

export function matchesUnavailablePeriod(slot, unavailablePeriods) {
  return matchesRestrictedPeriod(slot, unavailablePeriods);
}

export function buildJhsPeriodTimingMap(jhsConfig, sessionType, options = {}) {
  const isShortened = sessionType === "shortened";
  const configuredPeriodCount = isShortened
    ? (jhsConfig?.sessions?.shortened?.manualPeriodCount || jhsConfig?.periods?.shortened || jhsConfig?.periods?.special || 6)
    : (jhsConfig?.sessions?.regular?.manualPeriodCount || jhsConfig?.periods?.regular || 8);

  const derivedFromTime = getDerivedJhsPeriodCount(
    jhsConfig,
    sessionType,
    options.periodMinutes,
    options.subjects,
    options.scheduleType
  );
  const isAutomated = jhsConfig?.periodStructureMode === "automated" || jhsConfig?.periodCalculationMode === "automated";
  const maxPeriods = isAutomated
    ? Math.max(derivedFromTime, options.sectionMaxPeriods || 0, 1)
    : configuredPeriodCount;
  const periodMinutes = parseBoundedNumber(
    options.periodMinutes ?? (isShortened ? (jhsConfig?.periodMinutes?.shortened || jhsConfig?.sessions?.shortened?.duration) : (jhsConfig?.periodMinutes?.regular || jhsConfig?.sessions?.regular?.duration)),
    30,
    120,
    50
  );
  const timingMap = new Map();
  let cursor = parseTimeToMinutes(jhsConfig?.schoolStartTime || "07:30");

  for (let period = 1; period <= maxPeriods; period += 1) {
    const start = minutesToTime(cursor);
    const endMinutes = cursor + parseBoundedNumber(periodMinutes, 30, 90, 50);
    const end = minutesToTime(endMinutes);

    timingMap.set(period, { start, end });
    cursor = endMinutes;

    const sessionBreaks = isShortened
      ? (jhsConfig?.sessions?.shortened?.breaks || jhsConfig?.breaks)
      : (jhsConfig?.sessions?.regular?.breaks || jhsConfig?.breaks);
    getEnabledBreaks(sessionBreaks).forEach((entry) => {
      if (entry.afterPeriod === period) {
        cursor += entry.duration;
      }
    });
  }

  return timingMap;
}

export function buildGeneratorPeriodTimingMap(jhsConfig, totalPeriods, sessionType) {
  // Build period timing map for schedule generator (subject-driven periods)
  // totalPeriods: total number of periods needed, calculated from subject requirements
  // JHS config controls: start time, end time, period duration, breaks, flag ceremony timing
  if (!Number.isFinite(totalPeriods) || totalPeriods <= 0) {
    return new Map();
  }

  const periodMinutes = sessionType === "shortened" ? jhsConfig?.periodMinutes?.shortened : jhsConfig?.periodMinutes?.regular;
  const timingMap = new Map();
  let cursor = parseTimeToMinutes(jhsConfig?.schoolStartTime || "07:30");

  for (let period = 1; period <= totalPeriods; period += 1) {
    const start = minutesToTime(cursor);
    const endMinutes = cursor + parseBoundedNumber(periodMinutes, 30, 90, 50);
    const end = minutesToTime(endMinutes);

    timingMap.set(period, { start, end });
    cursor = endMinutes;

    // Insert breaks after periods as configured
    getEnabledBreaks(jhsConfig?.breaks).forEach((entry) => {
      if (entry.afterPeriod === period) {
        cursor += entry.duration;
      }
    });
  }

  return timingMap;
}

export function getDerivedJhsPeriodCount(jhsConfig, sessionType, periodMinutesOverride, subjects = [], scheduleType = "jhs") {
  const isManual =
    jhsConfig?.periodCalculationMode === "manual" ||
    jhsConfig?.periodStructureMode === "configured" ||
    jhsConfig?.periodStructureMode === "manual";
  if (isManual) {
    const sessionConfig = sessionType === "shortened"
      ? (jhsConfig?.sessions?.shortened || {})
      : (jhsConfig?.sessions?.regular || {});
    const manualCount = Number(
      sessionConfig.manualPeriodCount ??
      (sessionType === "shortened" ? (jhsConfig?.periods?.shortened ?? jhsConfig?.periods?.special) : jhsConfig?.periods?.regular) ??
      jhsConfig?.manualPeriodCount ??
      8
    );
    return Math.max(1, Math.min(10, manualCount));
  }

  // If curriculum subjects are provided, calculate automated period count dynamically based on required weekly periods
  if (Array.isArray(subjects) && subjects.length > 0) {
    const matchedSubjects = subjects.filter((s) => !s.schoolLevel || s.schoolLevel === scheduleType);
    const targetSubjects = matchedSubjects.length > 0 ? matchedSubjects : subjects;
    const totalWeeklySlots = targetSubjects.reduce(
      (sum, sub) => sum + parseBoundedNumber(sub?.classesPerWeek || sub?.weeklyPeriods || 1, 1, 12, 1),
      0
    );
    const dayAssignments = jhsConfig?.dayAssignments || {};
    const activeDaysFromAssignments = Object.values(dayAssignments).filter((v) => v !== "off").length;
    const activeDaysFromLists = (normalizeDays(jhsConfig?.regularDays).length + normalizeDays(jhsConfig?.shortenedDays).length);
    const activeDaysCount = Math.max(1, activeDaysFromAssignments || activeDaysFromLists || 5);
    const curriculumPeriodsPerDay = Math.max(1, Math.ceil(totalWeeklySlots / activeDaysCount));
    return Math.min(curriculumPeriodsPerDay, 10);
  }

  const startMinutes = parseTimeToMinutes(jhsConfig?.schoolStartTime || "07:30");
  const endMinutes = parseTimeToMinutes(jhsConfig?.schoolEndTime || "17:00");
  const schoolMinutes = Math.max(0, endMinutes - startMinutes);
  const periodMinutes = parseBoundedNumber(
    periodMinutesOverride ?? (sessionType === "shortened" ? jhsConfig?.periodMinutes?.shortened : jhsConfig?.periodMinutes?.regular),
    30,
    120,
    50
  );
  const breakMinutes = getEnabledBreaks(jhsConfig?.breaks).reduce((total, entry) => total + parseBoundedNumber(entry?.duration, 5, 120, 0), 0);
  const flagMinutes = parseBoundedNumber(jhsConfig?.flagCeremonyMinutes, 0, 120, 0);
  const zoneImprovementMinutes = parseBoundedNumber(jhsConfig?.zoneImprovementMinutes, 0, 240, 0);
  const usableMinutes = Math.max(0, schoolMinutes - breakMinutes - flagMinutes - zoneImprovementMinutes);

  if (!Number.isFinite(periodMinutes) || periodMinutes <= 0) {
    return 8;
  }

  return Math.max(1, Math.min(12, Math.floor(usableMinutes / periodMinutes) || 7));
}

export function getSubjectRestrictedPeriods(subjectId, constraints) {
  const restrictions = Array.isArray(constraints?.subjectRestrictions) ? constraints.subjectRestrictions : [];
  const matched = restrictions.find((entry) => entry.subjectId === subjectId);
  return matched ? normalizeStringArray(matched.periodLabels) : [];
}

export function getAllPlacementRules(config = null, scheduleType = "jhs") {
  const levelKey = scheduleType === "jhs" ? "jhs" : "shs";
  const fromConfig = [
    ...(Array.isArray(config?.[levelKey]?.constraints?.subjectPlacementRules) ? config[levelKey].constraints.subjectPlacementRules : []),
    ...(Array.isArray(config?.jhs?.constraints?.subjectPlacementRules) ? config.jhs.constraints.subjectPlacementRules : []),
    ...(Array.isArray(config?.shs?.constraints?.subjectPlacementRules) ? config.shs.constraints.subjectPlacementRules : []),
    ...(Array.isArray(config?.constraints?.subjectPlacementRules) ? config.constraints.subjectPlacementRules : []),
  ];

  let fromStorage = [];
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      const raw = window.localStorage.getItem(CONFIG_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        fromStorage = [
          ...(Array.isArray(parsed?.[levelKey]?.constraints?.subjectPlacementRules) ? parsed[levelKey].constraints.subjectPlacementRules : []),
          ...(Array.isArray(parsed?.jhs?.constraints?.subjectPlacementRules) ? parsed.jhs.constraints.subjectPlacementRules : []),
          ...(Array.isArray(parsed?.shs?.constraints?.subjectPlacementRules) ? parsed.shs.constraints.subjectPlacementRules : []),
          ...(Array.isArray(parsed?.constraints?.subjectPlacementRules) ? parsed.constraints.subjectPlacementRules : []),
        ];
      }
    }
  } catch (e) {
    // fallback
  }

  const seen = new Set();
  const combined = [];
  [...fromConfig, ...fromStorage].forEach((rule) => {
    if (!rule) return;
    const key = `${rule.subjectId || ""}::${rule.subjectCode || ""}::${rule.subjectName || ""}`;
    if (!seen.has(key)) {
      seen.add(key);
      combined.push(rule);
    }
  });

  return combined;
}

export function findPlacementRuleForSubject(subject, placementRules) {
  if (!subject || !Array.isArray(placementRules) || placementRules.length === 0) {
    return null;
  }

  const subjIdStr = subject.id != null ? String(subject.id).trim().toLowerCase() : "";
  const subjCodeLower = subject.subjectCode ? sanitizeText(subject.subjectCode).trim().toLowerCase() : "";
  const subjNameLower = subject.subjectName ? sanitizeText(subject.subjectName).trim().toLowerCase() : "";

  return (
    placementRules.find((r) => {
      if (!r) return false;

      // 1. Direct ID match
      const rIdStr = r.subjectId != null ? String(r.subjectId).trim().toLowerCase() : "";
      if (subjIdStr && rIdStr && subjIdStr === rIdStr) return true;

      // 2. Subject Code match (exact only to prevent prefix collisions like AP vs AP1 or ARAL vs AP)
      const rCode = sanitizeText(r.subjectCode).trim().toLowerCase();
      if (subjCodeLower && rCode) {
        if (subjCodeLower === rCode) return true;
      }

      // 3. Subject Name match (exact or whole-word token match)
      const rName = sanitizeText(r.subjectName).trim().toLowerCase();
      if (subjNameLower && rName) {
        if (subjNameLower === rName) return true;
        if (rName.length >= 4 && hasWholeWordToken(subjNameLower, rName)) return true;
        if (subjNameLower.length >= 4 && hasWholeWordToken(rName, subjNameLower)) return true;
      }

      // 4. Cross match using word boundaries (e.g. ARAL must never match Araling Panlipunan)
      if (rCode && rCode.length >= 3 && subjNameLower && (subjNameLower === rCode || hasWholeWordToken(subjNameLower, rCode))) return true;
      if (subjCodeLower && subjCodeLower.length >= 3 && rName && (rName === subjCodeLower || hasWholeWordToken(rName, subjCodeLower))) return true;

      return false;
    }) || null
  );
}

export function getExactLockedSlotsForSubject(subject, validSlots = [], allPlacementRules = []) {
  if (!subject || !Array.isArray(validSlots) || validSlots.length === 0) {
    return [];
  }

  const pRule = findPlacementRuleForSubject(subject, allPlacementRules);
  const effectiveSubject = pRule ? { ...subject, ...pRule } : subject;
  const prefDay = sanitizeText(effectiveSubject.preferredDay);
  if (!prefDay || prefDay.toLowerCase() === "any") {
    return [];
  }

  const targetPeriods = new Set();
  const prefSlot = sanitizeText(effectiveSubject.preferredPeriodSlot);
  if (prefSlot && prefSlot.toLowerCase() !== "any") {
    if (prefSlot === "first" || prefSlot === "1") {
      targetPeriods.add(1);
    } else if (!prefSlot.includes("-") && !Number.isNaN(Number(prefSlot))) {
      targetPeriods.add(Number(prefSlot));
    }
  }

  if (Array.isArray(effectiveSubject.specificPeriods) && effectiveSubject.specificPeriods.length > 0) {
    effectiveSubject.specificPeriods.forEach((p) => {
      const parsed = Number(p);
      if (Number.isFinite(parsed) && parsed > 0) {
        targetPeriods.add(parsed);
      }
    });
  }

  if (targetPeriods.size === 0) {
    return [];
  }

  return validSlots.filter((slot) => {
    if (!slot || sanitizeText(slot.day) !== prefDay) return false;
    const pNum = Number(slot.period || extractPeriodNumberFromSlotOrLabel(slot) || 0);
    return targetPeriods.has(pNum);
  });
}

export function isSubjectRestrictedForSlot(subject, slot, constraints, extraConfig = null, scheduleType = "jhs", slotContext = null) {
  if (!subject || !slot) {
    return false;
  }

  const placementRules = getAllPlacementRules(extraConfig || { constraints }, scheduleType);
  const rule = findPlacementRuleForSubject(subject, placementRules);
  const effectiveSubject = rule ? { ...subject, ...rule } : subject;

  // Check Preferred Day restriction
  if (effectiveSubject.preferredDay && effectiveSubject.preferredDay !== "any") {
    if (slot.day && slot.day !== effectiveSubject.preferredDay) {
      return true;
    }
  }

  // Check Preferred Period Slot restriction
  if (effectiveSubject.preferredPeriodSlot && effectiveSubject.preferredPeriodSlot !== "any") {
    const prefSlot = String(effectiveSubject.preferredPeriodSlot);
    const pNum = slot.period || extractPeriodNumberFromSlotOrLabel(slot);

    if (prefSlot.includes("-")) {
      const parts = prefSlot.split("-").map(Number);
      if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
        if (pNum < parts[0] || pNum > parts[1]) {
          return true;
        }
      }
    } else if (prefSlot === "first" || prefSlot === "1") {
      if (pNum !== 1) return true;
    } else if (prefSlot === "last") {
      const levelCfg = scheduleType === "jhs" ? extraConfig?.jhs : extraConfig?.shs;
      const isShortenedSlot =
        slot.sessionType === "shortened" ||
        (Array.isArray(levelCfg?.shortenedDays) && levelCfg.shortenedDays.includes(slot.day)) ||
        levelCfg?.dayAssignments?.[slot.day] === "shortened";
      const dayMax = slotContext?.section
        ? getSectionDayMaxPeriod(slotContext.section, slot.day, scheduleType, extraConfig || { constraints }, slot)
        : Math.min(
            Math.max(
              1,
              Number(
                (isShortenedSlot
                  ? (levelCfg?.sessions?.shortened?.manualPeriodCount ?? levelCfg?.periods?.shortened ?? levelCfg?.periods?.special)
                  : (levelCfg?.sessions?.regular?.manualPeriodCount ?? levelCfg?.periods?.regular)) ||
                  constraints?.manualPeriodCount ||
                  constraints?.periodCount ||
                  (isShortenedSlot ? 6 : 8)
              ) || 8
            ),
            10
          );

      if (pNum > dayMax) return true;

      if (slotContext?.section && slotContext?.assignments) {
        const info = getDynamicLastPeriodInfo({
          sectionId: slotContext.section.id,
          day: slot.day,
          assignments: slotContext.assignments,
          slotsById: slotContext.slotsById,
          subjectsById: slotContext.subjectsById,
          placementRules,
          excludeCellKey: slotContext.excludeCellKey || null,
          excludeSubjectId: slotContext.excludeSubjectId || null,
          dayMaxPeriod: dayMax,
        });

        if (slotContext.mode === "manual-allow-after") {
          if (pNum <= info.highestNonLast) return true;
        } else {
          if (pNum !== info.expectedPeriod) return true;
        }
      }
    } else if (prefSlot === "morning") {
      const lunchP = constraints?.lunchAfterPeriod || 4;
      if (pNum > lunchP) return true;
    } else if (prefSlot === "afternoon") {
      const lunchP = constraints?.lunchAfterPeriod || 4;
      if (pNum <= lunchP) return true;
    } else if (!isNaN(Number(prefSlot))) {
      if (pNum !== Number(prefSlot)) return true;
    }
  }

  // Check specificPeriods if provided
  if (Array.isArray(effectiveSubject.specificPeriods) && effectiveSubject.specificPeriods.length > 0) {
    const pNum = slot.period || extractPeriodNumberFromSlotOrLabel(slot);
    if (!effectiveSubject.specificPeriods.includes(pNum)) {
      return true;
    }
  }

  const restrictedPeriods = getSubjectRestrictedPeriods(effectiveSubject.id, constraints);
  return matchesRestrictedPeriod(slot, restrictedPeriods);
}

export function collectAssignmentTeacherIds(assignment) {
  if (!assignment) return [];
  return Array.from(
    new Set(
      [
        assignment.teacherId,
        ...(Array.isArray(assignment.coTeacherIds) ? assignment.coTeacherIds : []),
        ...(Array.isArray(assignment.breakoutAssignments)
          ? assignment.breakoutAssignments.map((b) => b?.teacherId)
          : []),
      ].filter(Boolean)
    )
  );
}

export function getSubjectMaxPerDay(subject, totalDaysCount = 5, requiredOverride = null) {
  const classesPerWeek = parseBoundedNumber(
    requiredOverride != null ? requiredOverride : subject?.classesPerWeek,
    1,
    12,
    4
  );
  return Boolean(subject?.isDoublePeriod)
    ? 2
    : classesPerWeek > totalDaysCount
    ? Math.ceil(classesPerWeek / totalDaysCount)
    : 1;
}

export function compactSectionDayUpward({
  section,
  day,
  assignments,
  drafts = null,
  teacherBusyBySlot = null,
  validSectionSlots,
  slotsById,
  subjectsById,
  sectionsById,
  facultyById,
  placementRules = [],
  constraints,
  config,
  scheduleType,
}) {
  const daySlots = validSectionSlots
    .filter((s) => s.day === day)
    .slice()
    .sort((a, b) => Number(a.period || 0) - Number(b.period || 0));

  if (daySlots.length === 0) return false;

  const busyMap = teacherBusyBySlot || buildTeacherBusyMap(assignments, sectionsById, slotsById);
  let movedAny = false;

  for (let pass = 0; pass < daySlots.length; pass++) {
    let movedThisPass = false;

    for (let i = 0; i < daySlots.length; i++) {
      const emptySlot = daySlots[i];
      const emptyKey = createCellKey(section.id, emptySlot.id);
      if (assignments[emptyKey]) continue;

      for (let j = i + 1; j < daySlots.length; j++) {
        const laterSlot = daySlots[j];
        const laterKey = createCellKey(section.id, laterSlot.id);
        const laterAssign = assignments[laterKey];
        if (!laterAssign || !laterAssign.subjectId) continue;

        const laterSubj = subjectsById?.get ? subjectsById.get(laterAssign.subjectId) : null;
        if (!laterSubj || laterSubj.isDoublePeriod || isPlacementLockedSubject(laterSubj, placementRules)) {
          continue;
        }

        if (
          isSubjectRestrictedForSlot(laterSubj, emptySlot, constraints, config, scheduleType, {
            section,
            assignments,
            slotsById,
            subjectsById,
            excludeCellKey: laterKey,
          })
        ) {
          continue;
        }

        const primaryTeacher = facultyById?.get ? facultyById.get(laterAssign.teacherId) : null;
        const allTeacherIds = collectAssignmentTeacherIds(laterAssign);
        if (!primaryTeacher || allTeacherIds.length === 0) continue;

        const allTeachersValid = isSubjectMultiTeacher(laterSubj)
          ? allTeacherIds.every((tId) => {
              const tObj = facultyById?.get ? facultyById.get(tId) : null;
              if (!tObj || tObj.active === false) return false;
              const tBusy = busyMap.get(tId);
              if (tBusy && tBusy.has(emptySlot.id) && tBusy.get(emptySlot.id) !== section.id) return false;
              if (matchesUnavailablePeriod(emptySlot, tObj.unavailablePeriods)) return false;
              return !matchesRestrictedPeriod(emptySlot, getTeacherRestrictedPeriods(tId, constraints, tObj));
            })
          : isTeacherEligible({
              teacher: primaryTeacher,
              subject: laterSubj,
              section,
              slot: emptySlot,
              constraints,
              teacherBusyBySlot: busyMap,
              excludedSectionId: section.id,
            });

        if (!allTeachersValid) continue;

        assignments[emptyKey] = {
          ...laterAssign,
          updatedAt: new Date().toISOString(),
        };
        delete assignments[laterKey];

        if (drafts) {
          drafts[emptyKey] = drafts[laterKey]
            ? { ...drafts[laterKey] }
            : { subjectId: laterAssign.subjectId, teacherId: laterAssign.teacherId };
          delete drafts[laterKey];
        }

        allTeacherIds.forEach((tId) => {
          const bMap = busyMap.get(tId) || new Map();
          bMap.delete(laterSlot.id);
          bMap.set(emptySlot.id, section.id);
          busyMap.set(tId, bMap);
        });

        movedAny = true;
        movedThisPass = true;
        break;
      }

      if (movedThisPass) break;
    }

    if (!movedThisPass) break;
  }

  return movedAny;
}

export function tryRelocateUnlockedClassOffDay({
  section,
  fromDay,
  assignments,
  drafts = null,
  validSectionSlots,
  slotsById,
  subjectsById,
  sectionsById,
  facultyById,
  activeTeachers = [],
  placementRules = [],
  totalDaysCount = 5,
  constraints,
  config,
  scheduleType,
  reservedLastSlotsByDay = null,
  allowSubstituteTeacher = true,
  mustKeepTeacherId = null,
}) {
  const fromDaySlots = validSectionSlots
    .filter((s) => s.day === fromDay)
    .slice()
    .sort((a, b) => Number(b.period || 0) - Number(a.period || 0));

  const sectionKeys = Object.keys(assignments || {}).filter((ck) => splitCellKey(ck)[0] === section.id);
  const busyMap = buildTeacherBusyMap(assignments, sectionsById, slotsById);

  for (const occSlot of fromDaySlots) {
    const occKey = createCellKey(section.id, occSlot.id);
    const occAssign = assignments[occKey];
    if (!occAssign || !occAssign.subjectId) continue;

    const occSubj = subjectsById?.get ? subjectsById.get(occAssign.subjectId) : null;
    if (!occSubj || occSubj.isDoublePeriod || isSubjectMultiTeacher(occSubj)) continue;
    if (isPlacementLockedSubject(occSubj, placementRules)) continue;

    const occMaxPerDay = getSubjectMaxPerDay(occSubj, totalDaysCount);
    const otherDayEmptySlots = validSectionSlots.filter((s) => {
      if (s.day === fromDay) return false;
      const ck = createCellKey(section.id, s.id);
      return !assignments[ck];
    });

    for (const emptySlot of otherDayEmptySlots) {
      const emptyDay = emptySlot.day || "Monday";
      const occCountOnEmptyDay = sectionKeys.filter((ck) => {
        if (ck === occKey) return false;
        const [, sId] = splitCellKey(ck);
        const sObj = slotsById?.get ? slotsById.get(sId) : null;
        if (!sObj || sObj.day !== emptyDay) return false;
        const a = assignments[ck];
        return a?.subjectId === occSubj.id;
      }).length;
      if (occCountOnEmptyDay >= occMaxPerDay) continue;

      const emptyDayMax = getSectionDayMaxPeriod(section, emptyDay, scheduleType, config, emptySlot);
      const emptyDayLastInfo = getDynamicLastPeriodInfo({
        sectionId: section.id,
        day: emptyDay,
        assignments,
        slotsById,
        subjectsById,
        placementRules,
        excludeCellKey: occKey,
        dayMaxPeriod: emptyDayMax,
      });

      if (emptyDayLastInfo.otherLastPeriods.length > 0) {
        const minLastP = Math.min(...emptyDayLastInfo.otherLastPeriods);
        if (Number(emptySlot.period || 0) >= minLastP) continue;
      }

      if (reservedLastSlotsByDay) {
        const reservedOnTarget = reservedLastSlotsByDay.get(emptyDay) || 0;
        if (reservedOnTarget > 0) {
          const occupiedOnTargetDay = validSectionSlots.filter(
            (s) => s.day === emptyDay && Boolean(assignments[createCellKey(section.id, s.id)])
          ).length;
          if (occupiedOnTargetDay + 1 > Math.max(0, emptyDayMax - reservedOnTarget)) {
            continue;
          }
        }
      }

      if (
        isSubjectRestrictedForSlot(occSubj, emptySlot, constraints, config, scheduleType, {
          section,
          assignments,
          slotsById,
          subjectsById,
          excludeCellKey: occKey,
        })
      ) {
        continue;
      }

      let occTeacher = occAssign.teacherId && facultyById?.get ? facultyById.get(occAssign.teacherId) : null;
      if (
        !occTeacher ||
        !isTeacherEligible({
          teacher: occTeacher,
          subject: occSubj,
          section,
          slot: emptySlot,
          constraints,
          teacherBusyBySlot: busyMap,
          excludedSectionId: section.id,
        })
      ) {
        if (!allowSubstituteTeacher || mustKeepTeacherId) {
          occTeacher = null;
        } else {
          occTeacher = activeTeachers.find((t) =>
            isTeacherEligible({
              teacher: t,
              subject: occSubj,
              section,
              slot: emptySlot,
              constraints,
              teacherBusyBySlot: busyMap,
              excludedSectionId: section.id,
            })
          );
        }
      }
      if (!occTeacher) continue;

      const toKey = createCellKey(section.id, emptySlot.id);
      delete assignments[occKey];
      assignments[toKey] = {
        ...occAssign,
        teacherId: occTeacher.id,
        updatedAt: new Date().toISOString(),
      };

      if (drafts) {
        delete drafts[occKey];
        drafts[toKey] = { subjectId: occSubj.id, teacherId: occTeacher.id };
      }

      compactSectionDayUpward({
        section,
        day: fromDay,
        assignments,
        drafts,
        validSectionSlots,
        slotsById,
        subjectsById,
        sectionsById,
        facultyById,
        placementRules,
        constraints,
        config,
        scheduleType,
      });

      return {
        occKey,
        fromSlot: occSlot,
        toKey,
        emptySlot,
        occSubj,
        occTeacher,
      };
    }
  }

  return null;
}

export function computeDynamicLastPlacementPlan({
  section,
  targetSubject,
  candidateDays,
  assignments,
  drafts = null,
  validSectionSlots,
  slotsById,
  subjectsById,
  sectionsById,
  facultyById,
  activeTeachers = [],
  config,
  scheduleType,
  preferTeacherId = null,
  excludeCellKey = null,
  reservedLastSlotsByDay = null,
  customTeacherPicker = null,
}) {
  const constraints = config?.constraints || {};
  const placementRules = getAllPlacementRules(config, scheduleType);
  const levelConfig = scheduleType === "jhs" ? config?.jhs : config?.shs;
  const activeDaysList = extractDaysFromLevelConfig(levelConfig)?.daySequence || [];
  const totalDaysCount = activeDaysList.length || 5;

  const findTeacherAtSlot = (simAssignments, targetSlot) => {
    if (typeof customTeacherPicker === "function") {
      return customTeacherPicker(targetSlot, simAssignments);
    }

    const busyMap = buildTeacherBusyMap(simAssignments, sectionsById, slotsById);
    if (isSubjectMultiTeacher(targetSubject)) {
      const breakoutRes = selectBreakoutTeachersForSlot({
        subject: targetSubject,
        section,
        slot: targetSlot,
        activeTeachers,
        teacherBusyBySlot: busyMap,
        config,
        allowLoadCapOverflow: true,
      });
      if (breakoutRes?.isComplete && Array.isArray(breakoutRes.chosenStreams) && breakoutRes.chosenStreams.length > 0) {
        const validChosen = breakoutRes.chosenStreams.filter((cs) => Boolean(cs.teacherObj));
        const primary = validChosen[0]?.teacherObj || null;
        if (primary) {
          return {
            teacher: primary,
            coTeacherIds: validChosen.map((cs) => cs.teacherId).filter((id) => id && id !== primary.id),
            breakoutAssignments: breakoutRes.chosenStreams.map((cs) => ({
              stream: cs.stream,
              teacherId: cs.teacherId || "",
              teacherName: cs.teacherName || "",
            })),
            breakoutNote: breakoutRes.chosenStreams
              .map((b) => `${String(b.stream || "Stream").toUpperCase()} – ${b.teacherName || "Unassigned"}`)
              .join("; "),
          };
        }
      }
      return null;
    }

    let picked = null;
    if (preferTeacherId && facultyById?.get) {
      const prefT = facultyById.get(preferTeacherId);
      if (
        prefT &&
        isTeacherEligible({
          teacher: prefT,
          subject: targetSubject,
          section,
          slot: targetSlot,
          constraints,
          teacherBusyBySlot: busyMap,
          excludedSectionId: section.id,
        })
      ) {
        picked = prefT;
      }
    }
    if (!picked) {
      picked = activeTeachers.find((t) =>
        isTeacherEligible({
          teacher: t,
          subject: targetSubject,
          section,
          slot: targetSlot,
          constraints,
          teacherBusyBySlot: busyMap,
          excludedSectionId: section.id,
        })
      );
    }
    return picked ? { teacher: picked } : null;
  };

  for (const day of candidateDays) {
    const dayMax = getSectionDayMaxPeriod(section, day, scheduleType, config);
    const directAssignments = { ...(assignments || {}) };
    if (excludeCellKey) {
      delete directAssignments[excludeCellKey];
    }

    const directInfo = getDynamicLastPeriodInfo({
      sectionId: section.id,
      day,
      assignments: directAssignments,
      slotsById,
      subjectsById,
      placementRules,
      dayMaxPeriod: dayMax,
    });

    if (!directInfo.isDayFull) {
      const targetSlot = validSectionSlots.find(
        (s) => s.day === day && Number(s.period) === directInfo.expectedPeriod
      );
      if (
        targetSlot &&
        !directAssignments[createCellKey(section.id, targetSlot.id)] &&
        !matchesRestrictedPeriod(targetSlot, getSubjectRestrictedPeriods(targetSubject.id, constraints))
      ) {
        const picked = findTeacherAtSlot(directAssignments, targetSlot);
        if (picked?.teacher) {
          const targetKey = createCellKey(section.id, targetSlot.id);
          const nextAssignments = {
            ...directAssignments,
            [targetKey]: {
              subjectId: targetSubject.id,
              teacherId: picked.teacher.id,
              coTeacherIds: picked.coTeacherIds?.length ? picked.coTeacherIds : undefined,
              breakoutAssignments: picked.breakoutAssignments?.length ? picked.breakoutAssignments : undefined,
              breakoutNote: picked.breakoutNote || undefined,
              source: "conflict-fix",
              updatedAt: new Date().toISOString(),
            },
          };
          const nextDrafts = { ...(drafts || {}) };
          if (excludeCellKey) delete nextDrafts[excludeCellKey];
          nextDrafts[targetKey] = {
            subjectId: targetSubject.id,
            teacherId: picked.teacher.id,
            ...(picked.coTeacherIds?.length ? { coTeacherIds: picked.coTeacherIds } : {}),
            ...(picked.breakoutAssignments?.length ? { breakoutAssignments: picked.breakoutAssignments } : {}),
            ...(picked.breakoutNote ? { breakoutNote: picked.breakoutNote } : {}),
          };

          return {
            targetSlot,
            teacher: picked.teacher,
            pickedInfo: picked,
            relocatedMove: null,
            nextAssignments,
            nextDrafts,
            label: `Schedule in Last Available Period (${formatDayPeriodOrdinalLabel(targetSlot)})`,
            description: `Assign ${formatSubjectDisplayName(targetSubject)} with ${picked.teacher.name} at ${formatDayPeriodOrdinalLabel(targetSlot)}.`,
          };
        }
      }
    }

    // Fallback: Relocate one unlocked class off `day` to another day (either because `day` is full
    // or all eligible teachers were busy at `directInfo.expectedPeriod`) and compact `day` upward.
    const simAssignments = { ...(assignments || {}) };
    const simDrafts = drafts ? { ...drafts } : {};
    if (excludeCellKey) {
      delete simAssignments[excludeCellKey];
      delete simDrafts[excludeCellKey];
    }

    const compacted = compactSectionDayUpward({
      section,
      day,
      assignments: simAssignments,
      drafts: simDrafts,
      validSectionSlots,
      slotsById,
      subjectsById,
      sectionsById,
      facultyById,
      placementRules,
      constraints,
      config,
      scheduleType,
    });

    if (compacted) {
      const compactOnlyInfo = getDynamicLastPeriodInfo({
        sectionId: section.id,
        day,
        assignments: simAssignments,
        slotsById,
        subjectsById,
        placementRules,
        dayMaxPeriod: dayMax,
      });

      if (!compactOnlyInfo.isDayFull) {
        const compactSlot = validSectionSlots.find(
          (s) => s.day === day && Number(s.period) === compactOnlyInfo.expectedPeriod
        );
        if (
          compactSlot &&
          !simAssignments[createCellKey(section.id, compactSlot.id)] &&
          !matchesRestrictedPeriod(compactSlot, getSubjectRestrictedPeriods(targetSubject.id, constraints))
        ) {
          const pickedCompact = findTeacherAtSlot(simAssignments, compactSlot);
          if (pickedCompact?.teacher) {
            const compactKey = createCellKey(section.id, compactSlot.id);
            simAssignments[compactKey] = {
              subjectId: targetSubject.id,
              teacherId: pickedCompact.teacher.id,
              coTeacherIds: pickedCompact.coTeacherIds?.length ? pickedCompact.coTeacherIds : undefined,
              breakoutAssignments: pickedCompact.breakoutAssignments?.length ? pickedCompact.breakoutAssignments : undefined,
              breakoutNote: pickedCompact.breakoutNote || undefined,
              source: "conflict-fix",
              updatedAt: new Date().toISOString(),
            };
            simDrafts[compactKey] = {
              subjectId: targetSubject.id,
              teacherId: pickedCompact.teacher.id,
              ...(pickedCompact.coTeacherIds?.length ? { coTeacherIds: pickedCompact.coTeacherIds } : {}),
              ...(pickedCompact.breakoutAssignments?.length ? { breakoutAssignments: pickedCompact.breakoutAssignments } : {}),
              ...(pickedCompact.breakoutNote ? { breakoutNote: pickedCompact.breakoutNote } : {}),
            };

            return {
              targetSlot: compactSlot,
              teacher: pickedCompact.teacher,
              pickedInfo: pickedCompact,
              relocatedMove: null,
              nextAssignments: simAssignments,
              nextDrafts: simDrafts,
              label: `Compact ${day} & place at Last Available Period (${formatDayPeriodOrdinalLabel(compactSlot)})`,
              description: `Shift ${day} classes earlier to free ${formatDayPeriodOrdinalLabel(compactSlot)} for ${formatSubjectDisplayName(targetSubject)} with ${pickedCompact.teacher.name}.`,
            };
          }
        }
      }
    }

    const relocated = tryRelocateUnlockedClassOffDay({
      section,
      fromDay: day,
      assignments: simAssignments,
      drafts: simDrafts,
      validSectionSlots,
      slotsById,
      subjectsById,
      sectionsById,
      facultyById,
      activeTeachers,
      placementRules,
      totalDaysCount,
      constraints,
      config,
      scheduleType,
      reservedLastSlotsByDay,
    });

    if (relocated) {
      const postInfo = getDynamicLastPeriodInfo({
        sectionId: section.id,
        day,
        assignments: simAssignments,
        slotsById,
        subjectsById,
        placementRules,
        dayMaxPeriod: dayMax,
      });

      if (!postInfo.isDayFull) {
        const targetSlot = validSectionSlots.find(
          (s) => s.day === day && Number(s.period) === postInfo.expectedPeriod
        );
        if (
          targetSlot &&
          !simAssignments[createCellKey(section.id, targetSlot.id)] &&
          !matchesRestrictedPeriod(targetSlot, getSubjectRestrictedPeriods(targetSubject.id, constraints))
        ) {
          const picked = findTeacherAtSlot(simAssignments, targetSlot);
          if (picked?.teacher) {
            const targetKey = createCellKey(section.id, targetSlot.id);
            simAssignments[targetKey] = {
              subjectId: targetSubject.id,
              teacherId: picked.teacher.id,
              coTeacherIds: picked.coTeacherIds?.length ? picked.coTeacherIds : undefined,
              breakoutAssignments: picked.breakoutAssignments?.length ? picked.breakoutAssignments : undefined,
              breakoutNote: picked.breakoutNote || undefined,
              source: "conflict-fix",
              updatedAt: new Date().toISOString(),
            };
            simDrafts[targetKey] = {
              subjectId: targetSubject.id,
              teacherId: picked.teacher.id,
              ...(picked.coTeacherIds?.length ? { coTeacherIds: picked.coTeacherIds } : {}),
              ...(picked.breakoutAssignments?.length ? { breakoutAssignments: picked.breakoutAssignments } : {}),
              ...(picked.breakoutNote ? { breakoutNote: picked.breakoutNote } : {}),
            };

            return {
              targetSlot,
              teacher: picked.teacher,
              pickedInfo: picked,
              relocatedMove: relocated,
              nextAssignments: simAssignments,
              nextDrafts: simDrafts,
              label: `Shift ${formatSubjectDisplayName(relocated.occSubj)} to ${formatDayPeriodOrdinalLabel(relocated.emptySlot)} & place at ${formatDayPeriodOrdinalLabel(targetSlot)}`,
              description: `Move ${formatSubjectDisplayName(relocated.occSubj)} to ${formatDayPeriodOrdinalLabel(relocated.emptySlot)} so ${formatSubjectDisplayName(targetSubject)} with ${picked.teacher.name} fits at the Last Available Period (${formatDayPeriodOrdinalLabel(targetSlot)}).`,
            };
          }
        }
      }
    }

    // Second fallback: If `day` had room (expectedPeriod + 1 <= dayMax) and teachers were busy at `expectedPeriod`,
    // try pulling one unlocked class from another day into `expectedPeriod` on `day` to advance `expectedPeriod` by 1.
    if (!directInfo.isDayFull && directInfo.expectedPeriod + 1 <= dayMax) {
      const pullAssignments = { ...(assignments || {}) };
      const pullDrafts = drafts ? { ...drafts } : {};
      if (excludeCellKey) {
        delete pullAssignments[excludeCellKey];
        delete pullDrafts[excludeCellKey];
      }

      compactSectionDayUpward({
        section,
        day,
        assignments: pullAssignments,
        drafts: pullDrafts,
        validSectionSlots,
        slotsById,
        subjectsById,
        sectionsById,
        facultyById,
        placementRules,
        constraints,
        config,
        scheduleType,
      });

      const compactInfo = getDynamicLastPeriodInfo({
        sectionId: section.id,
        day,
        assignments: pullAssignments,
        slotsById,
        subjectsById,
        placementRules,
        dayMaxPeriod: dayMax,
      });

      if (!compactInfo.isDayFull && compactInfo.otherLastPeriods.length === 0 && compactInfo.expectedPeriod + 1 <= dayMax) {
        const pullSlot = validSectionSlots.find(
          (s) => s.day === day && Number(s.period) === compactInfo.expectedPeriod
        );
        const nextLastSlot = validSectionSlots.find(
          (s) => s.day === day && Number(s.period) === compactInfo.expectedPeriod + 1
        );

        if (pullSlot && nextLastSlot && !pullAssignments[createCellKey(section.id, pullSlot.id)] && !pullAssignments[createCellKey(section.id, nextLastSlot.id)]) {
          const otherSectionKeys = Object.keys(pullAssignments).filter((ck) => splitCellKey(ck)[0] === section.id);
          const pullBusyMap = buildTeacherBusyMap(pullAssignments, sectionsById, slotsById);

          for (const occKey of otherSectionKeys) {
            const [, occSlotId] = splitCellKey(occKey);
            const occSlot = slotsById?.get ? slotsById.get(occSlotId) : null;
            if (!occSlot || occSlot.day === day) continue;

            const occDayMax = getSectionDayMaxPeriod(section, occSlot.day, scheduleType, config, occSlot);
            const occDayLastInfo = getDynamicLastPeriodInfo({
              sectionId: section.id,
              day: occSlot.day,
              assignments: pullAssignments,
              slotsById,
              subjectsById,
              placementRules,
              dayMaxPeriod: occDayMax,
            });
            if (occDayLastInfo.otherLastPeriods.length > 0) continue;

            const occAssign = pullAssignments[occKey];
            const occSubj = occAssign?.subjectId && subjectsById?.get ? subjectsById.get(occAssign.subjectId) : null;
            if (!occSubj || occSubj.isDoublePeriod || isSubjectMultiTeacher(occSubj) || isPlacementLockedSubject(occSubj, placementRules)) continue;

            const occMaxPerDay = getSubjectMaxPerDay(occSubj, totalDaysCount);
            const occCountOnDay = otherSectionKeys.filter((ck) => {
              if (ck === occKey) return false;
              const [, sId] = splitCellKey(ck);
              const sObj = slotsById?.get ? slotsById.get(sId) : null;
              return sObj?.day === day && pullAssignments[ck]?.subjectId === occSubj.id;
            }).length;
            if (occCountOnDay >= occMaxPerDay) continue;

            if (isSubjectRestrictedForSlot(occSubj, pullSlot, constraints, config, scheduleType, { section, assignments: pullAssignments, slotsById, subjectsById, excludeCellKey: occKey })) {
              continue;
            }

            const occTeacher = occAssign.teacherId && facultyById?.get ? facultyById.get(occAssign.teacherId) : null;
            if (
              !occTeacher ||
              !isTeacherEligible({
                teacher: occTeacher,
                subject: occSubj,
                section,
                slot: pullSlot,
                constraints,
                teacherBusyBySlot: pullBusyMap,
                excludedSectionId: section.id,
              })
            ) {
              continue;
            }

            const tempPullAssignments = { ...pullAssignments };
            const pullKey = createCellKey(section.id, pullSlot.id);
            delete tempPullAssignments[occKey];
            tempPullAssignments[pullKey] = {
              ...occAssign,
              updatedAt: new Date().toISOString(),
            };

            if (!matchesRestrictedPeriod(nextLastSlot, getSubjectRestrictedPeriods(targetSubject.id, constraints))) {
              const picked = findTeacherAtSlot(tempPullAssignments, nextLastSlot);
              if (picked?.teacher) {
                const nextLastKey = createCellKey(section.id, nextLastSlot.id);
                tempPullAssignments[nextLastKey] = {
                  subjectId: targetSubject.id,
                  teacherId: picked.teacher.id,
                  coTeacherIds: picked.coTeacherIds?.length ? picked.coTeacherIds : undefined,
                  breakoutAssignments: picked.breakoutAssignments?.length ? picked.breakoutAssignments : undefined,
                  breakoutNote: picked.breakoutNote || undefined,
                  source: "conflict-fix",
                  updatedAt: new Date().toISOString(),
                };
                const nextDrafts = { ...pullDrafts };
                delete nextDrafts[occKey];
                nextDrafts[pullKey] = { subjectId: occSubj.id, teacherId: occTeacher.id };
                nextDrafts[nextLastKey] = {
                  subjectId: targetSubject.id,
                  teacherId: picked.teacher.id,
                  ...(picked.coTeacherIds?.length ? { coTeacherIds: picked.coTeacherIds } : {}),
                  ...(picked.breakoutAssignments?.length ? { breakoutAssignments: picked.breakoutAssignments } : {}),
                  ...(picked.breakoutNote ? { breakoutNote: picked.breakoutNote } : {}),
                };

                return {
                  targetSlot: nextLastSlot,
                  teacher: picked.teacher,
                  pickedInfo: picked,
                  relocatedMove: {
                    occKey,
                    fromSlot: occSlot,
                    toKey: pullKey,
                    emptySlot: pullSlot,
                    occSubj,
                    occTeacher,
                  },
                  nextAssignments: tempPullAssignments,
                  nextDrafts,
                  label: `Move ${formatSubjectDisplayName(occSubj)} to ${formatDayPeriodOrdinalLabel(pullSlot)} & place at ${formatDayPeriodOrdinalLabel(nextLastSlot)}`,
                  description: `Shift ${formatSubjectDisplayName(occSubj)} from ${formatDayPeriodOrdinalLabel(occSlot)} to ${formatDayPeriodOrdinalLabel(pullSlot)} so ${formatSubjectDisplayName(targetSubject)} with ${picked.teacher.name} fits at Last Available Period (${formatDayPeriodOrdinalLabel(nextLastSlot)}).`,
                };
              }
            }
          }
        }
      }
    }
  }

  return null;
}

export function getTeacherDropdownOptionState({
  teacher,
  subject,
  section,
  slot,
  constraints,
  teacherBusyBySlot,
  excludedSectionId,
}) {
  if (!teacher || !subject || !section || !slot) {
    return { include: false, restricted: false, restrictedReason: "", statusNote: "" };
  }

  if (teacher.active === false) {
    return { include: false, restricted: false, restrictedReason: "", statusNote: "" };
  }

  if (constraints.enforceExpertiseAndGradeMatch) {
    if (!doesTeacherMatchGrade(teacher, section.grade) || !doesTeacherMatchSubject(teacher, subject)) {
      return { include: false, restricted: false, restrictedReason: "", statusNote: "" };
    }
  }

  let restricted = false;
  let restrictedReason = "";
  let statusNote = "";

  if (constraints.enforceNoDoubleBooking) {
    const teacherBusySlots = teacherBusyBySlot.get(teacher.id);
    if (teacherBusySlots && teacherBusySlots.has(slot.id)) {
      const existingSectionId = teacherBusySlots.get(slot.id);
      if (existingSectionId && existingSectionId !== excludedSectionId) {
        statusNote = "Already assigned";
      }
    }
  }

  if (constraints.enforceUnavailablePeriods && matchesUnavailablePeriod(slot, teacher.unavailablePeriods)) {
    restricted = true;
    restrictedReason = restrictedReason || "Unavailable";
  }

  const teacherRestrictedPeriods = getTeacherRestrictedPeriods(teacher.id, constraints);
  if (matchesRestrictedPeriod(slot, teacherRestrictedPeriods)) {
    restricted = true;
    restrictedReason = restrictedReason || "Restricted";
  }

  return { include: true, restricted, restrictedReason, statusNote };
}

export function doesTeacherMatchGrade(teacher, grade) {
  if (!teacher || !Array.isArray(teacher.gradeLevelAssignments) || teacher.gradeLevelAssignments.length === 0) {
    return true;
  }
  const gradeNum = String(grade || "").replace(/[^0-9]/g, "");
  return teacher.gradeLevelAssignments.some((entry) => {
    const text = sanitizeText(entry).toLowerCase();
    if (!text) return false;
    const entryNum = text.replace(/[^0-9]/g, "");
    if (gradeNum && entryNum && entryNum.includes(gradeNum)) return true;
    return text.includes(`grade ${grade}`) || text === String(grade) || text.includes("jhs") || text.includes("shs");
  });
}

export function checkExactExpertiseMatch(list, subject) {
  if (!Array.isArray(list) || list.length === 0) return false;
  const code = sanitizeText(subject?.subjectCode).toLowerCase();
  const name = sanitizeText(subject?.subjectName).toLowerCase();

  return list.some((raw) => {
    const entry = sanitizeText(raw).toLowerCase();
    if (!entry) return false;
    const parts = entry.split("—").map((p) => p.trim());
    if (code && parts.some((p) => p === code)) return true;
    if (name && parts.some((p) => p === name || p.startsWith(`${name} (`))) return true;
    if (code && (entry === code || entry.startsWith(`${code} —`))) return true;
    if (name && (entry === name || entry.endsWith(`— ${name}`))) return true;
    return false;
  });
}

export function checkExpertiseMatch(list, subject) {
  if (!Array.isArray(list) || list.length === 0) return false;
  if (checkExactExpertiseMatch(list, subject)) return true;

  const code = sanitizeText(subject?.subjectCode).toLowerCase();
  const name = sanitizeText(subject?.subjectName).toLowerCase();

  return list.some((raw) => {
    const entry = sanitizeText(raw).toLowerCase();
    if (!entry) return false;
    if (code && (hasWholeWordToken(entry, code) || hasWholeWordToken(code, entry))) return true;
    if (name && (entry.includes(name) || name.includes(entry))) return true;

    const mainWord = name.split(/\s+/)[0];
    if (mainWord && mainWord.length >= 3 && hasWholeWordToken(entry, mainWord)) return true;

    // Standard DepEd curriculum bidirectional department / specialized program mappings
    // (Allows single-subject teachers to prioritize their exact subject while supporting their department's core/specialized classes):
    // 1. English <-> Developmental Reading, Remedial Reading, Journalism, Creative Writing, Aral Program
    const isSubjectEnglishDomain =
      name.includes("english") ||
      name.includes("reading") ||
      name.includes("journalism") ||
      name.includes("creative writing") ||
      name.includes("aral") ||
      code === "eng" ||
      code === "devread" ||
      code === "aral";
    const isEntryEnglishDomain =
      entry.includes("english") ||
      entry.includes("reading") ||
      entry.includes("literature") ||
      entry.includes("aral") ||
      entry.includes("devread");
    if (isSubjectEnglishDomain && isEntryEnglishDomain) {
      return true;
    }

    // 2. Mathematics <-> Elementary Algebra, Advanced Math, Geometry, Statistics, Trigonometry, Calculus
    const isSubjectMathDomain =
      name.includes("math") ||
      name.includes("algebra") ||
      name.includes("geometry") ||
      name.includes("statistics") ||
      name.includes("calculus") ||
      name.includes("trigonometry") ||
      code === "math" ||
      code === "elemalg";
    const isEntryMathDomain =
      entry.includes("math") ||
      entry.includes("mathematics") ||
      entry.includes("algebra") ||
      entry.includes("elemalg");
    if (isSubjectMathDomain && isEntryMathDomain) {
      return true;
    }

    // 3. Science <-> Environmental Science, Biotechnology, Research, Applied Science
    const isSubjectSciDomain =
      name.includes("science") ||
      name.includes("biotech") ||
      name.includes("research") ||
      code === "sci" ||
      code === "envsci" ||
      code.includes("biotech");
    const isEntrySciDomain =
      entry.includes("science") ||
      entry.includes("envsci") ||
      entry.includes("biology") ||
      entry.includes("chemistry") ||
      entry.includes("physics");
    if (isSubjectSciDomain && isEntrySciDomain) {
      return true;
    }

    // 4. TLE / TVL <-> ICT (SPJ), ICT (SP-STEM), Computer, Programming, CSS
    const isSubjectTleDomain =
      name.includes("tle") ||
      name.includes("livelihood") ||
      name.includes("ict") ||
      name.includes("computer") ||
      code === "tle" ||
      code.includes("ict");
    const isEntryTleDomain =
      entry.includes("tle") ||
      entry.includes("tvl") ||
      entry.includes("ict") ||
      entry.includes("technology") ||
      entry.includes("livelihood") ||
      entry.includes("computer");
    if (isSubjectTleDomain && isEntryTleDomain) {
      return true;
    }

    // 5. MAPEH <-> SPA Specialization (Visual Arts, Music, Dance, Theater, Media Arts, Creative Writing)
    const isSubjectMapehSpaDomain =
      name.includes("mapeh") ||
      name.includes("spa") ||
      name.includes("arts") ||
      name.includes("music") ||
      name.includes("dance") ||
      name.includes("media") ||
      code === "mapeh" ||
      code === "spaspec" ||
      code.includes("spa");
    const isEntryMapehSpaDomain =
      entry.includes("mapeh") ||
      entry.includes("spa") ||
      entry.includes("music") ||
      entry.includes("arts") ||
      entry.includes("pe") ||
      entry.includes("health") ||
      entry.includes("dance") ||
      entry.includes("theater") ||
      entry.includes("media");
    if (isSubjectMapehSpaDomain && isEntryMapehSpaDomain) {
      return true;
    }

    // 6. Aral Program / Academic Remediation -> Core Subject Teachers
    if (
      (name.includes("aral") || code === "aral") &&
      (entry.includes("english") || entry.includes("math") || entry.includes("science") || entry.includes("filipino") || entry.includes("reading"))
    ) {
      return true;
    }

    // 7. Values Education / Edukasyon sa Pagpapakatao -> ESP / Values / Araling Panlipunan
    if (
      (name.includes("values") || name.includes("esp") || name.includes("pagpapakatao") || code === "esp" || code === "ve" || code === "valed") &&
      (entry.includes("values") || entry.includes("esp") || entry.includes("pagpapakatao") || entry.includes("ve") || entry.includes("araling panlipunan") || entry.includes("social"))
    ) {
      return true;
    }

    return false;
  });
}

export function doesTeacherMatchStream(teacher, streamName, requiredMajor = "") {
  return getTeacherStreamQualificationTier(teacher, streamName, requiredMajor) > 0;
}

export function getTeacherStreamQualificationTier(teacher, streamName, requiredMajor = "") {
  if (!teacher) return 0;

  const targetMajor = sanitizeText(requiredMajor || "").toLowerCase();
  const cleanStream = sanitizeText(streamName || "").toLowerCase();

  const specificFields = [
    teacher.major,
    teacher.minor,
    teacher.specialization,
    ...(Array.isArray(teacher.subjectExpertise) ? teacher.subjectExpertise : []),
    ...(Array.isArray(teacher.primaryExpertise) ? teacher.primaryExpertise : []),
  ].map((f) => sanitizeText(f || "").toLowerCase()).filter(Boolean);

  const generalFields = [
    teacher.department,
    teacher.degree,
    ...(Array.isArray(teacher.secondaryExpertise) ? teacher.secondaryExpertise : []),
  ].map((f) => sanitizeText(f || "").toLowerCase()).filter(Boolean);

  // 1. Direct required major match if specified
  if (targetMajor && targetMajor !== "auto") {
    if (specificFields.some((f) => f.includes(targetMajor) || targetMajor.includes(f))) return 3;
    if (generalFields.some((f) => f.includes(targetMajor) || targetMajor.includes(f))) return 2;
  }

  if (!cleanStream || cleanStream === "stream" || cleanStream === "specialization") {
    return 1;
  }

  // 2. Specialized program domain mappings:
  // A. Special Program in the Arts (SPA):
  if (cleanStream.includes("dance") || cleanStream.includes("ballet") || cleanStream.includes("folk dance")) {
    if (specificFields.some((f) => f.includes("dance") || f.includes("folk") || f.includes("ballet") || f.includes("physical education") || f.includes("pe"))) return 3;
    if (generalFields.some((f) => f.includes("mapeh") || f.includes("pe") || f.includes("dance"))) return 2;
    return 0;
  }

  if (cleanStream.includes("music") || cleanStream.includes("vocal") || cleanStream.includes("instrument") || cleanStream.includes("choir") || cleanStream.includes("band")) {
    if (specificFields.some((f) => f.includes("music") || f.includes("vocal") || f.includes("instrument") || f.includes("band") || f.includes("choir") || f.includes("voice") || f.includes("guitar") || f.includes("piano"))) return 3;
    if (generalFields.some((f) => f.includes("mapeh") || f.includes("music"))) return 2;
    return 0;
  }

  if (cleanStream.includes("visual") || cleanStream.includes("fine art") || cleanStream.includes("painting") || cleanStream.includes("drawing") || cleanStream.includes("sculpture")) {
    if (specificFields.some((f) => f.includes("visual") || f.includes("fine art") || f.includes("painting") || f.includes("drawing") || (f.includes("art") && !f.includes("martial") && !f.includes("dance")))) return 3;
    if (generalFields.some((f) => f.includes("mapeh") || f.includes("arts"))) return 2;
    return 0;
  }

  if (cleanStream.includes("theater") || cleanStream.includes("theatre") || cleanStream.includes("drama") || cleanStream.includes("dula") || cleanStream.includes("acting")) {
    if (specificFields.some((f) => f.includes("theater") || f.includes("theatre") || f.includes("drama") || f.includes("dula") || f.includes("speech") || f.includes("acting"))) return 3;
    if (generalFields.some((f) => f.includes("mapeh") || f.includes("english") || f.includes("filipino"))) return 2;
    return 0;
  }

  if (cleanStream.includes("media") || cleanStream.includes("broadcast") || cleanStream.includes("photography") || cleanStream.includes("film") || cleanStream.includes("multimedia")) {
    if (specificFields.some((f) => f.includes("media") || f.includes("broadcast") || f.includes("journalism") || f.includes("film") || f.includes("photo") || f.includes("ict") || f.includes("multimedia"))) return 3;
    if (generalFields.some((f) => f.includes("mapeh") || f.includes("tle") || f.includes("tvl") || f.includes("english"))) return 2;
    return 0;
  }

  if (cleanStream.includes("creative writing") || cleanStream.includes("writing") || cleanStream.includes("literature")) {
    if (specificFields.some((f) => f.includes("creative writing") || f.includes("writing") || f.includes("literature") || f.includes("journalism") || f.includes("english") || f.includes("filipino"))) return 3;
    if (generalFields.some((f) => f.includes("english") || f.includes("filipino") || f.includes("language"))) return 2;
    return 0;
  }

  // B. TVL / TechPro streams:
  if (cleanStream.includes("cook") || cleanStream.includes("bread") || cleanStream.includes("pastry") || cleanStream.includes("culinary") || cleanStream.includes("food")) {
    if (specificFields.some((f) => f.includes("cook") || f.includes("home economics") || f.includes("he") || f.includes("culinary") || f.includes("pastry") || f.includes("baking") || f.includes("food"))) return 3;
    if (generalFields.some((f) => f.includes("tle") || f.includes("tvl") || f.includes("home economics"))) return 2;
    return 0;
  }

  if (cleanStream.includes("ict") || cleanStream.includes("computer") || cleanStream.includes("programming") || cleanStream.includes("css") || cleanStream.includes("animation")) {
    if (specificFields.some((f) => f.includes("ict") || f.includes("computer") || f.includes("program") || f.includes("css") || f.includes("it") || f.includes("cs") || f.includes("software"))) return 3;
    if (generalFields.some((f) => f.includes("tle") || f.includes("tvl") || f.includes("technology"))) return 2;
    return 0;
  }

  if (cleanStream.includes("weld") || cleanStream.includes("auto") || cleanStream.includes("electr") || cleanStream.includes("machin") || cleanStream.includes("smaw") || cleanStream.includes("draft")) {
    if (specificFields.some((f) => f.includes("industrial") || f.includes("ia") || f.includes("weld") || f.includes("auto") || f.includes("electr") || f.includes("smaw") || f.includes("draft"))) return 3;
    if (generalFields.some((f) => f.includes("tle") || f.includes("tvl") || f.includes("industrial arts"))) return 2;
    return 0;
  }

  if (cleanStream.includes("agri") || cleanStream.includes("crop") || cleanStream.includes("animal") || cleanStream.includes("fish")) {
    if (specificFields.some((f) => f.includes("agri") || f.includes("crop") || f.includes("animal") || f.includes("fish") || f.includes("horticulture"))) return 3;
    if (generalFields.some((f) => f.includes("tle") || f.includes("tvl") || f.includes("agri"))) return 2;
    return 0;
  }

  // C. Special Program in Sports (SPS):
  if (cleanStream.includes("sport") || cleanStream.includes("athletic") || cleanStream.includes("dual") || cleanStream.includes("ball") || cleanStream.includes("aquatic")) {
    if (specificFields.some((f) => f.includes("pe") || f.includes("physical education") || f.includes("sport") || f.includes("coach") || f.includes("athletic") || f.includes("kinesiology"))) return 3;
    if (generalFields.some((f) => f.includes("mapeh") || f.includes("pe"))) return 2;
    return 0;
  }

  // D. STEM Research Teams:
  if (cleanStream.includes("robot") || cleanStream.includes("physics")) {
    if (specificFields.some((f) => f.includes("physics") || f.includes("robot") || f.includes("engineering") || f.includes("electronics"))) return 3;
    if (generalFields.some((f) => f.includes("science") || f.includes("ict"))) return 2;
    return 0;
  }

  if (cleanStream.includes("bio") || cleanStream.includes("life science")) {
    if (specificFields.some((f) => f.includes("bio") || f.includes("life science"))) return 3;
    if (generalFields.some((f) => f.includes("science"))) return 2;
    return 0;
  }

  // Fallback keyword match against specificFields
  const streamWords = cleanStream.split(/[\s/&,-]+/).filter((w) => w.length >= 3 && w !== "and" && w !== "the" && w !== "for" && w !== "arts");
  if (streamWords.length > 0 && specificFields.some((f) => streamWords.some((w) => f.includes(w)))) return 2;

  // General field broad word match
  if (streamWords.length > 0 && generalFields.some((f) => streamWords.some((w) => f.includes(w)))) return 1;

  return 0;
}

export function isHomeroomOrAdvisorySubject(subject) {
  if (!subject) return false;
  const code = sanitizeText(subject?.subjectCode).toUpperCase();
  const name = sanitizeText(subject?.subjectName).toLowerCase();
  const type = sanitizeText(subject?.subjectType).toLowerCase();

  return (
    code === "HGP" ||
    code === "HRG" ||
    code === "ADV" ||
    name === "hgp" ||
    name.includes("hgp") ||
    name.includes("homeroom") ||
    name.includes("guidance program") ||
    name.includes("advisory")
  );
}

export function isSubjectMultiTeacher(subject) {
  if (!subject) return false;
  const mode = String(subject.teachingMode || "").toLowerCase();
  if (mode === "breakout" || mode === "multi" || mode === "joined") return true;
  if (Number(subject.requiredTeachers) > 1) return true;
  if (Array.isArray(subject.breakoutStreams) && subject.breakoutStreams.length > 1) return true;
  const code = sanitizeText(subject?.subjectCode).toUpperCase();
  const name = sanitizeText(subject?.subjectName).toLowerCase();
  return code === "SPASPEC" || name.includes("spa specialization");
}

export function getSubjectBreakoutStreams(subject, config) {
  if (!subject) return [];
  const code = sanitizeText(subject?.subjectCode).toUpperCase();
  const name = sanitizeText(subject?.subjectName).toLowerCase();
  const isSpaSpec = code === "SPASPEC" || name.includes("spa specialization");

  const spaConfigStreams =
    isSpaSpec && Array.isArray(config?.spaSettings?.specializations) && config.spaSettings.specializations.length > 0
      ? config.spaSettings.specializations
      : isSpaSpec
      ? [
          { name: "Media Arts", defaultTeacherId: "EMP-2026-051" },
          { name: "Dance Arts", defaultTeacherId: "EMP-2026-052" },
          { name: "Instrumental Music", defaultTeacherId: "EMP-2026-053" },
        ]
      : [];

  let rawStreams = [];
  if (Array.isArray(subject.breakoutStreams) && subject.breakoutStreams.length > 0) {
    rawStreams = subject.breakoutStreams.map((s, idx) => ({
      name: typeof s === "string" ? s.trim() : sanitizeText(s?.name) || spaConfigStreams[idx]?.name || `Stream ${idx + 1}`,
      requiredMajor: typeof s === "object" && s !== null ? sanitizeText(s.requiredMajor) : "",
      defaultTeacherId:
        (typeof s === "object" && s !== null && sanitizeText(s.defaultTeacherId)) ||
        spaConfigStreams[idx]?.defaultTeacherId ||
        "",
    }));
  } else if (typeof subject.breakoutStreams === "string" && subject.breakoutStreams.trim()) {
    rawStreams = subject.breakoutStreams
      .split(",")
      .map((s, idx) => ({
        name: s.trim() || spaConfigStreams[idx]?.name || `Stream ${idx + 1}`,
        requiredMajor: "",
        defaultTeacherId: spaConfigStreams[idx]?.defaultTeacherId || "",
      }))
      .filter((s) => s.name);
  } else if (spaConfigStreams.length > 0) {
    rawStreams = spaConfigStreams.map((s, idx) => ({
      name: sanitizeText(s?.name) || `Stream ${idx + 1}`,
      requiredMajor: sanitizeText(s?.requiredMajor) || "",
      defaultTeacherId: sanitizeText(s?.defaultTeacherId) || "",
    }));
  }

  const explicitCount = Number(subject.requiredTeachers);
  const targetCount =
    Number.isFinite(explicitCount) && explicitCount >= 2
      ? Math.min(10, Math.max(2, explicitCount))
      : rawStreams.length >= 2
      ? rawStreams.length
      : isSpaSpec
      ? Math.max(2, spaConfigStreams.length || 3)
      : 2;

  const result = [];
  for (let idx = 0; idx < targetCount; idx++) {
    const existing = rawStreams[idx];
    const spaFallback = spaConfigStreams[idx];
    result.push({
      name: existing?.name || spaFallback?.name || `Stream ${idx + 1}`,
      requiredMajor: existing?.requiredMajor || spaFallback?.requiredMajor || "",
      defaultTeacherId: existing?.defaultTeacherId || spaFallback?.defaultTeacherId || "",
    });
  }
  return result;
}

export function selectBreakoutTeachersForSlot({
  subject,
  section,
  slot,
  activeTeachers = [],
  teacherBusyBySlot = new Map(),
  teacherLoad = new Map(),
  config = {},
  preferredBreakouts = null,
  allowLoadCapOverflow = false,
}) {
  const configuredStreams = getSubjectBreakoutStreams(subject, config);
  const requiredCount = configuredStreams.length;
  if (requiredCount === 0) {
    return { isComplete: false, chosenStreams: [], requiredCount: 0 };
  }

  const usedTeacherIds = new Set();
  const chosenStreams = [];
  const maxCap = Number(config?.constraints?.maxTeachingLoadCap) || 24;
  const enforceCap = config?.constraints?.enforceMaxLoadCap !== false && !allowLoadCapOverflow;

  const isCandidateFreeAndUnrestricted = (t) => {
    if (!t || t.active === false) return false;
    if (usedTeacherIds.has(t.id)) return false;
    const busyMap = teacherBusyBySlot?.get(t.id);
    if (busyMap && busyMap.has(slot.id)) {
      const existingSecId = busyMap.get(slot.id);
      if (existingSecId && existingSecId !== section.id) return false;
    }
    if (matchesUnavailablePeriod(slot, t.unavailablePeriods)) return false;
    const restrictedPeriods = getTeacherRestrictedPeriods(t.id, config?.constraints, t);
    if (matchesRestrictedPeriod(slot, restrictedPeriods)) return false;
    return true;
  };

  const isWithinLoadCap = (t) => {
    if (!enforceCap) return true;
    return (teacherLoad?.get(t.id) || 0) < maxCap;
  };

  configuredStreams.forEach((stream, streamIdx) => {
    let pickedTeacher = null;
    const qualificationTarget =
      stream.requiredMajor && stream.requiredMajor !== "auto" ? stream.requiredMajor : stream.name;

    // Priority 0: Section Continuity (reuse the same teacher assigned to this stream in earlier periods of this section)
    const prefTeacherId = Array.isArray(preferredBreakouts) ? preferredBreakouts[streamIdx]?.teacherId : "";
    if (prefTeacherId) {
      const prefT = activeTeachers.find((t) => t.id === prefTeacherId);
      if (prefT && isCandidateFreeAndUnrestricted(prefT) && isWithinLoadCap(prefT)) {
        pickedTeacher = prefT;
      }
    }

    // Priority 1: Designated Stream Default Teacher
    if (!pickedTeacher && stream.defaultTeacherId) {
      const defT = activeTeachers.find((t) => t.id === stream.defaultTeacherId);
      if (defT && isCandidateFreeAndUnrestricted(defT)) {
        pickedTeacher = defT;
      }
    }

    // Priority 2: Stream-Level Specialization / Major Match within Load Cap
    if (!pickedTeacher && qualificationTarget) {
      const specializedCandidates = activeTeachers.filter(
        (t) =>
          isCandidateFreeAndUnrestricted(t) &&
          isWithinLoadCap(t) &&
          getTeacherStreamQualificationTier(t, qualificationTarget, stream.requiredMajor) >= 2
      );
      if (specializedCandidates.length > 0) {
        specializedCandidates.sort((a, b) => {
          const tierA = getTeacherStreamQualificationTier(a, qualificationTarget, stream.requiredMajor);
          const tierB = getTeacherStreamQualificationTier(b, qualificationTarget, stream.requiredMajor);
          if (tierA !== tierB) return tierB - tierA;
          const loadA = teacherLoad?.get(a.id) || 0;
          const loadB = teacherLoad?.get(b.id) || 0;
          const aHas = loadA > 0 ? 1 : 0;
          const bHas = loadB > 0 ? 1 : 0;
          if (aHas !== bHas) return bHas - aHas;
          return loadB - loadA;
        });
        pickedTeacher = specializedCandidates[0];
      }
    }

    // Priority 3: Subject / Department Match within Load Cap
    if (!pickedTeacher) {
      const subjectCandidates = activeTeachers.filter(
        (t) =>
          isCandidateFreeAndUnrestricted(t) &&
          isWithinLoadCap(t) &&
          (doesTeacherMatchSubject(t, subject) ||
            getTeacherStreamQualificationTier(t, stream.name, stream.requiredMajor) >= 1) &&
          doesTeacherMatchGrade(t, section.grade)
      );
      if (subjectCandidates.length > 0) {
        subjectCandidates.sort((a, b) => {
          const tierA = getTeacherStreamQualificationTier(a, stream.name, stream.requiredMajor);
          const tierB = getTeacherStreamQualificationTier(b, stream.name, stream.requiredMajor);
          if (tierA !== tierB) return tierB - tierA;
          const expA = getTeacherExpertiseTier(a, subject);
          const expB = getTeacherExpertiseTier(b, subject);
          if (expA !== expB) return expB - expA;
          const loadA = teacherLoad?.get(a.id) || 0;
          const loadB = teacherLoad?.get(b.id) || 0;
          const aHas = loadA > 0 ? 1 : 0;
          const bHas = loadB > 0 ? 1 : 0;
          if (aHas !== bHas) return bHas - aHas;
          return loadB - loadA;
        });
        pickedTeacher = subjectCandidates[0];
      }
    }

    // Priority 4: Load-Cap Relaxation for Qualified Stream / Subject Teachers
    if (!pickedTeacher) {
      const relaxedQualified = activeTeachers.filter(
        (t) =>
          isCandidateFreeAndUnrestricted(t) &&
          (getTeacherStreamQualificationTier(t, qualificationTarget, stream.requiredMajor) >= 1 ||
            doesTeacherMatchSubject(t, subject))
      );
      if (relaxedQualified.length > 0) {
        relaxedQualified.sort((a, b) => {
          const tierA = getTeacherStreamQualificationTier(a, qualificationTarget, stream.requiredMajor);
          const tierB = getTeacherStreamQualificationTier(b, qualificationTarget, stream.requiredMajor);
          if (tierA !== tierB) return tierB - tierA;
          return (teacherLoad?.get(a.id) || 0) - (teacherLoad?.get(b.id) || 0);
        });
        pickedTeacher = relaxedQualified[0];
      }
    }

    // Priority 5: Any Free & Unrestricted Active Teacher Matching Section Grade (when subject is generic/custom joined)
    if (!pickedTeacher) {
      const generalPool = activeTeachers.filter(
        (t) => isCandidateFreeAndUnrestricted(t) && doesTeacherMatchGrade(t, section.grade)
      );
      if (generalPool.length > 0) {
        generalPool.sort((a, b) => (teacherLoad?.get(a.id) || 0) - (teacherLoad?.get(b.id) || 0));
        pickedTeacher = generalPool[0];
      }
    }

    if (pickedTeacher) {
      usedTeacherIds.add(pickedTeacher.id);
      chosenStreams.push({
        stream: stream.name || `Stream ${streamIdx + 1}`,
        teacherId: pickedTeacher.id,
        teacherName: pickedTeacher.name,
        teacherObj: pickedTeacher,
      });
    } else {
      chosenStreams.push({
        stream: stream.name || `Stream ${streamIdx + 1}`,
        teacherId: "",
        teacherName: "",
        teacherObj: null,
      });
    }
  });

  const assignedValidCount = chosenStreams.filter((cs) => Boolean(cs.teacherId)).length;
  return {
    isComplete: assignedValidCount === requiredCount,
    assignedValidCount,
    requiredCount,
    chosenStreams,
  };
}

export function getTeacherExpertiseTier(teacher, subject) {
  if (!teacher || !subject) return 0;
  const primary = teacher.primaryExpertise?.length ? teacher.primaryExpertise : teacher.subjectExpertise;
  if (checkExactExpertiseMatch(primary, subject)) return 3; // Exact single-subject expertise (Top Priority)
  if (checkExpertiseMatch(primary, subject)) return 2; // Primary department expertise (Preferred)
  if (checkExpertiseMatch(teacher.secondaryExpertise, subject)) return 1; // Secondary expertise (Fallback)
  const totalExp = [...(primary || []), ...(teacher.secondaryExpertise || [])];
  if (totalExp.length === 0) return 1; // Unspecified expertise matches all

  // Homeroom / Advisory / HGP:
  // In DepEd, Homeroom Guidance is conducted by the Class Adviser (who is an academic subject teacher).
  // Any active teacher is eligible to be the Class Adviser / Homeroom teacher!
  if (isHomeroomOrAdvisorySubject(subject)) {
    return 1;
  }

  return 0;
}

export function doesTeacherMatchSubject(teacher, subject) {
  if (isHomeroomOrAdvisorySubject(subject)) {
    return true;
  }
  return getTeacherExpertiseTier(teacher, subject) > 0;
}

export function isChecklistTeacherEligible(teacher, section, subject, constraints) {
  if (!teacher || teacher.active === false) return false;
  if (constraints?.enforceExpertiseAndGradeMatch === false) return true;
  if (section && !doesTeacherMatchGrade(teacher, section.grade)) return false;
  if (subject && !doesTeacherMatchSubject(teacher, subject)) return false;
  return true;
}

export function buildTeacherBusyMap(assignments, sectionsById, slotsById) {
  const teacherBusyBySlot = new Map();

  Object.entries(assignments || {}).forEach(([cellKey, value]) => {
    const [sectionId, slotId] = splitCellKey(cellKey);
    if (!sectionsById.has(sectionId) || !slotsById.has(slotId) || !value) {
      return;
    }

    const assignedTeachers = [];
    if (value.teacherId) assignedTeachers.push(value.teacherId);
    if (Array.isArray(value.coTeacherIds)) {
      value.coTeacherIds.forEach((id) => {
        if (id && !assignedTeachers.includes(id)) assignedTeachers.push(id);
      });
    }
    if (Array.isArray(value.breakoutAssignments)) {
      value.breakoutAssignments.forEach((b) => {
        if (b?.teacherId && !assignedTeachers.includes(b.teacherId)) assignedTeachers.push(b.teacherId);
      });
    }

    assignedTeachers.forEach((tId) => {
      const teacherMap = teacherBusyBySlot.get(tId) || new Map();
      teacherMap.set(slotId, sectionId);
      teacherBusyBySlot.set(tId, teacherMap);
    });
  });

  return teacherBusyBySlot;
}

export function persistFacultyLoadPercent(teacherLoadPercent) {
  const facultyList = loadJson(FACULTY_STORAGE_KEY, []);
  if (!Array.isArray(facultyList)) {
    return;
  }

  // Use the same thresholds as FacultyManagement.js
  // 80% of maxBalanced is the minimum for 'Balanced', >100% is 'Overload'
  // We'll use 100 as maxBalanced (percent), so:
  // Unassigned: 0
  // Underload: <80
  // Balanced: 80-100
  // Overload: >100

  const minBalancedPercent = 75; // 75% to 105% (e.g. 18-25 periods on a 24-period cap) represents statutory DepEd Balanced load
  const maxBalancedPercent = 105;

  const updated = facultyList.map((teacher) => {
    const nextPercent = Number.isFinite(teacherLoadPercent?.[teacher.id]) ? teacherLoadPercent[teacher.id] : Number(teacher.assignedLoadPercent) || 0;
    let assignedLoadStatus = "Unassigned";
    if (nextPercent === 0) {
      assignedLoadStatus = "Unassigned";
    } else if (nextPercent < minBalancedPercent) {
      assignedLoadStatus = "Underload";
    } else if (nextPercent <= maxBalancedPercent) {
      assignedLoadStatus = "Balanced";
    } else if (nextPercent > maxBalancedPercent) {
      assignedLoadStatus = "Overload";
    }
    return {
      ...teacher,
      assignedLoadPercent: nextPercent,
      assignedLoadStatus,
      updatedAt: new Date().toISOString(),
    };
  });

  saveJson(FACULTY_STORAGE_KEY, updated);
  dispatchFacultyUpdatedEvent();
}

export function persistFacultyUnavailablePeriods(periodsByTeacherId) {
  const facultyList = loadJson(FACULTY_STORAGE_KEY, []);
  if (!Array.isArray(facultyList)) {
    return;
  }

  const rawUpdates = periodsByTeacherId && typeof periodsByTeacherId === "object" ? periodsByTeacherId : {};
  const updates = Object.entries(rawUpdates).reduce((accumulator, [teacherId, periods]) => {
    const normalizedTeacherId = sanitizeText(teacherId);
    if (!normalizedTeacherId) {
      return accumulator;
    }

    accumulator[normalizedTeacherId] = normalizeStringArray(periods);
    return accumulator;
  }, {});

  const updated = facultyList.map((teacher) => {
    const normalizedTeacherId = sanitizeText(teacher?.id);
    if (!normalizedTeacherId || !Object.prototype.hasOwnProperty.call(updates, normalizedTeacherId)) {
      return teacher;
    }

    return {
      ...teacher,
      unavailablePeriods: updates[normalizedTeacherId],
      updatedAt: new Date().toISOString(),
    };
  });

  saveJson(FACULTY_STORAGE_KEY, updated);
  dispatchFacultyUpdatedEvent();
}

export function dispatchFacultyUpdatedEvent() {
  if (typeof window === "undefined") {
    return;
  }

  window.dispatchEvent(new Event("turotugma:faculty-updated"));
  window.dispatchEvent(new Event("turotugma_faculty_updated"));
}

export function buildEffectiveTeacherRestrictions(configRestrictions, facultyList) {
  const map = new Map();
  const activeFacultyById = new Map();

  (Array.isArray(facultyList) ? facultyList : []).forEach((teacher) => {
    const teacherId = sanitizeText(teacher?.id);
    if (!teacherId || teacher.active === false) {
      return;
    }
    activeFacultyById.set(teacherId, teacher);
  });

  normalizeTeacherRestrictions(configRestrictions).forEach((entry) => {
    const liveTeacher = activeFacultyById.get(entry.teacherId);
    if (!liveTeacher) {
      return;
    }
    map.set(entry.teacherId, {
      teacherId: entry.teacherId,
      teacherName: sanitizeText(liveTeacher.name) || sanitizeText(entry.teacherName) || entry.teacherId,
      periodLabels: normalizeStringArray(entry.periodLabels),
      updatedAt: normalizeTimestamp(entry.updatedAt),
    });
  });

  activeFacultyById.forEach((teacher, teacherId) => {
    const unavailable = normalizeStringArray(teacher?.unavailablePeriods);
    if (unavailable.length === 0) {
      return;
    }

    const existing = map.get(teacherId);
    const mergedLabels = Array.from(new Set([...(existing?.periodLabels || []), ...unavailable]));

    map.set(teacherId, {
      teacherId,
      teacherName: sanitizeText(teacher?.name) || existing?.teacherName || teacherId,
      periodLabels: mergedLabels,
      updatedAt: existing?.updatedAt || normalizeTimestamp(teacher?.updatedAt),
    });
  });

  return Array.from(map.values()).sort((left, right) => {
    const byRecent = compareRecentFirst(left?.updatedAt, right?.updatedAt);
    if (byRecent !== 0) {
      return byRecent;
    }

    return sanitizeText(left.teacherName).localeCompare(sanitizeText(right.teacherName));
  });
}

export function normalizeTeacherRestrictions(restrictions) {
  if (!Array.isArray(restrictions)) {
    return [];
  }

  return restrictions
    .map((entry) => ({
      teacherId: sanitizeText(entry?.teacherId),
      teacherName: sanitizeText(entry?.teacherName),
      periodLabels: normalizeStringArray(entry?.periodLabels),
      updatedAt: normalizeTimestamp(entry?.updatedAt),
    }))
    .filter((entry) => entry.teacherId);
}

export function upsertDraft(drafts, draftToSave) {
  const otherDrafts = (drafts || []).filter((draft) => draft.id !== draftToSave.id);
  return [draftToSave, ...otherDrafts]
    .sort((left, right) => new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime())
    .slice(0, 10);
}

export function getDraftsForScheduleType(drafts, scheduleType) {
  return drafts
    .filter((draft) => draft.scheduleType === scheduleType)
    .sort((left, right) => new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime());
}

export function loadScheduleConfig() {
  const saved = loadJson(CONFIG_STORAGE_KEY, null);
  if (!saved || typeof saved !== "object") {
    return JSON.parse(JSON.stringify(DEFAULT_CONFIG));
  }

  const parseLevelConfig = (savedLevel, defaultLevel, levelKey = "jhs") => {
    if (!savedLevel || typeof savedLevel !== "object") return defaultLevel;

    let dayAssignments = savedLevel.dayAssignments || null;
    let regularDays = [];
    let shortenedDays = [];

    if (dayAssignments && typeof dayAssignments === "object") {
      DAYS.forEach((day) => {
        const assignment = dayAssignments[day];
        if (assignment === "regular") regularDays.push(day);
        else if (assignment === "shortened") shortenedDays.push(day);
      });
    } else {
      regularDays = normalizeDays(savedLevel.regularDays);
      shortenedDays = normalizeDays(savedLevel.shortenedDays);
      const defaultWeekdays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
      defaultWeekdays.forEach((day) => {
        if (!regularDays.includes(day) && !shortenedDays.includes(day)) {
          regularDays.push(day);
        }
      });
      regularDays.sort((a, b) => DAYS.indexOf(a) - DAYS.indexOf(b));
    }

    if (regularDays.length === 0 && shortenedDays.length === 0) {
      regularDays = defaultLevel.regularDays || ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
      shortenedDays = defaultLevel.shortenedDays || [];
    }

    const schoolStartTime = sanitizeText(savedLevel.schoolStartTime) || defaultLevel.schoolStartTime || "07:30";
    const schoolEndTime = sanitizeText(savedLevel.schoolEndTime) || defaultLevel.schoolEndTime || "17:00";

    const regDuration = savedLevel.sessions?.regular?.duration || savedLevel.periodMinutes?.regular || defaultLevel.periodMinutes?.regular || 60;
    const shortDuration = savedLevel.sessions?.shortened?.duration || savedLevel.periodMinutes?.shortened || defaultLevel.periodMinutes?.shortened || 45;

    const breaks = {
      morning: savedLevel.sessions?.regular?.breaks?.morning || savedLevel.breaks?.morning || defaultLevel.breaks?.morning || { enabled: true, duration: 20, afterPeriod: 2 },
      lunch: savedLevel.sessions?.regular?.breaks?.lunch || savedLevel.breaks?.lunch || defaultLevel.breaks?.lunch || { enabled: true, duration: 60, afterPeriod: 4 },
      afternoon: savedLevel.sessions?.regular?.breaks?.afternoon || savedLevel.breaks?.afternoon || defaultLevel.breaks?.afternoon || { enabled: false, duration: 15, afterPeriod: 6 },
    };

    const regPeriods = Math.max(1, Math.min(10, Number(savedLevel.sessions?.regular?.manualPeriodCount || savedLevel.periods?.regular || defaultLevel.periods?.regular || 8)));
    const shortPeriods = Math.max(1, Math.min(10, Number(savedLevel.sessions?.shortened?.manualPeriodCount || savedLevel.periods?.shortened || defaultLevel.periods?.shortened || 6)));
    const specialPeriods = Math.max(1, Math.min(10, Number(savedLevel.periods?.special || regPeriods)));

    return {
      ...defaultLevel,
      ...savedLevel,
      periodStructureMode: "configured",
      periodCalculationMode: "manual",
      schoolStartTime,
      schoolEndTime,
      dayAssignments,
      regularDays,
      shortenedDays,
      periodMinutes: { regular: regDuration, shortened: shortDuration },
      periods: { regular: regPeriods, shortened: shortPeriods, special: specialPeriods, default: regPeriods, track: savedLevel.periods?.track || defaultLevel.periods?.track || { HUMSS: regPeriods, STEM: regPeriods, ABM: regPeriods, TVL: regPeriods, GAS: regPeriods } },
      breaks,
      constraints: {
        ...(defaultLevel.constraints || {}),
        ...(savedLevel.constraints || {}),
      },
    };
  };

  const parsedJhs = parseLevelConfig(saved.jhs, DEFAULT_CONFIG.jhs, "jhs");
  const parsedShs = parseLevelConfig(saved.shs, DEFAULT_CONFIG.shs, "shs");

  parsedJhs.constraints = {
    ...DEFAULT_CONFIG.constraints,
    ...(saved.constraints || {}),
    ...(saved.jhs?.constraints || {}),
  };
  parsedShs.constraints = {
    ...DEFAULT_CONFIG.constraints,
    ...(saved.constraints || {}),
    ...(saved.shs?.constraints || {}),
  };

  const rootConstraints = {
    ...DEFAULT_CONFIG.constraints,
    ...(saved.constraints || {}),
    ...(saved.jhs?.constraints || {}),
    subjectPlacementRules: [
      ...(Array.isArray(saved.constraints?.subjectPlacementRules) ? saved.constraints.subjectPlacementRules : []),
      ...(Array.isArray(saved.jhs?.constraints?.subjectPlacementRules) ? saved.jhs.constraints.subjectPlacementRules : []),
      ...(Array.isArray(saved.shs?.constraints?.subjectPlacementRules) ? saved.shs.constraints.subjectPlacementRules : []),
    ],
    restrictedPeriodLabels: Array.isArray(saved.constraints?.restrictedPeriodLabels)
      ? saved.constraints.restrictedPeriodLabels.map((item) => sanitizeText(item)).filter(Boolean)
      : [],
    teacherRestrictions: Array.isArray(saved.constraints?.teacherRestrictions)
      ? saved.constraints.teacherRestrictions
        .map((entry) => ({
          teacherId: sanitizeText(entry?.teacherId),
          teacherName: sanitizeText(entry?.teacherName),
          periodLabels: normalizeStringArray(entry?.periodLabels),
          updatedAt: normalizeTimestamp(entry?.updatedAt),
        }))
        .filter((entry) => !!entry.teacherId && entry.periodLabels.length > 0)
      : [],
    subjectRestrictions: Array.isArray(saved.constraints?.subjectRestrictions)
      ? saved.constraints.subjectRestrictions
        .map((entry) => ({
          subjectId: sanitizeText(entry?.subjectId),
          subjectName: sanitizeText(entry?.subjectName),
          subjectCode: sanitizeText(entry?.subjectCode),
          reason: sanitizeText(entry?.reason),
          periodLabels: normalizeStringArray(entry?.periodLabels),
          updatedAt: normalizeTimestamp(entry?.updatedAt),
        }))
        .filter((entry) => !!entry.subjectId && entry.periodLabels.length > 0)
      : [],
  };

  const parsedSpaSettings = saved.spaSettings && typeof saved.spaSettings === "object"
    ? {
        requiredCount: parseBoundedNumber(saved.spaSettings.requiredCount, 1, 6, 3),
        specializations: Array.isArray(saved.spaSettings.specializations) && saved.spaSettings.specializations.length > 0
          ? saved.spaSettings.specializations.map((s) => ({
              name: sanitizeText(s?.name) || "Specialization",
              defaultTeacherId: sanitizeText(s?.defaultTeacherId) || "",
            }))
          : DEFAULT_CONFIG.spaSettings.specializations,
      }
    : DEFAULT_CONFIG.spaSettings;

  return {
    jhs: parsedJhs,
    shs: parsedShs,
    constraints: rootConstraints,
    spaSettings: parsedSpaSettings,
  };
}

export function parseBoundedNumber(value, min, max, fallback) {
  const parsed = Number.parseInt(String(value ?? ""), 10);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.max(min, Math.min(max, parsed));
}

export function parseBoundedDecimal(value, min, max, fallback) {
  const parsed = Number.parseFloat(String(value ?? ""));
  if (!Number.isFinite(parsed)) {
    return fallback;
  }

  return Math.max(min, Math.min(max, parsed));
}

export function getSubjectDailySlotRequirement(subject, scheduleType, config) {
  const classesPerWeek = parseBoundedNumber(subject?.classesPerWeek, 1, 12, 0);
  const weeklyHours = parseBoundedDecimal(subject?.hoursPerWeek, 1, 12, 1);

  if (classesPerWeek > 0) {
    return classesPerWeek;
  }

  if (scheduleType !== "jhs") {
    return Math.max(1, Math.round(weeklyHours));
  }

  const weeklyMinutesPerDailySlot = getJhsWeeklyMinutesPerDailySlot(config?.jhs);
  if (!Number.isFinite(weeklyMinutesPerDailySlot) || weeklyMinutesPerDailySlot <= 0) {
    return Math.max(1, Math.round(weeklyHours));
  }

  const required = Math.ceil((weeklyHours * 60) / weeklyMinutesPerDailySlot);
  return Math.max(1, required);
}

export function getJhsWeeklyMinutesPerDailySlot(jhsConfig) {
  const regularDays = normalizeDays(jhsConfig?.regularDays).length;
  const shortenedDays = normalizeDays(jhsConfig?.shortenedDays).length;
  const regularMinutes = parseBoundedNumber(jhsConfig?.periodMinutes?.regular, 30, 90, 50);
  const shortenedMinutes = parseBoundedNumber(jhsConfig?.periodMinutes?.shortened, 30, 90, 45);

  return regularDays * regularMinutes + shortenedDays * shortenedMinutes;
}

export function parseGrade(value) {
  const text = String(value || "");
  const matched = text.match(/\d{1,2}/u);
  if (!matched) {
    return null;
  }

  const parsed = Number.parseInt(matched[0], 10);
  return Number.isFinite(parsed) ? parsed : null;
}

export function doesJhsSubjectMatchGrade(subject, grade) {
  const targetGrade = Number.parseInt(grade, 10);
  if (!Number.isFinite(targetGrade)) {
    return true;
  }

  // 1. Check explicit gradeLevel field first
  const gradeText = sanitizeText(subject?.gradeLevel).toLowerCase();
  
  // Range check in gradeLevel (e.g. "7-10", "Grades 7–10", "7 - 10")
  const rangeMatch = gradeText.match(/(\d{1,2})\s*[-–—]\s*(\d{1,2})/u);
  if (rangeMatch) {
    const rangeStart = Number.parseInt(rangeMatch[1], 10);
    const rangeEnd = Number.parseInt(rangeMatch[2], 10);
    if (Number.isFinite(rangeStart) && Number.isFinite(rangeEnd)) {
      return targetGrade >= Math.min(rangeStart, rangeEnd) && targetGrade <= Math.max(rangeStart, rangeEnd);
    }
  }

  if (gradeText === "7-10" || gradeText === "7–10" || gradeText === "jhs" || gradeText.includes("universal") || gradeText.includes("shared")) {
    return true;
  }

  // Exact single grade in gradeLevel field (e.g. "7", "Grade 7")
  const exactGradeMatch = gradeText.match(/^(?:grade\s*)?(\d{1,2})$/u);
  if (exactGradeMatch) {
    return Number.parseInt(exactGradeMatch[1], 10) === targetGrade;
  }

  // 2. Check title / code for explicit grade specification (e.g. "Grade 7", "G7", "Science 7")
  const nameOrCode = `${subject?.subjectName || ""} ${subject?.subjectCode || ""}`.toLowerCase();
  
  // Check if name has a range like "7-10"
  const nameRangeMatch = nameOrCode.match(/(\d{1,2})\s*[-–—]\s*(\d{1,2})/u);
  if (nameRangeMatch) {
    const rStart = Number.parseInt(nameRangeMatch[1], 10);
    const rEnd = Number.parseInt(nameRangeMatch[2], 10);
    if (Number.isFinite(rStart) && Number.isFinite(rEnd)) {
      return targetGrade >= Math.min(rStart, rEnd) && targetGrade <= Math.max(rStart, rEnd);
    }
  }

  const explicitGradeMatch =
    nameOrCode.match(/\b(?:grade|gr|g)\s*[-.]?\s*(7|8|9|10)\b/u) ||
    nameOrCode.match(/\b(?:math|science|english|filipino|ap|ve|mapeh|tle|ict)\s*(7|8|9|10)\b/u);
  if (explicitGradeMatch) {
    const subjectGradeNum = Number.parseInt(explicitGradeMatch[1], 10);
    return subjectGradeNum === targetGrade;
  }

  return true;
}

export function normalizeDays(values) {
  if (!Array.isArray(values)) {
    return [];
  }

  const lookup = new Set(values.map((day) => sanitizeText(day)));
  return DAYS.filter((day) => lookup.has(day));
}

export function normalizeStringArray(values) {
  if (!Array.isArray(values)) {
    return [];
  }

  return Array.from(new Set(values.map((entry) => sanitizeText(entry)).filter(Boolean)));
}

export function normalizeTimestamp(value) {
  const raw = sanitizeText(value);
  if (!raw) {
    return "";
  }

  const parsed = new Date(raw).getTime();
  if (Number.isNaN(parsed)) {
    return "";
  }

  return new Date(parsed).toISOString();
}

export function compareRecentFirst(leftTimestamp, rightTimestamp) {
  const left = new Date(normalizeTimestamp(leftTimestamp) || 0).getTime();
  const right = new Date(normalizeTimestamp(rightTimestamp) || 0).getTime();
  return right - left;
}

export function sanitizeText(value) {
  return String(value || "")
    .replace(/[\u0000-\u001F\u007F]/gu, "")
    .trim();
}

export function createCellKey(sectionId, slotId) {
  return `${sectionId}|${slotId}`;
}

export function splitCellKey(cellKey) {
  const [sectionId, slotId] = String(cellKey || "").split("|");
  return [sectionId, slotId];
}

export function formatSectionDisplayName(section) {
  const rawName = sanitizeText(section?.name);
  if (!rawName) {
    return "Section";
  }

  if (section?.level !== "jhs") {
    return rawName;
  }

  const gradeText = String(section?.grade ?? "").trim();
  const escapedGrade = gradeText.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const gradePrefixPattern = new RegExp(`^grade\\s*${escapedGrade}\\s*[-–—]?\\s*`, "iu");
  const baseName = rawName.replace(gradePrefixPattern, "").trim();

  if (!baseName || !gradeText) {
    return rawName;
  }

  return `${gradeText}-${baseName}`;
}

export function formatConflictSectionName(section) {
  const label = formatSectionDisplayName(section);
  if (section?.level !== "jhs") {
    return label;
  }

  const compactFormat = label.match(/^(\d+)\s*-\s*(.+)$/u);
  if (compactFormat) {
    return `${compactFormat[1]} - ${compactFormat[2]}`;
  }

  const noSpaceFormat = label.match(/^(\d+)-(.+)$/u);
  if (noSpaceFormat) {
    return `${noSpaceFormat[1]} - ${noSpaceFormat[2]}`;
  }

  return label;
}

export function formatPeriodOrdinalLabel(slot) {
  const rawNum = typeof slot === "number" ? slot : (slot?.period ?? slot);
  let periodNumber = Number.parseInt(rawNum, 10);
  if (!Number.isFinite(periodNumber) || periodNumber <= 0) {
    const digits = String(slot?.label || slot?.id || slot || "").replace(/\D/g, "");
    periodNumber = Number.parseInt(digits, 10);
  }
  if (!Number.isFinite(periodNumber) || periodNumber <= 0) {
    return sanitizeText(slot?.label) || "this period";
  }

  const mod100 = periodNumber % 100;
  const mod10 = periodNumber % 10;
  const suffix = mod100 >= 11 && mod100 <= 13 ? "th" : mod10 === 1 ? "st" : mod10 === 2 ? "nd" : mod10 === 3 ? "rd" : "th";
  return `${periodNumber}${suffix} Period`;
}

export function formatDayPeriodOrdinalLabel(slot) {
  if (!slot) return "this period";
  const periodLabel = formatPeriodOrdinalLabel(slot);
  const day = sanitizeText(slot?.day);
  if (day && periodLabel !== "this period") {
    return `${day} ${periodLabel}`;
  }
  return periodLabel;
}

export function formatSubjectDisplayName(subject, fallback = "Subject") {
  return sanitizeText(subject?.subjectName || subject?.name || subject?.subjectCode || subject?.code) || fallback;
}

export function loadJson(key, fallback) {
  if (typeof window === "undefined") {
    return fallback;
  }

  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) {
      return fallback;
    }

    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function saveJson(key, value) {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    console.warn(`[saveJson] Failed to write to localStorage for key "${key}":`, err);
    try {
      if (key === DRAFTS_STORAGE_KEY && Array.isArray(value)) {
        // Fallback: prune drafts to 5
        window.localStorage.setItem(key, JSON.stringify(value.slice(0, 5)));
        return;
      }
      const existingDrafts = JSON.parse(window.localStorage.getItem(DRAFTS_STORAGE_KEY) || '[]');
      if (Array.isArray(existingDrafts) && existingDrafts.length > 3) {
        window.localStorage.setItem(DRAFTS_STORAGE_KEY, JSON.stringify(existingDrafts.slice(0, 3)));
        window.localStorage.setItem(key, JSON.stringify(value));
      }
    } catch (innerErr) {
      console.error(`[saveJson] Fallback failed for key "${key}":`, innerErr);
    }
  }
}

export function parseTimeToMinutes(timeText) {
  const [hourText, minuteText] = String(timeText || "").split(":");
  const hour = Number.parseInt(hourText, 10);
  const minute = Number.parseInt(minuteText, 10);

  if (!Number.isFinite(hour) || !Number.isFinite(minute)) {
    return 450;
  }

  return hour * 60 + minute;
}

export function minutesToTime(totalMinutes) {
  const safe = Number.isFinite(totalMinutes) ? totalMinutes : 0;
  const normalized = ((safe % (24 * 60)) + (24 * 60)) % (24 * 60);
  const hour24 = Math.floor(normalized / 60);
  const minute = normalized % 60;

  const meridiem = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 || 12;
  const hourText = String(hour12).padStart(2, "0");
  const minuteText = String(minute).padStart(2, "0");
  return `${hourText}:${minuteText} ${meridiem}`;
}

export function formatDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Unknown";
  }

  return date.toLocaleString();
}

export function getScheduleTypeLabel(scheduleType) {
  const found = SCHEDULE_OPTIONS.find((item) => item.value === scheduleType);
  return found ? found.label : scheduleType;
}
