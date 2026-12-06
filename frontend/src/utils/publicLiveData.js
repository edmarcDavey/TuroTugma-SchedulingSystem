/**
 * @file utils/publicLiveData.js
 * @module utils/publicLiveData
 * @description Live bell clock evaluator and read-only snapshot feed for the public landing & portal.
 */

export const TUROTUGMA_SYNC_EVENTS = [
  "storage",
  "focus",
  "turotugma:schedule-updated",
  "turotugma:faculty-updated",
  "turotugma_faculty_updated",
  "turotugma:subjects-updated",
  "turotugma_subjects_updated",
  "turotugma:sections-updated",
  "turotugma_sections_updated",
  "turotugma:config-updated",
  "turotugma_config_updated",
  "turotugma_schedule_configurations_updated",
  "turotugma:profile-updated",
  "turotugma:xampp-remote-update",
];

export function subscribeTurotugmaSync(handler) {
  if (typeof window === "undefined" || typeof handler !== "function") {
    return () => {};
  }
  TUROTUGMA_SYNC_EVENTS.forEach((evt) => window.addEventListener(evt, handler));
  return () => {
    TUROTUGMA_SYNC_EVENTS.forEach((evt) => window.removeEventListener(evt, handler));
  };
}

const SUBJECT_CODE_FALLBACK = {
  ENG: "English",
  MATH: "Mathematics",
  SCI: "Science",
  FIL: "Filipino",
  AP: "Araling Panlipunan",
  VE: "Values Education",
  ESP: "Values Education",
  MAPEH: "MAPEH",
  TLE: "Technology and Livelihood Education (TLE)",
  HGP: "Homeroom Guidance Program (HGP)",
  HRG: "Homeroom Guidance Program (HGP)",
  ARAL: "Aral Program",
  SPASPEC: "SPA Specialization",
  DEVREAD: "Developmental Reading",
  ELEMALG: "Elementary Algebra",
  ENVSCI: "Environmental Science",
  "ICT-SPJ": "ICT (SPJ)",
  "ICT-STEM": "ICT (SP-STEM)",
};

const ROW_COLORS = ["#eaf0fa", "#e3eaf7", "#dbe3f7", "#f0f4fa", "#eaf0fa", "#e3eaf7", "#dbe3f7", "#f0f4fa"];

export function formatOrdinalPeriod(periodNum) {
  const num = Number.parseInt(periodNum, 10);
  if (!Number.isFinite(num) || num <= 0) return "Period";
  const mod100 = num % 100;
  const mod10 = num % 10;
  const suffix = mod100 >= 11 && mod100 <= 13 ? "th" : mod10 === 1 ? "st" : mod10 === 2 ? "nd" : mod10 === 3 ? "rd" : "th";
  return `${num}${suffix} Period`;
}

export function cleanSubjectLabel(rawName) {
  if (!rawName || typeof rawName !== "string") return rawName || "";
  const trimmed = rawName.trim();
  const jhsCorePattern =
    /^(Science|Mathematics|Math|English|Filipino|Araling Panlipunan|Edukasyon sa Pagpapakakatao|EsP|Values Education|MAPEH|Technology and Livelihood Education|TLE)\s+\d+$/i;
  return jhsCorePattern.test(trimmed) ? trimmed.replace(/\s+\d+$/i, "").trim() : trimmed;
}

export function resolveSubjectTitle(subjectId, subjectsList = [], schedSubjects = []) {
  if (!subjectId) return "Subject";
  const all = [...(Array.isArray(subjectsList) ? subjectsList : []), ...(Array.isArray(schedSubjects) ? schedSubjects : [])];
  const direct = all.find(
    (s) => s && (s.id === subjectId || s.subjectId === subjectId || s.code === subjectId || s.subjectCode === subjectId)
  );
  if (direct) {
    return cleanSubjectLabel(direct.subjectName || direct.name || direct.subjectCode || direct.code || subjectId);
  }
  const rawStr = String(subjectId).trim();
  const match = rawStr.match(/^SUBJ-([A-Z0-9-]+)-\d+$/i) || rawStr.match(/^(?:jhs|shs)-([a-z0-9-]+)$/i);
  const code = match ? match[1].toUpperCase() : rawStr.toUpperCase();
  const byCode = all.find(
    (s) => s && (String(s.subjectCode || "").toUpperCase() === code || String(s.code || "").toUpperCase() === code)
  );
  if (byCode) {
    return cleanSubjectLabel(byCode.subjectName || byCode.name || code);
  }
  return SUBJECT_CODE_FALLBACK[code] || cleanSubjectLabel(rawStr);
}

