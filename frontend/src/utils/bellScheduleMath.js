/**
 * @file utils/bellScheduleMath.js
 * @module utils/bellScheduleMath
 * @description Single source of truth for blended Regular/Shortened bell math and DO 012/005 targets.
 */

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const CONFIG_STORAGE_KEY = "turotugma_schedule_configurations";

export function clampBellMinutes(value, fallback = 60) {
  const num = Number(value);
  if (!Number.isFinite(num) || num <= 0) return fallback;
  return Math.max(20, Math.min(120, Math.round(num)));
}

export function extractBellInfoFromLevelConfig(levelCfg = {}, schoolLevel = "jhs") {
  const isShs = String(schoolLevel || "").toLowerCase().includes("shs");
  const defaultRegDur = isShs ? 50 : 60;
  const defaultShortDur = 45;
  const defaultRegPeriods = isShs ? 7 : 8;
  const defaultShortPeriods = 6;

  const regDur = clampBellMinutes(
    levelCfg?.sessions?.regular?.duration ?? levelCfg?.periodMinutes?.regular ?? defaultRegDur,
    defaultRegDur
  );
  const shortDur = clampBellMinutes(
    levelCfg?.sessions?.shortened?.duration ?? levelCfg?.periodMinutes?.shortened ?? defaultShortDur,
    defaultShortDur
  );

  const regPeriodsRaw = Number(
    levelCfg?.sessions?.regular?.manualPeriodCount ??
      levelCfg?.periods?.regular ??
      levelCfg?.manualPeriodCount ??
      defaultRegPeriods
  );
  const shortPeriodsRaw = Number(
    levelCfg?.sessions?.shortened?.manualPeriodCount ??
      levelCfg?.periods?.shortened ??
      levelCfg?.periods?.special ??
      defaultShortPeriods
  );

  const regularPeriods = Number.isFinite(regPeriodsRaw)
    ? Math.max(1, Math.min(10, Math.round(regPeriodsRaw)))
    : defaultRegPeriods;
  const shortenedPeriods = Number.isFinite(shortPeriodsRaw)
    ? Math.max(1, Math.min(10, Math.round(shortPeriodsRaw)))
    : defaultShortPeriods;

  let dayAssignments = levelCfg?.dayAssignments;
  if (!dayAssignments || typeof dayAssignments !== "object") {
    const regArr = Array.isArray(levelCfg?.regularDays)
      ? levelCfg.regularDays
      : ["Monday", "Tuesday", "Wednesday", "Thursday"];
    const shortArr = Array.isArray(levelCfg?.shortenedDays) ? levelCfg.shortenedDays : ["Friday"];
    dayAssignments = {};
    WEEKDAYS.forEach((d) => {
      if (shortArr.includes(d)) dayAssignments[d] = "shortened";
      else if (regArr.includes(d)) dayAssignments[d] = "regular";
      else dayAssignments[d] = "off";
    });
  }

  const regularDays = WEEKDAYS.filter((d) => dayAssignments[d] === "regular");
  const shortenedDays = WEEKDAYS.filter((d) => dayAssignments[d] === "shortened");
  const activeDays = WEEKDAYS.filter((d) => dayAssignments[d] === "regular" || dayAssignments[d] === "shortened");

  const safeRegDays = activeDays.length > 0 ? regularDays : ["Monday", "Tuesday", "Wednesday", "Thursday"];
  const safeShortDays = activeDays.length > 0 ? shortenedDays : ["Friday"];
  const safeActiveDays = activeDays.length > 0 ? activeDays : WEEKDAYS;

  const weeklyBellCapacity =
    safeRegDays.length * regularPeriods + safeShortDays.length * shortenedPeriods;
  const totalWeeklyBellMinutes =
    safeRegDays.length * regularPeriods * regDur + safeShortDays.length * shortenedPeriods * shortDur;
  const avgSlotMinutes =
    weeklyBellCapacity > 0 ? totalWeeklyBellMinutes / weeklyBellCapacity : regDur;

  const shortDayShortLabel =
    safeShortDays.length === 1
      ? safeShortDays[0].slice(0, 3)
      : `${safeShortDays.length}d Short`;

  const bellSummaryLabel =
    safeShortDays.length > 0
      ? `${regDur}m Reg / ${shortDur}m ${shortDayShortLabel}`
      : `${regDur}m/period`;

  return {
    schoolLevel: isShs ? "shs" : "jhs",
    regularDuration: regDur,
    shortenedDuration: shortDur,
    regularPeriods,
    shortenedPeriods,
    dayAssignments,
    regularDays: safeRegDays,
    shortenedDays: safeShortDays,
    activeDays: safeActiveDays,
    weeklyBellCapacity,
    totalWeeklyBellMinutes,
    avgSlotMinutes,
    bellSummaryLabel,
    // Compatibility aliases
    duration: regDur,
    maxPeriodsPerDay: Math.min(10, Math.max(regularPeriods, shortenedPeriods)),
    weeklySlotCapacity: weeklyBellCapacity || 38,
  };
}

