/**
 * @file features/dashboard/schedule-generator/solverEngine.js
 * @module dashboard/schedule-generator/solverEngine
 * @description Multi-pass automated timetable solver (Passes 0–5) and 14-point schedule evaluator.
 */

import {
  extractBellInfoFromLevelConfig,
  getSlotMinutesForDay,
} from "../../../utils/bellScheduleMath";
import {
  isTeacherClassAdviserProfile,
  isTeacherPartTime as checkIsPartTimeTeacher,
  isTeacherMajorAncillary as checkIsMajorAncillaryTeacher,
  getTeacherEffectivePeriodCap,
  getTeacherAncillaryCreditHours,
  computeUnifiedTeacherLoads,
} from "../../../utils/teacherWorkloadEngine";
import {
  DAYS,
  MAX_TEACHER_LOAD_BASE
} from "./constants";
import {
  getSubjectsForSection,
  extractDaysFromLevelConfig,
  getSectionDayMaxPeriod,
  isSlotValidForSection,
  isDynamicLastPeriodSubject,
  isPlacementLockedSubject,
  getDynamicLastPeriodInfo,
  isTeacherEligible,
  extractPeriodNumberFromSlotOrLabel,
  getTeacherRestrictedPeriods,
  matchesRestrictedPeriod,
  matchesUnavailablePeriod,
  getSubjectRestrictedPeriods,
  getAllPlacementRules,
  findPlacementRuleForSubject,
  getExactLockedSlotsForSubject,
  isSubjectRestrictedForSlot,
  collectAssignmentTeacherIds,
  getSubjectMaxPerDay,
  computeDynamicLastPlacementPlan,
  doesTeacherMatchGrade,
  isHomeroomOrAdvisorySubject,
  isSubjectMultiTeacher,
  getSubjectBreakoutStreams,
  selectBreakoutTeachersForSlot,
  getTeacherExpertiseTier,
  doesTeacherMatchSubject,
  buildTeacherBusyMap,
  parseBoundedNumber,
  parseBoundedDecimal,
  getSubjectDailySlotRequirement,
  parseGrade,
  normalizeStringArray,
  sanitizeText,
  createCellKey,
  splitCellKey,
  formatConflictSectionName,
  formatPeriodOrdinalLabel,
  formatDayPeriodOrdinalLabel,
  formatSubjectDisplayName
} from "./scheduleHelpers";

export function getSectionsForSchedule(scheduleType, sectionsRaw) {
  if (!sectionsRaw || typeof sectionsRaw !== "object") {
    return [];
  }

  if (scheduleType === "jhs") {
    return [7, 8, 9, 10]
      .flatMap((grade) => {
        const gradeConfig = sectionsRaw?.jhs?.[grade];
        const entries = Array.isArray(gradeConfig?.sections) ? gradeConfig.sections : [];

        return entries.map((section, index) => ({
          id: `jhs-${grade}-${index}`,
          level: "jhs",
          grade,
          name: sanitizeText(section?.name) || `Grade ${grade} Section ${index + 1}`,
          classification: sanitizeText(section?.classification) || "Regular",
          track: "",
          adviser: sanitizeText(section?.adviser) || sanitizeText(section?.classAdviser) || "",
          classAdviser: sanitizeText(section?.classAdviser) || sanitizeText(section?.adviser) || "",
        }));
      })
      .sort((left, right) => {
        if (left.grade !== right.grade) {
          return left.grade - right.grade;
        }

        return left.name.localeCompare(right.name);
      });
  }

  return [11, 12]
    .flatMap((grade) => {
      const gradeConfig = sectionsRaw?.shs?.[grade];
      const entries = Array.isArray(gradeConfig?.sections) ? gradeConfig.sections : [];

      return entries.map((section, index) => ({
        id: `shs-${grade}-${index}`,
        level: "shs",
        grade,
        name: sanitizeText(section?.name) || `Grade ${grade} Section ${index + 1}`,
        classification: "",
        track: sanitizeText(section?.track).toUpperCase(),
        cluster: sanitizeText(section?.cluster) || "",
        adviser: sanitizeText(section?.adviser) || sanitizeText(section?.classAdviser) || "",
        classAdviser: sanitizeText(section?.classAdviser) || sanitizeText(section?.adviser) || "",
      }));
    })
    .sort((left, right) => {
      if (left.grade !== right.grade) {
        return left.grade - right.grade;
      }

      return left.name.localeCompare(right.name);
    });
}

export function normalizeSubjectsList(subjectsRaw) {
  if (!Array.isArray(subjectsRaw)) {
    return [];
  }

  return subjectsRaw
    .map((subject, index) => {
      const code = sanitizeText(subject?.subjectCode).toUpperCase();
      const name = sanitizeText(subject?.subjectName);
      const schoolLevel = String(subject?.schoolLevel || "").toLowerCase() === "shs" ? "shs" : "jhs";
      const subjectType = sanitizeText(subject?.subjectType) || "Core";
      const rawGradeLevel = sanitizeText(subject?.gradeLevel);
      const gradeLevel = schoolLevel === "jhs" ? rawGradeLevel || "7-10" : rawGradeLevel;
      const strand = sanitizeText(subject?.strand).toUpperCase();
      const semester = sanitizeText(subject?.semester);
      const dailyMinutes = parseBoundedNumber(subject?.dailyMinutes, 1, 480, 0);
      const classesPerWeek = parseBoundedNumber(subject?.classesPerWeek, 1, 12, 0);
      const hoursPerWeek = parseBoundedDecimal(subject?.hoursPerWeek, 1, 12, 1);
      const id = sanitizeText(subject?.id) || `${schoolLevel}-${code || name || "subject"}-${gradeLevel}-${semester}-${strand}-${index}`;
      const isDefaultBreakout =
        code === "SPASPEC" ||
        subject?.teachingMode === "breakout" ||
        Number(subject?.requiredTeachers) >= 2 ||
        (Array.isArray(subject?.breakoutStreams) && subject.breakoutStreams.length >= 2);
      const requiredTeachers = isDefaultBreakout
        ? Math.max(
            2,
            Number(subject?.requiredTeachers) ||
              (Array.isArray(subject?.breakoutStreams) ? subject.breakoutStreams.length : 0) ||
              (code === "SPASPEC" ? 3 : 2)
          )
        : 1;

      return {
        ...subject,
        id,
        subjectCode: code,
        subjectName: name || "Untitled Subject",
        schoolLevel,
        subjectType,
        gradeLevel,
        strand,
        semester,
        dailyMinutes,
        classesPerWeek,
        hoursPerWeek,
        teachingMode: isDefaultBreakout ? "breakout" : (subject?.teachingMode || "single"),
        requiredTeachers,
      };
    })
    .filter((subject) => !!subject.subjectName);
}

export function extractTeacherAncillaryTasks(teacher) {
  if (!teacher) return [];
  const tasks = new Set();

  const handleEntry = (val) => {
    const clean = sanitizeText(val);
    if (clean) tasks.add(clean);
  };

  if (Array.isArray(teacher.ancillaryAssignments)) {
    teacher.ancillaryAssignments.forEach(handleEntry);
  } else if (typeof teacher.ancillaryAssignments === "string") {
    try {
      const parsed = JSON.parse(teacher.ancillaryAssignments);
      if (Array.isArray(parsed)) parsed.forEach(handleEntry);
      else if (typeof parsed === "string") parsed.split(",").forEach(handleEntry);
    } catch {
      teacher.ancillaryAssignments.split(",").forEach(handleEntry);
    }
  }

  if (teacher.ancillaryTask) handleEntry(teacher.ancillaryTask);
  if (teacher.ancillary) handleEntry(teacher.ancillary);

  return Array.from(tasks);
}

export function isPermanentTeacher(teacher) {
  if (!teacher) return false;
  const status = String(teacher.employmentStatus || "").trim().toLowerCase();

  if (status) {
    if (status.includes("regular") || status.includes("permanent")) {
      return true;
    }
    if (status.includes("probationary") || status.includes("part-time") || status.includes("contract") || status.includes("substitute")) {
      return false;
    }
  }

  const pos = String(teacher.position || "").trim().toLowerCase();
  if (pos.includes("regular") || pos.includes("permanent") || pos.includes("master teacher")) {
    return true;
  }

  return false;
}

export function normalizeFacultyList(facultyRaw) {
  if (!Array.isArray(facultyRaw)) {
    return [];
  }

  return facultyRaw
    .map((teacher, index) => ({
      ...teacher,
      id: sanitizeText(teacher?.id) || `teacher-${index + 1}`,
      name: sanitizeText(teacher?.name) || `Teacher ${index + 1}`,
      employeeId: sanitizeText(teacher?.employeeId),
      active: teacher?.active !== false,
      isClassAdviser: Boolean(
        teacher?.isClassAdviser ||
        (Array.isArray(teacher?.ancillaryAssignments) && teacher.ancillaryAssignments.some((a) => String(a).toLowerCase().includes("adviser")))
      ),
      advisorySection: sanitizeText(teacher?.advisorySection),
      ancillaryAssignments: extractTeacherAncillaryTasks(teacher),
      unavailablePeriods: normalizeStringArray(teacher?.unavailablePeriods),
      subjectExpertise: normalizeStringArray(teacher?.subjectExpertise),
      gradeLevelAssignments: normalizeStringArray(teacher?.gradeLevelAssignments),
      assignedLoadPercent: Number.isFinite(teacher?.assignedLoadPercent) ? teacher.assignedLoadPercent : 0,
    }))
    .sort((left, right) => left.name.localeCompare(right.name));
}


// ============================================================================
// CORE MULTI-PASS SOLVER PIPELINE (Passes 0–5)
// ============================================================================
/**
 * Generates a conflict-free timetable using a 6-stage pipeline:
 * Pass 0: Consolidated Plantilla & HGP Class Adviser pre-allocation
 * Pass 1: Fixed-period placement locks
 * Pass 2: Latin-square allocation with Max-3-Consecutive teacher break guard + Recovery
 * Pass 3: Intra-day upward compaction
 * Pass 4: Horizontal continuity period-row swaps
 * Pass 5: Dynamic Last Available Period placement
 * Pass 6: Post-placement whole-bundle load-evening & overload relief sweep
 */