export function formatCleanSectionLabel(sec, fallbackId = "") {
  const rawName = String(sec?.name || fallbackId || "Section").trim();
  const grade = sec?.grade;
  if (grade === undefined || grade === null || String(grade).trim() === "") {
    return rawName;
  }
  const gradeStr = String(grade).trim();
  const escaped = gradeStr.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const baseName = rawName.replace(new RegExp(`^grade\\s*${escaped}\\s*[-–—]?\\s*`, "iu"), "").trim();
  return `Grade ${gradeStr} – ${baseName || rawName}`;
}

function format12HourClock(mins, includeSuffix = true) {
  const h24 = Math.floor(mins / 60) % 24;
  const min = mins % 60;
  const ampm = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 || 12;
  const timeCore = `${h12}:${String(min).padStart(2, "0")}`;
  return includeSuffix ? `${timeCore} ${ampm}` : timeCore;
}

export function formatCompact12HourRange(startMins, endMins) {
  if (!Number.isFinite(startMins) || !Number.isFinite(endMins)) return "";
  const startSuffix = Math.floor(startMins / 60) % 24 >= 12 ? "PM" : "AM";
  const endSuffix = Math.floor(endMins / 60) % 24 >= 12 ? "PM" : "AM";
  if (startSuffix === endSuffix) {
    return `${format12HourClock(startMins, false)}–${format12HourClock(endMins, true)}`;
  }
  return `${format12HourClock(startMins, true)}–${format12HourClock(endMins, true)}`;
}

function parseClockTimeToMins(timeStr) {
  const clean = String(timeStr || "").trim();
  const match = clean.match(/^(\d{1,2}):(\d{2})(?:\s*(AM|PM))?$/i);
  if (!match) return null;
  let hours = Number.parseInt(match[1], 10);
  const mins = Number.parseInt(match[2], 10);
  if (!Number.isFinite(hours) || !Number.isFinite(mins)) return null;
  const meridiem = match[3] ? match[3].toUpperCase() : "";
  if (meridiem === "PM" && hours < 12) hours += 12;
  if (meridiem === "AM" && hours === 12) hours = 0;
  return hours * 60 + mins;
}

function formatTimeRange12(startStr, endStr) {
  const startMins = parseClockTimeToMins(startStr);
  const endMins = parseClockTimeToMins(endStr);
  if (startMins !== null && endMins !== null) {
    return formatCompact12HourRange(startMins, endMins);
  }
  return startStr && endStr ? `${startStr}–${endStr}` : "";
}

