/**
 * @file features/homepage/CurrentAssignmentView.js
 * @module features/homepage/CurrentAssignmentView
 * @description Live bell-synchronized period monitor with today-only Pinch-Hit substitute indicators.
 */

import React, { useMemo, useEffect, useState } from "react";
import { computeLiveBellStatus, subscribeTurotugmaSync } from "../../utils/publicLiveData";

const SUBJECT_CODE_FALLBACK_NAMES = {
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
  ICT: "Information and Communications Technology (ICT)",
  ORALCOM: "Oral Communication in Context",
  GENMATH: "General Mathematics",
  EARTHSCI: "Earth and Life Science",
  KOMPAN: "Komunikasyon at Pananaliksik",
  PEH1: "Physical Education and Health 1",
  PEH2: "Physical Education and Health 2",
  LIT21: "21st Century Literature",
  STATPROB: "Statistics and Probability",
  PHYSCI: "Physical Science",
  PERDEV: "Personal Development",
  UCSP: "Understanding Culture, Society, and Politics",
  MIL: "Media and Information Literacy",
  EMPTECH: "Empowerment Technologies",
  EAPP: "English for Academic and Professional Purposes",
  PRACRES1: "Practical Research 1",
  PRACRES2: "Practical Research 2",
  ENTREP: "Entrepreneurship",
  PRECALC: "Pre-Calculus",
  BASCALC: "Basic Calculus",
  GENPHYS1: "General Physics 1",
  GENPHYS2: "General Physics 2",
  GENCHEM1: "General Chemistry 1",
  GENCHEM2: "General Chemistry 2",
  CREWRITE: "Creative Writing",
  PPG: "Philippine Politics and Governance",
  FABM1: "Fundamentals of ABM 1",
  FABM2: "Fundamentals of ABM 2",
  CSS1: "Computer Systems Servicing 1",
  CSS2: "Computer Systems Servicing 2",
};

function formatLocalYMD(dt = new Date()) {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatCleanSubjectName(rawName) {
  if (!rawName || typeof rawName !== "string") return rawName || "";
  const name = rawName.trim();
  const jhsCorePattern =
    /^(Science|Mathematics|Math|English|Filipino|Araling Panlipunan|Edukasyon sa Pagpapakakatao|EsP|Values Education|MAPEH|Technology and Livelihood Education|TLE)\s+\d+$/i;
  if (jhsCorePattern.test(name)) {
    return name.replace(/\s+\d+$/i, "").trim();
  }
  return name;
}

function getSubjectName(subjectId, subjectList = [], scheduleSubjects = []) {
  if (!subjectId) return "";
  const combinedList = [
    ...(Array.isArray(subjectList) ? subjectList : []),
    ...(Array.isArray(scheduleSubjects) ? scheduleSubjects : []),
  ];

  const direct = combinedList.find(
    (s) =>
      s &&
      (s.id === subjectId ||
        s.subjectId === subjectId ||
        s.code === subjectId ||
        s.subjectCode === subjectId)
  );
  if (direct) {
    return formatCleanSubjectName(
      direct.subjectName || direct.name || direct.subjectCode || direct.code || subjectId
    );
  }

  const rawStr = String(subjectId).trim();
  const subjMatch =
    rawStr.match(/^SUBJ-([A-Z0-9-]+)-\d+$/i) ||
    rawStr.match(/^(?:jhs|shs)-([a-z0-9-]+)$/i);
  const extractedCode = subjMatch ? subjMatch[1].toUpperCase() : rawStr.toUpperCase();

  const byCode = combinedList.find(
    (s) =>
      s &&
      (String(s.subjectCode || "").toUpperCase() === extractedCode ||
        String(s.code || "").toUpperCase() === extractedCode)
  );
  if (byCode) {
    return formatCleanSubjectName(byCode.subjectName || byCode.name || extractedCode);
  }

  if (SUBJECT_CODE_FALLBACK_NAMES[extractedCode]) {
    return SUBJECT_CODE_FALLBACK_NAMES[extractedCode];
  }

  return formatCleanSubjectName(rawStr);
}

function isLevelAllowedByOffer(scheduleType, offeredLevels = "both") {
  if (!offeredLevels || offeredLevels === "both") return true;
  const isShs = String(scheduleType || "").trim().toLowerCase().startsWith("shs");
  return offeredLevels === "jhs_only" ? !isShs : isShs;
}

function normalizeSections(sectionsRaw, offeredLevels = "both") {
  if (!sectionsRaw || typeof sectionsRaw !== "object") {
    return [];
  }

  const jhsList =
    offeredLevels === "shs_only"
      ? []
      : [7, 8, 9, 10].flatMap((grade) => {
          const gradeConfig = sectionsRaw?.jhs?.[grade];
          const entries = Array.isArray(gradeConfig?.sections) ? gradeConfig.sections : [];
          return entries.map((section, index) => ({
            id: `jhs-${grade}-${index}`,
            originalId: section?.id,
            level: "jhs",
            grade: Number(grade),
            name: section?.name || `Grade ${grade} Section ${index + 1}`,
            classification: section?.classification || "Regular",
            track: section?.track || "",
          }));
        });

  const shsList =
    offeredLevels === "jhs_only"
      ? []
      : [11, 12].flatMap((grade) => {
          const gradeConfig = sectionsRaw?.shs?.[grade];
          const entries = Array.isArray(gradeConfig?.sections) ? gradeConfig.sections : [];
          return entries.map((section, index) => ({
            id: `shs-${grade}-${index}`,
            originalId: section?.id,
            level: "shs",
            grade: Number(grade),
            name: section?.name || `Grade ${grade} Section ${index + 1}`,
            classification: section?.cluster || section?.track || "Academic",
            track: section?.track || "",
          }));
        });

  return [...jhsList, ...shsList].sort((left, right) => {
    if (left.grade !== right.grade) return left.grade - right.grade;
    return String(left.name).localeCompare(String(right.name));
  });
}

function getAllGrades(sectionList, assignments = []) {
  const fromSections = sectionList.map((s) => Number(s.grade)).filter(Number.isFinite);
  const fromRows = assignments.map((a) => Number(a.sectionGrade)).filter(Number.isFinite);
  return Array.from(new Set([...fromSections, ...fromRows])).sort((a, b) => a - b);
}

function getSchoolProfileMeta() {
  const defaults = {
    schoolName: "Diadi National High School",
    academicYear: "2026-2027",
    activeTerm: "Term 1",
    offeredLevels: "both",
  };
  if (typeof window === "undefined") return defaults;
  try {
    const raw = window.localStorage.getItem("turotugma_school_profile");
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) || {};
    return {
      schoolName: parsed.schoolName || defaults.schoolName,
      academicYear: parsed.academicYear || defaults.academicYear,
      activeTerm: parsed.activeTerm || parsed.jhsTerm || parsed.shsActiveTerm || defaults.activeTerm,
      offeredLevels: parsed.offeredLevels || defaults.offeredLevels,
    };
  } catch {
    return defaults;
  }
}