export function readStoredBellInfo(schoolLevel = "jhs") {
  const isShs = String(schoolLevel || "").toLowerCase().includes("shs");
  if (typeof window === "undefined") {
    return extractBellInfoFromLevelConfig({}, isShs ? "shs" : "jhs");
  }
  try {
    const raw = window.localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return extractBellInfoFromLevelConfig({}, isShs ? "shs" : "jhs");
    const parsed = JSON.parse(raw);
    const lvlCfg = parsed?.[isShs ? "shs" : "jhs"] || {};
    return extractBellInfoFromLevelConfig(lvlCfg, isShs ? "shs" : "jhs");
  } catch {
    return extractBellInfoFromLevelConfig({}, isShs ? "shs" : "jhs");
  }
}

export function getDepEdSubjectRule(sub, bellInfoOrDuration = 60) {
  const regDur =
    typeof bellInfoOrDuration === "object" && bellInfoOrDuration !== null
      ? clampBellMinutes(bellInfoOrDuration.regularDuration ?? bellInfoOrDuration.duration, 60)
      : clampBellMinutes(bellInfoOrDuration, 60);

  if (!sub) {
    return { tier: "do012_priority5", targetWeeklyMinutes: 225, label: "DepEd DO 012 Core" };
  }
  const lvl = String(sub.schoolLevel || sub.educationLevel || sub.level || "jhs").toLowerCase();
  const code = String(sub.subjectCode || "").trim().toUpperCase();
  const name = String(sub.subjectName || "").trim().toLowerCase();
  const scope = String(sub.programScope || "").toLowerCase();
  const subType = String(sub.subjectType || "").trim();

  if (lvl.includes("shs") || lvl.includes("senior")) {
    return code.startsWith("PEH")
      ? { tier: "shs_peh", targetWeeklyMinutes: 90, label: "SHS PEH" }
      : { tier: "shs_standard", targetWeeklyMinutes: 200, label: "SHS DO 017 Standard" };
  }
  if (code === "HGP" || code === "ARAL" || code === "DEVREAD" || subType === "Enrichment") {
    return {
      tier: "enrichment",
      targetWeeklyMinutes: 45,
      label: "DO 012 Guidance / Enrichment (45m/wk)",
    };
  }
  if (
    code === "ELEMALG" ||
    code === "ENVSCI" ||
    code === "ICT-STEM" ||
    (scope.includes("stem") && !scope.includes("spj"))
  ) {
    return {
      tier: "local_elective",
      targetWeeklyMinutes: 135,
      label: "DNHS Special Program Elective",
    };
  }

  const isPriority5 =
    code === "ENG" ||
    code === "MATH" ||
    code === "SCI" ||
    code === "VE" ||
    code === "ESP" ||
    code === "GMRC" ||
    name === "english" ||
    name === "mathematics" ||
    name === "science" ||
    name.includes("values education") ||
    name.includes("gmrc");

  if (isPriority5) {
    return {
      tier: "do012_priority5",
      targetWeeklyMinutes: 225,
      label: regDur >= 60 ? `DO 012 Core (4× at ${regDur}m Reg)` : `DO 012 Core (5× at ${regDur}m)`,
    };
  }

  if (regDur < 50) {
    return {
      tier: "do012_flex4",
      targetWeeklyMinutes: 225,
      label: `DO 012 Option A (5× at ${regDur}m)`,
    };
  }
  return {
    tier: "do012_flex4",
    targetWeeklyMinutes: 200,
    label: `DO 012 Option B (4× at ${regDur}m Reg)`,
  };
}