export function generateSchedule({ scheduleType, sections, slots, subjects, activeTeachers, config, lockedAssignments = null, siblingSchedules = null }) {
  const levelKey = scheduleType === "jhs" ? "jhs" : "shs";
  const levelConfig = config?.[levelKey] || (scheduleType === "jhs" ? config?.jhs : config?.shs) || {};
  const effectiveConstraints = {
    ...(config?.constraints || {}),
    ...(levelConfig?.constraints || {}),
  };
  const policy = "ratio_adaptive";
  const maxCap = Number(effectiveConstraints.maxTeachingLoadCap) || 24;
  const enforceCap = effectiveConstraints.enforceMaxLoadCap !== false;
  const applyCredits = effectiveConstraints.applyDO005AdvisoryAncillaryCredits !== false;
  const MIN_BALANCED_HOURS = 15;
  const CONSOLIDATION_FLOOR_HOURS = 16;
  const solverBellInfo = extractBellInfoFromLevelConfig(levelConfig, levelKey);
  const regDurationMinutes = Math.max(
    20,
    Number(levelConfig?.sessions?.regular?.duration || levelConfig?.periodMinutes?.regular || solverBellInfo?.regularDuration || 60)
  );
  const periodHours = (Number(solverBellInfo?.avgSlotMinutes) || regDurationMinutes) / 60;

  const isTeacherClassAdviser = (teacher) => isTeacherClassAdviserProfile(teacher);
  const isMajorAncillaryTeacher = (teacher) => checkIsMajorAncillaryTeacher(teacher);

  const nonBreakTeachingSlots = slots.filter((s) => !s?.isBreak);
  const siblingOccupiedSlotIdsByTeacher = new Map();
  const siblingOccupiedDayPeriodByTeacher = new Map();
  const siblingTeacherPeriods = new Map();

  const getTeacherAvailableSlotsCount = (teacher) => {
    if (!teacher) return nonBreakTeachingSlots.length;
    const tRestricted = getTeacherRestrictedPeriods(teacher.id, effectiveConstraints, teacher);
    const sibSlots = siblingOccupiedSlotIdsByTeacher.get(teacher.id);
    const sibDayPeriods = siblingOccupiedDayPeriodByTeacher.get(teacher.id);
    let count = 0;
    nonBreakTeachingSlots.forEach((slot) => {
      if (sibSlots && sibSlots.has(slot.id)) return;
      const dpKey = `${slot.day || ""}::${Number(slot.period || 0)}`;
      if (sibDayPeriods && sibDayPeriods.has(dpKey)) return;
      if (matchesRestrictedPeriod(slot, tRestricted)) return;
      if (effectiveConstraints.enforceUnavailablePeriods && matchesUnavailablePeriod(slot, teacher.unavailablePeriods)) {
        return;
      }
      count += 1;
    });
    return count;
  };

  const getTeacherEffectiveCap = (teacher) => {
    const availableCount = getTeacherAvailableSlotsCount(teacher);
    const existingSibling = siblingTeacherPeriods.get(teacher?.id) || 0;
    if (!applyCredits && !checkIsPartTimeTeacher(teacher)) {
      const avgMins = Number(solverBellInfo?.avgSlotMinutes) || 60;
      const baseScaled = avgMins >= 55 ? Math.max(maxCap, 24) : Math.max(8, Math.round(1800 / avgMins));
      return Math.max(0, Math.min(baseScaled, availableCount + existingSibling));
    }
    return getTeacherEffectivePeriodCap(teacher, solverBellInfo, maxCap, {
      availableSlotsCount: availableCount,
      existingPeriods: existingSibling,
    });
  };

  const getOfferingDiscipline = (subj) => {
    const name = String(subj?.subjectName || subj?.name || "").toLowerCase();
    const code = String(subj?.subjectCode || subj?.code || "").toLowerCase();
    const dept = String(subj?.department || subj?.learningArea || "").trim();
    const combined = `${name} ${code}`;

    if (combined.includes("math") || combined.includes("algebra") || combined.includes("elemalg") || combined.includes("geom") || combined.includes("stat") || combined.includes("calculus")) return "Mathematics";
    if (combined.includes("sci") || combined.includes("envsci") || combined.includes("bio") || combined.includes("chem") || combined.includes("phys") || combined.includes("earth")) return "Science";
    if (combined.includes("eng") || combined.includes("devread") || combined.includes("read") || combined.includes("journalism") || combined.includes("literacy") || combined.includes("oral") || combined.includes("literature")) return "English";
    if (combined.includes("fil") || combined.includes("panitikan") || combined.includes("komunikasyon") || combined.includes("pagbasa") || combined.includes("pagsulat")) return "Filipino";
    if (combined.includes("aral") && !combined.includes("aral program") && !combined.includes("aral-reading") && !combined.includes("aral-math")) return "Araling Panlipunan";
    if (combined.includes("ap ") || combined.startsWith("ap") || combined.includes("kasaysayan") || combined.includes("ekonomiks") || combined.includes("kontemporaryo") || combined.includes("ucsp") || combined.includes("politics") || combined.includes("culture") || combined.includes("history")) return "Araling Panlipunan";
    if (combined.includes("mapeh") || combined.includes("music") || combined.includes("art") || combined.includes("peh") || combined.includes("pe ") || combined.includes("health") || combined.includes("spa")) return "MAPEH";
    if (combined.includes("tle") || combined.includes("tvl") || combined.includes("tech") || combined.includes("livelihood") || combined.includes("draft") || combined.includes("ict") || combined.includes("agri") || combined.includes("cook") || combined.includes("empowerment")) return "TLE";
    if (combined.includes("esp") || combined.includes("values") || combined.includes("pagpapakatao") || combined.includes("edukasyon sa pagpapakatao") || combined.includes("philosophy") || combined.includes("personal dev") || combined.includes("perdev")) return "Values Education";
    if (combined.includes("fabm") || combined.includes("account") || combined.includes("business") || combined.includes("entrep") || combined.includes("marketing") || combined.includes("finance")) return "ABM / Entrepreneurship";
    if (combined.includes("research") || combined.includes("inquiries") || combined.includes("immersion")) return "Research & Immersion";
    if (combined.includes("drrr") || combined.includes("disaster")) return "DRRR / Health";
    if (dept) return dept;
    return String(subj?.subjectName || subj?.subjectCode || "Other").trim() || "Other";
  };
  const disciplineRegimeMap = new Map();
  const departmentPolicySummary = [];

  const assignments = {};
  const conflicts = [];
  const conflictDetailByKey = new Map();

  const pushConflict = (message, cellKeys = []) => {
    const normalizedMessage = sanitizeText(message);
    if (!normalizedMessage) {
      return;
    }

    const normalizedCellKeys = normalizeStringArray(cellKeys);
    const detailKey = `${normalizedMessage}::${[...normalizedCellKeys].sort().join("|")}`;

    if (!conflictDetailByKey.has(detailKey)) {
      conflictDetailByKey.set(detailKey, {
        message: normalizedMessage,
        cellKeys: normalizedCellKeys,
      });
    }

    conflicts.push(normalizedMessage);
  };

  const teacherBusyBySlot = new Map();
  const teacherLoad = new Map(activeTeachers.map((teacher) => [teacher.id, 0]));
  const teacherAssignedPreps = new Map(activeTeachers.map((teacher) => [teacher.id, new Set()]));
  const slotsByIdForSolver = new Map(slots.map((s) => [s.id, s]));
  const subjectsByIdForSolver = new Map(subjects.map((s) => [s.id, s]));
  const sectionsByIdForSolver = new Map(sections.map((s) => [s.id, s]));
  const facultyByIdForSolver = new Map(activeTeachers.map((t) => [t.id, t]));
  const lockedCellKeys = new Set();
  const lockedEntriesBySection = new Map();
  const hgpSubjectObjForLocked = subjects.find(isHomeroomOrAdvisorySubject) || null;

  // Cross-level JHS <-> SHS awareness: pre-seed sibling schedule busy slots & teacher loads
  // so shared teachers are neither double-booked across levels nor overloaded beyond 30h total.
  const siblingList = Array.isArray(siblingSchedules)
    ? siblingSchedules
    : siblingSchedules && typeof siblingSchedules === "object"
    ? [siblingSchedules]
    : [];

  const matchedSiblings = siblingList.filter(
    (sib) => sib && sib.assignments && (!sib.scheduleType || sib.scheduleType !== scheduleType)
  );
  const siblingAbsorbedHgpSet = new Set();

  matchedSiblings.forEach((sib) => {
    const sibSlotsById = new Map(
      (Array.isArray(sib.slots) ? sib.slots : []).map((s) => [s.id, s])
    );
    Object.entries(sib.assignments).forEach(([cellKey, asgn]) => {
      if (!asgn || !asgn.subjectId) return;
      const [sibSecId, sibSlotId] = splitCellKey(cellKey);
      const tIds = collectAssignmentTeacherIds(asgn);
      if (tIds.length === 0) return;

      const sibSlotObj = sibSlotsById.get(sibSlotId) || slotsByIdForSolver.get(sibSlotId) || null;
      const matchedTargetSlot =
        slotsByIdForSolver.get(sibSlotId) ||
        (sibSlotObj
          ? nonBreakTeachingSlots.find(
              (s) => s.day === sibSlotObj.day && Number(s.period) === Number(sibSlotObj.period)
            )
          : null);

      const subjObj = subjectsByIdForSolver.get(asgn.subjectId) || null;
      const isSiblingHgp =
        (subjObj && isHomeroomOrAdvisorySubject(subjObj)) ||
        String(asgn.subjectId || "").toLowerCase().includes("hgp") ||
        String(asgn.subjectCode || "").toUpperCase() === "HGP";

      tIds.forEach((tId) => {
        if (matchedTargetSlot) {
          const busyForT = teacherBusyBySlot.get(tId) || new Map();
          busyForT.set(matchedTargetSlot.id, sibSecId || "sibling");
          teacherBusyBySlot.set(tId, busyForT);

          const occIds = siblingOccupiedSlotIdsByTeacher.get(tId) || new Set();
          occIds.add(matchedTargetSlot.id);
          siblingOccupiedSlotIdsByTeacher.set(tId, occIds);
        }
        if (sibSlotObj?.day && Number(sibSlotObj?.period) > 0) {
          const occDp = siblingOccupiedDayPeriodByTeacher.get(tId) || new Set();
          occDp.add(`${sibSlotObj.day}::${Number(sibSlotObj.period)}`);
          siblingOccupiedDayPeriodByTeacher.set(tId, occDp);
        }

        if (isSiblingHgp && !siblingAbsorbedHgpSet.has(tId)) {
          siblingAbsorbedHgpSet.add(tId);
          return;
        }

        siblingTeacherPeriods.set(tId, (siblingTeacherPeriods.get(tId) || 0) + 1);
        teacherLoad.set(tId, (teacherLoad.get(tId) || 0) + 1);
        if (subjObj && !isHomeroomOrAdvisorySubject(subjObj)) {
          const prepsSet = teacherAssignedPreps.get(tId) || new Set();
          prepsSet.add(getSubjectPreparationKey(subjObj, { grade: asgn.grade || subjObj.gradeLevel }));
          teacherAssignedPreps.set(tId, prepsSet);
        }
      });
    });
  });

  if (lockedAssignments && typeof lockedAssignments === "object") {
    Object.entries(lockedAssignments).forEach(([cellKey, rawAsgn]) => {
      if (!rawAsgn || !rawAsgn.subjectId) return;
      const [secId, slotId] = splitCellKey(cellKey);
      const secObj = sectionsByIdForSolver.get(secId);
      const slotObj = slotsByIdForSolver.get(slotId);
      if (!secObj || !slotObj || slotObj.isBreak) return;

      const tIds = collectAssignmentTeacherIds(rawAsgn);
      if (tIds.length === 0) return;

      let subjObj = subjectsByIdForSolver.get(rawAsgn.subjectId) || null;
      if (
        !subjObj &&
        (String(rawAsgn.subjectId) === "universal-hgp" || String(rawAsgn.subjectCode || "").trim().toUpperCase() === "HGP")
      ) {
        subjObj = hgpSubjectObjForLocked;
      }

      const clonedAsgn = { ...rawAsgn };
      assignments[cellKey] = clonedAsgn;
      lockedCellKeys.add(cellKey);

      const secList = lockedEntriesBySection.get(secId) || [];
      secList.push({ cellKey, slotId, slotObj, subjObj, asgn: clonedAsgn });
      lockedEntriesBySection.set(secId, secList);

      tIds.forEach((tId) => {
        const busyForT = teacherBusyBySlot.get(tId) || new Map();
        busyForT.set(slotId, secId);
        teacherBusyBySlot.set(tId, busyForT);
        teacherLoad.set(tId, (teacherLoad.get(tId) || 0) + 1);
        if (subjObj && !isHomeroomOrAdvisorySubject(subjObj)) {
          const prepKey = getSubjectPreparationKey(subjObj, secObj);
          const prepsSet = teacherAssignedPreps.get(tId) || new Set();
          prepsSet.add(prepKey);
          teacherAssignedPreps.set(tId, prepsSet);
        }
      });
    });
  }

  // Teacher Non-Continuous Teaching Hours / Break Guard:
  // Checks if assigning teacherId to targetSlot would exceed maxConsecutive (default 3) back-to-back periods
  // without a vacant rest/preparation period, or exceed 5 total teaching periods on that single day.
  function wouldExceedContinuousTeachingLimit(teacherId, targetSlot, maxConsecutive = 3) {
    if (!teacherId || !targetSlot) return false;
    const busyMap = teacherBusyBySlot.get(teacherId);
    if (!busyMap || busyMap.size === 0) return false;

    const targetDay = targetSlot.day || "Monday";
    const targetPeriod = Number(targetSlot.period || 0);
    if (!targetPeriod) return false;

    const occupiedPeriodsOnDay = new Set();
    for (const [busySlotId] of busyMap.entries()) {
      const sObj = slotsByIdForSolver.get(busySlotId);
      if (sObj && sObj.day === targetDay) {
        const p = Number(sObj.period || 0);
        if (p > 0) occupiedPeriodsOnDay.add(p);
      }
    }

    if (occupiedPeriodsOnDay.has(targetPeriod)) return false;

    // 1. Daily load balance guard: avoid piling > 5 periods on a single day when weekly cap is 24 (avg 4.8/day)
    if (occupiedPeriodsOnDay.size >= 5) {
      return true;
    }

    // 2. Contiguous back-to-back teaching streak guard (max 3 consecutive periods without a vacant period)
    let streak = 1;
    let cursor = targetPeriod - 1;
    while (cursor >= 1 && occupiedPeriodsOnDay.has(cursor)) {
      streak += 1;
      cursor -= 1;
    }
    cursor = targetPeriod + 1;
    while (cursor <= 12 && occupiedPeriodsOnDay.has(cursor)) {
      streak += 1;
      cursor += 1;
    }

    return streak > maxConsecutive;
  }

  // Helper to shuffle an array in-place (Fisher-Yates)
  function shuffleArray(array) {
    for (let i = array.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [array[i], array[j]] = [array[j], array[i]];
    }
    return array;
  }

  function getSubjectPreparationKey(subj, sec) {
    if (!subj) return "General";
    const name = String(subj.subjectName || subj.name || subj.subjectCode || "Subject").trim();
    if (/\b(?:7|8|9|10|11|12)\b/.test(name)) {
      return name;
    }
    const grade = sec?.grade || subj.gradeLevel;
    if (grade && String(grade) !== "7-10") {
      return `${name} ${grade}`;
    }
    return name;
  }

  // Capacity-based teacher sorting aligned with DepEd DO 005, s. 2024
  // Logic order: Qualification -> Authorized Capacity Ratio -> Minimizing Distinct Preps -> Raw Load
  function sortTeacherCandidates(candidates, subjectItem) {
    const prepKey = getSubjectPreparationKey(subjectItem);

    return candidates.slice().sort((left, right) => {
      const leftLoad = teacherLoad.get(left.id) || 0;
      const rightLoad = teacherLoad.get(right.id) || 0;

      // Shared DO 005 effective cap + role priority helpers
      const isLeftAdviser = isTeacherClassAdviser(left);
      const isRightAdviser = isTeacherClassAdviser(right);
      const isLeftMajorAncillary = isMajorAncillaryTeacher(left);
      const isRightMajorAncillary = isMajorAncillaryTeacher(right);
      const leftCap = getTeacherEffectiveCap(left);
      const rightCap = getTeacherEffectiveCap(right);

      // Feature 1: Max Teaching Load Cap constraint
      if (enforceCap) {
        const leftOver = leftLoad >= leftCap;
        const rightOver = rightLoad >= rightCap;
        if (!leftOver && rightOver) return -1;
        if (leftOver && !rightOver) return 1;
      }

      const subjectDiscipline = getOfferingDiscipline(subjectItem);
      const regime = disciplineRegimeMap.get(subjectDiscipline) || "healthy";

      // In SURPLUS regime, prioritize consolidating active teachers toward the 16h Balanced Floor first
      if (regime === "surplus") {
        const leftHasLoad = leftLoad > 0 ? 1 : 0;
        const rightHasLoad = rightLoad > 0 ? 1 : 0;
        if (leftHasLoad !== rightHasLoad) {
          return rightHasLoad - leftHasLoad;
        }
      }

      // Feature 2: Teacher qualification and specialization (DepEd DO 005, s. 2024 Priority 2)
      const leftTier = getTeacherExpertiseTier(left, subjectItem);
      const rightTier = getTeacherExpertiseTier(right, subjectItem);
      if (leftTier !== rightTier) return rightTier - leftTier;

      // Feature 3: Minimize Preparation Sprawl & Enforce Preparation Limit
      const enforcePreps = config?.constraints?.enforceMaxPreparations !== false;
      const maxPreps = Number(config?.constraints?.maxDistinctPreparations) || 3;
      const leftPreps = teacherAssignedPreps.get(left.id) || new Set();
      const rightPreps = teacherAssignedPreps.get(right.id) || new Set();
      const leftHasPrep = leftPreps.has(prepKey) ? 1 : 0;
      const rightHasPrep = rightPreps.has(prepKey) ? 1 : 0;

      // If one candidate already teaches this prep, prioritize them (0 new prep)
      if (leftHasPrep !== rightHasPrep) {
        return rightHasPrep - leftHasPrep;
      }

      // If neither candidate already teaches this prep, check if either has reached the max distinct preparations cap
      if (enforcePreps && !leftHasPrep && !rightHasPrep) {
        const leftExceeds = leftPreps.size >= maxPreps;
        const rightExceeds = rightPreps.size >= maxPreps;
        if (!leftExceeds && rightExceeds) return -1;
        if (leftExceeds && !rightExceeds) return 1;
      }

      // Feature 4: Ratio-Adaptive DO 005 Utilization Allocation
      const leftRatio = leftLoad / Math.max(1, leftCap);
      const rightRatio = rightLoad / Math.max(1, rightCap);

      if (regime === "surplus") {
        // Surplus Regime (Avg < 15h): Floor-first consolidation (Permanent -> Classroom -> Balanced Floor)
        const leftPerm = isPermanentTeacher(left);
        const rightPerm = isPermanentTeacher(right);
        if (leftPerm && !rightPerm) return -1;
        if (!leftPerm && rightPerm) return 1;

        if (!isLeftMajorAncillary && isRightMajorAncillary) return -1;
        if (isLeftMajorAncillary && !isRightMajorAncillary) return 1;

        const floorPeriods = Math.max(1, Math.round(CONSOLIDATION_FLOOR_HOURS / Math.max(0.5, periodHours)));
        const leftTarget = isLeftAdviser ? Math.max(11, floorPeriods - 4) : Math.min(leftCap, floorPeriods);
        const rightTarget = isRightAdviser ? Math.max(11, floorPeriods - 4) : Math.min(rightCap, floorPeriods);

        const leftIsBalanced = leftLoad >= leftTarget;
        const rightIsBalanced = rightLoad >= rightTarget;

        if (!leftIsBalanced && rightIsBalanced) return -1;
        if (leftIsBalanced && !rightIsBalanced) return 1;

        if (!leftIsBalanced && !rightIsBalanced && leftLoad !== rightLoad) {
          return rightLoad - leftLoad;
        }
        if (Math.abs(leftRatio - rightRatio) > 0.04) {
          return leftRatio - rightRatio;
        }
      } else {
        // Healthy & Shortage Regimes: Equal fair utilization across qualified candidates
        if (Math.abs(leftRatio - rightRatio) > 0.01) {
          return leftRatio - rightRatio;
        }
      }

      // Tie-breaker 1: Fewer total distinct preparations
      if (leftPreps.size !== rightPreps.size) {
        return leftPreps.size - rightPreps.size;
      }

      // Tie-breaker 2: Raw load
      return leftLoad - rightLoad;
    });
  }

  const CORE_KEYWORDS = ["math", "science", "english", "araling panlipunan", "filipino"];
  const isCore = (subj) => {
    const name = String(subj?.subjectName || "").toLowerCase();
    const code = String(subj?.subjectCode || "").toLowerCase();
    return CORE_KEYWORDS.some((k) => name.includes(k) || code.includes(k));
  };

  const allPlacementRules = getAllPlacementRules(config, scheduleType);

  // ==========================================
  // PASS 0: CONSOLIDATED PLANTILLA PRE-ALLOCATION (DEPED DO 005, S. 2024 BALANCED LOAD)
  // ==========================================
  // To prevent widespread teacher underload (< 20 periods), consolidate teaching loads onto
  // Permanent/Regular plantilla faculty first (4-5 sections per teacher = 16-25 contact periods/week),
  // ensuring active faculty achieve the statutory Balanced Target Load while zero double-bookings occur.
  const plantillaTeacherMap = new Map(); // key: `${section.id}::${subject.id}` -> teacher
  const plannedTeacherLoad = new Map(activeTeachers.map((t) => [t.id, teacherLoad.get(t.id) || 0]));
  const plannedTeacherPreps = new Map(
    activeTeachers.map((t) => [t.id, new Set(teacherAssignedPreps.get(t.id) || [])])
  );
  const enforcePrepsPass0 = effectiveConstraints.enforceMaxPreparations !== false;
  const maxPrepsPass0 = Number(effectiveConstraints.maxDistinctPreparations) || 3;
  const recordPass0Prep = (tId, subj, sec) => {
    if (!tId || !subj || isHomeroomOrAdvisorySubject(subj)) return;
    const preps = plannedTeacherPreps.get(tId) || new Set();
    preps.add(getSubjectPreparationKey(subj, sec));
    plannedTeacherPreps.set(tId, preps);
  };
  const sectionAdviserMap = new Map(); // section.id -> unique class adviser
  const usedAdviserIds = new Set();

  lockedEntriesBySection.forEach((entries, secId) => {
    entries.forEach((entry) => {
      if (entry.subjObj && !isSubjectMultiTeacher(entry.subjObj) && entry.asgn?.teacherId) {
        const lockedTeacher = facultyByIdForSolver.get(entry.asgn.teacherId);
        if (lockedTeacher) {
          const mapKey = `${secId}::${entry.subjObj.id}`;
          if (!plantillaTeacherMap.has(mapKey)) {
            plantillaTeacherMap.set(mapKey, lockedTeacher);
          }
          if (isHomeroomOrAdvisorySubject(entry.subjObj) && !sectionAdviserMap.has(secId)) {
            sectionAdviserMap.set(secId, lockedTeacher);
            usedAdviserIds.add(lockedTeacher.id);
          }
        }
      }
    });
  });

  // 1. Separate eligible teachers for current schedule level (JHS vs SHS)
  const eligibleLevelTeachers = activeTeachers.filter((t) => {
    if (t.active === false) return false;
    if (scheduleType === "jhs") {
      const gList = t.gradeLevelAssignments || [];
      return gList.some((g) => {
        const parsed = parseGrade(g);
        return parsed !== null && [7, 8, 9, 10].includes(parsed);
      });
    }
    const gList = t.gradeLevelAssignments || [];
    return gList.some((g) => {
      const parsed = parseGrade(g);
      return parsed !== null && [11, 12].includes(parsed);
    });
  });

  const levelPool = eligibleLevelTeachers.length > 0 ? eligibleLevelTeachers : activeTeachers;
  const regularClassroomTeachers = levelPool.filter((t) => isPermanentTeacher(t) && !isMajorAncillaryTeacher(t));
  const otherClassroomTeachers = levelPool.filter((t) => !isPermanentTeacher(t) && !isMajorAncillaryTeacher(t));
  const ancillaryStaffPool = levelPool.filter(isMajorAncillaryTeacher);
  const prioritizedPool = [...regularClassroomTeachers, ...otherClassroomTeachers, ...ancillaryStaffPool];

  // 2. Gather all actual section-subject offerings that exist for this scheduleType
  const sectionOfferings = [];
  sections.forEach((sec) => {
    const secSubjs = getSubjectsForSection(sec, subjects, scheduleType);
    secSubjs.forEach((subj) => {
      sectionOfferings.push({ section: sec, subject: subj });
    });
  });

  // 0. Honor explicit single-teacher subject designations from Subject Settings:
  sectionOfferings.forEach(({ section: sec, subject: subj }) => {
    const key = `${sec.id}::${subj.id}`;
    if (plantillaTeacherMap.has(key)) return;
    if (subj.defaultTeacherId && !isSubjectMultiTeacher(subj)) {
      const designated = activeTeachers.find((t) => t.id === subj.defaultTeacherId);
      if (designated) {
        plantillaTeacherMap.set(key, designated);
        const weeklyPeriods = parseBoundedNumber(subj.classesPerWeek, 1, 12, 4);
        plannedTeacherLoad.set(designated.id, (plannedTeacherLoad.get(designated.id) || 0) + weeklyPeriods);
        recordPass0Prep(designated.id, subj, sec);
      }
    }
  });

  // 0b. Pre-account multi-teacher breakout loads (e.g., SPASPEC) so Shortage spillover sees accurate spare headroom
  sectionOfferings.forEach(({ section: sec, subject: subj }) => {
    if (!isSubjectMultiTeacher(subj)) return;
    const weeklyPeriods = parseBoundedNumber(subj.classesPerWeek, 1, 12, 4);
    const streams = getSubjectBreakoutStreams(subj);
    const usedIdsInSection = new Set();
    streams.forEach((stream) => {
      let picked = stream.defaultTeacherId
        ? activeTeachers.find((t) => t.id === stream.defaultTeacherId && !usedIdsInSection.has(t.id))
        : null;
      if (!picked) {
        const streamKey = String(stream.name || "").toLowerCase();
        const streamCandidates = prioritizedPool
          .filter((t) => !usedIdsInSection.has(t.id) && doesTeacherMatchSubject(t, subj))
          .sort((a, b) => {
            const aSpecMatch = `${a.major || ""} ${a.specialization || ""} ${(a.subjectExpertise || []).join(" ")}`.toLowerCase().includes(streamKey) ? 1 : 0;
            const bSpecMatch = `${b.major || ""} ${b.specialization || ""} ${(b.subjectExpertise || []).join(" ")}`.toLowerCase().includes(streamKey) ? 1 : 0;
            if (aSpecMatch !== bSpecMatch) return bSpecMatch - aSpecMatch;
            return (plannedTeacherLoad.get(a.id) || 0) - (plannedTeacherLoad.get(b.id) || 0);
          });
        picked = streamCandidates[0] || null;
      }
      if (picked) {
        usedIdsInSection.add(picked.id);
        plannedTeacherLoad.set(picked.id, (plannedTeacherLoad.get(picked.id) || 0) + weeklyPeriods);
        recordPass0Prep(picked.id, subj, sec);
      }
    });
  });

  // Helper to compare two candidates with Pass 0 DO 005 cap, expertise, hard max-prep guard,
  // bounded same-prep clustering (never starving peers below fair share), and utilization ratio.
  const sortPass0Candidates = (candidates, subj, sec, weeklyPeriods, fairTargetPeriods = Infinity) => {
    const prepKey = getSubjectPreparationKey(subj, sec);
    return candidates.slice().sort((a, b) => {
      const aLoad = plannedTeacherLoad.get(a.id) || 0;
      const bLoad = plannedTeacherLoad.get(b.id) || 0;
      const aCap = getTeacherEffectiveCap(a);
      const bCap = getTeacherEffectiveCap(b);
      const aOver = enforceCap && aLoad + weeklyPeriods > aCap ? 1 : 0;
      const bOver = enforceCap && bLoad + weeklyPeriods > bCap ? 1 : 0;
      if (aOver !== bOver) return aOver - bOver;

      const aTier = getTeacherExpertiseTier(a, subj);
      const bTier = getTeacherExpertiseTier(b, subj);
      if (aTier !== bTier) return bTier - aTier;

      const aPreps = plannedTeacherPreps.get(a.id) || new Set();
      const bPreps = plannedTeacherPreps.get(b.id) || new Set();
      const aHas = aPreps.has(prepKey) ? 1 : 0;
      const bHas = bPreps.has(prepKey) ? 1 : 0;

      if (enforcePrepsPass0) {
        const aExceeds = !aHas && aPreps.size >= maxPrepsPass0 ? 1 : 0;
        const bExceeds = !bHas && bPreps.size >= maxPrepsPass0 ? 1 : 0;
        if (aExceeds !== bExceeds) return aExceeds - bExceeds;
      }

      // Soft same-prep clustering only when keeping the clustering candidate within fair cohort share
      const aRatio = aLoad / Math.max(1, aCap);
      const bRatio = bLoad / Math.max(1, bCap);
      const aHasBounded = aHas && aLoad + weeklyPeriods <= fairTargetPeriods ? 1 : 0;
      const bHasBounded = bHas && bLoad + weeklyPeriods <= fairTargetPeriods ? 1 : 0;
      if (aHasBounded !== bHasBounded) return bHasBounded - aHasBounded;

      if (Math.abs(aRatio - bRatio) > 0.01) return aRatio - bRatio;
      return aLoad - bLoad;
    });
  };

  const matchesSectionGradeInPass0 = (teacher, sec) =>
    !effectiveConstraints.enforceExpertiseAndGradeMatch || doesTeacherMatchGrade(teacher, sec?.grade);

  // Build universal discipline list dynamically so BOTH JHS and all SHS track/core disciplines
  // run through Ratio-Adaptive DO 005 cohort optimization.
  const uniqueDisciplines = Array.from(
    new Set(
      sectionOfferings
        .filter(
          (item) =>
            !isHomeroomOrAdvisorySubject(item.subject) &&
            !isSubjectMultiTeacher(item.subject) &&
            !item.subject.defaultTeacherId &&
            !plantillaTeacherMap.has(`${item.section.id}::${item.subject.id}`) &&
            !String(item.subject.subjectCode || item.subject.subjectName || "").toLowerCase().includes("aral")
        )
        .map((item) => getOfferingDiscipline(item.subject))
    )
  );

  // Allocate Disciplines using Ratio-Adaptive DO 005 Policy:
  // Groups offerings by compatible primary teacher cohort (respecting grade assignments when enforced),
  // executing Healthy & Surplus cohorts BEFORE Shortage cohorts so cross-discipline spillover stays bounded.
  const disciplineCohorts = [];

  uniqueDisciplines.forEach((discipline) => {
    const disciplineOfferings = sectionOfferings.filter(
      (item) =>
        getOfferingDiscipline(item.subject) === discipline &&
        !isHomeroomOrAdvisorySubject(item.subject) &&
        !isSubjectMultiTeacher(item.subject) &&
        !item.subject.defaultTeacherId &&
        !plantillaTeacherMap.has(`${item.section.id}::${item.subject.id}`) &&
        !String(item.subject.subjectCode || item.subject.subjectName || "").toLowerCase().includes("aral")
    );

    if (disciplineOfferings.length === 0) return;

    const cohortMap = new Map();
    disciplineOfferings.forEach((item) => {
      const gradeFilter = (t) => matchesSectionGradeInPass0(t, item.section);
      let matchingPrimary = prioritizedPool.filter(
        (t) => gradeFilter(t) && getTeacherExpertiseTier(t, item.subject) >= 3
      );
      if (matchingPrimary.length === 0) {
        matchingPrimary = prioritizedPool.filter(
          (t) => gradeFilter(t) && getTeacherExpertiseTier(t, item.subject) >= 2
        );
      }
      if (matchingPrimary.length === 0) {
        matchingPrimary = prioritizedPool.filter(
          (t) =>
            gradeFilter(t) &&
            (doesTeacherMatchSubject(t, item.subject) ||
              getOfferingDiscipline({ subjectName: t.major || t.department || "" }) === discipline)
        );
      }
      if (matchingPrimary.length === 0) {
        matchingPrimary = prioritizedPool.filter(
          (t) =>
            getTeacherExpertiseTier(t, item.subject) >= 2 ||
            doesTeacherMatchSubject(t, item.subject)
        );
      }
      const sig =
        matchingPrimary.map((t) => String(t.id)).sort().join("|") ||
        `discipline::${discipline}`;

      if (!cohortMap.has(sig)) {
        cohortMap.set(sig, {
          discipline,
          signature: sig,
          offerings: [],
          candidates: matchingPrimary.slice(),
        });
      }
      cohortMap.get(sig).offerings.push(item);
    });

    cohortMap.forEach((cohort) => {
      if (cohort.candidates.length === 0) return;

      cohort.candidates.sort((a, b) => {
        const aAnc = isMajorAncillaryTeacher(a) ? 1 : 0;
        const bAnc = isMajorAncillaryTeacher(b) ? 1 : 0;
        if (aAnc !== bAnc) return aAnc - bAnc;

        const aPerm = isPermanentTeacher(a) ? 1 : 0;
        const bPerm = isPermanentTeacher(b) ? 1 : 0;
        if (aPerm !== bPerm) return bPerm - aPerm;

        const aLoad = plannedTeacherLoad.get(a.id) || 0;
        const bLoad = plannedTeacherLoad.get(b.id) || 0;
        return aLoad - bLoad;
      });

      const totalPeriods = cohort.offerings.reduce(
        (sum, item) => sum + parseBoundedNumber(item.subject.classesPerWeek, 1, 12, 4),
        0
      );
      const totalHours = totalPeriods * periodHours;
      const avgHours = totalHours / Math.max(1, cohort.candidates.length);
      const totalCohortCredits = applyCredits
        ? cohort.candidates.reduce((sum, t) => {
            if (checkIsPartTimeTeacher(t)) return sum;
            return (
              sum +
              getTeacherAncillaryCreditHours(t, {
                isClassAdviser: isTeacherClassAdviser(t),
                isMajorAncillary: isMajorAncillaryTeacher(t),
                hasAnyAssignment: true,
              })
            );
          }, 0)
        : 0;
      const avgCreditedHours = (totalHours + totalCohortCredits) / Math.max(1, cohort.candidates.length);
      const avgCapHours =
        cohort.candidates.reduce((sum, t) => sum + getTeacherEffectiveCap(t) * periodHours, 0) /
        Math.max(1, cohort.candidates.length);

      let regime = "healthy";
      if (avgCreditedHours < MIN_BALANCED_HOURS) {
        regime = "surplus";
      } else if (avgHours > avgCapHours) {
        regime = "shortage";
      }

      if (!disciplineRegimeMap.has(discipline) || regime === "shortage") {
        disciplineRegimeMap.set(discipline, regime);
      }

      departmentPolicySummary.push({
        discipline,
        cohortSubjectCount: cohort.offerings.length,
        regime,
        teacherCount: cohort.candidates.length,
        demandHours: Math.round(totalHours * 10) / 10,
        avgHours: Math.round(avgHours * 10) / 10,
        avgCapHours: Math.round(avgCapHours * 10) / 10,
      });

      disciplineCohorts.push({
        ...cohort,
        totalPeriods,
        totalHours,
        avgHours,
        avgCapHours,
        regime,
      });
    });
  });

  // Allocate Healthy & Surplus cohorts first so spare capacity is known before Shortage spillover
  const regimeOrder = { healthy: 0, surplus: 1, shortage: 2 };
  disciplineCohorts.sort((a, b) => (regimeOrder[a.regime] ?? 0) - (regimeOrder[b.regime] ?? 0));
  const surplusSidelinedIds = new Set();

  disciplineCohorts.forEach((cohort) => {
    const { offerings, candidates, totalHours, avgCapHours, regime } = cohort;

    if (regime === "healthy") {
      // REGIME 1: Healthy Ratio -> Equal Fair Distribution with Bounded Prep Clustering
      const sortedOfferings = offerings
        .slice()
        .sort((a, b) =>
          getSubjectPreparationKey(a.subject, a.section).localeCompare(
            getSubjectPreparationKey(b.subject, b.section)
          )
        );
      const cohortTotalPeriods = sortedOfferings.reduce(
        (sum, item) => sum + parseBoundedNumber(item.subject.classesPerWeek, 1, 12, 4),
        0
      );
      const existingPoolLoad = candidates.reduce((sum, c) => sum + (plannedTeacherLoad.get(c.id) || 0), 0);
      const fairTargetPeriods = Math.max(
        4,
        Math.ceil((existingPoolLoad + cohortTotalPeriods) / Math.max(1, candidates.length))
      );

      sortedOfferings.forEach(({ section: sec, subject: subj }) => {
        const weeklyPeriods = parseBoundedNumber(subj.classesPerWeek, 1, 12, 4);
        const eligible = candidates.filter((c) => matchesSectionGradeInPass0(c, sec) && doesTeacherMatchSubject(c, subj));
        const fallbackElig = eligible.length > 0 ? eligible : candidates.filter((c) => doesTeacherMatchSubject(c, subj));
        const pool = fallbackElig.length > 0 ? fallbackElig : candidates;

        const sorted = sortPass0Candidates(pool, subj, sec, weeklyPeriods, fairTargetPeriods);
        const t = sorted[0];
        if (!t) return;
        plantillaTeacherMap.set(`${sec.id}::${subj.id}`, t);
        plannedTeacherLoad.set(t.id, (plannedTeacherLoad.get(t.id) || 0) + weeklyPeriods);
        recordPass0Prep(t.id, subj, sec);
      });
    } else if (regime === "surplus") {
      // REGIME 2: Teacher Surplus (< 15h avg) -> Floor-First Consolidation (~16h Balanced Floor, Permanent first)
      let neededTeachersCount = Math.min(
        candidates.length,
        Math.max(1, Math.floor(totalHours / CONSOLIDATION_FLOOR_HOURS))
      );
      while (
        neededTeachersCount < candidates.length &&
        totalHours / neededTeachersCount > avgCapHours
      ) {
        neededTeachersCount++;
      }
      const assignedPool = candidates.slice(0, neededTeachersCount);
      candidates.slice(neededTeachersCount).forEach((c) => surplusSidelinedIds.add(c.id));
      const sortedOfferings = offerings
        .slice()
        .sort((a, b) =>
          getSubjectPreparationKey(a.subject, a.section).localeCompare(
            getSubjectPreparationKey(b.subject, b.section)
          )
        );
      const cohortTotalPeriods = sortedOfferings.reduce(
        (sum, item) => sum + parseBoundedNumber(item.subject.classesPerWeek, 1, 12, 4),
        0
      );
      const existingPoolLoad = assignedPool.reduce((sum, c) => sum + (plannedTeacherLoad.get(c.id) || 0), 0);
      const fairTargetPeriods = Math.max(
        4,
        Math.ceil((existingPoolLoad + cohortTotalPeriods) / Math.max(1, assignedPool.length))
      );

      sortedOfferings.forEach(({ section: sec, subject: subj }) => {
        const weeklyPeriods = parseBoundedNumber(subj.classesPerWeek, 1, 12, 4);
        const eligiblePool = assignedPool.filter((c) => matchesSectionGradeInPass0(c, sec) && doesTeacherMatchSubject(c, subj));
        const gradeRelaxed = eligiblePool.length > 0 ? eligiblePool : assignedPool.filter((c) => doesTeacherMatchSubject(c, subj));
        const activePool = gradeRelaxed.length > 0 ? gradeRelaxed : assignedPool;

        const sorted = sortPass0Candidates(activePool, subj, sec, weeklyPeriods, fairTargetPeriods);
        const t = sorted[0];
        if (!t) return;
        plantillaTeacherMap.set(`${sec.id}::${subj.id}`, t);
        plannedTeacherLoad.set(t.id, (plannedTeacherLoad.get(t.id) || 0) + weeklyPeriods);
        recordPass0Prep(t.id, subj, sec);
      });
    } else {
      // REGIME 3: Staffing Shortage (> Cap avg) -> Cap-Protected Primary + Secondary Expertise Spillover
      offerings.forEach(({ section: sec, subject: subj }) => {
        const weeklyPeriods = parseBoundedNumber(subj.classesPerWeek, 1, 12, 4);
        const primaryUnderCap = sortPass0Candidates(
          candidates.filter(
            (c) =>
              matchesSectionGradeInPass0(c, sec) &&
              doesTeacherMatchSubject(c, subj) &&
              (plannedTeacherLoad.get(c.id) || 0) + weeklyPeriods <= getTeacherEffectiveCap(c)
          ),
          subj,
          sec,
          weeklyPeriods
        );

        let chosen = primaryUnderCap[0] || null;

        // Spillover to Secondary Expertise teachers with spare capacity
        if (!chosen) {
          const candidateIds = new Set(candidates.map((c) => c.id));
          const spilloverPool = sortPass0Candidates(
            prioritizedPool.filter(
              (c) =>
                !candidateIds.has(c.id) &&
                matchesSectionGradeInPass0(c, sec) &&
                doesTeacherMatchSubject(c, subj) &&
                getTeacherExpertiseTier(c, subj) >= 1 &&
                (plannedTeacherLoad.get(c.id) || 0) + weeklyPeriods <= getTeacherEffectiveCap(c)
            ),
            subj,
            sec,
            weeklyPeriods
          );
          chosen = spilloverPool[0] || null;
        }

        // Fallback when hard cap still leaves a genuine staffing deficit: spread across lowest-loaded primary specialists
        if (!chosen) {
          const fallbackPrimary = candidates
            .filter((c) => doesTeacherMatchSubject(c, subj))
            .sort((a, b) => (plannedTeacherLoad.get(a.id) || 0) - (plannedTeacherLoad.get(b.id) || 0));
          chosen = fallbackPrimary[0] || candidates[0] || null;
        }

        if (!chosen) return;
        plantillaTeacherMap.set(`${sec.id}::${subj.id}`, chosen);
        plannedTeacherLoad.set(chosen.id, (plannedTeacherLoad.get(chosen.id) || 0) + weeklyPeriods);
        recordPass0Prep(chosen.id, subj, sec);
      });
    }
  });

  // 3. Specialized / Program Enhancement Subjects (SP-STEM, SPA, SPJ fallback):
  // Prefer direct qualified specialist first; consolidate onto section's discipline teacher only when no specialist fits.
  sectionOfferings.forEach(({ section: sec, subject: subj }) => {
    const key = `${sec.id}::${subj.id}`;
    if (plantillaTeacherMap.has(key)) return;
    if (isSubjectMultiTeacher(subj)) return;
    if (isHomeroomOrAdvisorySubject(subj) || String(subj.subjectCode || subj.subjectName || "").toLowerCase().includes("aral")) return;

    const discipline = getOfferingDiscipline(subj);
    const regime = disciplineRegimeMap.get(discipline) || "healthy";
    let chosenTeacher = null;
    const weeklyPeriods = parseBoundedNumber(subj.classesPerWeek, 1, 12, 3);

    if (regime !== "healthy") {
      for (const [secSubjKey, t] of plantillaTeacherMap.entries()) {
        if (secSubjKey.startsWith(`${sec.id}::`)) {
          const otherSubjId = secSubjKey.split("::")[1];
          const otherSubj = subjects.find((s) => s.id === otherSubjId);
          if (
            otherSubj &&
            getOfferingDiscipline(otherSubj) === discipline &&
            matchesSectionGradeInPass0(t, sec) &&
            doesTeacherMatchSubject(t, subj)
          ) {
            const curLoad = plannedTeacherLoad.get(t.id) || 0;
            if (curLoad + weeklyPeriods <= getTeacherEffectiveCap(t)) {
              chosenTeacher = t;
              break;
            }
          }
        }
      }
    }

    if (!chosenTeacher) {
      const gradeMatched = prioritizedPool.filter(
        (t) => matchesSectionGradeInPass0(t, sec) && doesTeacherMatchSubject(t, subj)
      );
      const candidates =
        gradeMatched.length > 0
          ? gradeMatched
          : prioritizedPool.filter((t) => doesTeacherMatchSubject(t, subj));
      if (candidates.length > 0) {
        const sorted = sortPass0Candidates(candidates, subj, sec, weeklyPeriods);
        chosenTeacher = sorted[0];
      }
    }

    if (chosenTeacher) {
      plantillaTeacherMap.set(key, chosenTeacher);
      plannedTeacherLoad.set(chosenTeacher.id, (plannedTeacherLoad.get(chosenTeacher.id) || 0) + weeklyPeriods);
      recordPass0Prep(chosenTeacher.id, subj, sec);
    }
  });

  // 3b. Domain-Peer Underload Rescue:
  // Any non-sidelined active regular teacher still below 15h DO 005 credited load (e.g., SP-STEM specialists
  // whose primary tag was a 1-section elective like ELEMALG/ENVSCI/DEVREAD/ICT-STEM) receives balanced
  // domain-compatible core sections (tier >= 2) from higher-loaded peers so zero peers sit underloaded.
  const getPass0CreditedHours = (teacher, periodsOverride = null) => {
    const pCount = periodsOverride !== null ? periodsOverride : (plannedTeacherLoad.get(teacher.id) || 0);
    const credit =
      applyCredits && pCount > 0 && !checkIsPartTimeTeacher(teacher)
        ? getTeacherAncillaryCreditHours(teacher, {
            isClassAdviser: isTeacherClassAdviser(teacher),
            isMajorAncillary: isMajorAncillaryTeacher(teacher),
            hasAnyAssignment: true,
          })
        : 0;
    return pCount * periodHours + credit;
  };

  const sectionByIdPass0 = new Map(sections.map((s) => [s.id, s]));
  const subjectByIdPass0 = new Map(subjects.map((s) => [s.id, s]));

  const underloadCandidates = prioritizedPool.filter(
    (t) => !surplusSidelinedIds.has(t.id) && !checkIsPartTimeTeacher(t) && getPass0CreditedHours(t) < MIN_BALANCED_HOURS
  );

  underloadCandidates.forEach((recipient) => {
    let safety = 0;
    while (getPass0CreditedHours(recipient) < CONSOLIDATION_FLOOR_HOURS && safety < 8) {
      safety += 1;
      const recLoad = plannedTeacherLoad.get(recipient.id) || 0;
      const recCap = getTeacherEffectiveCap(recipient);
      let bestTransfer = null;
      let bestScore = -Infinity;

      for (const [secSubjKey, donor] of plantillaTeacherMap.entries()) {
        if (!donor || donor.id === recipient.id) continue;
        const [secId, subjId] = secSubjKey.split("::");
        const sec = sectionByIdPass0.get(secId);
        const subj = subjectByIdPass0.get(subjId);
        if (!sec || !subj || isHomeroomOrAdvisorySubject(subj) || isSubjectMultiTeacher(subj) || subj.defaultTeacherId) {
          continue;
        }
        const weeklyPeriods = parseBoundedNumber(subj.classesPerWeek, 1, 12, 4);
        if (recLoad + weeklyPeriods > recCap) continue;
        if (!matchesSectionGradeInPass0(recipient, sec)) continue;
        if (getTeacherExpertiseTier(recipient, subj) < 2) continue;

        const donorLoad = plannedTeacherLoad.get(donor.id) || 0;
        const donorPostHours = getPass0CreditedHours(donor, donorLoad - weeklyPeriods);
        if (donorPostHours < MIN_BALANCED_HOURS) continue;

        const donorUtil = donorLoad / Math.max(1, getTeacherEffectiveCap(donor));
        const recTier = getTeacherExpertiseTier(recipient, subj);
        const score = donorUtil + (recTier >= 3 ? 0.25 : 0);
        if (score > bestScore) {
          bestScore = score;
          bestTransfer = { secSubjKey, sec, subj, donor, weeklyPeriods };
        }
      }

      if (!bestTransfer) break;

      plantillaTeacherMap.set(bestTransfer.secSubjKey, recipient);
      plannedTeacherLoad.set(
        bestTransfer.donor.id,
        Math.max(0, (plannedTeacherLoad.get(bestTransfer.donor.id) || 0) - bestTransfer.weeklyPeriods)
      );
      plannedTeacherLoad.set(
        recipient.id,
        (plannedTeacherLoad.get(recipient.id) || 0) + bestTransfer.weeklyPeriods
      );
      recordPass0Prep(recipient.id, bestTransfer.subj, bestTransfer.sec);
    }
  });

  // 4. Allocate Section Advisers (HGP & ARAL):
  // Chosen EXCLUSIVELY from regular subject teachers ALREADY teaching that section, prioritizing
  // under-floor (< 15h classroom load) teachers first so +5h DO 005 advisory credit brings them to Balanced.
  const minFloorPeriodsForAdviser = Math.ceil(MIN_BALANCED_HOURS / Math.max(0.5, periodHours));
  sections.forEach((sec) => {
    let adviser = sectionAdviserMap.get(sec.id) || null;
    if (adviser) {
      usedAdviserIds.add(adviser.id);
      const hgpSubj = subjects.find(isHomeroomOrAdvisorySubject);
      if (hgpSubj && !plantillaTeacherMap.has(`${sec.id}::${hgpSubj.id}`)) {
        plantillaTeacherMap.set(`${sec.id}::${hgpSubj.id}`, adviser);
        plannedTeacherLoad.set(adviser.id, (plannedTeacherLoad.get(adviser.id) || 0) + 1);
      }
      const aralSubj = subjects.find((s) => {
        const code = String(s.subjectCode || "").trim().toUpperCase();
        const name = String(s.subjectName || "").trim().toLowerCase();
        return code === "ARAL" || name.includes("aral program");
      });
      if (aralSubj && !plantillaTeacherMap.has(`${sec.id}::${aralSubj.id}`)) {
        const secEligible = getSubjectsForSection(sec, subjects, scheduleType);
        const isAralEligible = secEligible.some((s) => s.id === aralSubj.id);
        if (isAralEligible && doesTeacherMatchSubject(adviser, aralSubj)) {
          plantillaTeacherMap.set(`${sec.id}::${aralSubj.id}`, adviser);
          plannedTeacherLoad.set(adviser.id, (plannedTeacherLoad.get(adviser.id) || 0) + 1);
        }
      }
      return;
    }

    if (!adviser) {
      const sectionTeachers = [];
      const seenTeacherIds = new Set();

      for (const [secSubjKey, t] of plantillaTeacherMap.entries()) {
        if (secSubjKey.startsWith(`${sec.id}::`) && t && !seenTeacherIds.has(t.id)) {
          seenTeacherIds.add(t.id);
          sectionTeachers.push(t);
        }
      }

      sectionTeachers.sort((a, b) => {
        const aUsed = usedAdviserIds.has(a.id) ? 1 : 0;
        const bUsed = usedAdviserIds.has(b.id) ? 1 : 0;
        if (aUsed !== bUsed) return aUsed - bUsed;

        const aLoad = plannedTeacherLoad.get(a.id) || 0;
        const bLoad = plannedTeacherLoad.get(b.id) || 0;
        const aNeedsBoost = aLoad < minFloorPeriodsForAdviser ? 0 : 1;
        const bNeedsBoost = bLoad < minFloorPeriodsForAdviser ? 0 : 1;
        if (aNeedsBoost !== bNeedsBoost) return aNeedsBoost - bNeedsBoost;

        const aPerm = isPermanentTeacher(a) ? 1 : 0;
        const bPerm = isPermanentTeacher(b) ? 1 : 0;
        if (aPerm !== bPerm) return bPerm - aPerm;

        return aLoad - bLoad;
      });

      adviser = sectionTeachers.length > 0 ? sectionTeachers[0] : null;
    }

    if (!adviser) {
      // Emergency fallback: pick any already-deployed teacher with load > 0 (NEVER an idle teacher with 0 load)
      const deployed = prioritizedPool.filter((t) => (plannedTeacherLoad.get(t.id) || 0) > 0);
      deployed.sort((a, b) => {
        const aUsed = usedAdviserIds.has(a.id) ? 1 : 0;
        const bUsed = usedAdviserIds.has(b.id) ? 1 : 0;
        if (aUsed !== bUsed) return aUsed - bUsed;
        return (plannedTeacherLoad.get(a.id) || 0) - (plannedTeacherLoad.get(b.id) || 0);
      });
      adviser = deployed[0];
    }

    if (!adviser) {
      adviser = prioritizedPool[0];
    }

    usedAdviserIds.add(adviser.id);
    sectionAdviserMap.set(sec.id, adviser);

    const hgpSubj = subjects.find(isHomeroomOrAdvisorySubject);
    if (hgpSubj) {
      plantillaTeacherMap.set(`${sec.id}::${hgpSubj.id}`, adviser);
      plannedTeacherLoad.set(adviser.id, (plannedTeacherLoad.get(adviser.id) || 0) + 1);
    }
    const aralSubj = subjects.find((s) => {
      const code = String(s.subjectCode || "").trim().toUpperCase();
      const name = String(s.subjectName || "").trim().toLowerCase();
      return code === "ARAL" || name.includes("aral program");
    });
    if (aralSubj) {
      const secEligible = getSubjectsForSection(sec, subjects, scheduleType);
      const isAralEligible = secEligible.some((s) => s.id === aralSubj.id);
      if (isAralEligible && doesTeacherMatchSubject(adviser, aralSubj)) {
        plantillaTeacherMap.set(`${sec.id}::${aralSubj.id}`, adviser);
        plannedTeacherLoad.set(adviser.id, (plannedTeacherLoad.get(adviser.id) || 0) + 1);
      }
    }
  });

  // 1. Prepare per-section scheduling contexts
  const sectionContexts = sections.map((section) => {
    const eligibleSubjects = shuffleArray(getSubjectsForSection(section, subjects, scheduleType).slice());
    const sectionLabel = formatConflictSectionName(section);

    if (eligibleSubjects.length === 0) {
      pushConflict(`No eligible subjects were found for ${sectionLabel}.`);
    }

    const enhancedEligibleSubjects = eligibleSubjects.map((subj) => {
      const rule = findPlacementRuleForSubject(subj, allPlacementRules);
      if (rule) {
        return {
          ...subj,
          preferredDay: rule.preferredDay || subj.preferredDay,
          preferredPeriodSlot: rule.preferredPeriodSlot || subj.preferredPeriodSlot,
          isDoublePeriod: Boolean(rule.isDoublePeriod ?? subj.isDoublePeriod),
          consecutiveType: rule.consecutiveType || subj.consecutiveType,
          specificPeriods: Array.isArray(rule.specificPeriods) && rule.specificPeriods.length > 0 ? rule.specificPeriods : subj.specificPeriods,
        };
      }
      return subj;
    });

    const remainingHours = enhancedEligibleSubjects.map((subject) => ({
      ...subject,
      required: getSubjectDailySlotRequirement(subject, scheduleType, config),
      remaining: getSubjectDailySlotRequirement(subject, scheduleType, config),
    }));

    const rawSlots = slots.filter((slot) => isSlotValidForSection(section, slot, scheduleType, config));
    const validSlots = rawSlots.slice().sort((left, right) => {
      const pLeft = Number(left.period || 0);
      const pRight = Number(right.period || 0);
      if (pLeft !== pRight) return pLeft - pRight;

      const dLeft = DAYS.indexOf(left.day);
      const dRight = DAYS.indexOf(right.day);
      return (dLeft !== -1 ? dLeft : 99) - (dRight !== -1 ? dRight : 99);
    });

    remainingHours.forEach((subject) => {
      if (subject.required > validSlots.length) {
        pushConflict(
          `${sectionLabel}: ${subject.subjectName} requires ${subject.required} recurring daily period(s), but only ${validSlots.length} period(s) are available in this section template.`
        );
      }
    });

    // Dedicated teacher map per subject for this section (pre-populated with balanced plantilla assignments)
    const sectionTeacherMap = new Map();
    const sectionBreakoutMap = new Map();
    subjects.forEach((subj) => {
      const preassigned = plantillaTeacherMap.get(`${section.id}::${subj.id}`);
      if (preassigned && !isSubjectMultiTeacher(subj)) {
        sectionTeacherMap.set(subj.id, preassigned);
      }
    });

    const subjectDayUsage = new Map();
    const sectionDailyCoreCounts = new Map();
    const dailyPeriodSubjectMap = new Map();
    const assignedSlotIds = new Set();
    const periodAnchorSubjectMap = new Map(); // periodNumber -> subjectId (horizontal row anchor)
    const subjectAnchoredPeriodMap = new Map(); // subjectId -> periodNumber

    const secLockedEntries = lockedEntriesBySection.get(section.id) || [];
    secLockedEntries.forEach((entry) => {
      assignedSlotIds.add(entry.slotId);
      const targetSubjId = entry.subjObj?.id || entry.asgn?.subjectId;
      const remSubj = remainingHours.find(
        (s) =>
          s.id === targetSubjId ||
          (entry.subjObj && isHomeroomOrAdvisorySubject(entry.subjObj) && isHomeroomOrAdvisorySubject(s))
      );
      if (!remSubj) return;

      remSubj.remaining = Math.max(0, remSubj.remaining - 1);
      const day = entry.slotObj?.day || "Monday";
      const dayKey = `${day}::${remSubj.id}`;
      subjectDayUsage.set(dayKey, (subjectDayUsage.get(dayKey) || 0) + 1);

      const slotPeriodNum = Number(entry.slotObj?.period || 0);
      if (slotPeriodNum > 0) {
        dailyPeriodSubjectMap.set(`${day}::${slotPeriodNum}`, remSubj.id);
        const totalReq = Number(remSubj.required || remSubj.classesPerWeek || 1);
        if (totalReq >= 2) {
          if (!periodAnchorSubjectMap.has(slotPeriodNum)) {
            periodAnchorSubjectMap.set(slotPeriodNum, remSubj.id);
          }
          if (!subjectAnchoredPeriodMap.has(remSubj.id)) {
            subjectAnchoredPeriodMap.set(remSubj.id, slotPeriodNum);
          }
        }
      }

      if (isCore(remSubj)) {
        sectionDailyCoreCounts.set(day, (sectionDailyCoreCounts.get(day) || 0) + 1);
      }

      if (!isSubjectMultiTeacher(remSubj) && entry.asgn?.teacherId && !sectionTeacherMap.has(remSubj.id)) {
        const lockedT = facultyByIdForSolver.get(entry.asgn.teacherId);
        if (lockedT) {
          sectionTeacherMap.set(remSubj.id, lockedT);
        }
      }

      if (
        isSubjectMultiTeacher(remSubj) &&
        Array.isArray(entry.asgn?.breakoutAssignments) &&
        entry.asgn.breakoutAssignments.length > 0 &&
        !sectionBreakoutMap.has(remSubj.id)
      ) {
        sectionBreakoutMap.set(remSubj.id, entry.asgn.breakoutAssignments);
      }
    });

    const reservedLastSlotsByDay = new Map();
    remainingHours
      .filter((s) => isDynamicLastPeriodSubject(s, allPlacementRules))
      .forEach((s) => {
        const reserveCount =
          lockedCellKeys.size > 0
            ? Math.max(0, Number(s.remaining || 0))
            : Math.max(1, Number(s.required || 1));
        if (s.preferredDay && s.preferredDay !== "any" && reserveCount > 0) {
          reservedLastSlotsByDay.set(
            s.preferredDay,
            (reservedLastSlotsByDay.get(s.preferredDay) || 0) + reserveCount
          );
        }
      });

    function canPlaceNonLastOnDay(day, { checkWeeklyReserve = true } = {}) {
      const daySlots = validSlots.filter((s) => s.day === day);
      const currentDayAssigned = daySlots.filter((s) => Boolean(assignments[createCellKey(section.id, s.id)])).length;
      const dayMax = getSectionDayMaxPeriod(section, day, scheduleType, config);
      const reservedForDay = reservedLastSlotsByDay.get(day) || 0;
      if (currentDayAssigned + 1 > Math.max(0, dayMax - reservedForDay)) {
        return false;
      }

      if (checkWeeklyReserve) {
        const remainingLastTotal = remainingHours
          .filter((s) => isDynamicLastPeriodSubject(s, allPlacementRules))
          .reduce((sum, s) => sum + Math.max(0, Number(s.remaining || 0)), 0);
        if (remainingLastTotal > 0) {
          const openValidSlots = validSlots.filter((s) => !assignments[createCellKey(section.id, s.id)]).length;
          if (openValidSlots - 1 < remainingLastTotal) {
            return false;
          }
        }
      }

      return true;
    }

    function findBestTeacherForSlot(subj, targetSlot, allowFallback = false, relaxBreakGuard = false) {
      if (isSubjectMultiTeacher(subj)) {
        const breakoutResult = selectBreakoutTeachersForSlot({
          subject: subj,
          section,
          slot: targetSlot,
          activeTeachers,
          teacherBusyBySlot,
          teacherLoad,
          config,
          preferredBreakouts: sectionBreakoutMap.get(subj.id) || null,
          allowLoadCapOverflow: allowFallback,
        });
        if (!breakoutResult.isComplete || breakoutResult.chosenStreams.length === 0) {
          return null;
        }
        return breakoutResult.chosenStreams[0].teacherObj || null;
      }

      const isAdviserSlot = isHomeroomOrAdvisorySubject(subj);

      const enforceCap = config?.constraints?.enforceMaxLoadCap !== false;
      const getTeacherLoadCap = (t) => getTeacherEffectiveCap(t);

      // Check if this section already has an assigned teacher for this subject (for section continuity)
      // Note: The section's Class Adviser is bound strictly to HGP / Homeroom subjects (wherever HGP is plotted in the week),
      // so regular academic subjects placed on Monday 1st Period use their own subject specialist!
      let boundTeacher = isHomeroomOrAdvisorySubject(subj)
        ? (sectionAdviserMap.get(section.id) || sectionTeacherMap.get(subj.id) || null)
        : (sectionTeacherMap.get(subj.id) || (subj.defaultTeacherId ? activeTeachers.find((t) => t.id === subj.defaultTeacherId) : null));

      // Only release boundTeacher BEFORE placing day 1 if they lack cap AND a full-bundle peer exists;
      // NEVER drop a bound teacher mid-week once they already teach part of this section-subject bundle.
      if (boundTeacher && enforceCap) {
        const prefix = `${section.id}|`;
        const alreadyTeachingBundle = Object.entries(assignments).some(
          ([ck, a]) => ck.startsWith(prefix) && a?.subjectId === subj.id && a?.teacherId === boundTeacher.id
        );
        if (!alreadyTeachingBundle) {
          const currentLoad = teacherLoad.get(boundTeacher.id) || 0;
          const cap = getTeacherLoadCap(boundTeacher);
          const remNeeded = Math.max(1, Number(subj.remaining || subj.classesPerWeek || 1));
          if (currentLoad >= cap) {
            boundTeacher = null;
          } else if (currentLoad + remNeeded > cap) {
            const hasFullPeer = activeTeachers.some(
              (cand) =>
                cand.id !== boundTeacher.id &&
                isTeacherEligible({
                  teacher: cand,
                  subject: subj,
                  section,
                  slot: targetSlot,
                  constraints: config.constraints,
                  teacherBusyBySlot,
                  excludedSectionId: section.id,
                }) &&
                (teacherLoad.get(cand.id) || 0) + remNeeded <= getTeacherLoadCap(cand)
            );
            if (hasFullPeer) boundTeacher = null;
          }
        }
      }

      let teacherCandidates = [];

      if (
        boundTeacher &&
        isTeacherEligible({
          teacher: boundTeacher,
          subject: subj,
          section,
          slot: targetSlot,
          constraints: config.constraints,
          teacherBusyBySlot,
          excludedSectionId: section.id,
        })
      ) {
        // Teacher Non-Continuous Break Guard:
        // During normal slot allocation (!allowFallback && !relaxBreakGuard), if assigning boundTeacher
        // to targetSlot would force > 3 consecutive periods without a vacant break period (or > 5 periods on this day),
        // return null so another subject whose teacher is rested can take this slot!
        if (!allowFallback && !relaxBreakGuard && !subj.isDoublePeriod && wouldExceedContinuousTeachingLimit(boundTeacher.id, targetSlot, 3)) {
          return null;
        }
        teacherCandidates = [boundTeacher];
      } else if (boundTeacher && !allowFallback) {
        // Bound teacher is assigned to this course, but is currently busy or restricted at targetSlot.
        // During general allocation, DO NOT replace boundTeacher with another teacher!
        // Return null so another subject whose teacher IS free can take this slot,
        // preserving section-teacher continuity and achieving balanced loads across sections!
        return null;
      } else {
        // Find all eligible teachers who are free at this slot AND within their authorized teaching load cap
        let rawEligible = activeTeachers.filter((teacher) => {
          if (!isTeacherEligible({
            teacher,
            subject: subj,
            section,
            slot: targetSlot,
            constraints: config.constraints,
            teacherBusyBySlot,
            excludedSectionId: section.id,
          })) {
            return false;
          }
          if (enforceCap) {
            const curLoad = teacherLoad.get(teacher.id) || 0;
            if (curLoad >= getTeacherLoadCap(teacher)) {
              return false; // Prevent exceeding max teaching load cap
            }
          }
          if (!allowFallback && !relaxBreakGuard && !subj.isDoublePeriod && wouldExceedContinuousTeachingLimit(teacher.id, targetSlot, 3)) {
            return false;
          }
          return true;
        });

        // Emergency fallback: if strict cap filtering eliminated all candidates, allow available teachers
        // to prevent dropping curriculum classes or creating unmet subject quota conflicts
        if (rawEligible.length === 0) {
          rawEligible = activeTeachers.filter((teacher) =>
            isTeacherEligible({
              teacher,
              subject: subj,
              section,
              slot: targetSlot,
              constraints: config.constraints,
              teacherBusyBySlot,
              excludedSectionId: section.id,
            })
          );
        }

        // STRICT CONSOLIDATION POLICY (Zero Underload Guarantee):
        // Prioritize candidates who already have assigned teaching loads (> 0) to consolidate towards full balanced load.
        // Never assign single periods to idle teachers (load === 0) unless strictly necessary.
        const deployedCandidates = rawEligible.filter((t) => {
          const l = teacherLoad.get(t.id) || 0;
          return l > 0 && l < getTeacherLoadCap(t);
        });

        // Strictly prioritize deployed teachers, and never deploy idle ancillary staff for single periods
        const nonAncillaryRaw = rawEligible.filter((t) => !isMajorAncillaryTeacher(t));
        const poolToUse = deployedCandidates.length > 0
          ? deployedCandidates
          : (nonAncillaryRaw.length > 0 ? nonAncillaryRaw : rawEligible);
        teacherCandidates = sortTeacherCandidates(poolToUse, subj);

        // Bind the selected teacher for this subject in this section for remaining periods of the week
        if (teacherCandidates.length > 0 && !sectionTeacherMap.has(subj.id)) {
          sectionTeacherMap.set(subj.id, teacherCandidates[0]);
        }
      }

      return teacherCandidates.length > 0 ? teacherCandidates[0] : null;
    }

    function commitSlotAssignment(subj, teacher, targetSlot) {
      const cellKey = createCellKey(section.id, targetSlot.id);
      const tier = getTeacherExpertiseTier(teacher, subj);
      const isMondayP1 = targetSlot.day === "Monday" && Number(targetSlot.period || 0) === 1;
      const isAdviserRole = isHomeroomOrAdvisorySubject(subj) || isMondayP1;
      const tierLabel = isAdviserRole
        ? "Class Adviser"
        : tier === 2
        ? "Primary Expertise"
        : tier === 1
        ? "Secondary Expertise"
        : "General Match";
      const permLabel = isPermanentTeacher(teacher) ? "Permanent / Regular" : "Non-Permanent";

      // Check if this subject requires multi-teacher breakout (e.g. SPA, SPS, TVL workshop, or custom multi-teacher)
      const isMultiTeacher = isSubjectMultiTeacher(subj);

      let coTeacherIds = [];
      let breakoutNote = "";
      let breakoutAssignments = [];

      if (isMultiTeacher) {
        let breakoutResult = selectBreakoutTeachersForSlot({
          subject: subj,
          section,
          slot: targetSlot,
          activeTeachers,
          teacherBusyBySlot,
          teacherLoad,
          config,
          preferredBreakouts: sectionBreakoutMap.get(subj.id) || null,
          allowLoadCapOverflow: false,
        });

        if (!breakoutResult.isComplete) {
          breakoutResult = selectBreakoutTeachersForSlot({
            subject: subj,
            section,
            slot: targetSlot,
            activeTeachers,
            teacherBusyBySlot,
            teacherLoad,
            config,
            preferredBreakouts: sectionBreakoutMap.get(subj.id) || null,
            allowLoadCapOverflow: true,
          });
        }

        const chosenStreams = breakoutResult.chosenStreams;
        const validChosen = chosenStreams.filter((cs) => Boolean(cs.teacherObj));

        if (validChosen.length > 0) {
          teacher = validChosen[0].teacherObj;
        }

        breakoutAssignments = chosenStreams.map((cs) => ({
          stream: cs.stream,
          teacherId: cs.teacherId || "",
          teacherName: cs.teacherName || "",
        }));

        if (breakoutResult.isComplete && !sectionBreakoutMap.has(subj.id)) {
          sectionBreakoutMap.set(subj.id, breakoutAssignments);
        }

        coTeacherIds = validChosen
          .map((cs) => cs.teacherId)
          .filter((tId) => tId && tId !== teacher?.id);

        breakoutNote = breakoutAssignments
          .map((b) => `${b.stream.toUpperCase()} – ${b.teacherName || "Unassigned"}`)
          .join("; ");

        // Mark all co-teachers busy and credit their teaching loads
        validChosen.forEach((cs) => {
          const coT = cs.teacherObj;
          if (!coT || coT.id === teacher?.id) return;
          const coBusy = teacherBusyBySlot.get(coT.id) || new Map();
          coBusy.set(targetSlot.id, section.id);
          teacherBusyBySlot.set(coT.id, coBusy);

          const coLoad = (teacherLoad.get(coT.id) || 0) + 1;
          teacherLoad.set(coT.id, coLoad);

          const prepKey = getSubjectPreparationKey(subj, section);
          const prepsSet = teacherAssignedPreps.get(coT.id) || new Set();
          prepsSet.add(prepKey);
          teacherAssignedPreps.set(coT.id, prepsSet);
        });
      }

      const loadVal = (teacherLoad.get(teacher.id) || 0) + 1;

      assignments[cellKey] = {
        subjectId: subj.id,
        teacherId: teacher.id,
        coTeacherIds: coTeacherIds.length ? coTeacherIds : undefined,
        breakoutAssignments: breakoutAssignments.length ? breakoutAssignments : undefined,
        breakoutNote: breakoutNote || undefined,
        source: "auto",
        auditInfo: `${tierLabel} • ${permLabel} • ${loadVal} periods load`,
        updatedAt: new Date().toISOString(),
      };

      subj.remaining -= 1;
      const dayKey = `${targetSlot.day}::${subj.id}`;
      subjectDayUsage.set(dayKey, (subjectDayUsage.get(dayKey) || 0) + 1);
      const slotPeriodNum = Number(targetSlot.period || 0);
      dailyPeriodSubjectMap.set(`${targetSlot.day}::${slotPeriodNum}`, subj.id);

      // Anchor multi-day subjects to their horizontal period row across the week
      const totalReq = Number(subj.required || subj.classesPerWeek || 1);
      if (slotPeriodNum > 0 && totalReq >= 2) {
        if (!periodAnchorSubjectMap.has(slotPeriodNum)) {
          periodAnchorSubjectMap.set(slotPeriodNum, subj.id);
        }
        if (!subjectAnchoredPeriodMap.has(subj.id)) {
          subjectAnchoredPeriodMap.set(subj.id, slotPeriodNum);
        }
      }

      const busyForTeacher = teacherBusyBySlot.get(teacher.id) || new Map();
      busyForTeacher.set(targetSlot.id, section.id);
      teacherBusyBySlot.set(teacher.id, busyForTeacher);

      teacherLoad.set(teacher.id, loadVal);
      if (!isHomeroomOrAdvisorySubject(subj)) {
        const prepKey = getSubjectPreparationKey(subj, section);
        const prepsSet = teacherAssignedPreps.get(teacher.id) || new Set();
        prepsSet.add(prepKey);
        teacherAssignedPreps.set(teacher.id, prepsSet);
      }
      assignedSlotIds.add(targetSlot.id);
    }

    return {
      section,
      sectionLabel,
      enhancedEligibleSubjects,
      remainingHours,
      validSlots,
      sectionTeacherMap,
      subjectDayUsage,
      sectionDailyCoreCounts,
      dailyPeriodSubjectMap,
      periodAnchorSubjectMap,
      subjectAnchoredPeriodMap,
      assignedSlotIds,
      reservedLastSlotsByDay,
      canPlaceNonLastOnDay,
      findBestTeacherForSlot,
      commitSlotAssignment,
    };
  });

  const sectionContextById = new Map(sectionContexts.map((c) => [c.section.id, c]));

  // Shared helper: move an assignment from fromSlot to empty toSlot across any section, keeping state maps synced
  const moveSectionCell = (secObj, fromSlot, toSlot, extraSubject = null) => {
    const fromKey = createCellKey(secObj.id, fromSlot.id);
    const toKey = createCellKey(secObj.id, toSlot.id);
    const asgn = assignments[fromKey];
    if (!asgn || assignments[toKey] || lockedCellKeys.has(fromKey)) return false;

    const movingIds = collectAssignmentTeacherIds(asgn);
    movingIds.forEach((tId) => {
      const bm = teacherBusyBySlot.get(tId) || new Map();
      bm.delete(fromSlot.id);
      bm.set(toSlot.id, secObj.id);
      teacherBusyBySlot.set(tId, bm);
    });

    assignments[toKey] = { ...asgn, updatedAt: new Date().toISOString() };
    delete assignments[fromKey];

    const secCtx = sectionContextById.get(secObj.id);
    if (secCtx) {
      secCtx.assignedSlotIds.delete(fromSlot.id);
      secCtx.assignedSlotIds.add(toSlot.id);
      const subjId = extraSubject?.id || asgn.subjectId;
      if (fromSlot.day !== toSlot.day && subjId) {
        const oldK = `${fromSlot.day}::${subjId}`;
        const newK = `${toSlot.day}::${subjId}`;
        secCtx.subjectDayUsage.set(oldK, Math.max(0, (secCtx.subjectDayUsage.get(oldK) || 1) - 1));
        secCtx.subjectDayUsage.set(newK, (secCtx.subjectDayUsage.get(newK) || 0) + 1);
      }
    }
    return true;
  };

  // Shared helper: swap two occupied cells within the same section, keeping busy maps synced
  const swapSectionCells = (secObj, slotA, slotB) => {
    const keyA = createCellKey(secObj.id, slotA.id);
    const keyB = createCellKey(secObj.id, slotB.id);
    const asgnA = assignments[keyA];
    const asgnB = assignments[keyB];
    if (!asgnA || !asgnB || lockedCellKeys.has(keyA) || lockedCellKeys.has(keyB)) return false;

    const idsA = collectAssignmentTeacherIds(asgnA);
    const idsB = collectAssignmentTeacherIds(asgnB);
    idsA.forEach((tId) => teacherBusyBySlot.get(tId)?.delete(slotA.id));
    idsB.forEach((tId) => teacherBusyBySlot.get(tId)?.delete(slotB.id));

    idsA.forEach((tId) => {
      const bm = teacherBusyBySlot.get(tId) || new Map();
      bm.set(slotB.id, secObj.id);
      teacherBusyBySlot.set(tId, bm);
    });
    idsB.forEach((tId) => {
      const bm = teacherBusyBySlot.get(tId) || new Map();
      bm.set(slotA.id, secObj.id);
      teacherBusyBySlot.set(tId, bm);
    });

    assignments[keyA] = { ...asgnB, updatedAt: new Date().toISOString() };
    assignments[keyB] = { ...asgnA, updatedAt: new Date().toISOString() };
    return true;
  };

  // Shared helper: free blockingTeacherId at targetSlot by swapping/moving their cell inside the other section
  // without creating a middle-day gap or breaking placement locks in that other section.
  const tryFreeTeacherAtSlot = (blockingTeacherId, targetSlot, excludeSectionId) => {
    const busyMap = teacherBusyBySlot.get(blockingTeacherId);
    const otherSecId = busyMap ? busyMap.get(targetSlot.id) : null;
    if (!otherSecId || otherSecId === excludeSectionId || otherSecId === "sibling") return false;

    const otherSec = sectionsByIdForSolver.get(otherSecId);
    const otherKey = createCellKey(otherSecId, targetSlot.id);
    const otherAsgn = assignments[otherKey];
    if (!otherSec || !otherAsgn || lockedCellKeys.has(otherKey)) return false;

    const otherSubj = subjectsByIdForSolver.get(otherAsgn.subjectId);
    if (!otherSubj || otherSubj.isDoublePeriod || isPlacementLockedSubject(otherSubj, allPlacementRules)) return false;

    const otherValidSlots = (sectionContextById.get(otherSecId)?.validSlots || [])
      .filter((s) => s.day === targetSlot.day && s.id !== targetSlot.id);

    const otherTeachers = collectAssignmentTeacherIds(otherAsgn)
      .map((id) => facultyByIdForSolver.get(id))
      .filter(Boolean);
    if (otherTeachers.length === 0) return false;

    // 1. Try swapping otherSec's targetSlot with another occupied same-day cell in otherSec
    for (const altSlot of otherValidSlots) {
      const altKey = createCellKey(otherSecId, altSlot.id);
      const altAsgn = assignments[altKey];
      if (!altAsgn || lockedCellKeys.has(altKey)) continue;
      if (altAsgn.subjectId === otherAsgn.subjectId) continue;
      const altSubj = subjectsByIdForSolver.get(altAsgn.subjectId);
      if (!altSubj || altSubj.isDoublePeriod || isPlacementLockedSubject(altSubj, allPlacementRules)) continue;

      if (
        isSubjectRestrictedForSlot(otherSubj, altSlot, config.constraints, config, scheduleType, {
          section: otherSec,
          assignments,
          slotsById: slotsByIdForSolver,
          subjectsById: subjectsByIdForSolver,
          excludeCellKey: otherKey,
        }) ||
        isSubjectRestrictedForSlot(altSubj, targetSlot, config.constraints, config, scheduleType, {
          section: otherSec,
          assignments,
          slotsById: slotsByIdForSolver,
          subjectsById: subjectsByIdForSolver,
          excludeCellKey: altKey,
        })
      ) {
        continue;
      }

      const altTeachers = collectAssignmentTeacherIds(altAsgn)
        .map((id) => facultyByIdForSolver.get(id))
        .filter(Boolean);
      if (altTeachers.length === 0) continue;

      // Temporarily free both slots to validate cross-assignment teacher eligibility
      otherTeachers.forEach((t) => teacherBusyBySlot.get(t.id)?.delete(targetSlot.id));
      altTeachers.forEach((t) => teacherBusyBySlot.get(t.id)?.delete(altSlot.id));

      const otherOkAtAlt = otherTeachers.every((t) =>
        isTeacherEligible({
          teacher: t,
          subject: otherSubj,
          section: otherSec,
          slot: altSlot,
          constraints: config.constraints,
          teacherBusyBySlot,
          excludedSectionId: otherSecId,
        })
      );
      const altOkAtTarget = altTeachers.every((t) =>
        isTeacherEligible({
          teacher: t,
          subject: altSubj,
          section: otherSec,
          slot: targetSlot,
          constraints: config.constraints,
          teacherBusyBySlot,
          excludedSectionId: otherSecId,
        })
      );

      // Restore before committing via swapSectionCells (or revert on failure)
      otherTeachers.forEach((t) => {
        const bm = teacherBusyBySlot.get(t.id) || new Map();
        bm.set(targetSlot.id, otherSecId);
        teacherBusyBySlot.set(t.id, bm);
      });
      altTeachers.forEach((t) => {
        const bm = teacherBusyBySlot.get(t.id) || new Map();
        bm.set(altSlot.id, otherSecId);
        teacherBusyBySlot.set(t.id, bm);
      });

      if (otherOkAtAlt && altOkAtTarget) {
        return swapSectionCells(otherSec, targetSlot, altSlot);
      }
    }

    // 2. Try moving otherAsgn to the earliest contiguous empty same-day slot if targetSlot was its day's tail (zero new hole)
    const daySlots = (sectionContextById.get(otherSecId)?.validSlots || [])
      .filter((s) => s.day === targetSlot.day)
      .sort((a, b) => Number(a.period || 0) - Number(b.period || 0));
    const maxOccPeriodOnDay = daySlots.reduce((mx, s) => {
      if (s.id !== targetSlot.id && assignments[createCellKey(otherSecId, s.id)]) {
        return Math.max(mx, Number(s.period || 0));
      }
      return mx;
    }, 0);
    if (Number(targetSlot.period || 0) > maxOccPeriodOnDay) {
      const earlierOpen = daySlots.find(
        (s) => !assignments[createCellKey(otherSecId, s.id)] && Number(s.period || 0) < Number(targetSlot.period || 0)
      );
      if (
        earlierOpen &&
        !isSubjectRestrictedForSlot(otherSubj, earlierOpen, config.constraints, config, scheduleType, {
          section: otherSec,
          assignments,
          slotsById: slotsByIdForSolver,
          subjectsById: subjectsByIdForSolver,
          excludeCellKey: otherKey,
        }) &&
        otherTeachers.every((t) =>
          isTeacherEligible({
            teacher: t,
            subject: otherSubj,
            section: otherSec,
            slot: earlierOpen,
            constraints: config.constraints,
            teacherBusyBySlot,
            excludedSectionId: otherSecId,
          })
        )
      ) {
        return moveSectionCell(otherSec, targetSlot, earlierOpen, otherSubj);
      }
    }

    return false;
  };

  // MRV (Minimum Remaining Values) Section Scheduling Ordering:
  // Prioritize special program curriculum sections (SP-STEM, SPA, SPJ) that require specialized faculty
  // and multiple specialized subjects before standard regular sections take flexible slot assignments.
  const getSectionMRVRank = (sec) => {
    const c = String(sec.classification || "").toLowerCase();
    if (c.includes("stem") || c.includes("ste")) return 1; // Highest constraint: 45 periods, scarce STEM enhancement faculty
    if (c.includes("spa")) return 2; // High constraint: scarce arts specialization faculty
    if (c.includes("spj")) return 3; // High constraint: scarce journalism faculty
    return 4; // Regular sections: broad pool of general core/applied faculty
  };

  sectionContexts.sort((a, b) => getSectionMRVRank(a.section) - getSectionMRVRank(b.section));

  // ==========================================
  // PASS 1: GLOBAL PRIORITY SLOT ALLOCATION (FIXED-PERIOD LOCKED SUBJECTS ACROSS ALL SECTIONS)
  // ==========================================
  // Fixed placement rules (e.g. HGP on Monday Period 1) are allocated FIRST across all sections
  // before flexible slots. Subjects locked dynamically to Last Available Period are deferred to Pass 5
  // after compaction so they always sit cleanly after the section's final non-last class of that day.
  sectionContexts.forEach((ctx) => {
    const placementLockedSubjects = ctx.remainingHours.filter((s) => {
      if (isDynamicLastPeriodSubject(s, allPlacementRules)) return false;
      const hasDay = s.preferredDay && s.preferredDay !== "any";
      const hasSlot = s.preferredPeriodSlot && s.preferredPeriodSlot !== "any";
      const hasSpecific = Array.isArray(s.specificPeriods) && s.specificPeriods.length > 0;
      return hasDay || hasSlot || hasSpecific;
    }).sort((left, right) => {
      const leftStrict = (left.preferredDay && left.preferredDay !== "any") && (left.preferredPeriodSlot && left.preferredPeriodSlot !== "any");
      const rightStrict = (right.preferredDay && right.preferredDay !== "any") && (right.preferredPeriodSlot && right.preferredPeriodSlot !== "any");
      if (leftStrict && !rightStrict) return -1;
      if (!leftStrict && rightStrict) return 1;
      return right.required - left.required;
    });

    placementLockedSubjects.forEach((lockedSubj) => {
      while (lockedSubj.remaining > 0) {
        const candidateSlots = ctx.validSlots.filter((slot) => {
          if (assignments[createCellKey(ctx.section.id, slot.id)] || ctx.assignedSlotIds.has(slot.id)) return false;
          return !isSubjectRestrictedForSlot(lockedSubj, slot, config.constraints, config, scheduleType, {
            section: ctx.section,
            assignments,
            slotsById: slotsByIdForSolver,
            subjectsById: subjectsByIdForSolver,
          });
        });

        if (candidateSlots.length === 0) {
          break;
        }

        let placed = false;
        for (const slot of candidateSlots) {
          const teacher =
            ctx.findBestTeacherForSlot(lockedSubj, slot, false, false) ||
            ctx.findBestTeacherForSlot(lockedSubj, slot, false, true) ||
            ctx.findBestTeacherForSlot(lockedSubj, slot, true, true);
          if (teacher) {
            ctx.commitSlotAssignment(lockedSubj, teacher, slot);
            placed = true;
            break;
          }
        }

        if (!placed) {
          break;
        }
      }
    });
  });

  // ==========================================
  // PASS 2: GENERAL SLOT ALLOCATION (FLEXIBLE SUBJECTS WITH HORIZONTAL CONTINUITY PRIORITY)
  // ==========================================
  sectionContexts.forEach((ctx) => {
    const {
      section,
      sectionLabel,
      enhancedEligibleSubjects,
      remainingHours,
      validSlots,
      assignedSlotIds,
      subjectDayUsage,
      sectionDailyCoreCounts,
      dailyPeriodSubjectMap,
      periodAnchorSubjectMap,
      subjectAnchoredPeriodMap,
      canPlaceNonLastOnDay,
      findBestTeacherForSlot,
      commitSlotAssignment,
    } = ctx;

    validSlots.forEach((slot) => {
      if (assignments[createCellKey(section.id, slot.id)] || assignedSlotIds.has(slot.id)) {
        return;
      }

      const day = slot.day || "Monday";
      if (!canPlaceNonLastOnDay(day)) {
        return;
      }
      const levelConfig = scheduleType === "jhs" ? config?.jhs : config?.shs;
      const activeDaysList = extractDaysFromLevelConfig(levelConfig)?.daySequence || [];
      const totalDaysCount = activeDaysList.length ? activeDaysList.length : 5;
      const currentPeriodNum = Number(slot.period || 0);
      const prevPeriodSubjectId = dailyPeriodSubjectMap.get(`${day}::${currentPeriodNum - 1}`);
      const rowAnchorSubjId = periodAnchorSubjectMap.get(currentPeriodNum);

      // Filter candidates that have remaining > 0 AND haven't exceeded daily limit for this day AND not restricted for slot
      let subjectCandidates = shuffleArray(
        remainingHours.filter((subject) => {
          if (subject.remaining <= 0) return false;
          if (isDynamicLastPeriodSubject(subject, allPlacementRules)) return false;
          if (
            isSubjectRestrictedForSlot(subject, slot, config.constraints, config, scheduleType, {
              section,
              assignments,
              slotsById: slotsByIdForSolver,
              subjectsById: subjectsByIdForSolver,
            })
          ) {
            return false;
          }

          const classesPerWeek = parseBoundedNumber(subject?.classesPerWeek, 1, 12, 0);
          const maxPerDay = subject.isDoublePeriod
            ? Math.max(2, classesPerWeek > totalDaysCount ? Math.ceil(classesPerWeek / totalDaysCount) : 1)
            : (classesPerWeek > totalDaysCount ? Math.ceil(classesPerWeek / totalDaysCount) : 1);
          const currentDayCount = subjectDayUsage.get(`${day}::${subject.id}`) || 0;

          return currentDayCount < maxPerDay;
        })
      ).sort((left, right) => {
        // Priority 1: Double Period Continuation - if previous period was this subject and it requires double period, place it immediately
        const leftIsPrev = left.id === prevPeriodSubjectId && left.isDoublePeriod;
        const rightIsPrev = right.id === prevPeriodSubjectId && right.isDoublePeriod;
        if (leftIsPrev && !rightIsPrev) return -1;
        if (!leftIsPrev && rightIsPrev) return 1;

        // Priority 2: Placement Lock Priority - Subjects locked to specific day or period should be placed before generic flexible subjects
        const leftLocked = (left.preferredDay && left.preferredDay !== "any") || (left.preferredPeriodSlot && left.preferredPeriodSlot !== "any");
        const rightLocked = (right.preferredDay && right.preferredDay !== "any") || (right.preferredPeriodSlot && right.preferredPeriodSlot !== "any");
        if (leftLocked && !rightLocked) return -1;
        if (!leftLocked && rightLocked) return 1;

        // Priority 3A: Same-Period Horizontal Continuity Anchor
        // If a subject was already placed in this exact period row (currentPeriodNum) on an earlier day of the week,
        // keep it in this period row across the week!
        const leftIsRowAnchor = left.id === rowAnchorSubjId || subjectAnchoredPeriodMap.get(left.id) === currentPeriodNum;
        const rightIsRowAnchor = right.id === rowAnchorSubjId || subjectAnchoredPeriodMap.get(right.id) === currentPeriodNum;
        if (leftIsRowAnchor && !rightIsRowAnchor) return -1;
        if (!leftIsRowAnchor && rightIsRowAnchor) return 1;

        // Priority 3B: Protect Other Period Rows' Anchors (Avoid Broken Schedules Unless Necessary)
        // If this period row has no active anchor yet, prefer an unanchored subject over a subject that is already
        // anchored to a DIFFERENT period row so each subject claims its own dedicated horizontal row first!
        const leftAnchoredElsewhere = subjectAnchoredPeriodMap.has(left.id) && subjectAnchoredPeriodMap.get(left.id) !== currentPeriodNum;
        const rightAnchoredElsewhere = subjectAnchoredPeriodMap.has(right.id) && subjectAnchoredPeriodMap.get(right.id) !== currentPeriodNum;
        if (!leftAnchoredElsewhere && rightAnchoredElsewhere) return -1;
        if (leftAnchoredElsewhere && !rightAnchoredElsewhere) return 1;

        // Priority 4: MRV Scarce Program / Specialization Priority (SPA, SPJ, SP-STEM enhancements)
        const leftIsSpecialized = String(left.subjectType || "").toLowerCase() === "specialized";
        const rightIsSpecialized = String(right.subjectType || "").toLowerCase() === "specialized";
        if (leftIsSpecialized && !rightIsSpecialized) return -1;
        if (!leftIsSpecialized && rightIsSpecialized) return 1;

        // Feature 5: Student Core Subject Balancing across the day
        if (config?.constraints?.enforceStudentCoreBalance !== false) {
          const currentDayCore = sectionDailyCoreCounts.get(day) || 0;
          if (currentDayCore >= 2) {
            const leftIsCore = isCore(left);
            const rightIsCore = isCore(right);
            if (!leftIsCore && rightIsCore) return -1;
            if (leftIsCore && !rightIsCore) return 1;
          }
        }
        return right.remaining - left.remaining;
      });

      // Fallback: If strict daily limit filtering leaves 0 candidates, do NOT assign a second period on the same day
      // unless the subject is explicitly configured as a double period. This prevents illegal same-day duplicate conflicts!
      if (subjectCandidates.length === 0) {
        subjectCandidates = shuffleArray(
          remainingHours.filter((subject) => {
            if (subject.remaining <= 0) return false;
            if (isDynamicLastPeriodSubject(subject, allPlacementRules)) return false;
            if (!subject.isDoublePeriod) return false;
            if (
              isSubjectRestrictedForSlot(subject, slot, config.constraints, config, scheduleType, {
                section,
                assignments,
                slotsById: slotsByIdForSolver,
                subjectsById: subjectsByIdForSolver,
              })
            ) {
              return false;
            }
            const currentDayCount = subjectDayUsage.get(`${day}::${subject.id}`) || 0;
            return currentDayCount < 2;
          })
        ).sort((left, right) => right.remaining - left.remaining);
      }

      if (subjectCandidates.length === 0) {
        return;
      }

      let selectedPair = null;

      // Pass 2A: Try with strict Teacher Non-Continuous Break Guard (max 3 consecutive periods)
      for (const subject of subjectCandidates) {
        const teacher = findBestTeacherForSlot(subject, slot, false, false);
        if (teacher) {
          selectedPair = { subject, teacher };
          break;
        }
      }

      // Pass 2B: If all eligible teachers hit the 3-consecutive-period soft break guard at this slot,
      // allow the bound teacher with break-guard relaxation so the period is not left empty
      if (!selectedPair) {
        for (const subject of subjectCandidates) {
          const teacher = findBestTeacherForSlot(subject, slot, false, true);
          if (teacher) {
            selectedPair = { subject, teacher };
            break;
          }
        }
      }

      if (!selectedPair) {
        // Do not push conflict during normal slot pass; allow Unmet Recovery Pass to resolve
        return;
      }

      commitSlotAssignment(selectedPair.subject, selectedPair.teacher, slot);
    });

    // Unmet Subject Recovery Pass: Attempt to fulfill required weekly quota for non-dynamic-last subjects that still have remaining hours
    const unmetList = remainingHours.filter(
      (subject) => subject.remaining > 0 && !isDynamicLastPeriodSubject(subject, allPlacementRules)
    );
    if (unmetList.length > 0) {
      const levelConfig = scheduleType === "jhs" ? config?.jhs : config?.shs;
      const activeDaysList = extractDaysFromLevelConfig(levelConfig)?.daySequence || [];
      const totalDaysCount = activeDaysList.length || 5;

      unmetList.forEach((subject) => {
        while (subject.remaining > 0) {
          const isDouble = Boolean(subject.isDoublePeriod);
          const classesPerWeek = parseBoundedNumber(subject?.classesPerWeek, 1, 12, 4);
          const maxPerDay = isDouble ? 2 : (classesPerWeek > totalDaysCount ? Math.ceil(classesPerWeek / totalDaysCount) : 1);

          // 1. Direct placement into an empty slot on an open day
          const emptySlots = validSlots.filter((slot) => {
            if (assignments[createCellKey(section.id, slot.id)] || assignedSlotIds.has(slot.id)) return false;
            if (!canPlaceNonLastOnDay(slot.day)) return false;
            if (
              isSubjectRestrictedForSlot(subject, slot, config.constraints, config, scheduleType, {
                section,
                assignments,
                slotsById: slotsByIdForSolver,
                subjectsById: subjectsByIdForSolver,
              })
            ) {
              return false;
            }
            const currentDayCount = subjectDayUsage.get(`${slot.day}::${subject.id}`) || 0;
            return currentDayCount < maxPerDay;
          });

          let placed = false;

          // Step 1A: Direct placement with bound teacher & continuous break guard
          for (const emptySlot of emptySlots) {
            const teacher = findBestTeacherForSlot(subject, emptySlot, false, false);
            if (teacher) {
              commitSlotAssignment(subject, teacher, emptySlot);
              placed = true;
              break;
            }
          }

          if (placed) continue;

          // Step 1B: Direct placement with bound teacher & relaxed break guard
          for (const emptySlot of emptySlots) {
            const teacher = findBestTeacherForSlot(subject, emptySlot, false, true);
            if (teacher) {
              commitSlotAssignment(subject, teacher, emptySlot);
              placed = true;
              break;
            }
          }

          if (placed) continue;

          // Step 2A: Intra-section relocation (strictly preserving bound section teacher continuity)
          const allEmpty = validSlots.filter((s) => !assignedSlotIds.has(s.id));
          for (const emptySlot of allEmpty) {
            const emptyDay = emptySlot.day || "Monday";
            let swapped = false;

            for (const occSlot of validSlots) {
              if (!assignments[createCellKey(section.id, occSlot.id)] && !assignedSlotIds.has(occSlot.id)) continue;
              const occDay = occSlot.day || "Monday";
              if (occDay !== emptyDay && !canPlaceNonLastOnDay(emptyDay, { checkWeeklyReserve: false })) continue;
              const currentDayCount = subjectDayUsage.get(`${occDay}::${subject.id}`) || 0;
              if (currentDayCount >= maxPerDay) continue;
              const occKey = createCellKey(section.id, occSlot.id);
              if (lockedCellKeys.has(occKey)) continue;
              if (
                isSubjectRestrictedForSlot(subject, occSlot, config.constraints, config, scheduleType, {
                  section,
                  assignments,
                  slotsById: slotsByIdForSolver,
                  subjectsById: subjectsByIdForSolver,
                  excludeCellKey: occKey,
                })
              ) {
                continue;
              }

              const occAssign = assignments[occKey];
              if (!occAssign) continue;
              const occSubject = enhancedEligibleSubjects.find((s) => s.id === occAssign.subjectId);
              if (!occSubject || occSubject.id === subject.id) continue;

              // Do not move placement locked subjects
              if (isPlacementLockedSubject(occSubject, allPlacementRules)) continue;

              if (
                isSubjectRestrictedForSlot(occSubject, emptySlot, config.constraints, config, scheduleType, {
                  section,
                  assignments,
                  slotsById: slotsByIdForSolver,
                  subjectsById: subjectsByIdForSolver,
                  excludeCellKey: occKey,
                })
              ) {
                continue;
              }
              const occDayCountOnEmpty = subjectDayUsage.get(`${emptyDay}::${occSubject.id}`) || 0;
              const occClassesPerWeek = parseBoundedNumber(occSubject?.classesPerWeek, 1, 12, 4);
              const occMaxPerDay = occSubject.isDoublePeriod ? 2 : (occClassesPerWeek > totalDaysCount ? Math.ceil(occClassesPerWeek / totalDaysCount) : 1);
              if (occDayCountOnEmpty >= occMaxPerDay) continue;

              const occTeacher = activeTeachers.find((t) => t.id === occAssign.teacherId);
              if (!occTeacher) continue;

              const occAllTeacherIds = collectAssignmentTeacherIds(occAssign);

              // Temporarily free occSlot (without corrupting teacherLoad or remaining counts)
              delete assignments[occKey];
              assignedSlotIds.delete(occSlot.id);
              subjectDayUsage.set(`${occDay}::${occSubject.id}`, Math.max(0, (subjectDayUsage.get(`${occDay}::${occSubject.id}`) || 1) - 1));
              occAllTeacherIds.forEach((tId) => teacherBusyBySlot.get(tId)?.delete(occSlot.id));

              const occTeacherEligible = !isSubjectMultiTeacher(occSubject) && isTeacherEligible({
                teacher: occTeacher,
                subject: occSubject,
                section,
                slot: emptySlot,
                constraints: config.constraints,
                teacherBusyBySlot,
                excludedSectionId: section.id,
              });

              let targetTeacher = null;
              if (occTeacherEligible) {
                targetTeacher = findBestTeacherForSlot(subject, occSlot, false, true);
              }

              if (occTeacherEligible && targetTeacher) {
                // Move occAssign directly to emptySlot without double-charging teacherLoad
                const emptyKey = createCellKey(section.id, emptySlot.id);
                assignments[emptyKey] = { ...occAssign, updatedAt: new Date().toISOString() };
                assignedSlotIds.add(emptySlot.id);
                subjectDayUsage.set(`${emptyDay}::${occSubject.id}`, (subjectDayUsage.get(`${emptyDay}::${occSubject.id}`) || 0) + 1);
                occAllTeacherIds.forEach((tId) => {
                  const bm = teacherBusyBySlot.get(tId) || new Map();
                  bm.set(emptySlot.id, section.id);
                  teacherBusyBySlot.set(tId, bm);
                });
                commitSlotAssignment(subject, targetTeacher, occSlot);
                placed = true;
                swapped = true;
                break;
              } else {
                // Revert occSlot cleanly
                assignments[occKey] = occAssign;
                assignedSlotIds.add(occSlot.id);
                subjectDayUsage.set(`${occDay}::${occSubject.id}`, (subjectDayUsage.get(`${occDay}::${occSubject.id}`) || 0) + 1);
                occAllTeacherIds.forEach((tId) => {
                  const bMap = teacherBusyBySlot.get(tId) || new Map();
                  bMap.set(occSlot.id, section.id);
                  teacherBusyBySlot.set(tId, bMap);
                });
              }
            }

            if (swapped) break;
          }

          if (placed) continue;

          // Step 2B: Cross-section swap to free section's boundTeacher at any eligible emptySlot
          const currentBound = isHomeroomOrAdvisorySubject(subject)
            ? (sectionAdviserMap.get(section.id) || sectionTeacherMap.get(subject.id) || null)
            : (sectionTeacherMap.get(subject.id) || null);
          if (currentBound && !isSubjectMultiTeacher(subject)) {
            for (const emptySlot of emptySlots) {
              if (tryFreeTeacherAtSlot(currentBound.id, emptySlot, section.id)) {
                const teacher = findBestTeacherForSlot(subject, emptySlot, false, true);
                if (teacher) {
                  commitSlotAssignment(subject, teacher, emptySlot);
                  placed = true;
                  break;
                }
              }
            }
          }

          if (placed) continue;

          // Step 2C: Whole-bundle teacher re-bind — find ONE qualified teacher free across all existing bundle slots + emptySlot
          if (!isSubjectMultiTeacher(subject) && !subject.defaultTeacherId && !isHomeroomOrAdvisorySubject(subject)) {
            const prefix = `${section.id}|`;
            const existingBundleEntries = Object.entries(assignments)
              .filter(([ck, a]) => ck.startsWith(prefix) && a?.subjectId === subject.id && !lockedCellKeys.has(ck));
            const existingSlots = existingBundleEntries.map(([ck]) => slotsByIdForSolver.get(splitCellKey(ck)[1])).filter(Boolean);
            if (existingSlots.length > 0 && emptySlots.length > 0) {
              const bundleTotalNeeded = existingSlots.length + subject.remaining;
              const sortedPeers = sortTeacherCandidates(
                activeTeachers.filter((cand) => (!currentBound || cand.id !== currentBound.id)),
                subject
              );
              for (const cand of sortedPeers) {
                if (enforceCap && (teacherLoad.get(cand.id) || 0) + bundleTotalNeeded > getTeacherEffectiveCap(cand)) {
                  continue;
                }
                const okExisting = existingSlots.every((s) =>
                  isTeacherEligible({
                    teacher: cand,
                    subject,
                    section,
                    slot: s,
                    constraints: config.constraints,
                    teacherBusyBySlot,
                    excludedSectionId: section.id,
                  })
                );
                if (!okExisting) continue;
                const fitEmpty = emptySlots.find((es) =>
                  isTeacherEligible({
                    teacher: cand,
                    subject,
                    section,
                    slot: es,
                    constraints: config.constraints,
                    teacherBusyBySlot,
                    excludedSectionId: section.id,
                  })
                );
                if (fitEmpty) {
                  existingBundleEntries.forEach(([ck, prevAsgn]) => {
                    const sId = splitCellKey(ck)[1];
                    if (prevAsgn.teacherId) {
                      teacherBusyBySlot.get(prevAsgn.teacherId)?.delete(sId);
                      teacherLoad.set(prevAsgn.teacherId, Math.max(0, (teacherLoad.get(prevAsgn.teacherId) || 1) - 1));
                    }
                    const bm = teacherBusyBySlot.get(cand.id) || new Map();
                    bm.set(sId, section.id);
                    teacherBusyBySlot.set(cand.id, bm);
                    teacherLoad.set(cand.id, (teacherLoad.get(cand.id) || 0) + 1);
                    assignments[ck] = { ...prevAsgn, teacherId: cand.id, updatedAt: new Date().toISOString() };
                  });
                  sectionTeacherMap.set(subject.id, cand);
                  commitSlotAssignment(subject, cand, fitEmpty);
                  placed = true;
                  break;
                }
              }
            }
          }

          if (placed) continue;

          // Step 3: Emergency fallback (last resort so no curriculum quota goes unmet)
          for (const emptySlot of emptySlots) {
            const teacher = findBestTeacherForSlot(subject, emptySlot, true, true);
            if (teacher) {
              commitSlotAssignment(subject, teacher, emptySlot);
              placed = true;
              break;
            }
          }

          if (!placed) {
            // Step 3B: Try any open non-restricted slot
            const anyOpenSlot = validSlots.filter((slot) => {
              if (assignments[createCellKey(section.id, slot.id)] || assignedSlotIds.has(slot.id)) return false;
              if (!canPlaceNonLastOnDay(slot.day)) return false;
              if (
                isSubjectRestrictedForSlot(subject, slot, config.constraints, config, scheduleType, {
                  section,
                  assignments,
                  slotsById: slotsByIdForSolver,
                  subjectsById: subjectsByIdForSolver,
                })
              ) {
                return false;
              }
              const currentDayCount = subjectDayUsage.get(`${slot.day}::${subject.id}`) || 0;
              return currentDayCount < 2;
            });

            for (const openSlot of anyOpenSlot) {
              const teacher =
                findBestTeacherForSlot(subject, openSlot, false, true) ||
                findBestTeacherForSlot(subject, openSlot, true, true);
              if (teacher) {
                commitSlotAssignment(subject, teacher, openSlot);
                placed = true;
                break;
              }
            }
          }

          if (!placed) {
            break;
          }
        }
      });
    }
  });

  // ==========================================
  // SECTION-SUBJECT TEACHER CONTINUITY UNIFIER (eliminates split-teacher bundles)
  // ==========================================
  const unifySplitSectionTeachers = () => {
    const levelCfg = scheduleType === "jhs" ? config?.jhs : config?.shs;
    const totalDaysCount = (extractDaysFromLevelConfig(levelCfg)?.daySequence || []).length || 5;

    for (let uPass = 0; uPass < 80; uPass++) {
      let fixedAny = false;
      const bundles = new Map();

      Object.entries(assignments).forEach(([cellKey, asgn]) => {
        if (!asgn || !asgn.subjectId || !asgn.teacherId) return;
        const [secId, slotId] = splitCellKey(cellKey);
        const sec = sectionsByIdForSolver.get(secId);
        const slot = slotsByIdForSolver.get(slotId);
        const subj = subjectsByIdForSolver.get(asgn.subjectId);
        if (!sec || !slot || !subj) return;
        if (isHomeroomOrAdvisorySubject(subj) || isSubjectMultiTeacher(subj)) return;
        const bKey = `${secId}::${subj.id}`;
        if (!bundles.has(bKey)) bundles.set(bKey, { section: sec, subject: subj, items: [], hasLock: false });
        const b = bundles.get(bKey);
        if (lockedCellKeys.has(cellKey)) b.hasLock = true;
        b.items.push({ cellKey, slot, asgn });
      });

      for (const { section: sec, subject: subj, items, hasLock } of bundles.values()) {
        if (hasLock || items.length <= 1) continue;
        const distinctTeachers = new Map();
        items.forEach((it) => {
          distinctTeachers.set(it.asgn.teacherId, (distinctTeachers.get(it.asgn.teacherId) || 0) + 1);
        });
        if (distinctTeachers.size <= 1) continue;

        const secCtx = sectionContextById.get(sec.id);
        const boundObj = secCtx?.sectionTeacherMap?.get(subj.id) || null;
        const dominantId = Array.from(distinctTeachers.entries()).sort((a, b) => {
          if (b[1] !== a[1]) return b[1] - a[1];
          if (boundObj?.id === a[0]) return -1;
          if (boundObj?.id === b[0]) return 1;
          return 0;
        })[0][0];
        const dominantTeacher = facultyByIdForSolver.get(dominantId);
        if (!dominantTeacher) continue;

        const setCellTeacher = (item, newTeacher) => {
          const liveAsgn = assignments[item.cellKey];
          if (!liveAsgn || liveAsgn.subjectId !== subj.id) return;
          const oldId = liveAsgn.teacherId;
          if (oldId === newTeacher.id) return;
          if (oldId) {
            teacherBusyBySlot.get(oldId)?.delete(item.slot.id);
            teacherLoad.set(oldId, Math.max(0, (teacherLoad.get(oldId) || 1) - 1));
          }
          const bm = teacherBusyBySlot.get(newTeacher.id) || new Map();
          bm.set(item.slot.id, sec.id);
          teacherBusyBySlot.set(newTeacher.id, bm);
          teacherLoad.set(newTeacher.id, (teacherLoad.get(newTeacher.id) || 0) + 1);
          assignments[item.cellKey] = { ...liveAsgn, teacherId: newTeacher.id, updatedAt: new Date().toISOString() };
          fixedAny = true;
        };

        const strayItems = items.filter((it) => it.asgn.teacherId !== dominantId);
        const validSecSlots = secCtx?.validSlots || slots.filter((s) => isSlotValidForSection(sec, s, scheduleType, config));
        const classesPerWeek = parseBoundedNumber(subj.classesPerWeek, 1, 12, 4);
        const maxPerDay = subj.isDoublePeriod ? 2 : (classesPerWeek > totalDaysCount ? Math.ceil(classesPerWeek / totalDaysCount) : 1);

        for (const item of strayItems) {
          if (assignments[item.cellKey]?.subjectId !== subj.id) continue;

          // Repair 1: Dominant teacher is already free & eligible at item.slot
          if (
            isTeacherEligible({
              teacher: dominantTeacher,
              subject: subj,
              section: sec,
              slot: item.slot,
              constraints: config.constraints,
              teacherBusyBySlot,
              excludedSectionId: sec.id,
            })
          ) {
            setCellTeacher(item, dominantTeacher);
            if (fixedAny) break;
            continue;
          }

          // Repair 4: Free dominantTeacher at item.slot via cross-section 1-swap in blocking section
          if (
            !matchesRestrictedPeriod(item.slot, getTeacherRestrictedPeriods(dominantTeacher.id, config.constraints, dominantTeacher)) &&
            !(config.constraints?.enforceUnavailablePeriods && matchesUnavailablePeriod(item.slot, dominantTeacher.unavailablePeriods)) &&
            tryFreeTeacherAtSlot(dominantTeacher.id, item.slot, sec.id)
          ) {
            if (
              isTeacherEligible({
                teacher: dominantTeacher,
                subject: subj,
                section: sec,
                slot: item.slot,
                constraints: config.constraints,
                teacherBusyBySlot,
                excludedSectionId: sec.id,
              })
            ) {
              setCellTeacher(item, dominantTeacher);
              if (fixedAny) break;
              continue;
            }
          }

          // Repair 2: Intra-day swap inside `sec` with another cell so dominantTeacher takes the new slot
          const sameDayOthers = validSecSlots.filter((s) => s.day === item.slot.day && s.id !== item.slot.id);
          let resolved = false;
          for (const otherSlot of sameDayOthers) {
            const otherKey = createCellKey(sec.id, otherSlot.id);
            const otherAsgn = assignments[otherKey];
            if (!otherAsgn || lockedCellKeys.has(otherKey) || otherAsgn.subjectId === subj.id) continue;
            const otherSubj = subjectsByIdForSolver.get(otherAsgn.subjectId);
            if (!otherSubj || otherSubj.isDoublePeriod || isPlacementLockedSubject(otherSubj, allPlacementRules) || isPlacementLockedSubject(subj, allPlacementRules)) {
              continue;
            }
            if (
              isSubjectRestrictedForSlot(subj, otherSlot, config.constraints, config, scheduleType, {
                section: sec,
                assignments,
                slotsById: slotsByIdForSolver,
                subjectsById: subjectsByIdForSolver,
                excludeCellKey: item.cellKey,
              }) ||
              isSubjectRestrictedForSlot(otherSubj, item.slot, config.constraints, config, scheduleType, {
                section: sec,
                assignments,
                slotsById: slotsByIdForSolver,
                subjectsById: subjectsByIdForSolver,
                excludeCellKey: otherKey,
              })
            ) {
              continue;
            }
            const otherTeachers = collectAssignmentTeacherIds(otherAsgn)
              .map((id) => facultyByIdForSolver.get(id))
              .filter(Boolean);
            if (otherTeachers.length === 0) continue;

            // Temporarily release item.slot & otherSlot to check feasibility
            const strayId = item.asgn.teacherId;
            teacherBusyBySlot.get(strayId)?.delete(item.slot.id);
            otherTeachers.forEach((t) => teacherBusyBySlot.get(t.id)?.delete(otherSlot.id));

            const domOkAtOther = isTeacherEligible({
              teacher: dominantTeacher,
              subject: subj,
              section: sec,
              slot: otherSlot,
              constraints: config.constraints,
              teacherBusyBySlot,
              excludedSectionId: sec.id,
            });
            const otherOkAtItem = otherTeachers.every((t) =>
              isTeacherEligible({
                teacher: t,
                subject: otherSubj,
                section: sec,
                slot: item.slot,
                constraints: config.constraints,
                teacherBusyBySlot,
                excludedSectionId: sec.id,
              })
            );

            // Restore stray & otherTeachers cleanly
            if (strayId) {
              const bm = teacherBusyBySlot.get(strayId) || new Map();
              bm.set(item.slot.id, sec.id);
              teacherBusyBySlot.set(strayId, bm);
            }
            otherTeachers.forEach((t) => {
              const bm = teacherBusyBySlot.get(t.id) || new Map();
              bm.set(otherSlot.id, sec.id);
              teacherBusyBySlot.set(t.id, bm);
            });

            if (domOkAtOther && otherOkAtItem) {
              swapSectionCells(sec, item.slot, otherSlot);
              // Update item reference to new cellKey = otherKey where `subj` now sits
              const updatedItem = { cellKey: otherKey, slot: otherSlot, asgn: assignments[otherKey] };
              setCellTeacher(updatedItem, dominantTeacher);
              resolved = true;
              break;
            }
          }
          if (resolved) break;

          // Repair 3: Move stray cell to an open valid contiguous slot on another day where dominantTeacher is free
          if (!isPlacementLockedSubject(subj, allPlacementRules) && !subj.isDoublePeriod) {
            const openAltSlot = validSecSlots.find((candSlot) => {
              if (candSlot.day === item.slot.day) return false;
              if (assignments[createCellKey(sec.id, candSlot.id)]) return false;
              // Prefer contiguous period next to already-occupied periods on candSlot.day (no gap)
              // and never place after a Dynamic Last subject (e.g., ARAL) on that day.
              const pNum = Number(candSlot.period || 0);
              if (pNum > 1 && !assignments[createCellKey(sec.id, createSlotIdForDayPeriod(candSlot.day, pNum - 1))] &&
                  !validSecSlots.some((vs) => vs.day === candSlot.day && Number(vs.period) === pNum - 1 && assignments[createCellKey(sec.id, vs.id)])) {
                return false;
              }
              const hasDynLastBefore = validSecSlots.some((vs) => {
                if (vs.day !== candSlot.day || Number(vs.period) >= pNum) return false;
                const a = assignments[createCellKey(sec.id, vs.id)];
                const sObj = a?.subjectId ? subjectsByIdForSolver.get(a.subjectId) : null;
                return Boolean(sObj && isDynamicLastPeriodSubject(sObj, allPlacementRules));
              });
              if (hasDynLastBefore) return false;
              const dayCnt = validSecSlots.filter((vs) => vs.day === candSlot.day && assignments[createCellKey(sec.id, vs.id)]?.subjectId === subj.id).length;
              if (dayCnt >= maxPerDay) return false;
              if (
                isSubjectRestrictedForSlot(subj, candSlot, config.constraints, config, scheduleType, {
                  section: sec,
                  assignments,
                  slotsById: slotsByIdForSolver,
                  subjectsById: subjectsByIdForSolver,
                  excludeCellKey: item.cellKey,
                })
              ) {
                return false;
              }
              return isTeacherEligible({
                teacher: dominantTeacher,
                subject: subj,
                section: sec,
                slot: candSlot,
                constraints: config.constraints,
                teacherBusyBySlot,
                excludedSectionId: sec.id,
              });
            });
            if (openAltSlot) {
              const movedKey = createCellKey(sec.id, openAltSlot.id);
              if (moveSectionCell(sec, item.slot, openAltSlot, subj)) {
                setCellTeacher({ cellKey: movedKey, slot: openAltSlot, asgn: assignments[movedKey] }, dominantTeacher);
                if (fixedAny) break;
              }
            }
          }
        }

        if (fixedAny) break;

        // Repair 5: Re-check if still split — switch the entire bundle onto ONE single peer free at ALL bundle slots
        const freshItems = Object.entries(assignments)
          .filter(([ck, a]) => ck.startsWith(`${sec.id}|`) && a?.subjectId === subj.id)
          .map(([ck, a]) => ({ cellKey: ck, slot: slotsByIdForSolver.get(splitCellKey(ck)[1]), asgn: a }))
          .filter((it) => Boolean(it.slot));
        const stillIds = new Set(freshItems.map((it) => it.asgn.teacherId));
        if (stillIds.size > 1) {
          const singlePeer = activeTeachers.find((cand) => {
            if (!doesTeacherMatchSubject(cand, subj) || !doesTeacherMatchGrade(cand, sec.grade)) return false;
            return freshItems.every((it) => {
              if (it.asgn.teacherId === cand.id) return true;
              return isTeacherEligible({
                teacher: cand,
                subject: subj,
                section: sec,
                slot: it.slot,
                constraints: config.constraints,
                teacherBusyBySlot,
                excludedSectionId: sec.id,
              });
            });
          });
          if (singlePeer) {
            freshItems.forEach((it) => setCellTeacher(it, singlePeer));
            if (secCtx?.sectionTeacherMap) secCtx.sectionTeacherMap.set(subj.id, singlePeer);
          }
        }

        if (fixedAny) break;
      }

      if (!fixedAny) break;
    }
  };

  function createSlotIdForDayPeriod(dayName, periodNum) {
    const found = nonBreakTeachingSlots.find((s) => s.day === dayName && Number(s.period) === periodNum);
    return found ? found.id : `${dayName}-P${periodNum}`;
  }

  // Run continuity unifier immediately after Pass 2 Recovery
  unifySplitSectionTeachers();

  // ==========================================
  // PASS 3: ENHANCED HOLE COMPACTION & P8 LEVELING (1-step, 2-step pivot, cross-day pull, cross-section swap)
  // ==========================================
  const getSlotSortKey = (slot) => {
    const dIndex = DAYS.indexOf(slot?.day);
    const pNum = Number(slot?.period || 0);
    return (dIndex !== -1 ? dIndex : 99) * 100 + pNum;
  };

  const canAllAssignmentTeachersMoveToSlot = (assignment, subject, section, targetSlot) => {
    const allTeacherIds = collectAssignmentTeacherIds(assignment);
    if (allTeacherIds.length === 0) return false;
    return allTeacherIds.every((tId) => {
      const tObj = activeTeachers.find((t) => t.id === tId);
      if (!tObj) return false;
      const busyMap = teacherBusyBySlot.get(tId);
      if (busyMap && busyMap.has(targetSlot.id) && busyMap.get(targetSlot.id) !== section.id) return false;
      if (matchesUnavailablePeriod(targetSlot, tObj.unavailablePeriods)) return false;
      const restrictedPeriods = getTeacherRestrictedPeriods(tId, config.constraints, tObj);
      if (matchesRestrictedPeriod(targetSlot, restrictedPeriods)) return false;
      return true;
    });
  };

  const canMoveCellToEmptySlot = (section, sourceSlot, targetEmptySlot, { allowDynamicLastTail = false, respectDynamicReserve = false } = {}) => {
    const sourceKey = createCellKey(section.id, sourceSlot.id);
    if (lockedCellKeys.has(sourceKey)) return false;
    const asgn = assignments[sourceKey];
    if (!asgn || assignments[createCellKey(section.id, targetEmptySlot.id)]) return false;
    const subj = subjectsByIdForSolver.get(asgn.subjectId);
    if (!subj || subj.isDoublePeriod) return false;
    const isDynLast = isDynamicLastPeriodSubject(subj, allPlacementRules);
    if (isDynLast && !allowDynamicLastTail) return false;
    if (!isDynLast && isPlacementLockedSubject(subj, allPlacementRules)) return false;
    if (
      isSubjectRestrictedForSlot(subj, targetEmptySlot, config.constraints, config, scheduleType, {
        section,
        assignments,
        slotsById: slotsByIdForSolver,
        subjectsById: subjectsByIdForSolver,
        excludeCellKey: sourceKey,
      })
    ) {
      return false;
    }
    if (sourceSlot.day !== targetEmptySlot.day) {
      if (respectDynamicReserve && !isDynLast) {
        const secCtx = sectionContextById.get(section.id);
        if (secCtx && !secCtx.canPlaceNonLastOnDay(targetEmptySlot.day, { checkWeeklyReserve: false })) {
          return false;
        }
      }
      const levelCfg = scheduleType === "jhs" ? config?.jhs : config?.shs;
      const totalDaysCount = (extractDaysFromLevelConfig(levelCfg)?.daySequence || []).length || 5;
      const classesPerWeek = parseBoundedNumber(subj.classesPerWeek, 1, 12, 4);
      const maxPerDay = classesPerWeek > totalDaysCount ? Math.ceil(classesPerWeek / totalDaysCount) : 1;
      const targetDayCount = Object.entries(assignments).filter(([ck, a]) => {
        if (!ck.startsWith(`${section.id}|`) || a?.subjectId !== subj.id) return false;
        const sObj = slotsByIdForSolver.get(splitCellKey(ck)[1]);
        return sObj?.day === targetEmptySlot.day;
      }).length;
      if (targetDayCount >= maxPerDay) return false;
    }
    return canAllAssignmentTeachersMoveToSlot(asgn, subj, section, targetEmptySlot);
  };

  const compactSectionHoles = ({ preserveDynamicLast = false } = {}) => {
    for (let pass = 0; pass < 8; pass++) {
      let movedAny = false;

      sections.forEach((section) => {
        const rawSlots = slots.filter((slot) => isSlotValidForSection(section, slot, scheduleType, config));
        const sortedSlots = rawSlots.slice().sort((left, right) => getSlotSortKey(left) - getSlotSortKey(right));
        const slotsByDayMap = new Map();
        sortedSlots.forEach((s) => {
          const arr = slotsByDayMap.get(s.day) || [];
          arr.push(s);
          slotsByDayMap.set(s.day, arr);
        });

        for (const [dayName, daySlots] of slotsByDayMap.entries()) {
          // Identify occupied slots on this day
          for (let i = 0; i < daySlots.length; i++) {
            const emptySlot = daySlots[i];
            const emptyCellKey = createCellKey(section.id, emptySlot.id);
            if (assignments[emptyCellKey]) continue;

            // Never pull a class into a trailing slot after an already-placed Dynamic Last subject (e.g. ARAL)
            const hasDynLastBeforeEmpty =
              preserveDynamicLast &&
              daySlots.slice(0, i).some((prevS) => {
                const pa = assignments[createCellKey(section.id, prevS.id)];
                const ps = pa?.subjectId ? subjectsByIdForSolver.get(pa.subjectId) : null;
                return Boolean(ps && isDynamicLastPeriodSubject(ps, allPlacementRules));
              });
            if (hasDynLastBeforeEmpty) continue;

            // Only treat emptySlot as a hole (or P8 leveling candidate BEFORE Pass 5)
            const laterOccupied = daySlots.slice(i + 1).filter((s) => Boolean(assignments[createCellKey(section.id, s.id)]));
            const isMiddleHole = laterOccupied.length > 0;
            const prevSlotOccupied = i === 0 || Boolean(assignments[createCellKey(section.id, daySlots[i - 1].id)]);
            const hasP8DayElsewhere = Array.from(slotsByDayMap.entries()).some(
              ([d2, ds2]) => d2 !== dayName && ds2.some((s2) => Number(s2.period) >= 8 && Boolean(assignments[createCellKey(section.id, s2.id)]))
            );

            if (!isMiddleHole && !(!preserveDynamicLast && prevSlotOccupied && Number(emptySlot.period) <= 7 && hasP8DayElsewhere)) {
              continue;
            }

            let resolvedHole = false;

            // Move 1: Direct same-day drop from latest occupied slot down into emptySlot
            if (isMiddleHole) {
              for (let j = laterOccupied.length - 1; j >= 0; j--) {
                const tailSlot = laterOccupied[j];
                const isHighestOccupied = j === laterOccupied.length - 1;
                const allowDyn = preserveDynamicLast && isHighestOccupied && laterOccupied.length === 1 && Number(tailSlot.period) === Number(emptySlot.period) + 1;
                if (canMoveCellToEmptySlot(section, tailSlot, emptySlot, { allowDynamicLastTail: allowDyn })) {
                  moveSectionCell(section, tailSlot, emptySlot);
                  movedAny = true;
                  resolvedHole = true;
                  break;
                }
              }
            }
            if (resolvedHole) continue;

            // Move 2: Same-day 2-step pivot (midSlot -> emptySlot, then tailSlot -> midSlot)
            if (isMiddleHole && laterOccupied.length > 0) {
              const tailSlot = laterOccupied[laterOccupied.length - 1];
              const tailAsgn = assignments[createCellKey(section.id, tailSlot.id)];
              const tailSubj = tailAsgn ? subjectsByIdForSolver.get(tailAsgn.subjectId) : null;
              const tailIsMovable =
                tailAsgn &&
                tailSubj &&
                !tailSubj.isDoublePeriod &&
                !lockedCellKeys.has(createCellKey(section.id, tailSlot.id)) &&
                (!isPlacementLockedSubject(tailSubj, allPlacementRules) || (preserveDynamicLast && isDynamicLastPeriodSubject(tailSubj, allPlacementRules)));

              if (tailIsMovable) {
                for (let m = 0; m < daySlots.length; m++) {
                  const midSlot = daySlots[m];
                  if (midSlot.id === emptySlot.id || midSlot.id === tailSlot.id) continue;
                  if (Number(midSlot.period) > Number(tailSlot.period)) continue;
                  const midKey = createCellKey(section.id, midSlot.id);
                  if (!assignments[midKey] || lockedCellKeys.has(midKey)) continue;

                  if (canMoveCellToEmptySlot(section, midSlot, emptySlot, { allowDynamicLastTail: false })) {
                    if (moveSectionCell(section, midSlot, emptySlot)) {
                      // Now midSlot is empty; see if tailSlot drops cleanly into midSlot (keep dynamic-last at day tail)
                      const hasOccupiedBetween = daySlots.some(
                        (s) => Number(s.period) > Number(midSlot.period) && Number(s.period) < Number(tailSlot.period) && Boolean(assignments[createCellKey(section.id, s.id)])
                      );
                      const allowDynIntoMid = preserveDynamicLast && !hasOccupiedBetween && isDynamicLastPeriodSubject(tailSubj, allPlacementRules);
                      if (canMoveCellToEmptySlot(section, tailSlot, midSlot, { allowDynamicLastTail: allowDynIntoMid })) {
                        moveSectionCell(section, tailSlot, midSlot);
                        movedAny = true;
                        resolvedHole = true;
                        break;
                      }
                      // Revert mid -> empty if tail could not fill mid
                      moveSectionCell(section, emptySlot, midSlot);
                    }
                  }
                }
              }
            }
            if (resolvedHole) continue;

            // Move 4: Cross-section 1-swap to clear blocking teacher for tailSlot -> emptySlot
            if (isMiddleHole && laterOccupied.length > 0) {
              const tailSlot = laterOccupied[laterOccupied.length - 1];
              const tailAsgn = assignments[createCellKey(section.id, tailSlot.id)];
              const tailSubj = tailAsgn ? subjectsByIdForSolver.get(tailAsgn.subjectId) : null;
              if (
                tailAsgn &&
                tailSubj &&
                !tailSubj.isDoublePeriod &&
                !lockedCellKeys.has(createCellKey(section.id, tailSlot.id)) &&
                !isPlacementLockedSubject(tailSubj, allPlacementRules) &&
                !isSubjectRestrictedForSlot(tailSubj, emptySlot, config.constraints, config, scheduleType, {
                  section,
                  assignments,
                  slotsById: slotsByIdForSolver,
                  subjectsById: subjectsByIdForSolver,
                  excludeCellKey: createCellKey(section.id, tailSlot.id),
                })
              ) {
                const tailTIds = collectAssignmentTeacherIds(tailAsgn);
                if (tailTIds.length === 1 && tryFreeTeacherAtSlot(tailTIds[0], emptySlot, section.id)) {
                  if (canMoveCellToEmptySlot(section, tailSlot, emptySlot, { allowDynamicLastTail: false })) {
                    moveSectionCell(section, tailSlot, emptySlot);
                    movedAny = true;
                    resolvedHole = true;
                  }
                }
              }
            }
            if (resolvedHole) continue;

            // Move 3: Cross-day tail pull (fill remaining hole or pull P8 down to <= P7)
            const otherDaysSorted = Array.from(slotsByDayMap.entries())
              .filter(([d2]) => d2 !== dayName)
              .map(([d2, ds2]) => {
                const occ2 = ds2.filter((s2) => Boolean(assignments[createCellKey(section.id, s2.id)]));
                const maxP2 = occ2.reduce((mx, s2) => Math.max(mx, Number(s2.period || 0)), 0);
                return { day2: d2, ds2, occ2, maxP2 };
              })
              .filter((x) => x.occ2.length > 0 && (isMiddleHole || x.maxP2 >= 8))
              .sort((a, b) => (b.maxP2 - a.maxP2) || (b.occ2.length - a.occ2.length));

            for (const other of otherDaysSorted) {
              const otherTail = other.occ2[other.occ2.length - 1];
              if (Number(otherTail.period) <= Number(emptySlot.period) && !isMiddleHole) continue;

              // Direct pull from otherDay's very last occupied period (creates 0 gap on otherDay!)
              if (canMoveCellToEmptySlot(section, otherTail, emptySlot, { allowDynamicLastTail: false, respectDynamicReserve: !preserveDynamicLast })) {
                moveSectionCell(section, otherTail, emptySlot);
                movedAny = true;
                resolvedHole = true;
                break;
              }

              // 2-step cross-day pull: pick an earlier otherMid -> emptySlot, then otherTail -> otherMid (0 gap on otherDay!)
              if (other.occ2.length >= 2) {
                let twoStepCrossDone = false;
                for (let k = other.occ2.length - 2; k >= 0; k--) {
                  const otherMid = other.occ2[k];
                  if (canMoveCellToEmptySlot(section, otherMid, emptySlot, { allowDynamicLastTail: false, respectDynamicReserve: !preserveDynamicLast })) {
                    if (moveSectionCell(section, otherMid, emptySlot)) {
                      const allowDynOtherTail = preserveDynamicLast && k === other.occ2.length - 2 && isDynamicLastPeriodSubject(
                        subjectsByIdForSolver.get(assignments[createCellKey(section.id, otherTail.id)]?.subjectId),
                        allPlacementRules
                      );
                      if (canMoveCellToEmptySlot(section, otherTail, otherMid, { allowDynamicLastTail: allowDynOtherTail })) {
                        moveSectionCell(section, otherTail, otherMid);
                        movedAny = true;
                        resolvedHole = true;
                        twoStepCrossDone = true;
                        break;
                      }
                      // Revert if tail couldn't fill otherMid
                      moveSectionCell(section, emptySlot, otherMid);
                    }
                  }
                }
                if (twoStepCrossDone) break;
              }
            }
          }
        }
      });

      if (!movedAny) break;
    }
  };

  compactSectionHoles({ preserveDynamicLast: false });

  // ==========================================
  // PASS 4: INTRA-DAY HORIZONTAL CONTINUITY ALIGNMENT SWAP PASS
  // ==========================================
  // If a multi-day subject was forced into a different period on one day (broken schedule),
  // check if swapping it with the subject occupying its dominant period row on that same day
  // improves horizontal period continuity while remaining 100% conflict-free and respecting teacher breaks.
  for (let hPass = 0; hPass < 6; hPass++) {
    let swappedAny = false;

    sections.forEach((section) => {
      const secSlots = slots.filter((slot) => isSlotValidForSection(section, slot, scheduleType, config));
      const subjPeriodCounts = new Map(); // subjectId -> Map<periodNum, count>

      secSlots.forEach((s) => {
        const ck = createCellKey(section.id, s.id);
        const asgn = assignments[ck];
        if (!asgn?.subjectId) return;
        const pNum = Number(s.period || 0);
        if (!pNum) return;
        const pMap = subjPeriodCounts.get(asgn.subjectId) || new Map();
        pMap.set(pNum, (pMap.get(pNum) || 0) + 1);
        subjPeriodCounts.set(asgn.subjectId, pMap);
      });

      const slotsByDay = new Map();
      secSlots.forEach((s) => {
        const list = slotsByDay.get(s.day) || [];
        list.push(s);
        slotsByDay.set(s.day, list);
      });

      slotsByDay.forEach((daySlots) => {
        // 4A. Pairwise 2-way intra-day horizontal swap
        for (let i = 0; i < daySlots.length; i++) {
          for (let j = i + 1; j < daySlots.length; j++) {
            const slotA = daySlots[i];
            const slotB = daySlots[j];
            const pA = Number(slotA.period || 0);
            const pB = Number(slotB.period || 0);
            if (!pA || !pB || pA === pB) continue;

            const keyA = createCellKey(section.id, slotA.id);
            const keyB = createCellKey(section.id, slotB.id);
            if (lockedCellKeys.has(keyA) || lockedCellKeys.has(keyB)) continue;
            const asgnA = assignments[keyA];
            const asgnB = assignments[keyB];
            if (!asgnA || !asgnB || asgnA.subjectId === asgnB.subjectId) continue;

            const subjA = subjects.find((s) => s.id === asgnA.subjectId);
            const subjB = subjects.find((s) => s.id === asgnB.subjectId);
            if (!subjA || !subjB || subjA.isDoublePeriod || subjB.isDoublePeriod) continue;

            if (isPlacementLockedSubject(subjA, allPlacementRules) || isPlacementLockedSubject(subjB, allPlacementRules)) continue;
            if (
              isSubjectRestrictedForSlot(subjA, slotB, config.constraints, config, scheduleType, {
                section,
                assignments,
                slotsById: slotsByIdForSolver,
                subjectsById: subjectsByIdForSolver,
                excludeCellKey: keyA,
              }) ||
              isSubjectRestrictedForSlot(subjB, slotA, config.constraints, config, scheduleType, {
                section,
                assignments,
                slotsById: slotsByIdForSolver,
                subjectsById: subjectsByIdForSolver,
                excludeCellKey: keyB,
              })
            ) {
              continue;
            }

            const countsA = subjPeriodCounts.get(subjA.id) || new Map();
            const countsB = subjPeriodCounts.get(subjB.id) || new Map();
            const currentScore = ((countsA.get(pA) || 1) - 1) + ((countsB.get(pB) || 1) - 1);
            const swappedScore = (countsA.get(pB) || 0) + (countsB.get(pA) || 0);
            if (swappedScore <= currentScore) continue;

            const teachersA = collectAssignmentTeacherIds(asgnA);
            const teachersB = collectAssignmentTeacherIds(asgnB);

            teachersA.forEach((tId) => teacherBusyBySlot.get(tId)?.delete(slotA.id));
            teachersB.forEach((tId) => teacherBusyBySlot.get(tId)?.delete(slotB.id));

            const canMoveAToB =
              canAllAssignmentTeachersMoveToSlot(asgnA, subjA, section, slotB) &&
              teachersA.every((tId) => !wouldExceedContinuousTeachingLimit(tId, slotB, 4));
            const canMoveBToA =
              canAllAssignmentTeachersMoveToSlot(asgnB, subjB, section, slotA) &&
              teachersB.every((tId) => !wouldExceedContinuousTeachingLimit(tId, slotA, 4));

            if (canMoveAToB && canMoveBToA) {
              assignments[keyA] = { ...asgnB, updatedAt: new Date().toISOString() };
              assignments[keyB] = { ...asgnA, updatedAt: new Date().toISOString() };

              teachersA.forEach((tId) => {
                const bMap = teacherBusyBySlot.get(tId) || new Map();
                bMap.set(slotB.id, section.id);
                teacherBusyBySlot.set(tId, bMap);
              });
              teachersB.forEach((tId) => {
                const bMap = teacherBusyBySlot.get(tId) || new Map();
                bMap.set(slotA.id, section.id);
                teacherBusyBySlot.set(tId, bMap);
              });

              countsA.set(pA, Math.max(0, (countsA.get(pA) || 1) - 1));
              countsA.set(pB, (countsA.get(pB) || 0) + 1);
              countsB.set(pB, Math.max(0, (countsB.get(pB) || 1) - 1));
              countsB.set(pA, (countsB.get(pA) || 0) + 1);
              swappedAny = true;
            } else {
              teachersA.forEach((tId) => {
                const bMap = teacherBusyBySlot.get(tId) || new Map();
                bMap.set(slotA.id, section.id);
                teacherBusyBySlot.set(tId, bMap);
              });
              teachersB.forEach((tId) => {
                const bMap = teacherBusyBySlot.get(tId) || new Map();
                bMap.set(slotB.id, section.id);
                teacherBusyBySlot.set(tId, bMap);
              });
            }
          }
        }

        // 4B. 3-way cyclic rotation (A -> B -> C -> A) when pairwise 2-swaps deadlock on alignment
        for (let i = 0; i < daySlots.length; i++) {
          const slotA = daySlots[i];
          const pA = Number(slotA.period || 0);
          const keyA = createCellKey(section.id, slotA.id);
          const asgnA = assignments[keyA];
          if (!pA || !asgnA || lockedCellKeys.has(keyA)) continue;
          const subjA = subjects.find((s) => s.id === asgnA.subjectId);
          if (!subjA || subjA.isDoublePeriod || isPlacementLockedSubject(subjA, allPlacementRules)) continue;

          let rotated = false;
          for (let j = 0; j < daySlots.length && !rotated; j++) {
            if (j === i) continue;
            const slotB = daySlots[j];
            const pB = Number(slotB.period || 0);
            const keyB = createCellKey(section.id, slotB.id);
            const asgnB = assignments[keyB];
            if (!pB || !asgnB || lockedCellKeys.has(keyB) || asgnB.subjectId === asgnA.subjectId) continue;
            const subjB = subjects.find((s) => s.id === asgnB.subjectId);
            if (!subjB || subjB.isDoublePeriod || isPlacementLockedSubject(subjB, allPlacementRules)) continue;

            for (let k = 0; k < daySlots.length && !rotated; k++) {
              if (k === i || k === j) continue;
              const slotC = daySlots[k];
              const pC = Number(slotC.period || 0);
              const keyC = createCellKey(section.id, slotC.id);
              const asgnC = assignments[keyC];
              if (!pC || !asgnC || lockedCellKeys.has(keyC) || asgnC.subjectId === asgnA.subjectId || asgnC.subjectId === asgnB.subjectId) continue;
              const subjC = subjects.find((s) => s.id === asgnC.subjectId);
              if (!subjC || subjC.isDoublePeriod || isPlacementLockedSubject(subjC, allPlacementRules)) continue;

              const cA = subjPeriodCounts.get(subjA.id) || new Map();
              const cB = subjPeriodCounts.get(subjB.id) || new Map();
              const cC = subjPeriodCounts.get(subjC.id) || new Map();
              const beforeScore = ((cA.get(pA) || 1) - 1) + ((cB.get(pB) || 1) - 1) + ((cC.get(pC) || 1) - 1);
              const afterScore = (cA.get(pB) || 0) + (cB.get(pC) || 0) + (cC.get(pA) || 0);
              if (afterScore <= beforeScore) continue;

              if (
                isSubjectRestrictedForSlot(subjA, slotB, config.constraints, config, scheduleType, { section, assignments, slotsById: slotsByIdForSolver, subjectsById: subjectsByIdForSolver, excludeCellKey: keyA }) ||
                isSubjectRestrictedForSlot(subjB, slotC, config.constraints, config, scheduleType, { section, assignments, slotsById: slotsByIdForSolver, subjectsById: subjectsByIdForSolver, excludeCellKey: keyB }) ||
                isSubjectRestrictedForSlot(subjC, slotA, config.constraints, config, scheduleType, { section, assignments, slotsById: slotsByIdForSolver, subjectsById: subjectsByIdForSolver, excludeCellKey: keyC })
              ) {
                continue;
              }

              const tA = collectAssignmentTeacherIds(asgnA);
              const tB = collectAssignmentTeacherIds(asgnB);
              const tC = collectAssignmentTeacherIds(asgnC);
              tA.forEach((id) => teacherBusyBySlot.get(id)?.delete(slotA.id));
              tB.forEach((id) => teacherBusyBySlot.get(id)?.delete(slotB.id));
              tC.forEach((id) => teacherBusyBySlot.get(id)?.delete(slotC.id));

              const ok =
                canAllAssignmentTeachersMoveToSlot(asgnA, subjA, section, slotB) &&
                canAllAssignmentTeachersMoveToSlot(asgnB, subjB, section, slotC) &&
                canAllAssignmentTeachersMoveToSlot(asgnC, subjC, section, slotA);

              if (ok) {
                assignments[keyB] = { ...asgnA, updatedAt: new Date().toISOString() };
                assignments[keyC] = { ...asgnB, updatedAt: new Date().toISOString() };
                assignments[keyA] = { ...asgnC, updatedAt: new Date().toISOString() };
                tA.forEach((id) => { const m = teacherBusyBySlot.get(id) || new Map(); m.set(slotB.id, section.id); teacherBusyBySlot.set(id, m); });
                tB.forEach((id) => { const m = teacherBusyBySlot.get(id) || new Map(); m.set(slotC.id, section.id); teacherBusyBySlot.set(id, m); });
                tC.forEach((id) => { const m = teacherBusyBySlot.get(id) || new Map(); m.set(slotA.id, section.id); teacherBusyBySlot.set(id, m); });
                cA.set(pA, Math.max(0, (cA.get(pA) || 1) - 1)); cA.set(pB, (cA.get(pB) || 0) + 1);
                cB.set(pB, Math.max(0, (cB.get(pB) || 1) - 1)); cB.set(pC, (cB.get(pC) || 0) + 1);
                cC.set(pC, Math.max(0, (cC.get(pC) || 1) - 1)); cC.set(pA, (cC.get(pA) || 0) + 1);
                swappedAny = true;
                rotated = true;
              } else {
                tA.forEach((id) => { const m = teacherBusyBySlot.get(id) || new Map(); m.set(slotA.id, section.id); teacherBusyBySlot.set(id, m); });
                tB.forEach((id) => { const m = teacherBusyBySlot.get(id) || new Map(); m.set(slotB.id, section.id); teacherBusyBySlot.set(id, m); });
                tC.forEach((id) => { const m = teacherBusyBySlot.get(id) || new Map(); m.set(slotC.id, section.id); teacherBusyBySlot.set(id, m); });
              }
            }
          }
        }
      });
    });

    if (!swappedAny) break;
  }

  // ==========================================
  // PASS 5: DYNAMIC LAST AVAILABLE PERIOD PLACEMENT
  // ==========================================
  // Runs after compaction & horizontal alignment so subjects locked to "last"
  // land strictly in each section-day's first open period immediately after its
  // final non-last class (zero empty gaps before it, zero non-last classes after it).
  const levelConfigForLast = scheduleType === "jhs" ? config?.jhs : config?.shs;
  const activeDaysForLast = extractDaysFromLevelConfig(levelConfigForLast)?.daySequence || [];
  const baseDaysForLast = activeDaysForLast.length > 0 ? activeDaysForLast : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];

  sectionContexts.forEach((ctx) => {
    const lastSubjects = ctx.remainingHours
      .filter((s) => s.remaining > 0 && isDynamicLastPeriodSubject(s, allPlacementRules))
      .sort((a, b) => {
        const aDayLocked = a.preferredDay && a.preferredDay !== "any" ? 1 : 0;
        const bDayLocked = b.preferredDay && b.preferredDay !== "any" ? 1 : 0;
        if (aDayLocked !== bDayLocked) return bDayLocked - aDayLocked;
        return b.required - a.required;
      });

    if (lastSubjects.length === 0) return;

    const getCountOnDayInAssignments = (subjId, day) =>
      Object.entries(assignments).reduce((count, [ck, asgn]) => {
        const [secId, sId] = splitCellKey(ck);
        if (secId !== ctx.section.id || asgn?.subjectId !== subjId) return count;
        return slotsByIdForSolver.get(sId)?.day === day ? count + 1 : count;
      }, 0);

    lastSubjects.forEach((lastSubj) => {
      const maxPerDay = getSubjectMaxPerDay(lastSubj, baseDaysForLast.length, lastSubj.required);

      while (lastSubj.remaining > 0) {
        const prefDay = lastSubj.preferredDay && lastSubj.preferredDay !== "any" ? lastSubj.preferredDay : null;
        const candidateDays = (prefDay
          ? baseDaysForLast.filter((d) => d === prefDay)
          : baseDaysForLast.slice()
        ).filter((d) => getCountOnDayInAssignments(lastSubj.id, d) < maxPerDay);

        if (candidateDays.length === 0) break;

        if (!prefDay && candidateDays.length > 1) {
          candidateDays.sort((dayA, dayB) => {
            const maxA = getSectionDayMaxPeriod(ctx.section, dayA, scheduleType, config);
            const maxB = getSectionDayMaxPeriod(ctx.section, dayB, scheduleType, config);
            const infoA = getDynamicLastPeriodInfo({
              sectionId: ctx.section.id,
              day: dayA,
              assignments,
              slotsById: slotsByIdForSolver,
              subjectsById: subjectsByIdForSolver,
              placementRules: allPlacementRules,
              dayMaxPeriod: maxA,
            });
            const infoB = getDynamicLastPeriodInfo({
              sectionId: ctx.section.id,
              day: dayB,
              assignments,
              slotsById: slotsByIdForSolver,
              subjectsById: subjectsByIdForSolver,
              placementRules: allPlacementRules,
              dayMaxPeriod: maxB,
            });
            if (infoA.isDayFull !== infoB.isDayFull) return infoA.isDayFull ? 1 : -1;
            if (infoA.otherLastPeriods.length !== infoB.otherLastPeriods.length) {
              return infoA.otherLastPeriods.length - infoB.otherLastPeriods.length;
            }
            return infoA.expectedPeriod - infoB.expectedPeriod;
          });
        }

        let placed = false;

        // 5A. Direct placement at each candidate day's Last Available Period
        for (const day of candidateDays) {
          const dayMax = getSectionDayMaxPeriod(ctx.section, day, scheduleType, config);
          const info = getDynamicLastPeriodInfo({
            sectionId: ctx.section.id,
            day,
            assignments,
            slotsById: slotsByIdForSolver,
            subjectsById: subjectsByIdForSolver,
            placementRules: allPlacementRules,
            dayMaxPeriod: dayMax,
          });
          if (info.isDayFull) continue;

          const targetSlot = ctx.validSlots.find((s) => s.day === day && Number(s.period) === info.expectedPeriod);
          if (!targetSlot) continue;
          if (assignments[createCellKey(ctx.section.id, targetSlot.id)]) continue;
          if (matchesRestrictedPeriod(targetSlot, getSubjectRestrictedPeriods(lastSubj.id, effectiveConstraints))) {
            continue;
          }

          const teacher =
            ctx.findBestTeacherForSlot(lastSubj, targetSlot, false, false) ||
            ctx.findBestTeacherForSlot(lastSubj, targetSlot, false, true) ||
            ctx.findBestTeacherForSlot(lastSubj, targetSlot, true, true);
          if (teacher) {
            ctx.commitSlotAssignment(lastSubj, teacher, targetSlot);
            placed = true;
            break;
          }
        }

        if (placed) continue;

        // 5B. Full-day relocation / shift fallback to free Last Available Period or find an open teacher slot
        const pickTeacherInPass5 = (targetSlot, simAssignments) => {
          const simBusyMap = buildTeacherBusyMap(simAssignments, sectionsByIdForSolver, slotsByIdForSolver);
          if (isSubjectMultiTeacher(lastSubj)) {
            const br = selectBreakoutTeachersForSlot({
              subject: lastSubj,
              section: ctx.section,
              slot: targetSlot,
              activeTeachers,
              teacherBusyBySlot: simBusyMap,
              teacherLoad,
              config,
              allowLoadCapOverflow: true,
            });
            if (br?.isComplete && Array.isArray(br.chosenStreams) && br.chosenStreams.length > 0) {
              const validChosen = br.chosenStreams.filter((cs) => Boolean(cs.teacherObj));
              const primary = validChosen[0]?.teacherObj || null;
              if (primary) {
                return {
                  teacher: primary,
                  coTeacherIds: validChosen.map((cs) => cs.teacherId).filter((id) => id && id !== primary.id),
                  breakoutAssignments: br.chosenStreams.map((cs) => ({
                    stream: cs.stream,
                    teacherId: cs.teacherId || "",
                    teacherName: cs.teacherName || "",
                  })),
                  breakoutNote: br.chosenStreams
                    .map((b) => `${String(b.stream || "Stream").toUpperCase()} – ${b.teacherName || "Unassigned"}`)
                    .join("; "),
                };
              }
            }
            return null;
          }

          const boundTeacher = ctx.sectionTeacherMap.get(lastSubj.id) || null;
          if (
            boundTeacher &&
            isTeacherEligible({
              teacher: boundTeacher,
              subject: lastSubj,
              section: ctx.section,
              slot: targetSlot,
              constraints: effectiveConstraints,
              teacherBusyBySlot: simBusyMap,
              excludedSectionId: ctx.section.id,
            })
          ) {
            return { teacher: boundTeacher };
          }

          const rawEligible = activeTeachers.filter((t) =>
            isTeacherEligible({
              teacher: t,
              subject: lastSubj,
              section: ctx.section,
              slot: targetSlot,
              constraints: effectiveConstraints,
              teacherBusyBySlot: simBusyMap,
              excludedSectionId: ctx.section.id,
            })
          );
          const sorted = sortTeacherCandidates(rawEligible, lastSubj);
          return sorted[0] ? { teacher: sorted[0] } : null;
        };

        const plan = computeDynamicLastPlacementPlan({
          section: ctx.section,
          targetSubject: lastSubj,
          candidateDays,
          assignments,
          validSectionSlots: ctx.validSlots,
          slotsById: slotsByIdForSolver,
          subjectsById: subjectsByIdForSolver,
          sectionsById: sectionsByIdForSolver,
          facultyById: facultyByIdForSolver,
          activeTeachers,
          config,
          scheduleType,
          reservedLastSlotsByDay: ctx.reservedLastSlotsByDay,
          customTeacherPicker: pickTeacherInPass5,
        });

        const sectionLockedEntries = lockedEntriesBySection.get(ctx.section.id) || [];
        const preservesLockedCells = sectionLockedEntries.every((entry) => {
          const nextAsgn = plan?.nextAssignments?.[entry.cellKey];
          return (
            Boolean(nextAsgn) &&
            nextAsgn.subjectId === entry.asgn.subjectId &&
            nextAsgn.teacherId === entry.asgn.teacherId
          );
        });

        if (plan?.nextAssignments && preservesLockedCells) {
          Object.keys(assignments).forEach((ck) => {
            const [secId, sId] = splitCellKey(ck);
            if (secId === ctx.section.id) {
              collectAssignmentTeacherIds(assignments[ck]).forEach((tId) => {
                teacherBusyBySlot.get(tId)?.delete(sId);
              });
              delete assignments[ck];
            }
          });
          Object.entries(plan.nextAssignments).forEach(([ck, asgn]) => {
            const [secId, sId] = splitCellKey(ck);
            if (secId === ctx.section.id) {
              const lockedMatch = lockedCellKeys.has(ck) ? lockedAssignments?.[ck] : null;
              assignments[ck] = lockedMatch ? { ...lockedMatch } : asgn;
              collectAssignmentTeacherIds(asgn).forEach((tId) => {
                const bMap = teacherBusyBySlot.get(tId) || new Map();
                bMap.set(sId, ctx.section.id);
                teacherBusyBySlot.set(tId, bMap);
              });
            }
          });
          collectAssignmentTeacherIds({
            teacherId: plan.teacher?.id,
            coTeacherIds: plan.pickedInfo?.coTeacherIds,
          }).forEach((tId) => {
            teacherLoad.set(tId, (teacherLoad.get(tId) || 0) + 1);
          });
          if (!ctx.sectionTeacherMap.has(lastSubj.id) && plan.teacher && !isSubjectMultiTeacher(lastSubj)) {
            ctx.sectionTeacherMap.set(lastSubj.id, plan.teacher);
          }
          lastSubj.remaining -= 1;
          placed = true;
        }

        if (!placed) break;
      }
    });
  });

  // ==========================================
  // PASS 5.5: POST-LAST-PERIOD CONTINUITY & HOLE CLEANUP
  // ==========================================
  unifySplitSectionTeachers();
  compactSectionHoles({ preserveDynamicLast: true });

  // ==========================================
  // PASS 6: POST-PLACEMENT WHOLE-BUNDLE LOAD-EVENING REBALANCE SWEEP
  // ==========================================
  // Safely transfers whole non-locked, non-advisory section-subject bundles from overloaded
  // or disproportionately heavy teachers to qualified peers with lower utilization headroom,
  // preserving section-teacher continuity and horizontal alignment while reducing overload.
  (() => {
    const rbTeacherLoad = new Map(activeTeachers.map((t) => [t.id, siblingTeacherPeriods.get(t.id) || 0]));
    const rbTeacherBusy = new Map();
    const rbTeacherPreps = new Map(activeTeachers.map((t) => [t.id, new Set()]));
    const absorbHgpSet = new Set(siblingAbsorbedHgpSet);

    matchedSiblings.forEach((sib) => {
      Object.entries(sib.assignments || {}).forEach(([ck, asgn]) => {
        if (!asgn || !asgn.subjectId) return;
        const [, sibSlotId] = splitCellKey(ck);
        const targetSlot = slotsByIdForSolver.get(sibSlotId);
        const subjObj = subjectsByIdForSolver.get(asgn.subjectId);
        collectAssignmentTeacherIds(asgn).forEach((tId) => {
          if (targetSlot) {
            const bm = rbTeacherBusy.get(tId) || new Map();
            bm.set(targetSlot.id, "sibling");
            rbTeacherBusy.set(tId, bm);
          }
          if (subjObj && !isHomeroomOrAdvisorySubject(subjObj)) {
            const ps = rbTeacherPreps.get(tId) || new Set();
            ps.add(getSubjectPreparationKey(subjObj, { grade: asgn.grade || subjObj.gradeLevel }));
            rbTeacherPreps.set(tId, ps);
          }
        });
      });
    });

    const bundlesByKey = new Map();
    const lockedBundleKeys = new Set();
    Object.entries(assignments).forEach(([cellKey, asgn]) => {
      if (!asgn || !asgn.subjectId || !asgn.teacherId) return;
      const [secId, slotId] = splitCellKey(cellKey);
      const sec = sectionsByIdForSolver.get(secId);
      const slot = slotsByIdForSolver.get(slotId);
      const subj = subjectsByIdForSolver.get(asgn.subjectId);
      if (!sec || !slot || !subj) return;

      const isHgp = isHomeroomOrAdvisorySubject(subj);
      collectAssignmentTeacherIds(asgn).forEach((tId) => {
        const bm = rbTeacherBusy.get(tId) || new Map();
        bm.set(slotId, secId);
        rbTeacherBusy.set(tId, bm);

        if (isHgp && !absorbHgpSet.has(tId)) {
          absorbHgpSet.add(tId);
          return;
        }
        rbTeacherLoad.set(tId, (rbTeacherLoad.get(tId) || 0) + 1);
        if (!isHgp) {
          const ps = rbTeacherPreps.get(tId) || new Set();
          ps.add(getSubjectPreparationKey(subj, sec));
          rbTeacherPreps.set(tId, ps);
        }
      });

      const bKey = `${secId}::${subj.id}`;
      if (lockedCellKeys.has(cellKey)) {
        lockedBundleKeys.add(bKey);
        return;
      }
      if (isHgp || isSubjectMultiTeacher(subj) || subj.defaultTeacherId) {
        return;
      }
      if (!bundlesByKey.has(bKey)) {
        bundlesByKey.set(bKey, {
          key: bKey,
          section: sec,
          subject: subj,
          teacherId: asgn.teacherId,
          cellKeys: [],
          slots: [],
          hasLockedCell: false,
        });
      }
      const bundle = bundlesByKey.get(bKey);
      bundle.cellKeys.push(cellKey);
      bundle.slots.push(slot);
      if (bundle.teacherId !== asgn.teacherId) {
        bundle.mixedTeacher = true;
      }
    });

    const minBalancedFloorPeriods = Math.max(1, Math.round(MIN_BALANCED_HOURS / Math.max(0.5, periodHours)));
    const enforcePreps = effectiveConstraints.enforceMaxPreparations !== false;
    const maxPreps = Number(effectiveConstraints.maxDistinctPreparations) || 3;

    const cleanBundles = Array.from(bundlesByKey.values()).filter(
      (b) => !b.mixedTeacher && b.cellKeys.length > 0 && !b.hasLockedCell && !lockedBundleKeys.has(b.key)
    );

    let swapsPerformed = 0;
    const MAX_REBALANCE_SWAPS = 25;

    for (let pass = 0; pass < MAX_REBALANCE_SWAPS; pass++) {
      let bestMove = null;
      let bestGain = 0;

      for (const bundle of cleanBundles) {
        const curTeacher = facultyByIdForSolver.get(bundle.teacherId);
        if (!curTeacher) continue;
        const curLoad = rbTeacherLoad.get(curTeacher.id) || 0;
        const curCap = getTeacherEffectiveCap(curTeacher);
        const curUtil = curLoad / Math.max(1, curCap);
        const count = bundle.cellKeys.length;
        const isOverloaded = curLoad > curCap;

        if (!isOverloaded && disciplineRegimeMap.get(getOfferingDiscipline(bundle.subject)) === "surplus") continue;
        if (!isOverloaded && curLoad - count < minBalancedFloorPeriods) continue;

        const curTier = getTeacherExpertiseTier(curTeacher, bundle.subject);
        const prepKey = getSubjectPreparationKey(bundle.subject, bundle.section);

        for (const cand of activeTeachers) {
          if (cand.id === curTeacher.id || cand.active === false) continue;
          const candLoad = rbTeacherLoad.get(cand.id) || 0;
          const candCap = getTeacherEffectiveCap(cand);
          if (candLoad + count > candCap) continue;

          // Never wake an intentionally sidelined 0-load teacher merely to even out non-overloaded peers
          if (!isOverloaded && candLoad === 0) {
            continue;
          }

          const candTier = getTeacherExpertiseTier(cand, bundle.subject);
          if (!isOverloaded && candTier < curTier) continue;
          if (isOverloaded && candTier < 1 && !doesTeacherMatchSubject(cand, bundle.subject)) continue;

          const candPreps = rbTeacherPreps.get(cand.id) || new Set();
          if (enforcePreps && !isOverloaded && !candPreps.has(prepKey) && candPreps.size >= maxPreps) {
            continue;
          }

          const allSlotsEligible = bundle.slots.every((s) =>
            isTeacherEligible({
              teacher: cand,
              subject: bundle.subject,
              section: bundle.section,
              slot: s,
              constraints: effectiveConstraints,
              teacherBusyBySlot: rbTeacherBusy,
              excludedSectionId: bundle.section.id,
            })
          );
          if (!allSlotsEligible) continue;

          const candUtil = candLoad / Math.max(1, candCap);
          const newCurUtil = (curLoad - count) / Math.max(1, curCap);
          const newCandUtil = (candLoad + count) / Math.max(1, candCap);

          const oldSpread = Math.abs(curUtil - candUtil);
          const newSpread = Math.abs(newCurUtil - newCandUtil);
          const spreadGain = oldSpread - newSpread;

          if (isOverloaded || (curUtil - candUtil >= 0.22 && spreadGain > 0.08)) {
            const score = (isOverloaded ? 10 : 0) + spreadGain + (candTier >= 3 ? 0.05 : 0);
            if (score > bestGain) {
              bestGain = score;
              bestMove = { bundle, fromTeacher: curTeacher, toTeacher: cand, prepKey };
            }
          }
        }
      }

      if (!bestMove) break;

      const { bundle, fromTeacher, toTeacher, prepKey } = bestMove;
      const count = bundle.cellKeys.length;
      bundle.cellKeys.forEach((ck, idx) => {
        const slot = bundle.slots[idx];
        const prevAsgn = assignments[ck];
        assignments[ck] = {
          ...prevAsgn,
          teacherId: toTeacher.id,
          teacherName: toTeacher.name || "",
        };
        rbTeacherBusy.get(fromTeacher.id)?.delete(slot.id);
        const bmTo = rbTeacherBusy.get(toTeacher.id) || new Map();
        bmTo.set(slot.id, bundle.section.id);
        rbTeacherBusy.set(toTeacher.id, bmTo);
      });
      bundle.teacherId = toTeacher.id;
      rbTeacherLoad.set(fromTeacher.id, Math.max(0, (rbTeacherLoad.get(fromTeacher.id) || 0) - count));
      rbTeacherLoad.set(toTeacher.id, (rbTeacherLoad.get(toTeacher.id) || 0) + count);
      const toPreps = rbTeacherPreps.get(toTeacher.id) || new Set();
      toPreps.add(prepKey);
      rbTeacherPreps.set(toTeacher.id, toPreps);
      swapsPerformed += 1;
    }

    if (swapsPerformed > 0) {
      departmentPolicySummary.push({
        discipline: "Load-Evening Rebalance (Pass 6)",
        cohortSubjectCount: swapsPerformed,
        regime: "healthy",
        teacherCount: activeTeachers.length,
        demandHours: 0,
        avgHours: 0,
        avgCapHours: 0,
      });
    }
  })();

  // Final unmet subject quota check after Pass 1-6 have completed
  sectionContexts.forEach((ctx) => {
    const unmetSubjects = ctx.remainingHours.filter((subject) => subject.remaining > 0);
    unmetSubjects.forEach((subject) => {
      const assignedCount = subject.required - subject.remaining;
      pushConflict(
        `${ctx.sectionLabel}: ${subject.subjectName} has ${assignedCount} of ${subject.required} required recurring daily period(s) assigned.`
      );
    });
  });

  const evaluation = evaluateSchedule({
    assignments,
    sections,
    slots,
    subjects,
    teachers: activeTeachers,
    scheduleType,
    config,
    siblingSchedules,
  });

  return {
    id: `draft-${Date.now()}`,
    scheduleType,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    assignments,
    conflicts: Array.from(new Set([...conflicts, ...evaluation.conflicts])),
    conflictDetails: mergeConflictDetails(Array.from(conflictDetailByKey.values()), evaluation.conflictDetails),
    teacherLoadPercent: evaluation.teacherLoadPercent,
    departmentPolicySummary,
    status: "draft",
  };
}