export function buildBellScheduleForDay(levelConfig = {}, dayName = "Monday", maxUsedPeriod = null) {
  const dayAssignments = levelConfig?.dayAssignments || {};
  const shortenedDays = Array.isArray(levelConfig?.shortenedDays) ? levelConfig.shortenedDays : ["Friday"];
  const isShortened =
    dayAssignments[dayName] === "shortened" ||
    (!dayAssignments[dayName] && shortenedDays.includes(dayName));

  const sessionCfg = isShortened
    ? levelConfig?.sessions?.shortened || {}
    : levelConfig?.sessions?.regular || {};

  const duration = Number(
    sessionCfg.duration ||
      (isShortened ? levelConfig?.periodMinutes?.shortened : levelConfig?.periodMinutes?.regular) ||
      (isShortened ? 45 : 60)
  );

  const cfgPeriodCount = Number(
    sessionCfg.manualPeriodCount ||
      (isShortened ? (levelConfig?.periods?.shortened || levelConfig?.periods?.special) : levelConfig?.periods?.regular) ||
      8
  );

  const count = Math.max(1, Math.min(12, Number(maxUsedPeriod) || cfgPeriodCount || 8));

  const breaks = sessionCfg.breaks || levelConfig?.breaks || {
    morning: { enabled: true, duration: isShortened ? 15 : 20, afterPeriod: 2 },
    lunch: { enabled: true, duration: isShortened ? 50 : 60, afterPeriod: 4 },
    afternoon: { enabled: !isShortened, duration: 10, afterPeriod: 6 },
  };

  const startStr = levelConfig?.schoolStartTime || "07:30";
  const [startH, startM] = startStr.split(":").map(Number);
  let cursorMins = (Number.isFinite(startH) ? startH : 7) * 60 + (Number.isFinite(startM) ? startM : 30);

  const minsTo24 = (m) => {
    const h = Math.floor(m / 60) % 24;
    const min = m % 60;
    return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
  };

  const minsTo12 = (m) => {
    const h24 = Math.floor(m / 60) % 24;
    const min = m % 60;
    const ampm = h24 >= 12 ? "PM" : "AM";
    const h12 = h24 % 12 || 12;
    return `${String(h12).padStart(2, "0")}:${String(min).padStart(2, "0")} ${ampm}`;
  };

  const periods = [];
  const breakSlots = [];

  for (let p = 1; p <= count; p++) {
    const pStart = cursorMins;
    const pEnd = cursorMins + duration;
    periods.push({
      periodNum: p,
      start: minsTo24(pStart),
      end: minsTo24(pEnd),
      start12: minsTo12(pStart),
      end12: minsTo12(pEnd),
      startMins: pStart,
      endMins: pEnd,
    });
    cursorMins = pEnd;

    [
      { key: "morning", title: "Morning Recess", ...(breaks.morning || {}) },
      { key: "lunch", title: "Lunch Break", ...(breaks.lunch || {}) },
      { key: "afternoon", title: "Afternoon Break", ...(breaks.afternoon || {}) },
    ].forEach((b) => {
      if (b.enabled && Number(b.afterPeriod) === p) {
        const bDur = Number(b.duration) || 15;
        const bStart = cursorMins;
        const bEnd = cursorMins + bDur;
        breakSlots.push({
          title: b.title,
          afterPeriod: p,
          start12: minsTo12(bStart),
          end12: minsTo12(bEnd),
          startMins: bStart,
          endMins: bEnd,
        });
        cursorMins = bEnd;
      }
    });
  }

  return { periods, breakSlots, isShortened, duration };
}