export function computeBlendedWeeklyMinutes(classesPerWeek, bellInfo, options = {}) {
  const classes = Math.max(0, Math.min(12, Math.round(Number(classesPerWeek) || 0)));
  const info =
    typeof bellInfo === "object" && bellInfo !== null
      ? bellInfo
      : extractBellInfoFromLevelConfig({ sessions: { regular: { duration: bellInfo || 60 }, shortened: { duration: bellInfo || 60 } } });

  const mult = options.isDoublePeriod ? 2 : 1;
  const regM = info.regularDuration * mult;
  const shortM = info.shortenedDuration * mult;

  if (classes === 0) {
    return { minWeeklyMins: 0, maxWeeklyMins: 0 };
  }

  const prefDay = String(options.preferredDay || "any");
  if (classes === 1 && prefDay && prefDay !== "any") {
    if (info.shortenedDays.includes(prefDay)) {
      return { minWeeklyMins: shortM, maxWeeklyMins: shortM };
    }
    if (info.regularDays.includes(prefDay)) {
      return { minWeeklyMins: regM, maxWeeklyMins: regM };
    }
  }

  const regDaysCount = info.regularDays.length;
  const shortDaysCount = info.shortenedDays.length;

  // Compute worst-case and best-case slot distribution (max 1 class per day unless > activeDays)
  const minShortSlots = Math.max(0, classes - regDaysCount);
  const maxShortSlots = Math.min(classes, shortDaysCount);

  const worstCase = maxShortSlots * shortM + (classes - maxShortSlots) * regM;
  const bestCase = minShortSlots * shortM + (classes - minShortSlots) * regM;

  return {
    minWeeklyMins: Math.min(worstCase, bestCase),
    maxWeeklyMins: Math.max(worstCase, bestCase),
  };
}

export function auditSubjectAgainstBell(sub, bellInfo) {
  const info =
    typeof bellInfo === "object" && bellInfo !== null
      ? bellInfo
      : readStoredBellInfo(sub?.schoolLevel || "jhs");
  const rule = getDepEdSubjectRule(sub, info);
  const targetMins = rule.targetWeeklyMinutes;
  const classes = Math.max(1, Number(sub?.classesPerWeek) || 1);
  const isDouble = Boolean(sub?.isDoublePeriod);
  const preferredDay = sub?.preferredDay || "any";

  const { minWeeklyMins, maxWeeklyMins } = computeBlendedWeeklyMinutes(classes, info, {
    isDoublePeriod: isDouble,
    preferredDay,
  });

  // Find smallest meeting count (1..8) whose blended minimum satisfies DepEd weekly target
  let recommendedClasses = classes;
  for (let k = 1; k <= 8; k++) {
    const check = computeBlendedWeeklyMinutes(k, info, {
      isDoublePeriod: isDouble,
      preferredDay,
    });
    if (check.minWeeklyMins >= targetMins) {
      recommendedClasses = k;
      break;
    }
    if (k === 8) recommendedClasses = 8;
  }

  const isShortfall = minWeeklyMins < targetMins;
  const isOverallocated = !isShortfall && classes > recommendedClasses && rule.tier !== "enrichment";

  const weeklyLabel =
    minWeeklyMins === maxWeeklyMins
      ? `${minWeeklyMins}m/wk`
      : `${minWeeklyMins}–${maxWeeklyMins}m/wk`;

  const deliveredRegMinutes = info.regularDuration * (isDouble ? 2 : 1);
  const deliveredShortMinutes = info.shortenedDuration * (isDouble ? 2 : 1);

  return {
    ...sub,
    classes,
    ruleTier: rule.tier,
    ruleLabel: rule.label,
    targetMins,
    minWeeklyMins,
    maxWeeklyMins,
    weeklyLabel,
    recommendedClasses,
    isShortfall,
    isOverallocated,
    deliveredRegMinutes,
    deliveredShortMinutes,
  };
}