export function evaluateSchedule({ assignments, sections, slots, subjects, teachers, scheduleType, config, siblingSchedules = null }) {
  if (!assignments || Object.keys(assignments).length === 0) {
    return {
      conflicts: [],
      conflictDetails: [],
      teacherLoadPercent: {},
    };
  }

  const sectionsById = new Map(sections.map((section) => [section.id, section]));
  const slotsById = new Map(slots.map((slot) => [slot.id, slot]));
  const subjectsById = new Map(subjects.map((subject) => [subject.id, subject]));
  const teachersById = new Map(teachers.map((teacher) => [teacher.id, teacher]));

  const teacherSlotMap = new Map();
  const conflicts = [];
  const conflictDetails = [];
  const conflictDetailKeys = new Set();
  const evalLevelKey = scheduleType === "jhs" ? "jhs" : "shs";
  const evalBellInfo = extractBellInfoFromLevelConfig(config?.[evalLevelKey] || {}, evalLevelKey);
  const sectionSubjectUsage = new Map();
  const sectionSpecializedSubjectUsage = new Map();

  const pushConflict = (message, cellKeys = []) => {
    const normalizedMessage = sanitizeText(message);
    if (!normalizedMessage) {
      return;
    }

    const normalizedCellKeys = normalizeStringArray(cellKeys);
    const detailKey = `${normalizedMessage}::${[...normalizedCellKeys].sort().join("|")}`;

    if (conflictDetailKeys.has(detailKey)) {
      return;
    }

    conflictDetailKeys.add(detailKey);
    conflicts.push(normalizedMessage);
    conflictDetails.push({
      message: normalizedMessage,
      cellKeys: normalizedCellKeys,
    });
  };

  // First pass: gather all teacher-slot assignments
  const teacherSlotAssignments = new Map(); // teacherId -> slotId -> [{ sectionId, cellKey }]

  Object.entries(assignments || {}).forEach(([cellKey, assignment]) => {
    const [sectionId, slotId] = splitCellKey(cellKey);
    if (!assignment) return;

    const assignedTeacherIds = [];
    if (assignment.teacherId) assignedTeacherIds.push(assignment.teacherId);
    if (Array.isArray(assignment.coTeacherIds)) {
      assignment.coTeacherIds.forEach((id) => {
        if (id && !assignedTeacherIds.includes(id)) assignedTeacherIds.push(id);
      });
    }
    if (Array.isArray(assignment.breakoutAssignments)) {
      assignment.breakoutAssignments.forEach((b) => {
        if (b?.teacherId && !assignedTeacherIds.includes(b.teacherId)) assignedTeacherIds.push(b.teacherId);
      });
    }

    assignedTeacherIds.forEach((teacherId) => {
      if (!teacherSlotAssignments.has(teacherId)) teacherSlotAssignments.set(teacherId, new Map());
      const slotMap = teacherSlotAssignments.get(teacherId);
      if (!slotMap.has(slotId)) slotMap.set(slotId, []);
      slotMap.get(slotId).push({ sectionId, cellKey });
    });
  });

  // Second pass: process assignments and detect conflicts
  Object.entries(assignments || {}).forEach(([cellKey, assignment]) => {
    const [sectionId, slotId] = splitCellKey(cellKey);
    const section = sectionsById.get(sectionId);
    const slot = slotsById.get(slotId);
    const subject = subjectsById.get(assignment.subjectId);
    const teacher = teachersById.get(assignment.teacherId);
    const currentCellKey = createCellKey(sectionId, slotId);

    if (!section || !slot || !subject || !teacher) {
      pushConflict(`Invalid assignment reference in ${cellKey}.`, [cellKey]);
      return;
    }

    if (!isSlotValidForSection(section, slot, scheduleType, config)) {
      pushConflict(`${section.name} ${formatDayPeriodOrdinalLabel(slot)}: period not valid for section settings.`, [currentCellKey]);
    }

    const allAssignedTeacherIdsInCell = [assignment.teacherId];
    if (Array.isArray(assignment.coTeacherIds)) {
      assignment.coTeacherIds.forEach((id) => {
        if (id && !allAssignedTeacherIdsInCell.includes(id)) allAssignedTeacherIdsInCell.push(id);
      });
    }
    if (Array.isArray(assignment.breakoutAssignments)) {
      assignment.breakoutAssignments.forEach((b) => {
        if (b?.teacherId && !allAssignedTeacherIdsInCell.includes(b.teacherId)) {
          allAssignedTeacherIdsInCell.push(b.teacherId);
        }
      });
    }

    // Multi-teacher / joined subject completeness validation
    if (isSubjectMultiTeacher(subject)) {
      const configuredStreams = getSubjectBreakoutStreams(subject, config);
      const requiredCount = configuredStreams.length;
      const validDistinctCount = allAssignedTeacherIdsInCell.filter((tId) => teachersById.has(tId)).length;
      const missingStreamNames = [];

      for (let sIdx = 0; sIdx < requiredCount; sIdx++) {
        const streamEntry = Array.isArray(assignment.breakoutAssignments)
          ? assignment.breakoutAssignments[sIdx]
          : null;
        const fallbackId =
          sIdx === 0
            ? assignment.teacherId
            : Array.isArray(assignment.coTeacherIds)
            ? assignment.coTeacherIds[sIdx - 1]
            : "";
        const resolvedId = streamEntry?.teacherId || fallbackId || "";
        if (!resolvedId || !teachersById.has(resolvedId)) {
          missingStreamNames.push(configuredStreams[sIdx]?.name || `Stream ${sIdx + 1}`);
        }
      }

      if (validDistinctCount < requiredCount || missingStreamNames.length > 0) {
        const missingDetail =
          missingStreamNames.length > 0 ? ` (missing: ${missingStreamNames.join(", ")})` : "";
        pushConflict(
          `${section.name} ${formatDayPeriodOrdinalLabel(slot)}: ${formatSubjectDisplayName(subject)} requires ${requiredCount} teachers, but only ${validDistinctCount} of ${requiredCount} assigned${missingDetail}.`,
          [currentCellKey]
        );
      }
    }

    const slotOrdinalLabel = formatDayPeriodOrdinalLabel(slot);

    allAssignedTeacherIdsInCell.forEach((tId) => {
      const tObj = teachersById.get(tId);
      if (!tObj) return;
      const tRestricted = getTeacherRestrictedPeriods(tObj.id, config.constraints, tObj);
      const isTeacherRestricted = matchesRestrictedPeriod(slot, tRestricted);
      if (isTeacherRestricted) {
        pushConflict(`${section.name} ${slotOrdinalLabel}: ${tObj.name} is restricted for this period.`, [currentCellKey]);
      } else if (config.constraints.enforceUnavailablePeriods) {
        const unavailable = matchesUnavailablePeriod(slot, tObj.unavailablePeriods);
        if (unavailable) {
          pushConflict(`${section.name} ${slotOrdinalLabel}: ${tObj.name} is unavailable.`, [currentCellKey]);
        }
      }
    });

    const subjectRestrictedPeriods = getSubjectRestrictedPeriods(subject.id, config.constraints);
    if (matchesRestrictedPeriod(slot, subjectRestrictedPeriods)) {
      pushConflict(`${section.name} ${slotOrdinalLabel}: ${formatSubjectDisplayName(subject)} is restricted for this period.`, [currentCellKey]);
    }

    if (config.constraints.enforceExpertiseAndGradeMatch) {
      if (!doesTeacherMatchGrade(teacher, section.grade)) {
        pushConflict(`${section.name} ${slotOrdinalLabel}: ${teacher.name} does not match Grade ${section.grade}.`, [currentCellKey]);
      }

      if (!doesTeacherMatchSubject(teacher, subject) && !isSubjectMultiTeacher(subject)) {
        pushConflict(`${section.name} ${slotOrdinalLabel}: ${teacher.name} lacks subject expertise for ${formatSubjectDisplayName(subject)}.`, [currentCellKey]);
      }
    }

    // Subject eligibility check for section (strict grade exclusivity & program exclusivity like SP-STEM, SPA, SPJ)
    const eligibleSubjectsForSection = getSubjectsForSection(section, subjects, scheduleType);
    const isSubjectEligible = eligibleSubjectsForSection.some(
      (s) => s.id === subject.id || (s.subjectCode && subject.subjectCode && s.subjectCode.toUpperCase() === subject.subjectCode.toUpperCase())
    );
    if (!isSubjectEligible) {
      const subjectDesc = formatSubjectDisplayName(subject);
      const sectionDesc = `${section.name} (Grade ${section.grade} ${section.classification || "Regular"})`;
      pushConflict(
        `${sectionDesc} at ${slotOrdinalLabel}: ${subjectDesc} is not eligible for this section.`,
        [currentCellKey]
      );
    }

    // Multiple-booking detection across all assigned teachers (primary and co-teachers)
    if (config.constraints.enforceNoDoubleBooking) {
      allAssignedTeacherIdsInCell.forEach((tId) => {
        const slotMap = teacherSlotAssignments.get(tId);
        const assignmentsInSlot = slotMap ? slotMap.get(slot.id) : [];
        if (assignmentsInSlot && assignmentsInSlot.length > 1) {
          if (assignmentsInSlot[0].cellKey === cellKey) {
            const tObj = teachersById.get(tId);
            const tName = tObj?.name || tId;
            const sectionLabels = assignmentsInSlot.map(({ sectionId }) => {
              const sec = sectionsById.get(sectionId);
              return sec ? formatConflictSectionName(sec) : sectionId;
            });
            const involvedCellKeys = assignmentsInSlot.map(({ cellKey }) => cellKey);
            let conflictType = '';
            if (assignmentsInSlot.length === 2) {
              conflictType = 'double-booked';
            } else if (assignmentsInSlot.length === 3) {
              conflictType = 'triple-booked';
            } else {
              conflictType = 'multiple-booked';
            }
            pushConflict(
              `${tName} is ${conflictType} at ${formatDayPeriodOrdinalLabel(slot)} across sections: ${sectionLabels.join(", ")}.`,
              involvedCellKeys
            );
          }
        }
      });
    }

    // Intra-cell duplicate teacher detection for breakout streams (e.g. same teacher assigned to multiple SPA streams in 1 period)
    if (Array.isArray(assignment.breakoutAssignments) && assignment.breakoutAssignments.length > 1) {
      const seenStreamsByTeacher = new Map();
      assignment.breakoutAssignments.forEach((b) => {
        if (b?.teacherId) {
          if (seenStreamsByTeacher.has(b.teacherId)) {
            const firstStream = seenStreamsByTeacher.get(b.teacherId);
            const tObj = teachersById.get(b.teacherId);
            pushConflict(
              `${section.name} at ${formatDayPeriodOrdinalLabel(slot)}: ${tObj?.name || b.teacherId} is assigned to multiple streams (${firstStream} & ${b.stream}) during the same period.`,
              [currentCellKey]
            );
          } else {
            seenStreamsByTeacher.set(b.teacherId, b.stream);
          }
        }
      });
    }

    // DepEd DO 005, s. 2024: Class adviser's HGP period (1 period/wk) is absorbed in their 5.0h advising credit
    const isTeacherAdviser = Boolean(
      teacher.isClassAdviser ||
      (Array.isArray(teacher.ancillaryAssignments) && teacher.ancillaryAssignments.some((a) => String(a).toLowerCase().includes("adviser")))
    );
    const isAdvisoryHGP = isTeacherAdviser && isHomeroomOrAdvisorySubject(subject);
    if (!isAdvisoryHGP && allAssignedTeacherIdsInCell.length > 0) {
      // Load hours/minutes are computed downstream via computeUnifiedTeacherLoads
    }

    const sectionSubjects = sectionSubjectUsage.get(section.id) || new Map();
    const subjectCells = sectionSubjects.get(subject.id) || [];
    sectionSubjects.set(subject.id, [...subjectCells, currentCellKey]);
    sectionSubjectUsage.set(section.id, sectionSubjects);

    const sectionClassification = sanitizeText(section.classification).toLowerCase();
    const subjectType = sanitizeText(subject.subjectType).toLowerCase();
    const isSpecialSection =
      sectionClassification.includes("special") ||
      sectionClassification.includes("stem") ||
      sectionClassification.includes("spa") ||
      sectionClassification.includes("spj") ||
      sectionClassification.includes("ste");
    const isSpecializedSubject = subjectType === "specialized";

    if (isSpecialSection && isSpecializedSubject) {
      const specializedSubjects = sectionSpecializedSubjectUsage.get(section.id) || new Map();
      const specializedCells = specializedSubjects.get(subject.id) || [];
      specializedSubjects.set(subject.id, [...specializedCells, currentCellKey]);
      sectionSpecializedSubjectUsage.set(section.id, specializedSubjects);
    }
  });

  sectionSubjectUsage.forEach((subjectMap, sectionId) => {
    const section = sectionsById.get(sectionId);
    if (!section) {
      return;
    }

    const sectionLabel = formatConflictSectionName(section);
    const levelConfig = scheduleType === "jhs" ? config?.jhs : config?.shs;
    const activeDays = extractDaysFromLevelConfig(levelConfig)?.daySequence || [];
    const totalDaysCount = activeDays.length || 5;

    subjectMap.forEach((cellKeys, subjectId) => {
      if (!Array.isArray(cellKeys) || cellKeys.length === 0) {
        return;
      }

      const subject = subjectsById.get(subjectId);
      const classesPerWeek = parseBoundedNumber(subject?.classesPerWeek, 1, 12, 4);
      const subjectLabel = subject?.subjectName || subject?.subjectCode || subjectId;

      // Group assigned cell keys by day
      const cellsByDay = new Map();
      cellKeys.forEach((cellKey) => {
        const [, slotId] = splitCellKey(cellKey);
        const slot = slotsById.get(slotId);
        const day = slot?.day || "Monday";
        const existing = cellsByDay.get(day) || [];
        cellsByDay.set(day, [...existing, cellKey]);
      });

      const isDouble = Boolean(subject?.isDoublePeriod);
      const maxAllowedPerDay = isDouble ? 2 : (classesPerWeek > totalDaysCount ? Math.ceil(classesPerWeek / totalDaysCount) : 1);

      // 1. Same-day duplicate check: flag cells if assigned more times than maxAllowedPerDay on the same day
      cellsByDay.forEach((dayCellKeys, day) => {
        if (dayCellKeys.length > maxAllowedPerDay) {
          pushConflict(
            `${subjectLabel} is scheduled ${dayCellKeys.length} times on ${day} for ${sectionLabel} (max ${maxAllowedPerDay} per day).`,
            dayCellKeys
          );
        }
      });

      // 2. Weekly quota check: flag cells if total weekly assignments exceed subject's required classes per week
      if (cellKeys.length > classesPerWeek) {
        pushConflict(
          `${subjectLabel} has ${cellKeys.length} weekly periods assigned for ${sectionLabel}, exceeding required ${classesPerWeek} classes per week.`,
          cellKeys
        );
      }

      const allPlacementRules = getAllPlacementRules(config, scheduleType);
      const pRule = findPlacementRuleForSubject(subject, allPlacementRules);
      const effectiveSubj = pRule ? { ...subject, ...pRule } : (subject || {});

      // 3. Preferred Day Lock check
      if (effectiveSubj?.preferredDay && effectiveSubj.preferredDay !== "any") {
        cellKeys.forEach((cellKey) => {
          const [, slotId] = splitCellKey(cellKey);
          const slot = slotsById.get(slotId);
          if (slot && slot.day !== effectiveSubj.preferredDay) {
            pushConflict(
              `${subjectLabel} is scheduled on ${slot.day} for ${sectionLabel}, but is locked to ${effectiveSubj.preferredDay}.`,
              [cellKey]
            );
          }
        });
      }

      // 4. Preferred Period Slot Lock check
      if (effectiveSubj?.preferredPeriodSlot && effectiveSubj.preferredPeriodSlot !== "any") {
        const prefSlot = String(effectiveSubj.preferredPeriodSlot);
        cellKeys.forEach((cellKey) => {
          const [, slotId] = splitCellKey(cellKey);
          const slot = slotsById.get(slotId);
          if (slot) {
            const pNum = slot.period || extractPeriodNumberFromSlotOrLabel(slot);
            let isMismatch = false;
            let slotDesc = "";

            if (prefSlot.includes("-")) {
              const parts = prefSlot.split("-").map(Number);
              if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
                if (pNum < parts[0] || pNum > parts[1]) {
                  isMismatch = true;
                  slotDesc = `${formatPeriodOrdinalLabel({ period: parts[0] })} & ${formatPeriodOrdinalLabel({ period: parts[1] })}`;
                }
              }
            } else if (prefSlot === "first" || prefSlot === "1") {
              if (pNum !== 1) { isMismatch = true; slotDesc = "1st Period"; }
            } else if (prefSlot === "last") {
              const dayMax = getSectionDayMaxPeriod(section, slot.day, scheduleType, config, slot);
              const lastInfo = getDynamicLastPeriodInfo({
                sectionId: section.id,
                day: slot.day,
                assignments,
                slotsById,
                subjectsById,
                placementRules: allPlacementRules,
                excludeCellKey: cellKey,
                dayMaxPeriod: dayMax,
              });
              const combinedLastPeriods = Array.from(new Set([...lastInfo.otherLastPeriods, pNum])).sort((a, b) => a - b);
              const isContiguousAfterNonLast = combinedLastPeriods.every(
                (periodVal, idx) => periodVal === lastInfo.highestNonLast + 1 + idx
              );
              if (pNum > dayMax || pNum <= lastInfo.highestNonLast || !isContiguousAfterNonLast) {
                isMismatch = true;
                if (lastInfo.highestNonLast >= dayMax) {
                  slotDesc = `Last Available Period on ${slot.day} (${slot.day} is full at ${dayMax}/${dayMax} periods)`;
                } else {
                  const targetP = Math.min(dayMax, Math.max(1, lastInfo.expectedPeriod));
                  slotDesc = `Last Available Period (${formatPeriodOrdinalLabel({ period: targetP })} on ${slot.day})`;
                }
              }
            } else if (prefSlot === "morning") {
              const lunchP = config?.constraints?.lunchAfterPeriod || 4;
              if (pNum > lunchP) { isMismatch = true; slotDesc = `Morning Classes (1st Period – ${formatPeriodOrdinalLabel({ period: lunchP })})`; }
            } else if (prefSlot === "afternoon") {
              const lunchP = config?.constraints?.lunchAfterPeriod || 4;
              const maxP = getSectionDayMaxPeriod(section, slot.day, scheduleType, config, slot);
              if (pNum <= lunchP) { isMismatch = true; slotDesc = `Afternoon Classes (${formatPeriodOrdinalLabel({ period: lunchP + 1 })} – ${formatPeriodOrdinalLabel({ period: maxP })})`; }
            } else if (!isNaN(Number(prefSlot))) {
              if (pNum !== Number(prefSlot)) { isMismatch = true; slotDesc = formatPeriodOrdinalLabel({ period: Number(prefSlot) }); }
            }

            if (isMismatch) {
              pushConflict(
                `${subjectLabel} is scheduled on ${formatDayPeriodOrdinalLabel(slot)} for ${sectionLabel}, but is locked to ${slotDesc}.`,
                [cellKey]
              );
            }
          }
        });
      }

      // 5. Double Period Block check
      if (subject?.isDoublePeriod) {
        cellsByDay.forEach((dayCellKeys, day) => {
          if (dayCellKeys.length > 1) {
            const periodNums = dayCellKeys.map((cellKey) => {
              const [, slotId] = splitCellKey(cellKey);
              const slot = slotsById.get(slotId);
              return slot?.period || extractPeriodNumberFromSlotOrLabel(slot);
            }).sort((a, b) => a - b);

            let isConsecutive = false;
            for (let i = 0; i < periodNums.length - 1; i++) {
              if (periodNums[i + 1] - periodNums[i] === 1) {
                isConsecutive = true;
                break;
              }
            }

            if (!isConsecutive) {
              pushConflict(
                `${subjectLabel} requires a Double Period block for ${sectionLabel}, but is scheduled in non-consecutive periods on ${day}.`,
                dayCellKeys
              );
            }
          }
        });
      }
    });
  });

  // 5B. Reserved Locked-Slot Ownership Check:
  // If Subject B is occupying an exact locked slot reserved for Subject A (e.g. Monday 1st Period for HGP),
  // flag Subject B's cell immediately even if Subject B itself has no other restriction.
  const allPlacementRulesForReserved = getAllPlacementRules(config, scheduleType);
  sections.forEach((section) => {
    const sectionLabel = formatConflictSectionName(section);
    const validSlotsForSec = slots.filter((s) => isSlotValidForSection(section, s, scheduleType, config));
    const eligibleSubjectsForSection = getSubjectsForSection(section, subjects, scheduleType);

    eligibleSubjectsForSection.forEach((eligibleSubj) => {
      const exactLockedSlots = getExactLockedSlotsForSubject(eligibleSubj, validSlotsForSec, allPlacementRulesForReserved);
      if (exactLockedSlots.length === 0) return;
      const lockedLabel = eligibleSubj?.subjectName || eligibleSubj?.subjectCode || eligibleSubj.id;

      exactLockedSlots.forEach((lockedSlot) => {
        const ck = createCellKey(section.id, lockedSlot.id);
        const occ = assignments[ck];
        if (!occ || !occ.subjectId || occ.subjectId === eligibleSubj.id) return;

        const occSubj = subjectsById.get(occ.subjectId);
        const bothHgp =
          isHomeroomOrAdvisorySubject(eligibleSubj) &&
          (isHomeroomOrAdvisorySubject(occSubj) ||
            String(occ.subjectId || "") === "universal-hgp" ||
            String(occ.subjectCode || "").trim().toUpperCase() === "HGP");
        if (bothHgp) return;

        const occLabel = occSubj?.subjectName || occSubj?.subjectCode || occ.subjectId;
        const slotText = `${lockedSlot.day} ${formatPeriodOrdinalLabel(lockedSlot)}`;
        pushConflict(
          `${sectionLabel} ${slotText}: ${occLabel} is occupying ${slotText}, which is reserved for ${lockedLabel}.`,
          [ck]
        );
      });
    });
  });

  // 6. Weekly quota under-scheduled check: check ALL sections to ensure all required subjects have their required weekly periods
  sections.forEach((section) => {
    const sectionLabel = formatConflictSectionName(section);
    const subjectMap = sectionSubjectUsage.get(section.id) || new Map();
    const eligibleSubjectsForSection = getSubjectsForSection(section, subjects, scheduleType);
    eligibleSubjectsForSection.forEach((eligibleSubj) => {
      const required = parseBoundedNumber(eligibleSubj?.classesPerWeek, 1, 12, 4);
      const assignedCellKeys = subjectMap.get(eligibleSubj.id) || [];
      const assignedCount = assignedCellKeys.length;
      if (assignedCount < required) {
        const subjectLabel = eligibleSubj?.subjectName || eligibleSubj?.subjectCode || eligibleSubj.id;
        pushConflict(
          `${sectionLabel}: ${subjectLabel} has ${assignedCount} of ${required} required recurring daily period(s) assigned.`
        );
      }
    });
  });

  sectionSpecializedSubjectUsage.forEach((specializedMap, sectionId) => {
    if (specializedMap.size <= 1) {
      return;
    }

    const section = sectionsById.get(sectionId);
    if (!section) {
      return;
    }

    const sectionClassification = sanitizeText(section.classification).toLowerCase();
    // In DepEd curriculum:
    // - SP-STEM sections take multiple STEM specializations (ICT, Dev Reading, Env Science, Elem Algebra)
    // - SPA sections take both TLE and SPA Specialization
    // - SPJ sections take both ICT (SPJ) and Journalism
    // More generally, if all assigned specialized subjects are eligible curriculum subjects for this section, it is valid.
    const isStem = sectionClassification.includes("stem") || sectionClassification.includes("ste");
    if (isStem) {
      return;
    }
    const isSpa = sectionClassification.includes("spa");
    if (isSpa && specializedMap.size <= 2) {
      return;
    }
    const isSpj = sectionClassification.includes("spj");
    if (isSpj && specializedMap.size <= 2) {
      return;
    }

    const eligibleForSec = getSubjectsForSection(section, subjects, scheduleType);
    const eligibleIds = new Set(eligibleForSec.map((s) => s.id));
    const allAreEligibleCurriculum = Array.from(specializedMap.keys()).every((id) => eligibleIds.has(id));
    if (allAreEligibleCurriculum) {
      return;
    }

    const sectionLabel = formatConflictSectionName(section);

    const specializedSubjectLabels = Array.from(specializedMap.keys()).map((subjectId) => {
      const subject = subjectsById.get(subjectId);
      return subject?.subjectName || subject?.subjectCode || subjectId;
    });

    const allSpecializedCellKeys = Array.from(specializedMap.values()).flat();
    pushConflict(
      `${sectionLabel} has more than one specialized subject assigned (${specializedSubjectLabels.join(", ")}).`,
      allSpecializedCellKeys
    );
  });

  const teacherLoadPercent = {};
  const siblingEvalList = Array.isArray(siblingSchedules)
    ? siblingSchedules
    : siblingSchedules && typeof siblingSchedules === "object"
    ? [siblingSchedules]
    : [];
  const combinedEvalAssignments = [];
  Object.entries(assignments || {}).forEach(([cellKey, asgn]) => {
    if (!asgn) return;
    const [secId, slotId] = splitCellKey(cellKey);
    const slotObj = slotsById.get(slotId);
    combinedEvalAssignments.push({
      ...asgn,
      cellKey,
      sectionId: asgn.sectionId || secId,
      slotId: asgn.slotId || slotId,
      day: slotObj?.day || asgn.day || String(slotId || "").split(/[-_]/)[0],
      scheduleType,
    });
  });
  siblingEvalList.forEach((sib) => {
    if (!sib || !sib.assignments || (sib.scheduleType && sib.scheduleType === scheduleType)) return;
    const sibSlotsById = new Map((Array.isArray(sib.slots) ? sib.slots : []).map((s) => [s.id, s]));
    Object.entries(sib.assignments).forEach(([cellKey, asgn]) => {
      if (!asgn) return;
      const [secId, slotId] = splitCellKey(cellKey);
      const slotObj = sibSlotsById.get(slotId) || slotsById.get(slotId);
      combinedEvalAssignments.push({
        ...asgn,
        cellKey,
        sectionId: asgn.sectionId || secId,
        slotId: asgn.slotId || slotId,
        day: slotObj?.day || asgn.day || String(slotId || "").split(/[-_]/)[0],
        scheduleType: sib.scheduleType || (scheduleType === "jhs" ? "shs" : "jhs"),
      });
    });
  });

  const otherLevelKey = evalLevelKey === "jhs" ? "shs" : "jhs";
  const otherBellInfo = extractBellInfoFromLevelConfig(config?.[otherLevelKey] || {}, otherLevelKey);
  const { byId: unifiedLoadById } = computeUnifiedTeacherLoads({
    facultyList: teachers,
    assignments: combinedEvalAssignments,
    subjectsMap: subjectsById,
    jhsBellInfo: evalLevelKey === "jhs" ? evalBellInfo : otherBellInfo,
    shsBellInfo: evalLevelKey === "shs" ? evalBellInfo : otherBellInfo,
    defaultBellInfo: evalBellInfo,
  });

  const evalEffectiveConstraints = {
    ...(config?.constraints || {}),
    ...(config?.[evalLevelKey]?.constraints || {}),
  };
  const enforceOverloadConflict = evalEffectiveConstraints.enforceMaxLoadCap !== false;

  teachers.forEach((teacher) => {
    const loadRow = unifiedLoadById.get(String(teacher.id));
    teacherLoadPercent[teacher.id] = loadRow ? loadRow.percent : 0;

    if (
      enforceOverloadConflict &&
      loadRow &&
      loadRow.totalHours > loadRow.maxTeachingContactHours + 0.05
    ) {
      const tSlotMap = teacherSlotAssignments.get(teacher.id);
      const involvedCells = tSlotMap
        ? Array.from(tSlotMap.values()).flat().map((entry) => entry.cellKey)
        : [];
      pushConflict(
        `Workload Overload (RA 4670): ${teacher.name} has ${loadRow.totalHours}h credited load (${loadRow.classroomContactHours}h teaching + ${loadRow.advisoryCreditAdded}h ancillary), exceeding the ${loadRow.maxTeachingContactHours}h statutory limit.`,
        involvedCells
      );
    }
  });

  return {
    conflicts,
    conflictDetails,
    teacherLoadPercent,
  };
}

export function mergeConflictDetails(baseDetails, evaluationDetails) {
  const merged = new Map();

  [...(Array.isArray(baseDetails) ? baseDetails : []), ...(Array.isArray(evaluationDetails) ? evaluationDetails : [])].forEach((entry) => {
    const message = sanitizeText(entry?.message);
    if (!message) {
      return;
    }

    const cellKeys = normalizeStringArray(entry?.cellKeys);
    const key = `${message}::${[...cellKeys].sort().join("|")}`;
    if (!merged.has(key)) {
      merged.set(key, { message, cellKeys });
    }
  });

  return Array.from(merged.values());
}