export function computeLiveBellStatus(nowDate = new Date(), periods = [], breakSlots = []) {
  const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const todayName = dayNames[nowDate.getDay()] || "Monday";
  const isWeekend = todayName === "Saturday" || todayName === "Sunday";
  const firstPeriod = periods[0] || null;
  const firstRange = firstPeriod ? `${firstPeriod.start12} – ${firstPeriod.end12}` : "";

  if (isWeekend) {
    return {
      statusMode: "weekend",
      badgeLabel: "Weekend",
      subtitle: "No classes today · Previewing Monday 1st Period",
      displayDay: "Monday",
      activePeriodNum: null,
      displayPeriodNum: firstPeriod?.periodNum || 1,
      isLiveSession: false,
      timeRangeLabel: firstRange,
    };
  }

  const nowMins = nowDate.getHours() * 60 + nowDate.getMinutes();

  for (let i = 0; i < periods.length; i++) {
    const p = periods[i];
    if (nowMins >= p.startMins && nowMins < p.endMins) {
      const ord = formatOrdinalPeriod(p.periodNum);
      return {
        statusMode: "period",
        badgeLabel: `${ord} · Live`,
        subtitle: `${todayName} · ${ord} · ${p.start12} – ${p.end12}`,
        displayDay: todayName,
        activePeriodNum: p.periodNum,
        displayPeriodNum: p.periodNum,
        isLiveSession: true,
        timeRangeLabel: `${p.start12} – ${p.end12}`,
      };
    }
  }

  for (let b = 0; b < breakSlots.length; b++) {
    const br = breakSlots[b];
    if (nowMins >= br.startMins && nowMins < br.endMins) {
      const maxP = periods.length > 0 ? periods[periods.length - 1].periodNum : 8;
      const nextPeriod = Math.min(maxP, Math.max(1, (Number(br.afterPeriod) || 0) + 1));
      const matchedP = periods.find((p) => p.periodNum === nextPeriod) || firstPeriod;
      return {
        statusMode: "break",
        badgeLabel: br.title,
        subtitle: `${todayName} · ${br.title} (${br.start12} – ${br.end12}) · Next: ${formatOrdinalPeriod(nextPeriod)}`,
        displayDay: todayName,
        activePeriodNum: null,
        displayPeriodNum: nextPeriod,
        isLiveSession: false,
        timeRangeLabel: matchedP ? `${matchedP.start12} – ${matchedP.end12}` : `${br.start12} – ${br.end12}`,
      };
    }
  }

  if (firstPeriod && nowMins < firstPeriod.startMins) {
    return {
      statusMode: "before_school",
      badgeLabel: "Before Classes",
      subtitle: `${todayName} · Classes start ${firstPeriod.start12} · Previewing 1st Period`,
      displayDay: todayName,
      activePeriodNum: null,
      displayPeriodNum: firstPeriod.periodNum,
      isLiveSession: false,
      timeRangeLabel: firstRange,
    };
  }

  if (periods.length > 0) {
    const lastPeriod = periods[periods.length - 1];
    return {
      statusMode: "after_school",
      badgeLabel: "After School Hours",
      subtitle: `${todayName} · Classes ended ${lastPeriod.end12} · Previewing 1st Period`,
      displayDay: todayName,
      activePeriodNum: null,
      displayPeriodNum: firstPeriod?.periodNum || 1,
      isLiveSession: false,
      timeRangeLabel: firstRange,
    };
  }

  return {
    statusMode: "before_school",
    badgeLabel: "No Schedule",
    subtitle: `${todayName} · Bell schedule not configured`,
    displayDay: todayName,
    activePeriodNum: null,
    displayPeriodNum: 1,
    isLiveSession: false,
    timeRangeLabel: "",
  };
}