// ============================================================================
// WHOLE-WEEK BLENDED DEPED DO 012 AUDIT & BIDIRECTIONAL SYNC
// ============================================================================
/**
 * Audits subjects across the full Regular + Shortened school week and flags
 * DepEd weekly minute shortfalls, over-allocations, and track capacity overflows.
 */
export function auditSubjectsCatalogAgainstBell(subjects = [], bellInfo, schoolLevel = "jhs") {
  const info =
    typeof bellInfo === "object" && bellInfo !== null
      ? bellInfo
      : readStoredBellInfo(schoolLevel);
  const isShs = String(schoolLevel || "").toLowerCase().includes("shs");

  const levelSubjects = (Array.isArray(subjects) ? subjects : []).filter((sub) => {
    if (!sub) return false;
    const lvl = String(sub.schoolLevel || sub.educationLevel || sub.level || "jhs").toLowerCase();
    return isShs ? (lvl.includes("shs") || lvl.includes("senior")) : (!lvl.includes("shs") && !lvl.includes("senior"));
  });

  const audited = levelSubjects.map((sub) => auditSubjectAgainstBell(sub, info));
  const shortfallSubjects = audited.filter((s) => s.isShortfall);
  const overallocatedSubjects = audited.filter((s) => s.isOverallocated);
  const compliantSubjects = audited.filter((s) => !s.isShortfall && !s.isOverallocated);

  const priority5Shortfalls = shortfallSubjects.filter((s) => s.ruleTier === "do012_priority5");
  const flex4Shortfalls = shortfallSubjects.filter((s) => s.ruleTier === "do012_flex4");
  const flex4CompliantAt4 = audited.filter(
    (s) => s.ruleTier === "do012_flex4" && !s.isShortfall && !s.isOverallocated
  );
  const localElectives = audited.filter((s) => s.ruleTier === "local_elective");

  let overflowingTracks = [];
  if (!isShs && audited.length > 0) {
    const matchesScope = (sub, trackKey) => {
      const sc = String(sub.programScope || "Universal").toLowerCase();
      if (sc.includes("universal") || sc === "") return true;
      if (trackKey === "Regular") return sc.includes("regular") || sc.includes("intervention");
      if (trackKey === "SPJ") return sc.includes("spj");
      if (trackKey === "SPA") return sc.includes("spa");
      if (trackKey === "Grade 7 SP-STEM") return sc.includes("stem") && !sc.includes("spj");
      return false;
    };
    overflowingTracks = ["Regular", "SPJ", "SPA", "Grade 7 SP-STEM"]
      .map((trackName) => {
        const trackSubs = audited.filter((sub) => matchesScope(sub, trackName));
        const currentSlots = trackSubs.reduce((sum, sub) => sum + sub.classes * (sub.isDoublePeriod ? 2 : 1), 0);
        const syncedSlots = trackSubs.reduce((sum, sub) => sum + sub.recommendedClasses * (sub.isDoublePeriod ? 2 : 1), 0);
        return {
          trackName,
          slots: currentSlots,
          syncedSlots,
          capacity: info.weeklyBellCapacity,
        };
      })
      .filter((t) => info.weeklyBellCapacity > 0 && t.slots > info.weeklyBellCapacity);
  }

  const optionLabel =
    info.regularDuration < 50
      ? `DepEd DO 012 Option A (${info.bellSummaryLabel} • 5×/wk All Areas)`
      : info.regularDuration < 60
      ? `DepEd DO 012 Option B (${info.bellSummaryLabel} • 5×/4× Split)`
      : `DepEd DO 012 Block (${info.bellSummaryLabel})`;

  return {
    bellInfo: info,
    duration: info.regularDuration,
    optionLabel,
    weeklyBellCapacity: info.weeklyBellCapacity,
    totalCount: audited.length,
    audited,
    shortfallSubjects,
    overallocatedSubjects,
    compliantSubjects,
    priority5Shortfalls,
    flex4Shortfalls,
    flex4CompliantAt4,
    localElectives,
    overflowingTracks,
  };
}