function getActivePublishedSchedulesAndConfig(offeredLevels = "both") {
  if (typeof window === "undefined") {
    return { schedulesByType: [], config: {}, maxUsedPeriod: 8 };
  }
  try {
    let liveConfig = {};
    const cfgRaw = window.localStorage.getItem("turotugma_schedule_configurations");
    if (cfgRaw) {
      liveConfig = JSON.parse(cfgRaw) || {};
    }

    const activeSchedules = [];
    const publishedRaw = window.localStorage.getItem("turotugma_published_schedules");
    if (publishedRaw) {
      const parsedPub = JSON.parse(publishedRaw);
      if (parsedPub && typeof parsedPub === "object") {
        Object.entries(parsedPub).forEach(([key, item]) => {
          if (!item || !isLevelAllowedByOffer(item.scheduleType || key, offeredLevels)) return;
          if (item.assignments && Object.keys(item.assignments).length > 0) {
            activeSchedules.push({
              schedule: item,
              source: "Published",
              updatedAt: new Date(item.publishedAt || item.updatedAt || 0).getTime(),
            });
          }
        });
      }
    }

    activeSchedules.sort((a, b) => b.updatedAt - a.updatedAt);

    const byType = new Map();
    activeSchedules.forEach((entry) => {
      const sType = String(entry.schedule?.scheduleType || "jhs").toLowerCase();
      if (!byType.has(sType)) {
        byType.set(sType, entry);
      }
    });

    const primaryEntry =
      (offeredLevels !== "shs_only" ? byType.get("jhs") : null) ||
      byType.get("shs") ||
      activeSchedules[0] ||
      null;

    const preferredKey = offeredLevels === "shs_only" ? "shs" : "jhs";
    const levelConfig =
      primaryEntry?.schedule?.config?.[preferredKey] ||
      primaryEntry?.schedule?.scheduleConfig?.[preferredKey] ||
      primaryEntry?.schedule?.config?.jhs ||
      primaryEntry?.schedule?.config?.shs ||
      liveConfig?.[preferredKey] ||
      liveConfig?.jhs ||
      liveConfig?.shs ||
      {};

    let maxUsedPeriod = 0;
    Array.from(byType.values()).forEach(({ schedule: sched }) => {
      if (!sched) return;
      const slotList = Array.isArray(sched.slots) ? sched.slots : [];
      const sById = new Map(slotList.map((s) => [s.id, s]));
      const assign = sched.assignments || {};

      Object.keys(assign).forEach((cellKey) => {
        if (!assign[cellKey] || !assign[cellKey].teacherId) return;
        const parts = cellKey.split("|");
        if (parts.length >= 2) {
          const slotId = parts[1];
          const slot = sById.get(slotId);
          let p = slot?.period ? Number(slot.period) : null;
          if (!p) {
            const pMatch = slotId.match(/P(\d+)/i) || slotId.match(/(\d+)$/);
            if (pMatch) p = parseInt(pMatch[1], 10);
          }
          if (p && p > maxUsedPeriod) maxUsedPeriod = p;
        }
      });

      if (maxUsedPeriod === 0 && slotList.length > 0) {
        slotList.forEach((s) => {
          const p = Number(s?.period);
          if (p && p > maxUsedPeriod) maxUsedPeriod = p;
        });
      }
    });

    return {
      schedulesByType: Array.from(byType.values()),
      config: levelConfig,
      maxUsedPeriod: maxUsedPeriod > 0 ? maxUsedPeriod : 8,
    };
  } catch {
    return { schedulesByType: [], config: {}, maxUsedPeriod: 8 };
  }
}