function safeJsonParse(raw, fallback) {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function flattenConfiguredSections(sectionsObj, offeredLevels = "both") {
  const out = [];
  if (!sectionsObj || typeof sectionsObj !== "object") return out;
  const allowedLvls = [
    ...(offeredLevels !== "shs_only" ? ["jhs"] : []),
    ...(offeredLevels !== "jhs_only" ? ["shs"] : []),
  ];
  allowedLvls.forEach((lvl) => {
    if (sectionsObj[lvl] && typeof sectionsObj[lvl] === "object") {
      Object.entries(sectionsObj[lvl]).forEach(([gradeKey, gradeGroup]) => {
        if (Array.isArray(gradeGroup?.sections)) {
          gradeGroup.sections.forEach((sec, idx) => {
            out.push({
              id: `${lvl}-${gradeKey}-${idx}`,
              originalId: sec?.id,
              level: lvl,
              grade: Number(gradeKey),
              name: sec?.name || `Section ${idx + 1}`,
              classification: sec?.classification || sec?.cluster || sec?.track || "Regular",
              adviser: sec?.adviser || sec?.classAdviser || "",
            });
          });
        }
      });
    }
  });
  return out;
}

export function getLiveHomepageSnapshot(nowDate = new Date()) {
  const emptyBellStatus = computeLiveBellStatus(nowDate, [], []);
  const emptySnapshot = {
    schoolName: "Diadi National High School",
    academicYear: "2026–2027",
    activeTerm: "Term 1",
    offeredLevels: "both",
    hasPublishedSchedule: false,
    publishedLevels: [],
    teachersCount: 0,
    sectionsCount: 0,
    subjectsCount: 0,
    conflictsCount: 0,
    bellStatus: emptyBellStatus,
    featuredDay: "Monday",
    featuredSectionTitle: "No Published Schedule Yet",
    featuredSectionAdviser: "—",
    sectionRows: [],
    liveCards: [],
    allActivePeriodAssignments: [],
  };

  if (typeof window === "undefined") {
    return emptySnapshot;
  }

  try {
    const profile = safeJsonParse(window.localStorage.getItem("turotugma_school_profile"), {}) || {};
    const offeredLevels = profile?.offeredLevels || "both";
    const isLevelAllowed = (st) => {
      if (!offeredLevels || offeredLevels === "both") return true;
      const isShs = String(st || "").trim().toLowerCase().startsWith("shs");
      return offeredLevels === "jhs_only" ? !isShs : isShs;
    };
    const parseGradeNum = (val) => {
      const m = String(val || "").match(/\d{1,2}/);
      return m ? Number.parseInt(m[0], 10) : null;
    };
    const isTeacherInLevel = (t) => {
      if (!offeredLevels || offeredLevels === "both") return true;
      const gNums = (Array.isArray(t?.gradeLevelAssignments) ? t.gradeLevelAssignments : [])
        .map(parseGradeNum)
        .filter((n) => n !== null);
      if (gNums.length === 0) return true;
      return offeredLevels === "jhs_only"
        ? gNums.some((g) => g >= 7 && g <= 10)
        : gNums.some((g) => g >= 11 && g <= 12);
    };
    const isSubjectInLevel = (s) => {
      if (!offeredLevels || offeredLevels === "both") return true;
      const rawLvl = String(s?.schoolLevel || "").trim().toLowerCase();
      const normalizedLvl = rawLvl === "shs" ? "shs" : rawLvl === "jhs" ? "jhs" : Number(s?.gradeLevel) >= 11 ? "shs" : "jhs";
      return offeredLevels === "jhs_only" ? normalizedLvl === "jhs" : normalizedLvl === "shs";
    };

    const facultyRaw = safeJsonParse(window.localStorage.getItem("turotugma_faculty"), []);
    const faculty = Array.isArray(facultyRaw)
      ? facultyRaw.filter(
          (t) => t && t.active !== false && String(t.status || "").toLowerCase() !== "inactive" && isTeacherInLevel(t)
        )
      : [];
    const subjectsRaw = safeJsonParse(window.localStorage.getItem("turotugma_subjects"), []);
    const subjects = Array.isArray(subjectsRaw) ? subjectsRaw.filter(isSubjectInLevel) : [];
    const sectionsObj = safeJsonParse(window.localStorage.getItem("turotugma_sections_created"), null);
    const flatSections = flattenConfiguredSections(sectionsObj, offeredLevels);
    const savedConfigs = safeJsonParse(window.localStorage.getItem("turotugma_schedule_configurations"), {}) || {};
    const publishedObj = safeJsonParse(window.localStorage.getItem("turotugma_published_schedules"), {}) || {};

    const publishedEntries = [];
    if (publishedObj && typeof publishedObj === "object") {
      Object.entries(publishedObj).forEach(([key, sched]) => {
        if (!sched || !isLevelAllowed(sched.scheduleType || key)) return;
        if (sched.assignments && Object.keys(sched.assignments).length > 0) {
          publishedEntries.push({
            key,
            sched,
            updatedAt: new Date(sched.publishedAt || sched.updatedAt || 0).getTime() || 0,
          });
        }
      });
    }
    publishedEntries.sort((a, b) => b.updatedAt - a.updatedAt);

    const hasPublishedSchedule = publishedEntries.length > 0;
    const publishedLevels = Array.from(
      new Set(
        publishedEntries.map(({ key, sched }) => {
          const st = String(sched?.scheduleType || key || "").toLowerCase();
          return st.startsWith("shs") ? "SHS" : "JHS";
        })
      )
    );
    const conflictsCount = publishedEntries.reduce(
      (sum, { sched }) => sum + (Array.isArray(sched.conflicts) ? sched.conflicts.length : 0),
      0
    );

    const teacherById = new Map();
    faculty.forEach((t) => {
      const name = String(t.fullName || t.name || `${t.firstName || ""} ${t.lastName || ""}`.trim()).trim();
      if (name) {
        if (t.id) teacherById.set(String(t.id), name);
        if (t.employeeId) teacherById.set(String(t.employeeId), name);
      }
    });

    const primaryEntry =
      publishedEntries.find((e) => String(e.sched?.scheduleType || e.key).toLowerCase() === "jhs") ||
      publishedEntries[0] ||
      null;
    const primaryLevelCfg =
      primaryEntry?.sched?.config?.jhs ||
      primaryEntry?.sched?.config?.shs ||
      primaryEntry?.sched?.scheduleConfig?.jhs ||
      savedConfigs?.jhs ||
      savedConfigs?.shs ||
      {};

    let maxUsedPeriod = 0;
    publishedEntries.forEach(({ sched }) => {
      const slotList = Array.isArray(sched.slots) ? sched.slots : [];
      const slotById = new Map(slotList.map((s) => [String(s.id), s]));
      Object.entries(sched.assignments || {}).forEach(([cellKey, asgn]) => {
        if (!asgn || (!asgn.subjectId && !asgn.teacherId && !(Array.isArray(asgn.breakoutAssignments) && asgn.breakoutAssignments.length > 0))) {
          return;
        }
        const slotId = cellKey.split("|")[1] || "";
        const slot = slotById.get(slotId);
        let p = slot?.period ? Number(slot.period) : 0;
        if (!p) {
          const pMatch = slotId.match(/P(\d+)/i) || slotId.match(/(\d+)$/);
          if (pMatch) p = Number.parseInt(pMatch[1], 10);
        }
        if (p > maxUsedPeriod) maxUsedPeriod = p;
      });
    });

    const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
    const todayName = dayNames[nowDate.getDay()] || "Monday";
    const targetBellDay = todayName === "Saturday" || todayName === "Sunday" ? "Monday" : todayName;
    const dayBell = buildBellScheduleForDay(primaryLevelCfg, targetBellDay, maxUsedPeriod > 0 ? maxUsedPeriod : null);
    const mondayBell =
      targetBellDay === "Monday"
        ? dayBell
        : buildBellScheduleForDay(primaryLevelCfg, "Monday", maxUsedPeriod > 0 ? maxUsedPeriod : null);
    const periodMapByNum = new Map(dayBell.periods.map((p) => [p.periodNum, p]));
    const mondayPeriodMapByNum = new Map(mondayBell.periods.map((p) => [p.periodNum, p]));
    const bellStatus = computeLiveBellStatus(nowDate, dayBell.periods, dayBell.breakSlots);

    let featuredDay = "Monday";
    let featuredSectionTitle = hasPublishedSchedule ? "Published Schedule" : "No Published Schedule Yet";
    let featuredSectionAdviser = "—";
    let sectionRows = [];
    const allActivePeriodAssignments = [];
    const seenPeriodPairs = new Set();

    const extractEntriesFromSchedule = (sched, schedIndex) => {
      const schedSections =
        Array.isArray(sched.sections) && sched.sections.length > 0 ? sched.sections : flatSections;
      const schedTeachers = Array.isArray(sched.teachers) ? sched.teachers : [];
      const localTeacherById = new Map(teacherById);
      schedTeachers.forEach((t) => {
        if (!t) return;
        const name = String(t.fullName || t.name || `${t.firstName || ""} ${t.lastName || ""}`.trim()).trim();
        if (name) {
          if (t.id && !localTeacherById.has(String(t.id))) localTeacherById.set(String(t.id), name);
          if (t.employeeId && !localTeacherById.has(String(t.employeeId))) localTeacherById.set(String(t.employeeId), name);
        }
      });

      const sectionById = new Map();
      schedSections.forEach((sec, idx) => {
        if (!sec) return;
        const key = String(sec.id || `sec-${idx}`);
        const cleanLabel = formatCleanSectionLabel(sec, key);
        const classLabel = String(sec.classification || sec.cluster || sec.track || "").trim();
        const fullTitle = classLabel ? `${cleanLabel} (${classLabel})` : cleanLabel;
        const info = {
          id: key,
          grade: Number(sec.grade || 0),
          label: cleanLabel,
          fullTitle,
          adviserName: String(sec.adviserName || sec.adviser || sec.classAdviser || "").trim(),
        };
        sectionById.set(key, info);
        if (sec.originalId) sectionById.set(String(sec.originalId), info);
      });

      const slotList = Array.isArray(sched.slots) ? sched.slots : [];
      const slotById = new Map(slotList.map((s) => [String(s.id), s]));

      const entries = [];
      Object.entries(sched.assignments || {}).forEach(([cellKey, assign]) => {
        const hasBreakouts = Array.isArray(assign?.breakoutAssignments) && assign.breakoutAssignments.some((b) => b?.teacherId || b?.teacherName);
        if (!assign || (!assign.subjectId && !assign.teacherId && !hasBreakouts)) return;
        const pipeIdx = cellKey.indexOf("|");
        if (pipeIdx <= 0) return;
        const secId = cellKey.slice(0, pipeIdx);
        const slotId = cellKey.slice(pipeIdx + 1);
        const slot = slotById.get(slotId);
        let day = slot?.day || "";
        let periodNum = slot?.period ? Number(slot.period) : 0;

        if (!day) {
          const lower = slotId.toLowerCase();
          if (lower.includes("monday") || lower.startsWith("mon")) day = "Monday";
          else if (lower.includes("tuesday") || lower.startsWith("tue")) day = "Tuesday";
          else if (lower.includes("wednesday") || lower.startsWith("wed")) day = "Wednesday";
          else if (lower.includes("thursday") || lower.startsWith("thu")) day = "Thursday";
          else if (lower.includes("friday") || lower.startsWith("fri")) day = "Friday";
        }
        if (!periodNum) {
          const pMatch = slotId.match(/P(\d+)/i) || slotId.match(/(\d+)$/);
          if (pMatch) periodNum = Number.parseInt(pMatch[1], 10);
        }
        if (!day || !periodNum) return;

        const secInfo = sectionById.get(secId) || {
          id: secId,
          grade: 0,
          label: secId,
          fullTitle: secId,
          adviserName: "",
        };

        let teacherName = assign.teacherName || (assign.teacherId ? localTeacherById.get(String(assign.teacherId)) : "") || "";
        if (hasBreakouts) {
          const bNames = assign.breakoutAssignments
            .filter((b) => b && (b.teacherId || b.teacherName))
            .map((b) => b.teacherName || localTeacherById.get(String(b.teacherId)) || "")
            .filter(Boolean);
          if (bNames.length > 0) teacherName = Array.from(new Set(bNames)).join(", ");
        }
        if (!teacherName) teacherName = "Unassigned";

        const subjTitle = resolveSubjectTitle(assign.subjectId || assign.subjectName || assign.subjectCode, subjects, sched.subjects);
        const bellP = day === "Monday" ? mondayPeriodMapByNum.get(periodNum) : periodMapByNum.get(periodNum);
        const timeLabel = bellP
          ? formatCompact12HourRange(bellP.startMins, bellP.endMins)
          : slot?.start && slot?.end
          ? formatTimeRange12(slot.start, slot.end)
          : `Period ${periodNum}`;

        entries.push({
          schedIndex,
          secId,
          secGrade: secInfo.grade,
          secLabel: secInfo.label,
          secFullTitle: secInfo.fullTitle,
          adviserName: secInfo.adviserName,
          day,
          periodNum,
          timeLabel,
          teacherId: String(assign.teacherId || teacherName),
          teacherName,
          subjectTitle: subjTitle,
        });
      });
      return entries;
    };

    if (hasPublishedSchedule && primaryEntry) {
      const primaryParsed = extractEntriesFromSchedule(primaryEntry.sched, 0);
      const mondayEntries = primaryParsed.filter((e) => e.day === "Monday");
      featuredDay = mondayEntries.length > 0 ? "Monday" : bellStatus.displayDay;
      const dayMatchingEntries = mondayEntries.length > 0 ? mondayEntries : primaryParsed.filter((e) => e.day === featuredDay);
      const poolForFeatured = dayMatchingEntries.length > 0 ? dayMatchingEntries : primaryParsed;

      if (poolForFeatured.length > 0) {
        const sortedSecs = poolForFeatured.slice().sort((a, b) => {
          if (a.secGrade !== b.secGrade) return a.secGrade - b.secGrade;
          return a.secLabel.localeCompare(b.secLabel);
        });
        const firstSecId = sortedSecs[0].secId;
        const secAllEntries = primaryParsed.filter((e) => e.secId === firstSecId);
        const secDayEntries = secAllEntries
          .filter((e) => e.day === featuredDay)
          .sort((a, b) => a.periodNum - b.periodNum);

        if (secDayEntries.length > 0) {
          featuredSectionTitle = secDayEntries[0].secFullTitle;
          const hgpEntry = secAllEntries.find(
            (e) => /HGP|HOMEROOM GUIDANCE/i.test(e.subjectTitle) && e.teacherName && e.teacherName !== "Unassigned"
          );
          const monP1Entry = secAllEntries.find(
            (e) => e.day === "Monday" && e.periodNum === 1 && e.teacherName && e.teacherName !== "Unassigned"
          );
          featuredSectionAdviser =
            hgpEntry?.teacherName ||
            monP1Entry?.teacherName ||
            secDayEntries[0].adviserName ||
            "Unassigned";

          sectionRows = secDayEntries.map((e, idx) => ({
            periodNum: e.periodNum,
            period: e.timeLabel,
            subject: e.subjectTitle,
            teacher: e.teacherName,
            section: e.secLabel,
            color: ROW_COLORS[idx % ROW_COLORS.length],
            now: false,
          }));
        }
      }

      // Build complete list of active assignments for the real display day & period across ALL published schedules
      publishedEntries.forEach(({ sched }, idx) => {
        const entries = idx === 0 ? primaryParsed : extractEntriesFromSchedule(sched, idx);
        entries
          .filter((e) => e.day === bellStatus.displayDay && e.periodNum === bellStatus.displayPeriodNum)
          .sort((a, b) => {
            if (a.secGrade !== b.secGrade) return a.secGrade - b.secGrade;
            return a.secLabel.localeCompare(b.secLabel);
          })
          .forEach((e) => {
            const pairKey = `${e.schedIndex}::${e.secId}`;
            if (seenPeriodPairs.has(pairKey)) return;
            seenPeriodPairs.add(pairKey);
            allActivePeriodAssignments.push({
              name: e.teacherName,
              subject: e.subjectTitle,
              section: e.secLabel,
              teacherId: e.teacherId,
            });
          });
      });
    }

    const liveCards = [];
    const seenCardTeachers = new Set();
    allActivePeriodAssignments.forEach((item) => {
      if (liveCards.length >= 4) return;
      if (seenCardTeachers.has(item.teacherId)) return;
      seenCardTeachers.add(item.teacherId);
      liveCards.push({
        name: item.name,
        subject: item.subject,
        section: item.section,
      });
    });

    return {
      schoolName: profile?.schoolName || "Diadi National High School",
      academicYear: (profile?.academicYear || "2026-2027").replace("-", "–"),
      activeTerm: profile?.activeTerm || profile?.shsActiveTerm || "Term 1",
      offeredLevels,
      hasPublishedSchedule,
      publishedLevels,
      teachersCount: faculty.length,
      sectionsCount: flatSections.length,
      subjectsCount: subjects.length,
      conflictsCount,
      bellStatus,
      featuredDay,
      featuredSectionTitle,
      featuredSectionAdviser,
      sectionRows,
      liveCards,
      allActivePeriodAssignments,
    };
  } catch {
    return emptySnapshot;
  }
}