export function syncSubjectsArrayToBell(subjects = [], bellInfo, schoolLevel = "jhs", mode = "both") {
  const info =
    typeof bellInfo === "object" && bellInfo !== null
      ? bellInfo
      : readStoredBellInfo(schoolLevel);
  const isShs = String(schoolLevel || "").toLowerCase().includes("shs");
  const now = new Date().toISOString();

  let updatedCount = 0;
  let bumpedCount = 0;
  let optimizedCount = 0;

  const updatedSubjects = (Array.isArray(subjects) ? subjects : []).map((sub) => {
    if (!sub) return sub;
    const lvl = String(sub.schoolLevel || sub.educationLevel || sub.level || "jhs").toLowerCase();
    const belongs = isShs ? (lvl.includes("shs") || lvl.includes("senior")) : (!lvl.includes("shs") && !lvl.includes("senior"));
    if (!belongs) return sub;

    const audit = auditSubjectAgainstBell(sub, info);
    let nextClasses = audit.classes;
    if ((mode === "shortfalls" || mode === "both") && audit.isShortfall) {
      nextClasses = audit.recommendedClasses;
      bumpedCount++;
    } else if ((mode === "optimize" || mode === "both") && audit.isOverallocated) {
      nextClasses = audit.recommendedClasses;
      optimizedCount++;
    }

    const nextDaily = sub.isDoublePeriod ? info.regularDuration * 2 : info.regularDuration;
    const postBlended = computeBlendedWeeklyMinutes(nextClasses, info, {
      isDoublePeriod: Boolean(sub.isDoublePeriod),
      preferredDay: sub.preferredDay || "any",
    });
    const nextHours = Math.round(((postBlended.minWeeklyMins / 60)) * 100) / 100;

    if (
      Number(sub.dailyMinutes) !== nextDaily ||
      Number(sub.classesPerWeek) !== nextClasses ||
      Number(sub.targetWeeklyMinutes) !== audit.targetMins ||
      Number(sub.hoursPerWeek) !== nextHours
    ) {
      updatedCount++;
    }

    return {
      ...sub,
      dailyMinutes: nextDaily,
      classesPerWeek: nextClasses,
      hoursPerWeek: nextHours,
      targetWeeklyMinutes: audit.targetMins,
      updatedAt: now,
    };
  });

  return {
    updatedSubjects,
    updatedCount,
    bumpedCount,
    optimizedCount,
  };
}

export function getSlotMinutesForDay(dayName, bellInfo) {
  const info =
    typeof bellInfo === "object" && bellInfo !== null
      ? bellInfo
      : readStoredBellInfo("jhs");
  const cleanDay = String(dayName || "").trim().toLowerCase();
  if (!cleanDay) return info.regularDuration;
  const isShort = info.shortenedDays.some((d) => {
    const dl = String(d).toLowerCase();
    return dl === cleanDay || dl.slice(0, 3) === cleanDay.slice(0, 3);
  });
  return isShort ? info.shortenedDuration : info.regularDuration;
}

/**
 * Converts DepEd DO 005 hourly contact limits (30h full-time, 25h Class Adviser,
 * 26h major ancillary, 20h part-time) into true weekly period caps scaled by average slot duration.
 */
export function getDepEdMaxPeriodsForBell(teacherFlags = {}, bellInfo, customMaxCap = 24) {
  const info =
    typeof bellInfo === "object" && bellInfo !== null
      ? bellInfo
      : readStoredBellInfo("jhs");
  const { isAdviser = false, isPartTime = false, isMajorAncillary = false } = teacherFlags;
  const avgMins = Number(info.avgSlotMinutes) || 60;

  if (avgMins >= 55) {
    const cap = Number(customMaxCap) || 24;
    if (isPartTime) return 16;
    if (isAdviser) return Math.min(25, Math.max(cap, 24));
    if (isMajorAncillary) return Math.min(26, Math.max(cap, 24));
    return Math.max(cap, 24);
  }

  // Scale dynamically when bell slots are shorter (<55m) so teachers still fulfill DepEd hours
  const targetMinutes = isPartTime ? 1200 : isAdviser ? 1500 : isMajorAncillary ? 1560 : 1800;
  return Math.max(8, Math.round(targetMinutes / avgMins));
}