function buildBellScheduleForDay(levelConfig = {}, dayName = "Monday", fallbackMaxPeriod = 8) {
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

  // Respect the selected day's configured period count first (e.g. Friday shortened = 6 periods)
  const configuredCount = Number(
    sessionCfg.manualPeriodCount ||
      (isShortened ? (levelConfig?.periods?.shortened || levelConfig?.periods?.special) : levelConfig?.periods?.regular)
  );
  const count = Math.max(
    1,
    Math.min(12, Number.isFinite(configuredCount) && configuredCount > 0 ? configuredCount : Number(fallbackMaxPeriod) || 8)
  );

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
      label: `P${p}`,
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

function getFacultyList() {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem("turotugma_faculty");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function safeJsonObject(key) {
  if (typeof window === "undefined") return {};
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

function selectControlStyle(width = "100%") {
  return {
    width,
    height: 36,
    boxSizing: "border-box",
    fontSize: 13,
    padding: "0 28px 0 10px",
    borderRadius: 9,
    border: "1px solid #cfd7ef",
    color: "#1f2c6f",
    backgroundColor: "#ffffff",
    fontWeight: 600,
    outline: "none",
    appearance: "none",
    backgroundImage:
      "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23475569' stroke-width='2.5' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'%3E%3C/polyline%3E%3C/svg%3E\")",
    backgroundRepeat: "no-repeat",
    backgroundPosition: "right 10px center",
    backgroundSize: "12px 12px",
    cursor: "pointer",
  };
}

function renderPersonAvatar(size = 36, isAlert = false) {
  const iconSize = Math.round(size * 0.48);
  return (
    <span
      aria-hidden="true"
      style={{
        width: size,
        height: size,
        borderRadius: "50%",
        background: isAlert ? "#fee2e2" : "#eef2ff",
        color: isAlert ? "#991b1b" : "#1f2c6f",
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
      }}
    >
      <svg
        width={iconSize}
        height={iconSize}
        viewBox="0 0 24 24"
        fill="currentColor"
      >
        <path d="M12 12c2.76 0 5-2.24 5-5s-2.24-5-5-5-5 2.24-5 5 2.24 5 5 5zm0 2c-3.33 0-10 1.67-10 5v2h20v-2c0-3.33-6.67-5-10-5z" />
      </svg>
    </span>
  );
}

export default function CurrentAssignmentView() {
  const [searchTerm, setSearchTerm] = useState("");
  const [gradeFilter, setGradeFilter] = useState("all");
  const [selectedDay, setSelectedDay] = useState("live"); // "live" | "Monday" .. "Friday"
  const [selectedPeriodIdx, setSelectedPeriodIdx] = useState(-1); // -1 means Live / Preview Period
  const [sortBy, setSortBy] = useState("section"); // "section" | "teacher" | "subject"
  const [sortDir, setSortDir] = useState("asc"); // "asc" | "desc"
  const [syncToken, setSyncToken] = useState(0);
  const [now, setNow] = useState(() => new Date());

  const handleHeaderSort = (field) => {
    if (sortBy === field) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortBy(field);
      setSortDir("asc");
    }
  };

  useEffect(() => {
    const handleSync = () => setSyncToken((prev) => prev + 1);
    const unsubShared = subscribeTurotugmaSync(handleSync);
    window.addEventListener("turotugma:pinch-hit-updated", handleSync);
    window.addEventListener("turotugma_pinch_hit_updated", handleSync);
    return () => {
      unsubShared();
      window.removeEventListener("turotugma:pinch-hit-updated", handleSync);
      window.removeEventListener("turotugma_pinch_hit_updated", handleSync);
    };
  }, []);

  useEffect(() => {
    const timer = setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const profileMeta = useMemo(getSchoolProfileMeta, [syncToken]);
  const offeredLevels = profileMeta.offeredLevels || "both";

  const { schedulesByType, config, maxUsedPeriod } = useMemo(
    () => getActivePublishedSchedulesAndConfig(offeredLevels),
    [offeredLevels, syncToken]
  );
  const facultyList = useMemo(getFacultyList, [syncToken]);

  const sectionsRaw = useMemo(() => safeJsonObject("turotugma_sections_created"), [syncToken]);
  const pinchHitMap = useMemo(() => safeJsonObject("turotugma_pinch_hit_assignments"), [syncToken]);
  const absencesMap = useMemo(() => safeJsonObject("turotugma_pinch_hit_absences"), [syncToken]);

  const sectionList = useMemo(() => normalizeSections(sectionsRaw, offeredLevels), [sectionsRaw, offeredLevels]);

  const subjectList = useMemo(() => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem("turotugma_subjects");
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }, [syncToken]);

  const dayNames = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const todayName = dayNames[now.getDay()];
  const todayYMD = formatLocalYMD(now);
  const liveSchoolDay = todayName === "Saturday" || todayName === "Sunday" ? "Monday" : todayName;
  const activeDay = selectedDay === "live" ? liveSchoolDay : selectedDay;

  const { periods, breakSlots, isShortened } = useMemo(
    () => buildBellScheduleForDay(config, activeDay, maxUsedPeriod),
    [config, activeDay, maxUsedPeriod]
  );

  const liveBellStatus = useMemo(
    () => computeLiveBellStatus(now, periods, breakSlots),
    [now, periods, breakSlots]
  );

  const livePeriodIndex = useMemo(() => {
    const idx = periods.findIndex((p) => p.periodNum === liveBellStatus.displayPeriodNum);
    return idx >= 0 ? idx : 0;
  }, [periods, liveBellStatus.displayPeriodNum]);

  const effectivePeriodIdx =
    selectedPeriodIdx === -1 ? livePeriodIndex : Math.min(Math.max(0, periods.length - 1), selectedPeriodIdx);
  const targetPeriod = periods[effectivePeriodIdx]?.periodNum || effectivePeriodIdx + 1;
  const activePeriodObj = periods[effectivePeriodIdx] || null;
  const isViewingToday = todayName === activeDay && todayName !== "Saturday" && todayName !== "Sunday";

  const { currentAssignments, allLevelAssignmentsCount, availableTeachers, totalAvailableCount, substituteCount } = useMemo(() => {
    if (!schedulesByType || schedulesByType.length === 0 || targetPeriod < 1) {
      return {
        currentAssignments: [],
        allLevelAssignmentsCount: 0,
        availableTeachers: [],
        totalAvailableCount: 0,
        substituteCount: 0,
      };
    }

    // Build today's active absences & substitute overrides for (todayYMD, targetPeriod)
    const absentKeysToday = new Set();
    const subByAbsentKey = new Map();
    if (isViewingToday) {
      Object.values(absencesMap || {}).forEach((abs) => {
        if (!abs || String(abs.date || "") !== todayYMD) return;
        const fromP = Number(abs.fromPeriod) || 1;
        const toP = Number(abs.toPeriod) || 12;
        if (targetPeriod < fromP || targetPeriod > toP) return;
        [abs.teacherId, abs.teacherName].forEach((val) => {
          const norm = String(val || "").trim().toLowerCase();
          if (norm) absentKeysToday.add(norm);
        });
      });

      Object.values(pinchHitMap || {}).forEach((entry) => {
        if (!entry || String(entry.date || "") !== todayYMD || Number(entry.period) !== targetPeriod) return;
        if (!entry.substituteTeacherId) return;
        [entry.absentTeacherId, entry.absentTeacherName].forEach((val) => {
          const norm = String(val || "").trim().toLowerCase();
          if (norm) {
            subByAbsentKey.set(norm, entry);
            absentKeysToday.add(norm);
          }
        });
      });
    }

    const matched = [];
    const seenAssignmentKeys = new Set();
    const assignedTeacherKeys = new Set();

    const recordAssignedTeacher = (rawTeacherId, fallbackName = "") => {
      const idStr = rawTeacherId ? String(rawTeacherId).trim() : "";
      const matchedTeacher = idStr
        ? facultyList.find((f) => f && (String(f.id || "") === idStr || String(f.employeeId || "") === idStr))
        : null;
      [
        idStr,
        matchedTeacher?.id,
        matchedTeacher?.employeeId,
        matchedTeacher?.name,
        matchedTeacher?.teacherName,
        fallbackName,
      ].forEach((val) => {
        const norm = String(val || "").trim().toLowerCase();
        if (norm) assignedTeacherKeys.add(norm);
      });
      return matchedTeacher;
    };

    const resolveTeacherDisplayName = (teacherId, fallbackName = "") => {
      const tObj = recordAssignedTeacher(teacherId, fallbackName);
      return tObj ? tObj.name || tObj.teacherName || tObj.fullName : fallbackName || "Assigned Teacher";
    };

    const resolveSubstituteForTeacher = (teacherId, teacherName) => {
      if (!isViewingToday) return null;
      const byId = teacherId ? subByAbsentKey.get(String(teacherId).trim().toLowerCase()) : null;
      if (byId) return byId;
      const byName = teacherName ? subByAbsentKey.get(String(teacherName).trim().toLowerCase()) : null;
      return byName || null;
    };

    const isTeacherAbsentNow = (teacherId, teacherName) => {
      if (!isViewingToday) return false;
      const k1 = teacherId ? String(teacherId).trim().toLowerCase() : "";
      const k2 = teacherName ? String(teacherName).trim().toLowerCase() : "";
      return (k1 && absentKeysToday.has(k1)) || (k2 && absentKeysToday.has(k2));
    };

    schedulesByType.forEach(({ schedule: sched }) => {
      if (!sched || !sched.assignments) return;
      const assign = sched.assignments;
      const slotList = Array.isArray(sched.slots) ? sched.slots : [];
      const sById = new Map(slotList.map((s) => [String(s.id), s]));
      const schedSubjects = Array.isArray(sched.subjects) ? sched.subjects : [];
      const schedSections = Array.isArray(sched.sections) ? sched.sections : [];

      Object.entries(assign).forEach(([key, assignment]) => {
        const hasBreakouts = Array.isArray(assignment?.breakoutAssignments) && assignment.breakoutAssignments.length > 0;
        if (!assignment || (!assignment.teacherId && !hasBreakouts)) return;
        const pipeIdx = key.indexOf("|");
        if (pipeIdx <= 0) return;
        const sectionId = key.slice(0, pipeIdx);
        const slotId = key.slice(pipeIdx + 1);

        const slot = sById.get(slotId);
        let day = slot?.day || "";
        let period = slot?.period ? Number(slot.period) : null;

        if (!day || !period) {
          const lowerSlot = slotId.toLowerCase();
          if (lowerSlot.includes("monday") || lowerSlot.startsWith("mon")) day = "Monday";
          else if (lowerSlot.includes("tuesday") || lowerSlot.startsWith("tue")) day = "Tuesday";
          else if (lowerSlot.includes("wednesday") || lowerSlot.startsWith("wed")) day = "Wednesday";
          else if (lowerSlot.includes("thursday") || lowerSlot.startsWith("thu")) day = "Thursday";
          else if (lowerSlot.includes("friday") || lowerSlot.startsWith("fri")) day = "Friday";

          const pMatch = slotId.match(/P(\d+)/i) || slotId.match(/(\d+)$/);
          if (pMatch) period = parseInt(pMatch[1], 10);
        }

        if (day !== activeDay || period !== targetPeriod) {
          return;
        }

        const section =
          sectionList.find((s) => s.id === sectionId || s.originalId === sectionId || s.name === sectionId) ||
          schedSections.find((s) => s.id === sectionId || s.name === sectionId);

        const rawSecName = section ? section.name || section.sectionName : sectionId;
        const secGrade = section ? Number(section.grade) : undefined;
        if (offeredLevels === "jhs_only" && Number.isFinite(secGrade) && secGrade >= 11) return;
        if (offeredLevels === "shs_only" && Number.isFinite(secGrade) && secGrade <= 10) return;

        const cleanSecBase = secGrade
          ? String(rawSecName || "")
              .trim()
              .replace(new RegExp(`^grade\\s*${secGrade}\\s*[-–—:]?\\s*|^${secGrade}\\s*[-–—]\\s*`, "i"), "")
          : String(rawSecName || "").trim();
        const displaySecName =
          secGrade && cleanSecBase
            ? `Grade ${secGrade} – ${cleanSecBase}`
            : String(rawSecName || sectionId);

        const subject = getSubjectName(
          assignment.subjectId || assignment.subjectCode || assignment.subjectName || assignment.subject,
          subjectList,
          schedSubjects
        );

        if (assignment.teacherId) {
          recordAssignedTeacher(assignment.teacherId, assignment.teacherName || "");
        }
        if (Array.isArray(assignment.coTeacherIds)) {
          assignment.coTeacherIds.forEach((coId) => {
            if (coId) recordAssignedTeacher(coId);
          });
        }

        const pushAssignmentRow = (rawTeacherId, fallbackName, subjLabel, rowSuffix) => {
          const baseTeacherName = resolveTeacherDisplayName(rawTeacherId, fallbackName);
          const subOverride = resolveSubstituteForTeacher(rawTeacherId, baseTeacherName);
          const isSubstitute = Boolean(subOverride?.substituteTeacherId);
          const displayTeacherName = isSubstitute
            ? resolveTeacherDisplayName(subOverride.substituteTeacherId, subOverride.substituteTeacherName || "Substitute Teacher")
            : baseTeacherName;
          const isAbsentUncovered = !isSubstitute && isTeacherAbsentNow(rawTeacherId, baseTeacherName);

          const dedupeKey = `${sectionId}|${rowSuffix}`;
          if (seenAssignmentKeys.has(dedupeKey)) return;
          seenAssignmentKeys.add(dedupeKey);

          matched.push({
            cellKey: `${key}-${rowSuffix}`,
            teacherName: displayTeacherName,
            originalTeacherName: isSubstitute ? baseTeacherName : "",
            isSubstitute,
            isAbsentUncovered,
            sectionName: displaySecName,
            sectionBaseName: cleanSecBase || String(rawSecName || sectionId),
            sectionClassification: String(section?.classification || "").trim(),
            sectionGrade: Number.isFinite(secGrade) ? secGrade : undefined,
            subject: subjLabel || "Assigned Subject",
          });
        };

        if (hasBreakouts) {
          assignment.breakoutAssignments.forEach((b, bIdx) => {
            if (!b?.teacherId && !b?.teacherName) return;
            pushAssignmentRow(
              b.teacherId,
              b.teacherName,
              `${subject}${b.stream ? ` (${b.stream})` : ""}`,
              `${b.teacherId || bIdx}`
            );
          });
          return;
        }

        if (!assignment.teacherId && !assignment.teacherName) {
          return;
        }
        pushAssignmentRow(assignment.teacherId, assignment.teacherName, subject, String(assignment.teacherId || "0"));
      });
    });

    const dirFactor = sortDir === "desc" ? -1 : 1;
    matched.sort((a, b) => {
      let cmp = 0;
      if (sortBy === "teacher") {
        cmp = String(a.teacherName).localeCompare(String(b.teacherName));
        if (cmp === 0) cmp = (Number(a.sectionGrade) || 999) - (Number(b.sectionGrade) || 999);
        if (cmp === 0) cmp = String(a.sectionName).localeCompare(String(b.sectionName));
      } else if (sortBy === "subject") {
        cmp = String(a.subject).localeCompare(String(b.subject));
        if (cmp === 0) cmp = (Number(a.sectionGrade) || 999) - (Number(b.sectionGrade) || 999);
        if (cmp === 0) cmp = String(a.sectionName).localeCompare(String(b.sectionName));
        if (cmp === 0) cmp = String(a.teacherName).localeCompare(String(b.teacherName));
      } else {
        cmp = (Number(a.sectionGrade) || 999) - (Number(b.sectionGrade) || 999);
        if (cmp === 0) cmp = String(a.sectionName).localeCompare(String(b.sectionName));
        if (cmp === 0) cmp = String(a.subject).localeCompare(String(b.subject));
        if (cmp === 0) cmp = String(a.teacherName).localeCompare(String(b.teacherName));
      }
      return cmp * dirFactor;
    });

    let rows = matched;
    if (gradeFilter !== "all") {
      rows = rows.filter((row) => String(row.sectionGrade) === String(gradeFilter));
    }
    const trimmedSearch = searchTerm.trim().toLowerCase();
    if (trimmedSearch) {
      rows = rows.filter(
        (row) =>
          (row.sectionName && row.sectionName.toLowerCase().includes(trimmedSearch)) ||
          (row.teacherName && row.teacherName.toLowerCase().includes(trimmedSearch)) ||
          (row.originalTeacherName && row.originalTeacherName.toLowerCase().includes(trimmedSearch)) ||
          (row.subject && row.subject.toLowerCase().includes(trimmedSearch))
      );
    }

    const publishedLevels = new Set(
      schedulesByType.map((entry) => String(entry?.schedule?.scheduleType || "jhs").toLowerCase())
    );
    const seenAvailableNames = new Set();
    const allUnassignedTeachers = [];

    facultyList.forEach((f) => {
      if (!f) return;
      const statusLower = String(f.status || "Active").trim().toLowerCase();
      if (statusLower === "inactive" || f.archived === true || f.active === false) return;

      const rawGrades = f.gradeLevelAssignments ?? f.gradeLevels;
      const gradeText = Array.isArray(rawGrades) ? rawGrades.join(" ") : String(rawGrades || "");
      const gradeNums = (gradeText.match(/\b(7|8|9|10|11|12)\b/g) || []).map(Number);
      if (gradeNums.length > 0) {
        const hasJhs = gradeNums.some((g) => g >= 7 && g <= 10);
        const hasShs = gradeNums.some((g) => g >= 11 && g <= 12);
        if (offeredLevels === "jhs_only" && !hasJhs) return;
        if (offeredLevels === "shs_only" && !hasShs) return;
        if (publishedLevels.size > 0) {
          const matchesLevel =
            (publishedLevels.has("jhs") && hasJhs) ||
            (publishedLevels.has("shs") && hasShs);
          if (!matchesLevel) return;
        }
      }

      const teacherName = String(f.name || f.teacherName || "").trim();
      if (!teacherName) return;

      const keysToCheck = [f.id, f.employeeId, f.name, f.teacherName]
        .map((v) => String(v || "").trim().toLowerCase())
        .filter(Boolean);
      if (keysToCheck.some((k) => assignedTeacherKeys.has(k) || absentKeysToday.has(k))) return;

      const normName = teacherName.toLowerCase();
      if (seenAvailableNames.has(normName)) return;
      seenAvailableNames.add(normName);

      const deptLabel = String(f.department || f.major || f.specialization || "").trim();
      allUnassignedTeachers.push({
        key: f.id || f.employeeId || normName,
        teacherName,
        deptLabel,
      });
    });

    allUnassignedTeachers.sort((a, b) => a.teacherName.localeCompare(b.teacherName));

    const filteredAvailableTeachers = trimmedSearch
      ? allUnassignedTeachers.filter(
          (t) =>
            t.teacherName.toLowerCase().includes(trimmedSearch) ||
            (t.deptLabel && t.deptLabel.toLowerCase().includes(trimmedSearch))
        )
      : allUnassignedTeachers;

    return {
      currentAssignments: rows,
      allLevelAssignmentsCount: matched.length,
      availableTeachers: filteredAvailableTeachers,
      totalAvailableCount: allUnassignedTeachers.length,
      substituteCount: rows.filter((r) => r.isSubstitute).length,
    };
  }, [
    schedulesByType,
    facultyList,
    sectionList,
    subjectList,
    absencesMap,
    pinchHitMap,
    offeredLevels,
    isViewingToday,
    todayYMD,
    activeDay,
    targetPeriod,
    gradeFilter,
    searchTerm,
    sortBy,
    sortDir,
  ]);

  const availableGrades = useMemo(
    () => getAllGrades(sectionList, currentAssignments),
    [sectionList, currentAssignments]
  );

  useEffect(() => {
    if (gradeFilter !== "all" && !availableGrades.some((g) => String(g) === String(gradeFilter))) {
      setGradeFilter("all");
    }
  }, [availableGrades, gradeFilter]);

  const ord = (n) => {
    if (n % 10 === 1 && n % 100 !== 11) return `${n}st`;
    if (n % 10 === 2 && n % 100 !== 12) return `${n}nd`;
    if (n % 10 === 3 && n % 100 !== 13) return `${n}rd`;
    return `${n}th`;
  };

  const renderSortIndicator = (field) => {
    if (sortBy !== field) return "";
    return sortDir === "asc" ? " ▲" : " ▼";
  };

  const getSortChipStyle = (field) => {
    const active = sortBy === field;
    return {
      border: active ? "1px solid #c7d2fe" : "1px solid #e2e8f0",
      background: active ? "#eef2ff" : "#ffffff",
      color: active ? "#1f2c6f" : "#64748b",
      borderRadius: 7,
      padding: "4px 9px",
      fontSize: 11.5,
      fontWeight: 700,
      cursor: "pointer",
      whiteSpace: "nowrap",
      userSelect: "none",
    };
  };

  const isCustomFilterActive =
    selectedDay !== "live" || selectedPeriodIdx !== -1 || gradeFilter !== "all" || searchTerm.trim() !== "";

  const handleResetToLive = () => {
    setSelectedDay("live");
    setSelectedPeriodIdx(-1);
    setGradeFilter("all");
    setSearchTerm("");
  };

  const bellBadgeColors =
    liveBellStatus.statusMode === "period"
      ? { bg: "#ecfdf5", border: "#a7f3d0", color: "#065f46", dot: "#10b981" }
      : liveBellStatus.statusMode === "break"
      ? { bg: "#fffbeb", border: "#fde68a", color: "#92400e", dot: "#f59e0b" }
      : { bg: "#f1f5f9", border: "#cbd5e1", color: "#475569", dot: "#64748b" };

  return (
    <div style={{ padding: 0 }}>
      {/* Unified Header Matching Admin UI */}
      <div
        style={{
          marginBottom: 16,
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 14,
          flexWrap: "wrap",
        }}
      >
        <div>
          <h1 style={{ margin: 0, color: "#1f2c6f", fontSize: 30, fontWeight: 700 }}>
            Current Assignment View
          </h1>
          <p style={{ margin: "6px 0 0", color: "#5b6787", fontSize: 14 }}>
            {profileMeta.schoolName} • Live class &amp; teacher monitoring from the published timetable.
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 4 }}>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontSize: 12,
              fontWeight: 700,
              color: bellBadgeColors.color,
              background: bellBadgeColors.bg,
              border: `1px solid ${bellBadgeColors.border}`,
              borderRadius: 999,
              padding: "5px 11px",
              whiteSpace: "nowrap",
            }}
            title={liveBellStatus.subtitle}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: "50%",
                background: bellBadgeColors.dot,
                display: "inline-block",
              }}
            />
            {liveBellStatus.badgeLabel}
          </span>
          <span
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: "#3B4197",
              background: "#eef2ff",
              border: "1px solid #c7d2fe",
              borderRadius: 999,
              padding: "5px 11px",
              whiteSpace: "nowrap",
            }}
          >
            S.Y. {String(profileMeta.academicYear).replace("-", "–")} • {profileMeta.activeTerm}
          </span>
        </div>
      </div>

      {/* Filter Card Container Matching Admin Controls */}
      <div
        style={{
          background: "#ffffff",
          border: "1px solid #e3e7ef",
          borderRadius: 14,
          padding: 14,
          marginBottom: 14,
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-between",
          gap: 10,
          flexWrap: "wrap",
        }}
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "minmax(145px, 1fr) minmax(225px, 1.5fr) minmax(115px, 0.8fr) minmax(195px, 1.4fr)",
            gap: 10,
            flex: 1,
            minWidth: 260,
          }}
        >
          <label style={{ display: "grid", gap: 5 }}>
            <span style={{ color: "#475569", fontWeight: 600, fontSize: 12 }}>Day</span>
            <select
              value={selectedDay}
              onChange={(e) => setSelectedDay(e.target.value)}
              style={selectControlStyle()}
            >
              <option value="live">
                {todayName === "Saturday" || todayName === "Sunday"
                  ? `Next School Day (${liveSchoolDay})`
                  : `Today (${liveSchoolDay})`}
              </option>
              <option value="Monday">Monday</option>
              <option value="Tuesday">Tuesday</option>
              <option value="Wednesday">Wednesday</option>
              <option value="Thursday">Thursday</option>
              <option value="Friday">Friday</option>
            </select>
          </label>

          <label style={{ display: "grid", gap: 5 }}>
            <span style={{ color: "#475569", fontWeight: 600, fontSize: 12 }}>Period</span>
            <select
              value={selectedPeriodIdx}
              onChange={(e) => setSelectedPeriodIdx(Number(e.target.value))}
              style={selectControlStyle()}
            >
              <option value={-1}>
                {liveBellStatus.isLiveSession
                  ? `Live Now (${ord(periods[livePeriodIndex]?.periodNum || 1)} Period)`
                  : `Default Preview (${ord(periods[livePeriodIndex]?.periodNum || 1)} Period)`}
              </option>
              {periods.map((p, idx) => (
                <option key={p.label} value={idx}>
                  {ord(p.periodNum)} Period ({p.start12} – {p.end12})
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: "grid", gap: 5 }}>
            <span style={{ color: "#475569", fontWeight: 600, fontSize: 12 }}>Grade</span>
            <select
              value={gradeFilter}
              onChange={(e) => setGradeFilter(e.target.value)}
              style={selectControlStyle()}
            >
              <option value="all">All Grades</option>
              {availableGrades.map((g) => (
                <option key={g} value={g}>
                  Grade {g}
                </option>
              ))}
            </select>
          </label>

          <label style={{ display: "grid", gap: 5 }}>
            <span style={{ color: "#475569", fontWeight: 600, fontSize: 12 }}>Search</span>
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Section, teacher, subject..."
              style={{
                width: "100%",
                height: 36,
                boxSizing: "border-box",
                fontSize: 13,
                padding: "0 10px",
                borderRadius: 9,
                border: "1px solid #cfd7ef",
                color: "#1f2c6f",
                background: "#ffffff",
                fontWeight: 500,
                outline: "none",
              }}
            />
          </label>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {isCustomFilterActive ? (
            <button
              type="button"
              onClick={handleResetToLive}
              style={{
                height: 36,
                padding: "0 12px",
                borderRadius: 9,
                border: "1px solid #c7d2fe",
                background: "#eef2ff",
                color: "#3B4197",
                fontSize: 12,
                fontWeight: 700,
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
              title="Return to Today's current period and clear filters"
            >
              Back to Live
            </button>
          ) : null}

          <span
            style={{
              color: "#1f2c6f",
              fontSize: 13,
              fontWeight: 700,
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontFamily: "monospace",
              background: "#f8faff",
              borderRadius: 9,
              padding: "0 11px",
              border: "1px solid #dce3f2",
              height: 36,
              boxSizing: "border-box",
              whiteSpace: "nowrap",
            }}
          >
            <svg width="14" height="14" viewBox="0 0 20 20" fill="none">
              <circle cx="10" cy="10" r="9" stroke="#3B4197" strokeWidth="2" fill="none" />
              <rect x="9.2" y="4" width="1.6" height="7" rx="0.8" fill="#3B4197" />
              <rect x="10.8" y="10.2" width="1.6" height="5" rx="0.8" transform="rotate(90 10.8 10.2)" fill="#3B4197" />
            </svg>
            {now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" })}
          </span>
        </div>
      </div>

      {/* Scheduled Assignments List */}
      <div
        style={{
          border: "1px solid #e3e7ef",
          background: "#ffffff",
          borderRadius: 14,
          overflow: "hidden",
        }}
      >
        {/* Calm Header Summary + Sort Controls */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 10,
            padding: "11px 18px",
            background: "#f8fafc",
            borderBottom: "1px solid #e3e7ef",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ fontSize: 13.5, fontWeight: 700, color: "#1f2c6f" }}>
              {activeDay} • {ord(targetPeriod)} Period
            </span>
            {activePeriodObj ? (
              <span style={{ fontSize: 12.5, fontWeight: 600, color: "#475569" }}>
                ({activePeriodObj.start12} – {activePeriodObj.end12})
              </span>
            ) : null}
            <span style={{ fontSize: 12, color: "#64748b", fontWeight: 500 }}>
              •{" "}
              {selectedDay === "live" && selectedPeriodIdx === -1 && !liveBellStatus.isLiveSession
                ? liveBellStatus.subtitle
                : `${isShortened ? "Shortened Session" : "Regular Session"} • ${
                    schedulesByType.length > 0 ? "Published Timetable" : "No Published Timetable"
                  }`}
            </span>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <span style={{ fontSize: 12, fontWeight: 700, color: "#475569" }}>
              {currentAssignments.length}
              {currentAssignments.length !== allLevelAssignmentsCount ? ` / ${allLevelAssignmentsCount}` : ""} Class
              {currentAssignments.length === 1 ? "" : "es"} • {totalAvailableCount} Free Teacher
              {totalAvailableCount === 1 ? "" : "s"}
            </span>
            {substituteCount > 0 ? (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: "2px 8px",
                  borderRadius: 999,
                  background: "#dcfce7",
                  color: "#166534",
                  border: "1px solid #bbf7d0",
                }}
              >
                {substituteCount} Sub
              </span>
            ) : null}
            <div style={{ display: "inline-flex", alignItems: "center", gap: 4, marginLeft: 4 }}>
              <span style={{ fontSize: 11.5, fontWeight: 600, color: "#64748b", marginRight: 2 }}>Sort:</span>
              {[
                { key: "teacher", label: "Teacher" },
                { key: "subject", label: "Subject" },
                { key: "section", label: "Section" },
              ].map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  onClick={() => handleHeaderSort(opt.key)}
                  style={getSortChipStyle(opt.key)}
                >
                  {opt.label}
                  {renderSortIndicator(opt.key)}
                </button>
              ))}
            </div>
          </div>
        </div>

        {schedulesByType.length === 0 ? (
          <div
            style={{
              textAlign: "center",
              padding: "28px 20px",
              color: "#64748b",
              background: "#ffffff",
              fontSize: 13.5,
              fontWeight: 600,
            }}
          >
            No published timetable yet for the current academic configuration. Ask an administrator to publish a schedule in{" "}
            <strong>Schedule Generator</strong>.
          </div>
        ) : currentAssignments.length === 0 ? (
          <div
            style={{
              textAlign: "center",
              padding: "24px 20px",
              color: "#64748b",
              background: "#ffffff",
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            No matching scheduled assignments found for {activeDay} • {ord(targetPeriod)} Period.
          </div>
        ) : (
          <div>
            {currentAssignments.map((row, idx) => {
              const isSpecialProgram =
                row.sectionClassification &&
                row.sectionClassification.toLowerCase() !== "regular";
              return (
                <div
                  key={`${row.cellKey}-${idx}`}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    padding: "12px 18px",
                    background: row.isAbsentUncovered ? "#fef2f2" : "#ffffff",
                    borderBottom: idx === currentAssignments.length - 1 ? "none" : "1px solid #eef2f8",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                    {renderPersonAvatar(36, row.isAbsentUncovered)}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span
                          style={{
                            fontSize: 14,
                            fontWeight: 700,
                            color: "#0f172a",
                            lineHeight: 1.3,
                          }}
                        >
                          {row.teacherName}
                        </span>
                        {row.isSubstitute ? (
                          <span
                            style={{
                              fontSize: 10.5,
                              fontWeight: 700,
                              padding: "1px 7px",
                              borderRadius: 999,
                              background: "#dcfce7",
                              color: "#166534",
                              border: "1px solid #bbf7d0",
                            }}
                            title={`Covering for ${row.originalTeacherName}`}
                          >
                            Sub for {row.originalTeacherName}
                          </span>
                        ) : null}
                        {row.isAbsentUncovered ? (
                          <span
                            style={{
                              fontSize: 10.5,
                              fontWeight: 700,
                              padding: "1px 7px",
                              borderRadius: 999,
                              background: "#fee2e2",
                              color: "#991b1b",
                              border: "1px solid #fca5a5",
                            }}
                          >
                            Absent • Needs Sub
                          </span>
                        ) : null}
                      </div>
                      <div
                        style={{
                          fontSize: 12.5,
                          fontWeight: 500,
                          color: "#64748b",
                          marginTop: 2,
                        }}
                      >
                        {row.subject}
                      </div>
                    </div>
                  </div>

                  <span
                    style={{
                      fontSize: 12.5,
                      fontWeight: 700,
                      padding: "5px 13px",
                      borderRadius: 999,
                      background: "#eef2ff",
                      color: "#24326d",
                      whiteSpace: "nowrap",
                      flexShrink: 0,
                    }}
                  >
                    {row.sectionName}
                    {isSpecialProgram ? ` (${row.sectionClassification})` : ""}
                  </span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Available Teachers (No Assignment This Period) */}
      <div
        style={{
          marginTop: 16,
          border: "1px solid #e3e7ef",
          borderRadius: 14,
          background: "#ffffff",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexWrap: "wrap",
            gap: 8,
            padding: "11px 18px",
            background: "#f8fafc",
            borderBottom: "1px solid #e3e7ef",
          }}
        >
          <h2 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: "#1f2c6f" }}>
            Available Teachers (Free This Period)
          </h2>
          <span style={{ fontSize: 12, fontWeight: 700, color: "#475569" }}>
            {availableTeachers.length}
            {searchTerm.trim() ? ` of ${totalAvailableCount}` : ""} Teacher
            {availableTeachers.length === 1 ? "" : "s"}
            {isViewingToday ? " • Excludes Today's Absences" : " • Schedule-based"}
          </span>
        </div>

        {!schedulesByType || schedulesByType.length === 0 ? (
          <div style={{ padding: "14px 16px", fontSize: 13, color: "#64748b", fontWeight: 500 }}>
            No published timetable available to determine unassigned teachers.
          </div>
        ) : availableTeachers.length === 0 ? (
          <div style={{ padding: "14px 16px", fontSize: 13, color: "#64748b", fontWeight: 500 }}>
            {searchTerm.trim()
              ? `No available teachers match "${searchTerm.trim()}".`
              : "All active teachers are scheduled or marked absent for this period."}
          </div>
        ) : (
          <div
            style={{
              padding: 12,
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(235px, 1fr))",
              gap: 8,
            }}
          >
            {availableTeachers.map((teacher) => (
              <div
                key={teacher.key}
                style={{
                  padding: "8px 11px",
                  borderRadius: 10,
                  border: "1px solid #e2e8f0",
                  background: "#f8fafc",
                  display: "flex",
                  alignItems: "center",
                  gap: 9,
                }}
              >
                {renderPersonAvatar(30, false)}
                <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 1 }}>
                  <span
                    style={{
                      fontSize: 13,
                      fontWeight: 600,
                      color: "#1e293b",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {teacher.teacherName}
                  </span>
                  {teacher.deptLabel ? (
                    <span
                      style={{
                        fontSize: 11,
                        color: "#64748b",
                        fontWeight: 500,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                    >
                      {teacher.deptLabel}
                    </span>
                  ) : null}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
