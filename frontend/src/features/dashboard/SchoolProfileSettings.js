import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  DepEdOfficialSeal,
  SchoolOfficialSeal,
  BagongPilipinasLogo,
  DepEdWordmarkLogo,
} from "../../components/common/DepEdSeals";
import {
  getHistoricalSchoolYears,
  syncHistoricalArchivesWithServer,
  loadFullHistoricalYear,
  reuseSectionsFromYear,
  reuseSubjectsFromYear,
  reuseNamingThemesFromYear,
  reuseFacultyFromYear,
  reuseConfigurationsFromYear,
  reusePublishedSchedulesFromYear,
  executeFullRolloverFromYear,
  archiveCurrentSchoolYearAndStartNew,
  buildLiveSchoolYearSnapshot,
  snapshotCurrentSchoolYear,
  deleteHistoricalSchoolYear,
  createFullSystemBackupPayload,
  createFullSystemBackupPayloadAsync,
  parseBackupJsonText,
  restoreBackupPayload,
  validateAcademicYearLabel,
  ROLLOVER_AUDIT_KEY,
} from "../../utils/historicalSchoolYears";
import {
  extractBellInfoFromLevelConfig,
  auditSubjectsCatalogAgainstBell,
  syncSubjectsArrayToBell,
} from "../../utils/bellScheduleMath";
import "../../styles/school-profile.css";

const PROFILE_STORAGE_KEY = "turotugma_school_profile";
const CONFIG_STORAGE_KEY = "turotugma_schedule_configurations";

export function compressImageToDataUrl(fileOrDataUrl, maxDim = 140, quality = 0.8) {
  return new Promise((resolve) => {
    try {
      if (!fileOrDataUrl) {
        resolve("");
        return;
      }

      // If it's a web URL (http:// or https://), keep it as is
      if (typeof fileOrDataUrl === "string" && !fileOrDataUrl.startsWith("data:")) {
        resolve(fileOrDataUrl);
        return;
      }

      const img = new Image();
      img.onload = () => {
        try {
          let width = img.width || 140;
          let height = img.height || 140;
          if (width > maxDim || height > maxDim) {
            if (width > height) {
              height = Math.round((height * maxDim) / width);
              width = maxDim;
            } else {
              width = Math.round((width * maxDim) / height);
              height = maxDim;
            }
          }
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, width);
          canvas.height = Math.max(1, height);
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);

          let resultUrl = "";
          try {
            resultUrl = canvas.toDataURL("image/webp", quality);
            if (!resultUrl || !resultUrl.startsWith("data:image/webp")) {
              resultUrl = canvas.toDataURL("image/png");
            }
          } catch {
            resultUrl = canvas.toDataURL("image/png");
          }
          resolve(resultUrl);
        } catch {
          resolve(typeof fileOrDataUrl === "string" ? fileOrDataUrl : "");
        }
      };

      img.onerror = () => {
        resolve(typeof fileOrDataUrl === "string" ? fileOrDataUrl : "");
      };

      if (typeof fileOrDataUrl === "string") {
        img.src = fileOrDataUrl;
      } else if (fileOrDataUrl instanceof Blob || fileOrDataUrl instanceof File) {
        const reader = new FileReader();
        reader.onload = (e) => {
          img.src = e.target.result;
        };
        reader.onerror = () => resolve("");
        reader.readAsDataURL(fileOrDataUrl);
      } else {
        resolve("");
      }
    } catch {
      resolve("");
    }
  });
}

export function getLevelBranding(profile, level = "jhs") {
  const lvl = level === "shs" ? "shs" : "jhs";
  const defaultSchoolLogo = (profile?.schoolLogoUrl && profile.schoolLogoUrl.startsWith("data:"))
    ? profile.schoolLogoUrl
    : "/diadi-nhs-logo.png?v=1980";
  const lvlBranding = profile?.brandingByLevel?.[lvl];
  if (lvlBranding) {
    return {
      showDepEdSeal: lvlBranding.showDepEdSeal !== false,
      showDepEdWordmark: lvlBranding.showDepEdWordmark !== false,
      depedSealUrl: lvlBranding.depedSealUrl || lvlBranding.depedLogoUrl || "",
      depedLogoUrl: lvlBranding.depedSealUrl || lvlBranding.depedLogoUrl || "",
      depedWordmarkUrl: lvlBranding.depedWordmarkUrl || "",
      showSchoolSeal: lvlBranding.showSchoolSeal !== false,
      schoolLogoUrl: (lvlBranding.schoolLogoUrl && lvlBranding.schoolLogoUrl.startsWith("data:"))
        ? lvlBranding.schoolLogoUrl
        : defaultSchoolLogo,
      showBagongPilipinas: Boolean(lvlBranding.showBagongPilipinas),
      bagongPilipinasLogoUrl: lvlBranding.bagongPilipinasLogoUrl || "",
      footerLogoFormat: lvlBranding.footerLogoFormat || "tri_logo",
    };
  }
  return {
    showDepEdSeal: profile?.showDepEdSeal !== false,
    showDepEdWordmark: profile?.showDepEdWordmark !== false,
    depedSealUrl: profile?.depedSealUrl || profile?.depedLogoUrl || "",
    depedLogoUrl: profile?.depedSealUrl || profile?.depedLogoUrl || "",
    depedWordmarkUrl: profile?.depedWordmarkUrl || "",
    showSchoolSeal: profile?.showSchoolSeal !== false,
    schoolLogoUrl: (profile?.schoolLogoUrl && profile.schoolLogoUrl.startsWith("data:"))
      ? profile.schoolLogoUrl
      : "/diadi-nhs-logo.png?v=1980",
    showBagongPilipinas: lvl === "shs" ? (profile?.showBagongPilipinas !== false) : Boolean(profile?.showBagongPilipinas),
    bagongPilipinasLogoUrl: profile?.bagongPilipinasLogoUrl || "",
    footerLogoFormat: profile?.footerLogoFormat || "tri_logo",
  };
}


export const SCHOOL_PROFILE_TABS = [
  { id: "profile", label: "DNHS Profile & Signatories" },
  { id: "scheduling", label: "Scheduling Configurations" },
  { id: "academic_years", label: "Academic Years & Historical Archives" },
];

export const DEPED_PRESETS = [
  {
    id: "diadi_standard_60",
    name: "DepEd MATATAG 4-Day Standard (60m)",
    badge: "60m • 8 Periods",
    description: "4 meetings × 60m (240 mins/wk) Core, 20m Recess, 60m Lunch, 10m Afternoon Break",
    config: {
      duration: 60,
      manualPeriodCount: 8,
      breaks: {
        morning: { enabled: true, duration: 20, afterPeriod: 2 },
        lunch: { enabled: true, duration: 60, afterPeriod: 4 },
        afternoon: { enabled: true, duration: 10, afterPeriod: 6 },
      },
    },
  },
  {
    id: "do017_shs_60",
    name: "DO 017 Strengthened SHS Trimester",
    badge: "60m • DO 017 Ready",
    description: "60m Periods, 8 Periods/day, 20m Recess, 60m Lunch Break for Grade 11 Trimester Block",
    config: {
      duration: 60,
      manualPeriodCount: 8,
      breaks: {
        morning: { enabled: true, duration: 20, afterPeriod: 2 },
        lunch: { enabled: true, duration: 60, afterPeriod: 4 },
        afternoon: { enabled: false, duration: 15, afterPeriod: 6 },
      },
    },
  },
  {
    id: "friday_shortened_45",
    name: "Friday Shortened / Remediation Day",
    badge: "45m • 6 Periods",
    description: "Shortened session with 45m periods, 15m Recess, 50m Lunch for Friday club/remediation",
    config: {
      duration: 45,
      manualPeriodCount: 6,
      breaks: {
        morning: { enabled: true, duration: 15, afterPeriod: 2 },
        lunch: { enabled: true, duration: 50, afterPeriod: 4 },
        afternoon: { enabled: false, duration: 10, afterPeriod: 6 },
      },
    },
  },
  {
    id: "double_shift_compact_40",
    name: "Double-Shift Compact (40m)",
    badge: "40m • 7 Periods",
    description: "Compact 40m periods designed for high-density schools running double shift schedule",
    config: {
      duration: 40,
      manualPeriodCount: 7,
      breaks: {
        morning: { enabled: true, duration: 15, afterPeriod: 3 },
        lunch: { enabled: false, duration: 30, afterPeriod: 4 },
        afternoon: { enabled: false, duration: 10, afterPeriod: 5 },
      },
    },
  },
];

const DAYS = [
  { full: "Monday", short: "Mon" },
  { full: "Tuesday", short: "Tue" },
  { full: "Wednesday", short: "Wed" },
  { full: "Thursday", short: "Thu" },
  { full: "Friday", short: "Fri" },
  { full: "Saturday", short: "Sat" },
  { full: "Sunday", short: "Sun" },
];

export function getOrdinalNumber(n) {
  const num = Number(n);
  if (!Number.isFinite(num) || num <= 0) return `${n}`;
  const mod100 = num % 100;
  const mod10 = num % 10;
  const suffix = mod100 >= 11 && mod100 <= 13 ? "th" : mod10 === 1 ? "st" : mod10 === 2 ? "nd" : mod10 === 3 ? "rd" : "th";
  return `${num}${suffix}`;
}

export function getOrdinalPeriodLabel(n) {
  return `${getOrdinalNumber(n)} Period`;
}

export function getOrdinalPeriodPairLabel(p1, p2) {
  return `${getOrdinalNumber(p1)} & ${getOrdinalNumber(p2)} Periods`;
}

export function getActiveTermOptions(academicYear = "2026-2027", _offeredLevels = "both") {
  const match = String(academicYear || "").match(/^(\d{4})-(\d{4})$/);
  const startYear = match ? Number(match[1]) : 2026;
  const endYear = match ? Number(match[2]) : 2027;

  return [
    { value: "Term 1", legacyMatch: "Quarter 1", label: `Term 1 (Jun 8 – Sep 15, ${startYear})` },
    { value: "Term 2", legacyMatch: "Quarter 2", label: `Term 2 (Sep 16 – Dec 18, ${startYear})` },
    { value: "Term 3", legacyMatch: "Quarter 3", altLegacyMatch: "Quarter 4", label: `Term 3 (Jan 4 – Apr 8, ${endYear})` },
  ];
}

function parseTimeStrToMins(timeStr, fallbackMins = 450) {
  const parts = String(timeStr || "").split(":").map(Number);
  if (parts.length < 2 || !Number.isFinite(parts[0]) || !Number.isFinite(parts[1])) {
    return fallbackMins;
  }
  return parts[0] * 60 + parts[1];
}

function clampPeriodDuration(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return 60;
  return Math.max(20, Math.min(120, Math.round(n)));
}

function clampBreakDuration(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return 15;
  return Math.max(5, Math.min(90, Math.round(n)));
}

function getDepEdSubjectRule(sub, bellDuration = 60) {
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
    return { tier: "enrichment", targetWeeklyMinutes: 45, label: "DO 012 Guidance / Enrichment (45m/wk)" };
  }

  if (
    code === "ELEMALG" ||
    code === "ENVSCI" ||
    code === "ICT-STEM" ||
    (scope.includes("stem") && !scope.includes("spj"))
  ) {
    return { tier: "local_elective", targetWeeklyMinutes: 135, label: "DNHS Special Program Elective" };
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
      label: bellDuration >= 60 ? "DO 012 Core (4× at 60m)" : "DO 012 Core (5× at 45–55m)",
    };
  }

  // FIL, AP, MAPEH, TLE, SPASPEC, ICT-SPJ, and other JHS learning areas:
  // DO 012 Option A (<50m) requires 5x/wk = 225m; Option B (>=50m) allows 4x/wk = 200m+
  if (bellDuration < 50) {
    return { tier: "do012_flex4", targetWeeklyMinutes: 225, label: "DO 012 Option A (5× at 45m)" };
  }
  return { tier: "do012_flex4", targetWeeklyMinutes: 200, label: "DO 012 Option B (4× at 50–60m)" };
}

function getSubjectTargetWeeklyMinutes(sub, bellDuration = 60) {
  return getDepEdSubjectRule(sub, bellDuration).targetWeeklyMinutes;
}

function reconcileBreaksForPeriodCount(breaks = {}, nextPeriodCount = 8) {
  const maxSlot = Math.max(0, nextPeriodCount - 1);
  const next = {
    morning: { ...(breaks.morning || { enabled: true, duration: 20, afterPeriod: 2 }) },
    lunch: { ...(breaks.lunch || { enabled: true, duration: 60, afterPeriod: 4 }) },
    afternoon: { ...(breaks.afternoon || { enabled: false, duration: 10, afterPeriod: 6 }) },
  };

  if (maxSlot < 1) {
    next.morning.enabled = false;
    next.lunch.enabled = false;
    next.afternoon.enabled = false;
    return next;
  }

  const order = ["morning", "lunch", "afternoon"];
  let minAllowed = 1;

  // Work backward/forward so enabled breaks stay strictly ordered within [1, maxSlot]
  const enabledKeys = order.filter((k) => next[k]?.enabled);
  enabledKeys.forEach((key, idx) => {
    const remainingAfter = enabledKeys.length - 1 - idx;
    const maxForKey = maxSlot - remainingAfter;
    if (minAllowed > maxForKey) {
      next[key].enabled = false;
      return;
    }
    const rawPos = Number(next[key].afterPeriod) || minAllowed;
    const clampedPos = Math.max(minAllowed, Math.min(maxForKey, rawPos));
    next[key].afterPeriod = clampedPos;
    minAllowed = clampedPos + 1;
  });

  // Also clamp disabled breaks' stored afterPeriod so re-enabling starts cleanly
  order.forEach((key) => {
    if (!next[key].enabled) {
      const rawPos = Number(next[key].afterPeriod) || 1;
      next[key].afterPeriod = Math.max(1, Math.min(maxSlot, rawPos));
    }
  });

  return next;
}

const DEFAULT_PROFILE = {
  schoolType: "Public Secondary (DepEd K-12)",
  schoolName: "DIADI NATIONAL HIGH SCHOOL",
  schoolId: "300627",
  division: "Schools Division of Nueva Vizcaya",
  region: "Region II – Cagayan Valley",
  district: "Diadi District",
  address: "Poblacion, Diadi, Nueva Vizcaya",
  email: "300627@deped.gov.ph",
  website: "www.deped-nv.com.ph",
  academicYear: "2026-2027",
  depedLogoUrl: "",
  depedSealUrl: "",
  depedWordmarkUrl: "",
  schoolLogoUrl: "/diadi-nhs-logo.png?v=1980",
  showDepEdSeal: true,
  showDepEdWordmark: true,
  showSchoolSeal: true,
  showBagongPilipinas: false,
  bagongPilipinasLogoUrl: "",
  brandingByLevel: {
    jhs: {
      showDepEdSeal: true,
      showDepEdWordmark: true,
      depedSealUrl: "",
      depedLogoUrl: "",
      depedWordmarkUrl: "",
      showSchoolSeal: true,
      schoolLogoUrl: "/diadi-nhs-logo.png?v=1980",
      showBagongPilipinas: false,
      bagongPilipinasLogoUrl: "",
      footerLogoFormat: "tri_logo",
    },
    shs: {
      showDepEdSeal: true,
      showDepEdWordmark: true,
      depedSealUrl: "",
      depedLogoUrl: "",
      depedWordmarkUrl: "",
      showSchoolSeal: true,
      schoolLogoUrl: "/diadi-nhs-logo.png?v=1980",
      showBagongPilipinas: true,
      bagongPilipinasLogoUrl: "",
      footerLogoFormat: "tri_logo",
    },
  },
  shiftMode: "single_day", // 'single_day' | 'double_shift'
  morningShiftStartTime: "06:00",
  morningShiftEndTime: "12:00",
  afternoonShiftStartTime: "12:00",
  afternoonShiftEndTime: "18:00",
  offeredLevels: "both", // 'both' | 'jhs_only' | 'shs_only'
  activeTerm: "Term 1", // 'Term 1' | 'Term 2' | 'Term 3' (Unified School Calendar)
  calendarSystem: "trimester", // 'trimester' (3 Terms unified) | 'semester'
  jhsTerm: "Term 1",
  shsCalendarSystem: "trimester", // 'trimester' | 'semester'
  shsActiveTerm: "Term 1", // 'Term 1' | 'Term 2' | 'Term 3'
  shsSemester: "First Semester", // for legacy cohort
  shsTermsConfig: {
    term1: { name: "Term 1", startDate: "2026-06-08", endDate: "2026-09-15", instructionalWeeks: 13, openingDays: 3, endDays: 2 },
    term2: { name: "Term 2", startDate: "2026-09-16", endDate: "2026-12-18", instructionalWeeks: 13, openingDays: 0, endDays: 3 },
    term3: { name: "Term 3", startDate: "2027-01-04", endDate: "2027-04-08", instructionalWeeks: 13, openingDays: 0, endDays: 5 },
  },
  schoolHeadName: "GABRIEL C. ULLANI EdD",
  schoolHeadTitle: "Secondary School Principal II",
  signatoryMode: "level_specific", // 'level_specific' | 'uniform'
  signatoriesByLevel: {
    jhs: {
      level: "jhs",
      workflowType: "district",
      workflowLabel: "School & District Level Operational Approval",
      workflowBadge: "District In-Charge / PSDS Approval",
      workflowDescription: "Standard operational approval for Junior High School timetables (Grades 7–10). Prepared by the Subject Timetable Committee and approved by the District In-Charge.",
      showConformed: true,
      preparedByHeading: "Prepared by (Timetable Committee / Subject Coordinators):",
      conformedHeading: "Conformed:",
      recommendingApprovalHeading: "Recommending Approval:",
      approvedHeading: "Approved:",
      preparedBy: [
        { name: "RANDY V. GALGO, MTI", title: "CIC, MAPEH & SPA" },
        { name: "GILBERT B. MIGANO, MTI", title: "CIC, SCIENCE & MATHEMATICS" },
        { name: "CORNELIA V. DELA CRUZ, MTI", title: "CIC, AP, EsP & TLE" },
        { name: "ARLEE M. VICMUDO, MTI", title: "CIC, Language & SPJ" },
      ],
      conformed: { name: "FREDIRICK R. VICMUDO, HT III", title: "Asst. Principal Designate" },
      recommendingApproval: { name: "GABRIEL C. ULLANI EdD", title: "Secondary School Principal II" },
      approved: { name: "CARMELITA L. PALE EdD", title: "District_In-Charge" },
    },
    shs: {
      level: "shs",
      workflowType: "division",
      workflowLabel: "Schools Division Office (SDO) Statutory Approval",
      workflowBadge: "Schools Division Superintendent Approval (DO 017)",
      workflowDescription: "Official statutory approval for Senior High School class programs (Grades 11–12, DO 017). Submitted by the School Head, reviewed by CID Chief, and approved by the Schools Division Superintendent.",
      showConformed: true,
      preparedByHeading: "Prepared by:",
      conformedHeading: "Reviewed:",
      recommendingApprovalHeading: "Recommending Approval:",
      approvedHeading: "Approved:",
      preparedBy: [
        { name: "ROBERTO D. CUTILLON", title: "School Principal IV" },
      ],
      conformed: { name: "MARICEL S. FRANCO PhD, CESE", title: "Chief Education Supervisor, CID" },
      recommendingApproval: { name: "ADONIS C. CEPEREZ EdD, CESE", title: "Assistant Schools Division Superintendent" },
      approved: { name: "ORLANDO E. MANUEL PhD, CESO V", title: "Schools Division Superintendent" },
    },
  },
  signatories: {
    preparedBy: [
      { name: "RANDY V. GALGO, MTI", title: "CIC, MAPEH & SPA" },
      { name: "GILBERT B. MIGANO, MTI", title: "CIC, SCIENCE & MATHEMATICS" },
      { name: "CORNELIA V. DELA CRUZ, MTI", title: "CIC, AP, EsP & TLE" },
      { name: "ARLEE M. VICMUDO, MTI", title: "CIC, Language & SPJ" },
    ],
    conformed: { name: "FREDIRICK R. VICMUDO, HT III", title: "Asst. Principal Designate" },
    recommendingApproval: { name: "GABRIEL C. ULLANI EdD", title: "Secondary School Principal II" },
    approved: { name: "CARMELITA L. PALE EdD", title: "District_In-Charge" },
  },
};

export const DEFAULT_SIGNATORIES_BY_LEVEL = DEFAULT_PROFILE.signatoriesByLevel;


const DEFAULT_SESSION_CONFIG = {
  duration: 60,
  manualPeriodCount: 8,
  breaks: {
    morning: { enabled: true, duration: 20, afterPeriod: 2 },
    lunch: { enabled: true, duration: 60, afterPeriod: 4 },
    afternoon: { enabled: false, duration: 15, afterPeriod: 6 },
  },
};

const DEFAULT_LEVEL_CONFIG = {
  schoolStartTime: "07:30",
  schoolEndTime: "17:00",
  periodCalculationMode: "manual", // 'manual'
  dayAssignments: {
    Monday: "regular",
    Tuesday: "regular",
    Wednesday: "regular",
    Thursday: "regular",
    Friday: "shortened",
    Saturday: "off",
    Sunday: "off",
  },
  sessions: {
    regular: {
      duration: 60,
      manualPeriodCount: 8,
      breaks: {
        morning: { enabled: true, duration: 20, afterPeriod: 2 },
        lunch: { enabled: true, duration: 60, afterPeriod: 4 },
        afternoon: { enabled: true, duration: 10, afterPeriod: 6 },
      },
    },
    shortened: {
      duration: 45,
      manualPeriodCount: 6,
      breaks: {
        morning: { enabled: true, duration: 15, afterPeriod: 2 },
        lunch: { enabled: true, duration: 50, afterPeriod: 4 },
        afternoon: { enabled: false, duration: 10, afterPeriod: 6 },
      },
    },
  },
  constraints: {
    enforceNoDoubleBooking: true,
    enforceUnavailablePeriods: true,
    enforceExpertiseAndGradeMatch: true,
    enforceFixedPeriods: true,
    teacherAssignmentPolicy: "consolidated_balanced", // 'consolidated_balanced' | 'equal_balance' | 'prioritize_regular' | 'hybrid_weighted'
    enforceMaxLoadCap: true,
    maxTeachingLoadCap: 24,
    applyDO005AdvisoryAncillaryCredits: true,
    enforceMaxPreparations: true,
    maxDistinctPreparations: 3,
    enforceStudentCoreBalance: true,
    flagCeremonyDay: "Monday",
    flagCeremonyPeriod: 1,
  },
};

const DEFAULT_CONFIGS = {
  jhs: { ...DEFAULT_LEVEL_CONFIG },
  shs: {
    ...DEFAULT_LEVEL_CONFIG,
    dayAssignments: {
      Monday: "regular",
      Tuesday: "regular",
      Wednesday: "regular",
      Thursday: "regular",
      Friday: "shortened",
      Saturday: "off",
      Sunday: "off",
    },
  },
};

export function SchoolConfigurationHealth({ profile, configs }) {
  const jhsPeriods = configs?.jhs?.sessions?.regular?.manualPeriodCount || 8;
  const facultyCount = useMemo(() => {
    try {
      const raw = window.localStorage.getItem("turotugma_faculty");
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list.length : 0;
    } catch {
      return 0;
    }
  }, []);

  const sectionsCount = useMemo(() => {
    try {
      const raw = window.localStorage.getItem("turotugma_sections_created");
      if (!raw) return 0;
      const data = JSON.parse(raw);
      let count = 0;
      if (data?.jhs) {
        Object.values(data.jhs).forEach((g) => {
          if (Array.isArray(g?.sections)) count += g.sections.length;
        });
      }
      if (data?.shs) {
        Object.values(data.shs).forEach((g) => {
          if (Array.isArray(g?.sections)) count += g.sections.length;
        });
      }
      return count;
    } catch {
      return 0;
    }
  }, []);

  const checks = [
    {
      id: "identity",
      label: "School Identity",
      detail: profile.schoolName || "Diadi NHS",
      isReady: Boolean(profile.schoolName && profile.division),
    },
    {
      id: "calendar",
      label: "Academic Calendar",
      detail: `SY ${profile.academicYear || "2026-2027"} • ${profile.activeTerm || profile.shsActiveTerm || "Term 1"}`,
      isReady: Boolean(profile.academicYear && profile.offeredLevels),
    },
    {
      id: "bell",
      label: "Bell Schedule",
      detail: `${jhsPeriods} Periods/day`,
      isReady: jhsPeriods >= 6,
    },
    {
      id: "policy",
      label: "DepEd Policies",
      detail: profile.shiftMode === "double_shift" ? "Double-Shift Active" : "DO 005 Standard",
      isReady: true,
    },
    {
      id: "signatories",
      label: "Signatories",
      detail: "Signatory Roster Ready",
      isReady: Boolean(
        (profile.signatoriesByLevel?.jhs?.approved?.name || profile.signatories?.approved?.name) &&
        (profile.signatoriesByLevel?.shs?.approved?.name || profile.signatories?.approved?.name)
      ),
    },
    {
      id: "classes",
      label: "Faculty & Sections",
      detail: facultyCount > 0 ? `${facultyCount} Faculty • ${sectionsCount} Sections` : "Catalog Connected",
      isReady: true,
    },
  ];

  const readyCount = checks.filter((c) => c.isReady).length;
  const percentage = Math.round((readyCount / checks.length) * 100);

  return (
    <div
      style={{
        background: "linear-gradient(135deg, #ffffff 0%, #f8faff 100%)",
        border: "1px solid #dce5ff",
        borderRadius: 14,
        padding: "16px 20px",
        marginBottom: 20,
        boxShadow: "0 2px 10px rgba(31, 44, 111, 0.05)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 14, marginBottom: 12 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <span style={{ fontSize: 13, fontWeight: 800, textTransform: "uppercase", letterSpacing: 0.8, color: "#1f2c6f" }}>
              School Configuration Readiness
            </span>
            <span
              style={{
                fontSize: 11,
                fontWeight: 800,
                padding: "2px 8px",
                borderRadius: 999,
                background: percentage === 100 ? "#dcfce7" : "#fef3c7",
                color: percentage === 100 ? "#166534" : "#92400e",
                border: percentage === 100 ? "1px solid #bbf7d0" : "1px solid #fde68a",
              }}
            >
              {percentage === 100 ? "100% Ready for Schedule Generation" : `${readyCount} of ${checks.length} Areas Configured`}
            </span>
          </div>
          <p style={{ margin: "3px 0 0", fontSize: 12, color: "#5b6787" }}>
            Operational health status of administrative parameters, academic calendar, and DepEd compliance rules.
          </p>
        </div>

        {/* Progress Bar & Score */}
        <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 200 }}>
          <div style={{ flex: 1, height: 8, background: "#e2e8f0", borderRadius: 999, overflow: "hidden" }}>
            <div
              style={{
                height: "100%",
                width: `${percentage}%`,
                background: percentage === 100 ? "linear-gradient(90deg, #3B4197, #16a34a)" : "linear-gradient(90deg, #3B4197, #2563eb)",
                borderRadius: 999,
                transition: "width 0.4s ease",
              }}
            />
          </div>
          <span style={{ fontSize: 14, fontWeight: 800, color: percentage === 100 ? "#16a34a" : "#1f2c6f" }}>
            {percentage}%
          </span>
        </div>
      </div>

      {/* Checklist Grid */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 8 }}>
        {checks.map((chk) => (
          <div
            key={chk.id}
            style={{
              background: "#ffffff",
              border: chk.isReady ? "1px solid #bbf7d0" : "1px solid #e2e8f0",
              borderRadius: 8,
              padding: "7px 10px",
              display: "flex",
              alignItems: "center",
              gap: 8,
            }}
          >
            <span
              style={{
                width: 18,
                height: 18,
                borderRadius: "50%",
                background: chk.isReady ? "#16a34a" : "#94a3b8",
                color: "#ffffff",
                fontSize: 9.5,
                fontWeight: 900,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                flexShrink: 0,
              }}
            >
              OK
            </span>
            <div style={{ overflow: "hidden" }}>
              <div style={{ fontSize: 11, fontWeight: 700, color: "#1e293b", whiteSpace: "nowrap", textOverflow: "ellipsis", overflow: "hidden" }}>
                {chk.label}
              </div>
              <div style={{ fontSize: 10, color: "#64748b", whiteSpace: "nowrap", textOverflow: "ellipsis", overflow: "hidden" }}>
                {chk.detail}
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export default function SchoolProfileSettings() {
  const [activeSubTab, setActiveSubTab] = useState(() => {
    if (typeof window !== "undefined") {
      const param = new URLSearchParams(window.location.search).get("subtab");
      if (param === "config" || param === "scheduling-configurations" || param === "scheduling" || param === "bell") return "scheduling";
      if (param === "profile" || param === "identity" || param === "letterhead" || param === "signatories") return "profile";
      if (param === "academic_years" || param === "academic_policies" || param === "terms" || param === "rollover" || param === "calendar" || param === "constraints" || param === "deped" || param === "policies") return "academic_years";
    }
    return "profile";
  });

  const handleTabChange = (tabId) => {
    setActiveSubTab(tabId);
    if (typeof window !== "undefined" && window.history?.replaceState) {
      const url = new URL(window.location);
      url.searchParams.set("subtab", tabId);
      window.history.replaceState({}, "", url);
    }
  };
  const [activeLevel, setActiveLevel] = useState("jhs"); // 'jhs' | 'shs'
  const signatoryLevel = activeLevel;
  const sealLevel = activeLevel;
  const setSignatoryLevel = setActiveLevel;
  const setSealLevel = setActiveLevel;
  const [activeSession, setActiveSession] = useState("regular"); // 'regular' | 'shortened'
  const [profile, setProfile] = useState(() => getInitialProfile());
  const [configs, setConfigs] = useState(() => getInitialConfigs());
  const [liveSubjects, setLiveSubjects] = useState([]);
  const [showPeriodCalculator, setShowPeriodCalculator] = useState(false);
  const [showDirectUrlInput, setShowDirectUrlInput] = useState(false);
  const [notice, setNotice] = useState("");
  const [noticeType, setNoticeType] = useState("success");
  const noticeTimerRef = useRef(null);

  const depedFileInputRef = useRef(null);
  const depedWordmarkFileInputRef = useRef(null);
  const schoolFileInputRef = useRef(null);
  const bagongPilipinasFileInputRef = useRef(null);

  const [simTeachingHours, setSimTeachingHours] = useState(20);
  const [simIsAdviser, setSimIsAdviser] = useState(true);
  const [simIsAncillary, setSimIsAncillary] = useState(false);

  // Historical School Years Archives & Rollover State
  const [historicalYears, setHistoricalYears] = useState(() => getHistoricalSchoolYears());
  const [liveDataVersion, setLiveDataVersion] = useState(0);
  const [archiveSearchQuery, setArchiveSearchQuery] = useState("");
  const [archiveTypeFilter, setArchiveTypeFilter] = useState("all"); // "all" | "school" | "imported" | "sample"
  const [archiveViewMode, setArchiveViewMode] = useState("cards"); // "cards" | "table"
  const [archivePage, setArchivePage] = useState(1);
  const [loadingArchiveYearId, setLoadingArchiveYearId] = useState(null);
  const [showAuditHistory, setShowAuditHistory] = useState(false);
  const [inspectingYear, setInspectingYear] = useState(null);
  const [inspectLevel, setInspectLevel] = useState("jhs");
  const [inspectSubTab, setInspectSubTab] = useState("overview");
  const [inspectScheduleSectionId, setInspectScheduleSectionId] = useState("");
  const [inspectScheduleMode, setInspectScheduleMode] = useState("section"); // "section" | "teacher"
  const [inspectScheduleTeacherId, setInspectScheduleTeacherId] = useState("");
  const [deletingArchiveId, setDeletingArchiveId] = useState(null);
  const [backupImportPreview, setBackupImportPreview] = useState(null);
  const [backupImportError, setBackupImportError] = useState("");
  const backupFileInputRef = useRef(null);
  const archivedPrintRef = useRef(null);
  const [reuseModalYear, setReuseModalYear] = useState(null);
  const [confirmFullRollover, setConfirmFullRollover] = useState(false);
  const [reuseTargetLevel, setReuseTargetLevel] = useState("both");

  useEffect(() => {
    setConfirmFullRollover(false);
  }, [reuseModalYear]);

  useEffect(() => {
    setArchivePage(1);
  }, [archiveSearchQuery, archiveTypeFilter, archiveViewMode]);

  useEffect(() => {
    let active = true;
    const syncArchives = async () => {
      const res = await syncHistoricalArchivesWithServer();
      if (active && Array.isArray(res?.archives)) {
        setHistoricalYears(res.archives);
      }
    };
    syncArchives();
    const bumpLiveVersion = () => {
      if (active) setLiveDataVersion((v) => v + 1);
    };
    const onRemote = () => {
      syncArchives();
      bumpLiveVersion();
    };
    if (typeof window !== "undefined") {
      window.addEventListener("turotugma:xampp-remote-update", onRemote);
      window.addEventListener("turotugma:sections-updated", bumpLiveVersion);
      window.addEventListener("turotugma:faculty-updated", bumpLiveVersion);
      window.addEventListener("turotugma_faculty_updated", bumpLiveVersion);
      window.addEventListener("turotugma:subjects-updated", bumpLiveVersion);
      window.addEventListener("turotugma_subjects_updated", bumpLiveVersion);
      window.addEventListener("turotugma:schedule-updated", bumpLiveVersion);
      window.addEventListener("turotugma:config-updated", bumpLiveVersion);
    }
    return () => {
      active = false;
      if (typeof window !== "undefined") {
        window.removeEventListener("turotugma:xampp-remote-update", onRemote);
        window.removeEventListener("turotugma:sections-updated", bumpLiveVersion);
        window.removeEventListener("turotugma:faculty-updated", bumpLiveVersion);
        window.removeEventListener("turotugma_faculty_updated", bumpLiveVersion);
        window.removeEventListener("turotugma:subjects-updated", bumpLiveVersion);
        window.removeEventListener("turotugma_subjects_updated", bumpLiveVersion);
        window.removeEventListener("turotugma:schedule-updated", bumpLiveVersion);
        window.removeEventListener("turotugma:config-updated", bumpLiveVersion);
      }
    };
  }, []);
  const [reuseOptions, setReuseOptions] = useState({
    sections: true,
    themes: true,
    subjects: true,
    faculty: true,
    ancillaries: true,
    configs: true,
    schedules: true,
  });

  // Start Next School Year / Rollover Wizard Modal State
  const [newYearModalOpen, setNewYearModalOpen] = useState(false);
  const [nextYearLabelInput, setNextYearLabelInput] = useState("2027-2028");
  const [newYearMode, setNewYearMode] = useState("recommended"); // "recommended" | "selective" | "scratch"
  const [newYearKeepOptions, setNewYearKeepOptions] = useState({
    sections: true,
    themes: true,
    subjects: true,
    faculty: true,
    ancillaries: true,
    configs: true,
    schedules: false,
  });

  // Controlled draft input for Active Academic Year Label so invalid typing never corrupts live S.Y. header or storage
  const [academicYearInput, setAcademicYearInput] = useState(() => {
    const check = validateAcademicYearLabel(profile.academicYear);
    return check.valid ? check.normalized : "2026-2027";
  });
  const [isEditingActiveYearLabel, setIsEditingActiveYearLabel] = useState(false);

  useEffect(() => {
    const check = validateAcademicYearLabel(profile.academicYear);
    if (check.valid && academicYearInput !== check.normalized) {
      setAcademicYearInput(check.normalized);
    }
  }, [profile.academicYear]);

  const activeYearValidation = useMemo(
    () => validateAcademicYearLabel(academicYearInput),
    [academicYearInput]
  );

  const nextYearValidation = useMemo(
    () =>
      validateAcademicYearLabel(nextYearLabelInput, {
        isRolloverTarget: true,
        currentYear: profile.academicYear || "2026-2027",
      }),
    [nextYearLabelInput, profile.academicYear]
  );

  const schoolNameError = useMemo(() => {
    const trimmed = String(profile.schoolName || "").trim();
    if (!trimmed) return "School Name is required.";
    if (trimmed.length < 3) return "School Name must be at least 3 characters.";
    return null;
  }, [profile.schoolName]);

  const schoolIdError = useMemo(() => {
    const trimmed = String(profile.schoolId || "").trim();
    if (!trimmed) return null; // Optional field
    if (!/^\d{6}$/.test(trimmed)) {
      return "Invalid School ID: DepEd School ID must be a 6-digit number (e.g., 300627).";
    }
    return null;
  }, [profile.schoolId]);

  const [rolloverSourceYear, setRolloverSourceYear] = useState("2025-2026");
  const [rolloverOptions, setRolloverOptions] = useState({
    faculty: true,
    subjects: true,
    sections: true,
  });

  const [isHeaderPreviewOpen, setIsHeaderPreviewOpen] = useState(true);
  const [isEditingIdentity, setIsEditingIdentity] = useState(false);
  const [lastSavedTime, setLastSavedTime] = useState(() => new Date());
  const [saveStatus, setSaveStatus] = useState("saved");
  const isInitialMount = useRef(true);

  const emailError = useMemo(() => {
    const trimmed = String(profile.email || "").trim();
    if (!trimmed) return null;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      return "Please enter a valid institutional email (e.g. 300627@deped.gov.ph).";
    }
    return null;
  }, [profile.email]);

  const websiteError = useMemo(() => {
    const trimmed = String(profile.website || "").trim();
    if (!trimmed) return null;
    if (!/^(https?:\/\/)?([a-zA-Z0-9-]+\.)+[a-zA-Z]{2,}(\/\S*)?$/.test(trimmed)) {
      return "Please enter a valid website URL (e.g. www.deped-nv.com.ph).";
    }
    return null;
  }, [profile.website]);

  const hasBlankSignatory = useMemo(() => {
    const sigObj =
      (profile.signatoriesByLevel && profile.signatoriesByLevel[signatoryLevel]) ||
      DEFAULT_SIGNATORIES_BY_LEVEL[signatoryLevel] ||
      DEFAULT_SIGNATORIES_BY_LEVEL.jhs;
    const preparedList = Array.isArray(sigObj.preparedBy) ? sigObj.preparedBy : [];
    const hasEmptyPrepared = preparedList.some((s) => !String(s?.name || "").trim());
    const hasEmptyConformed = sigObj.showConformed !== false && !String(sigObj.conformed?.name || "").trim();
    const hasEmptyRecommending = !String(sigObj.recommendingApproval?.name || "").trim();
    const hasEmptyApproved = !String(sigObj.approved?.name || "").trim();
    return hasEmptyPrepared || hasEmptyConformed || hasEmptyRecommending || hasEmptyApproved;
  }, [profile.signatoriesByLevel, signatoryLevel]);

  const activeStats = useMemo(() => {
    if (typeof window === "undefined") {
      return { jhsSections: 8, shsSections: 6, jhsFaculty: 16, shsFaculty: 12, totalSubjects: 27 };
    }
    try {
      const rawSec = JSON.parse(window.localStorage.getItem("turotugma_sections_created") || "null") || {};
      let jhsSections = 0;
      let shsSections = 0;
      if (rawSec?.jhs) {
        Object.values(rawSec.jhs).forEach((g) => {
          if (Array.isArray(g?.sections)) jhsSections += g.sections.length;
        });
      }
      if (rawSec?.shs) {
        Object.values(rawSec.shs).forEach((g) => {
          if (Array.isArray(g?.sections)) shsSections += g.sections.length;
        });
      }

      const rawFac = JSON.parse(window.localStorage.getItem("turotugma_faculty") || "[]") || [];
      let jhsFaculty = 0;
      let shsFaculty = 0;
      if (Array.isArray(rawFac)) {
        rawFac.forEach((f) => {
          const grades = Array.isArray(f?.gradeLevelAssignments) ? f.gradeLevelAssignments.join(" ") : "";
          if (f?.schoolLevel === "shs" || /11|12/.test(grades)) shsFaculty++;
          else jhsFaculty++;
        });
      }

      const rawSub = JSON.parse(window.localStorage.getItem("turotugma_subjects") || "[]") || [];
      const totalSubjects = Array.isArray(rawSub) ? rawSub.length : 0;

      return {
        jhsSections,
        shsSections,
        jhsFaculty,
        shsFaculty,
        totalSubjects,
      };
    } catch {
      return { jhsSections: 8, shsSections: 6, jhsFaculty: 16, shsFaculty: 12, totalSubjects: 27 };
    }
  }, [newYearModalOpen, historicalYears, liveDataVersion]);

  useEffect(() => {
    if (profile.offeredLevels === "jhs_only") {
      if (activeLevel !== "jhs") setActiveLevel("jhs");
      if (inspectLevel !== "jhs") setInspectLevel("jhs");
      if (reuseTargetLevel !== "jhs") setReuseTargetLevel("jhs");
    } else if (profile.offeredLevels === "shs_only") {
      if (activeLevel !== "shs") setActiveLevel("shs");
      if (inspectLevel !== "shs") setInspectLevel("shs");
      if (reuseTargetLevel !== "shs") setReuseTargetLevel("shs");
    }
  }, [profile.offeredLevels, activeLevel, inspectLevel, reuseTargetLevel]);

  useEffect(() => {
    const syncLiveSubjects = () => {
      if (typeof window === "undefined") return;
      try {
        const raw = window.localStorage.getItem("turotugma_subjects");
        const parsed = raw ? JSON.parse(raw) : null;
        if (Array.isArray(parsed) && parsed.length > 0) {
          setLiveSubjects(parsed);
          return;
        }
      } catch {
        // Fallback to default MATATAG subjects
      }
      setLiveSubjects(Array.isArray(DEFAULT_MATATAG_SUBJECTS) ? DEFAULT_MATATAG_SUBJECTS : []);
    };
    syncLiveSubjects();
    const handleStorage = (e) => {
      if (!e.key || e.key === "turotugma_subjects") syncLiveSubjects();
    };
    window.addEventListener("storage", handleStorage);
    window.addEventListener("turotugma_subjects_updated", syncLiveSubjects);
    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("turotugma_subjects_updated", syncLiveSubjects);
    };
  }, []);

  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    // Block auto-save if any profile input has a validation error
    if (
      schoolNameError ||
      schoolIdError ||
      emailError ||
      websiteError ||
      !validateAcademicYearLabel(profile.academicYear).valid
    ) {
      setSaveStatus("error");
      return;
    }
    setSaveStatus("saving");
    const timer = setTimeout(() => {
      try {
        window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
        if (typeof window !== "undefined") {
          window.dispatchEvent(new Event("turotugma:profile-updated"));
        }
        setSaveStatus("saved");
        setLastSavedTime(new Date());
      } catch (err) {
        console.warn("Auto-save storage issue:", err);
        setSaveStatus("error");
        showNotice("Auto-save failed: browser storage quota exceeded. Try using smaller logo images.", "error");
      }
    }, 850);
    return () => clearTimeout(timer);
  }, [profile, schoolNameError, schoolIdError, emailError, websiteError]);

  const formatSavedTime = (date) => {
    if (!date) return "just now";
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  };

  const updateActiveBranding = (updates) => {
    setProfile((prev) => {
      const cur = getLevelBranding(prev, sealLevel);
      const updated = { ...cur, ...updates };
      const nextBrandingByLevel = {
        ...(prev.brandingByLevel || {
          jhs: getLevelBranding(prev, "jhs"),
          shs: getLevelBranding(prev, "shs"),
        }),
        [sealLevel]: updated,
      };
      return {
        ...prev,
        brandingByLevel: nextBrandingByLevel,
        ...(sealLevel === signatoryLevel ? updated : {}),
      };
    });
  };

  const showNotice = (message, type = "success") => {
    if (noticeTimerRef.current) {
      window.clearTimeout(noticeTimerRef.current);
    }
    setNotice(message);
    setNoticeType(type);
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice("");
    }, 2600);
  };

  const handleDepEdLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showNotice("DepEd circular seal image file must be under 5MB.", "error");
      return;
    }
    try {
      const compressed = await compressImageToDataUrl(file, 140, 0.82);
      if (compressed) {
        updateActiveBranding({ depedSealUrl: compressed, depedLogoUrl: compressed, showDepEdSeal: true });
        showNotice(`DepEd Circular Seal for ${sealLevel.toUpperCase()} uploaded and synced with header.`, "success");
      } else {
        showNotice("Could not process image file.", "error");
      }
    } catch (err) {
      showNotice("Failed to process image: " + err.message, "error");
    }
    e.target.value = "";
  };

  const handleResetDepEdLogo = () => {
    updateActiveBranding({ depedSealUrl: "", depedLogoUrl: "" });
    showNotice(`Reset ${sealLevel.toUpperCase()} to official vector DepEd Circular Seal.`, "info");
  };

  const handleDepEdWordmarkUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showNotice("DepEd wordmark image file must be under 5MB.", "error");
      return;
    }
    try {
      const compressed = await compressImageToDataUrl(file, 220, 0.82);
      if (compressed) {
        updateActiveBranding({ depedWordmarkUrl: compressed, showDepEdWordmark: true });
        showNotice(`DepEd Text Logo for ${sealLevel.toUpperCase()} uploaded and synced with signatories footer.`, "success");
      } else {
        showNotice("Could not process image file.", "error");
      }
    } catch (err) {
      showNotice("Failed to process image: " + err.message, "error");
    }
    e.target.value = "";
  };

  const handleResetDepEdWordmark = () => {
    updateActiveBranding({ depedWordmarkUrl: "" });
    showNotice(`Reset ${sealLevel.toUpperCase()} to official vector DepEd Wordmark (DO 001 Torch).`, "info");
  };

  const handleSchoolLogoUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showNotice("School emblem image file must be under 5MB.", "error");
      return;
    }
    try {
      const compressed = await compressImageToDataUrl(file, 160, 0.85);
      if (compressed) {
        updateActiveBranding({ schoolLogoUrl: compressed, showSchoolSeal: true });
        showNotice(`School Crest for ${sealLevel.toUpperCase()} updated with custom image.`, "success");
      } else {
        showNotice("Could not process image file.", "error");
      }
    } catch (err) {
      showNotice("Failed to process image: " + err.message, "error");
    }
    e.target.value = "";
  };

  const handleResetSchoolLogo = () => {
    updateActiveBranding({ schoolLogoUrl: "/diadi-nhs-logo.png?v=1980" });
    showNotice(`Reset ${sealLevel.toUpperCase()} to authentic Diadi National High School crest.`, "info");
  };

  const handleBagongPilipinasUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showNotice("Bagong Pilipinas logo image file must be under 5MB.", "error");
      return;
    }
    try {
      const compressed = await compressImageToDataUrl(file, 140, 0.82);
      if (compressed) {
        updateActiveBranding({ bagongPilipinasLogoUrl: compressed, showBagongPilipinas: true });
        showNotice(`Bagong Pilipinas logo for ${sealLevel.toUpperCase()} uploaded and synced.`, "success");
      } else {
        showNotice("Could not process image file.", "error");
      }
    } catch (err) {
      showNotice("Failed to process image: " + err.message, "error");
    }
    e.target.value = "";
  };

  const handleResetBagongPilipinas = () => {
    updateActiveBranding({ bagongPilipinasLogoUrl: "" });
    showNotice(`Reset ${sealLevel.toUpperCase()} to official vector Bagong Pilipinas logo.`, "info");
  };

  const handleApplyPreset = (preset) => {
    updateActiveSessionConfig((sCfg) => ({
      ...sCfg,
      duration: preset.config.duration,
      manualPeriodCount: preset.config.manualPeriodCount,
      breaks: {
        morning: { ...sCfg.breaks.morning, ...preset.config.breaks.morning },
        lunch: { ...sCfg.breaks.lunch, ...preset.config.breaks.lunch },
        afternoon: { ...sCfg.breaks.afternoon, ...preset.config.breaks.afternoon },
      },
    }));
    showNotice(`Applied ${preset.name} (${preset.badge})!`, "success");
  };

  const handleSaveProfile = async () => {
    if (schoolNameError) {
      showNotice(schoolNameError, "error");
      return;
    }
    if (schoolIdError) {
      showNotice(schoolIdError, "error");
      return;
    }
    if (emailError) {
      showNotice(emailError, "error");
      return;
    }
    if (websiteError) {
      showNotice(websiteError, "error");
      return;
    }
    if (!activeYearValidation.valid) {
      showNotice(activeYearValidation.error, "error");
      return;
    }

    const compressLogoFields = async (obj) => {
      if (!obj || typeof obj !== "object") return obj;
      const copy = { ...obj };
      const fields = [
        ["depedLogoUrl", 140, 0.8],
        ["depedSealUrl", 140, 0.8],
        ["depedWordmarkUrl", 220, 0.8],
        ["schoolLogoUrl", 160, 0.82],
        ["bagongPilipinasLogoUrl", 140, 0.8],
      ];
      for (const [key, maxDim, quality] of fields) {
        if (copy[key] && typeof copy[key] === "string" && copy[key].startsWith("data:") && copy[key].length > 25000) {
          copy[key] = await compressImageToDataUrl(copy[key], maxDim, quality);
        }
      }
      return copy;
    };

    const stripDataUrisFromBranding = (obj) => {
      if (!obj || typeof obj !== "object") return obj;
      const copy = { ...obj };
      ["depedLogoUrl", "depedSealUrl", "depedWordmarkUrl", "schoolLogoUrl", "bagongPilipinasLogoUrl"].forEach((key) => {
        if (typeof copy[key] === "string" && copy[key].startsWith("data:")) {
          copy[key] = key === "schoolLogoUrl" ? "/diadi-nhs-logo.png?v=1980" : "";
        }
      });
      return copy;
    };

    try {
      let profileToSave = await compressLogoFields({
        ...profile,
        academicYear: activeYearValidation.normalized,
      });

      if (profileToSave.brandingByLevel) {
        profileToSave.brandingByLevel = {
          jhs: await compressLogoFields(profileToSave.brandingByLevel.jhs),
          shs: await compressLogoFields(profileToSave.brandingByLevel.shs),
        };
      }

      setProfile(profileToSave);

      try {
        window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profileToSave));
      } catch (storageErr) {
        // Quota recovery: if quota is exceeded, strip data URLs across top-level and per-level branding
        if (storageErr.name === "QuotaExceededError" || storageErr.code === 22) {
          console.warn("Storage quota exceeded. Stripping large logo data to protect core profile settings.");
          const lightweightProfile = stripDataUrisFromBranding(profileToSave);
          if (lightweightProfile.brandingByLevel) {
            lightweightProfile.brandingByLevel = {
              jhs: stripDataUrisFromBranding(lightweightProfile.brandingByLevel.jhs),
              shs: stripDataUrisFromBranding(lightweightProfile.brandingByLevel.shs),
            };
          }
          window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(lightweightProfile));
          setProfile(lightweightProfile);
          setSaveStatus("saved");
          setLastSavedTime(new Date());
          showNotice("Saved! Large custom logo images were reset to official defaults to stay within browser storage limits.", "warning");
          if (typeof window !== "undefined") {
            window.dispatchEvent(new Event("turotugma:profile-updated"));
          }
          return;
        }
        throw storageErr;
      }

      setSaveStatus("saved");
      setLastSavedTime(new Date());
      if (typeof window !== "undefined") {
        window.dispatchEvent(new Event("turotugma:profile-updated"));
      }
      if (hasBlankSignatory) {
        showNotice(`Saved! Warning: One or more ${signatoryLevel.toUpperCase()} signatory names are currently blank.`, "warning");
      } else {
        showNotice(`DNHS Profile & S.Y. ${profileToSave.academicYear} synced successfully.`, "success");
      }
    } catch (err) {
      console.error("Save profile error:", err);
      setSaveStatus("error");
      showNotice("Failed to save school profile: " + (err.message || "Storage error"), "error");
    }
  };

  const handleExecuteRollover = () => {
    try {
      let count = 0;
      if (rolloverOptions.faculty) count++;
      if (rolloverOptions.subjects) count++;
      if (rolloverOptions.sections) count++;

      const auditLog = JSON.parse(window.localStorage.getItem("turotugma_rollover_audit") || "[]");
      auditLog.push({
        timestamp: new Date().toISOString(),
        sourceYear: rolloverSourceYear,
        targetYear: profile.academicYear,
        options: rolloverOptions,
      });
      window.localStorage.setItem("turotugma_rollover_audit", JSON.stringify(auditLog));

      showNotice(`Data Rollover successful! Carried over data from SY ${rolloverSourceYear} to SY ${profile.academicYear}.`, "success");
    } catch {
      showNotice("Failed to execute data rollover.", "error");
    }
  };

  const handleExecuteReuse = () => {
    if (!reuseModalYear) return;
    const hasSelectedCategory = Boolean(
      reuseOptions.sections ||
      reuseOptions.themes ||
      reuseOptions.subjects ||
      reuseOptions.faculty ||
      reuseOptions.configs ||
      reuseOptions.schedules
    );
    if (!hasSelectedCategory) {
      showNotice("Please select at least one archive category to import.", "warning");
      return;
    }

    try {
      let secCount = 0;
      let thmCount = 0;
      let subCount = 0;
      let facCount = 0;
      let cfgSuccess = false;

      if (reuseOptions.sections) {
        const res = reuseSectionsFromYear(reuseModalYear, reuseTargetLevel);
        secCount = res.count || 0;
      }
      if (reuseOptions.themes) {
        const res = reuseNamingThemesFromYear(reuseModalYear);
        thmCount = res.count || 0;
      }
      if (reuseOptions.subjects) {
        const res = reuseSubjectsFromYear(reuseModalYear, reuseTargetLevel);
        subCount = res.count || 0;
      }
      if (reuseOptions.faculty) {
        const res = reuseFacultyFromYear(reuseModalYear, reuseTargetLevel, Boolean(reuseOptions.ancillaries));
        facCount = res.count || 0;
      }
      if (reuseOptions.configs) {
        const res = reuseConfigurationsFromYear(reuseModalYear, reuseTargetLevel);
        cfgSuccess = res.success;
        if (cfgSuccess) {
          setConfigs(getInitialConfigs());
        }
      }
      let schedCount = 0;
      if (reuseOptions.schedules) {
        const res = reusePublishedSchedulesFromYear(reuseModalYear, reuseTargetLevel);
        schedCount = res.count || 0;
      }

      const jhsAncTotal = reuseModalYear.jhs?.ancillarySummary?.totalRolesCount || 0;
      const shsAncTotal = reuseModalYear.shs?.ancillarySummary?.totalRolesCount || 0;
      const importedAncillariesCount =
        reuseOptions.faculty && reuseOptions.ancillaries
          ? (reuseTargetLevel === "jhs" ? jhsAncTotal : reuseTargetLevel === "shs" ? shsAncTotal : jhsAncTotal + shsAncTotal)
          : 0;

      // Record in audit log
      const rawAudit = window.localStorage.getItem(ROLLOVER_AUDIT_KEY);
      const auditLog = rawAudit ? JSON.parse(rawAudit) : [];
      auditLog.unshift({
        timestamp: new Date().toISOString(),
        sourceYear: reuseModalYear.academicYear,
        targetYear: profile.academicYear || "2026-2027",
        level: reuseTargetLevel,
        importedSections: secCount,
        importedThemes: thmCount,
        importedSubjects: subCount,
        importedFaculty: facCount,
        importedAncillaries: importedAncillariesCount,
        configurationsUpdated: cfgSuccess,
        importedSchedules: schedCount,
        action: `Selective data reuse from S.Y. ${reuseModalYear.academicYear} (${reuseTargetLevel.toUpperCase()})`,
      });
      window.localStorage.setItem(ROLLOVER_AUDIT_KEY, JSON.stringify(auditLog.slice(0, 30)));

      const summaryParts = [];
      if (secCount > 0) summaryParts.push(`${secCount} sections`);
      if (thmCount > 0) summaryParts.push(`naming themes`);
      if (subCount > 0) summaryParts.push(`${subCount} subjects`);
      if (facCount > 0) summaryParts.push(`${facCount} faculty${reuseOptions.ancillaries ? " + ancillaries" : ""}`);
      if (cfgSuccess) summaryParts.push("bell schedule configurations");
      if (schedCount > 0) summaryParts.push(`${schedCount} published schedules`);

      showNotice(
        `Successfully reused ${summaryParts.join(", ") || "data"} from S.Y. ${reuseModalYear.academicYear} into active school year!`,
        "success"
      );
      setLiveDataVersion((v) => v + 1);
      setReuseModalYear(null);
    } catch (err) {
      showNotice("Failed to reuse data: " + err.message, "error");
    }
  };

  const handleOpenNewYearModal = () => {
    const curCheck = validateAcademicYearLabel(profile.academicYear || "2026-2027");
    const safeCur = curCheck.valid ? curCheck.normalized : "2026-2027";
    if (!curCheck.valid) {
      setProfile((prev) => ({ ...prev, academicYear: safeCur }));
      setAcademicYearInput(safeCur);
    }
    const parts = safeCur.split("-").map((p) => parseInt(p.trim(), 10));
    if (parts.length === 2 && !isNaN(parts[0]) && !isNaN(parts[1])) {
      setNextYearLabelInput(`${parts[0] + 1}-${parts[1] + 1}`);
    } else {
      setNextYearLabelInput("2027-2028");
    }
    setNewYearMode("recommended");
    setNewYearKeepOptions({
      sections: true,
      themes: true,
      subjects: true,
      faculty: true,
      ancillaries: true,
      configs: true,
      schedules: false,
    });
    setNewYearModalOpen(true);
  };

  const handleConfirmStartNextSchoolYear = () => {
    if (!nextYearValidation.valid) {
      showNotice(nextYearValidation.error || "Please enter a valid target School Year label (e.g. 2027-2028).", "error");
      return;
    }
    const cleanNextYear = nextYearValidation.normalized;
    const curCheck = validateAcademicYearLabel(profile.academicYear || "2026-2027");
    const currentYearLabel = curCheck.valid ? curCheck.normalized : "2026-2027";
    const res = archiveCurrentSchoolYearAndStartNew({
      currentYearLabel,
      nextYearLabel: cleanNextYear,
      mode: newYearMode,
      offeredLevels: profile.offeredLevels || "both",
      schoolName: profile.schoolName || "Diadi National High School",
      keepOptions: newYearKeepOptions,
    });
    if (res.success) {
      setHistoricalYears(res.updatedArchives || getHistoricalSchoolYears());
      const defaultInitialTerm = "Term 1";
      const nextProfile = {
        ...profile,
        academicYear: cleanNextYear,
        activeTerm: defaultInitialTerm,
        shsActiveTerm: defaultInitialTerm,
        jhsTerm: defaultInitialTerm,
      };
      setProfile(nextProfile);
      setAcademicYearInput(cleanNextYear);
      setConfigs(getInitialConfigs());
      try {
        window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(nextProfile));
        window.dispatchEvent(new Event("turotugma:profile-updated"));
      } catch (e) { }
      setNewYearModalOpen(false);
      setLiveDataVersion((v) => v + 1);
      showNotice(
        `Archived S.Y. ${currentYearLabel} into Historical Archives and initialized S.Y. ${cleanNextYear} (${res.modeLabel})!`,
        "success"
      );
    } else {
      showNotice("Failed to initialize next school year: " + (res.error || "Unknown error"), "error");
    }
  };

  const handleFullRollover = (yearObj) => {
    if (!yearObj) return;
    const effectiveLevel =
      profile.offeredLevels === "jhs_only"
        ? "jhs"
        : profile.offeredLevels === "shs_only"
          ? "shs"
          : reuseTargetLevel;
    const res = executeFullRolloverFromYear(yearObj, profile.academicYear || "2026-2027", effectiveLevel);
    if (res.success) {
      setConfigs(getInitialConfigs());
      setLiveDataVersion((v) => v + 1);
      showNotice(
        `Full rollover (${effectiveLevel.toUpperCase()}) completed! Reused ${res.importedSections} sections, ${res.importedFaculty} faculty members, and bell schedules from S.Y. ${yearObj.academicYear} into active S.Y. ${profile.academicYear}.`,
        "success"
      );
    } else {
      showNotice("Failed to execute full rollover.", "error");
    }
  };

  const handleSnapshotCurrentYear = () => {
    const curCheck = validateAcademicYearLabel(academicYearInput);
    const safeYear = curCheck.valid ? curCheck.normalized : (profile.academicYear || "2026-2027");
    const res = snapshotCurrentSchoolYear({
      academicYear: safeYear,
      offeredLevels: profile.offeredLevels || "both",
      schoolName: profile.schoolName || "Diadi National High School",
      profileOverride: { ...profile, academicYear: safeYear },
      configsOverride: configs,
    });
    if (res.success) {
      setHistoricalYears(res.updatedArchives || getHistoricalSchoolYears());
      showNotice(
        `Saved complete operational snapshot of S.Y. ${safeYear} into Historical Archives.`,
        "success"
      );
    } else {
      showNotice("Could not save school year snapshot: " + (res.error || "Unknown error"), "error");
    }
  };

  const handleInspectLiveActiveYear = () => {
    const curCheck = validateAcademicYearLabel(academicYearInput);
    const safeYear = curCheck.valid ? curCheck.normalized : (profile.academicYear || "2026-2027");
    const liveSnap = buildLiveSchoolYearSnapshot({
      academicYear: safeYear,
      offeredLevels: profile.offeredLevels || "both",
      schoolName: profile.schoolName || "Diadi National High School",
      profileOverride: { ...profile, academicYear: safeYear },
      configsOverride: configs,
    });
    setInspectingYear({
      ...liveSnap,
      status: "Current Active Year",
      isLiveActivePreview: true,
    });
    setInspectLevel(profile.offeredLevels === "shs_only" ? "shs" : "jhs");
    setInspectSubTab("overview");
    setInspectScheduleSectionId("");
    setInspectScheduleTeacherId("");
  };

  const openArchiveAction = async (hYear, mode) => {
    if (!hYear) return;
    const yId = hYear.yearId || hYear.academicYear;
    let fullYear = hYear;
    if (hYear._isSummaryOnly) {
      setLoadingArchiveYearId(yId);
      const res = await loadFullHistoricalYear(hYear);
      setLoadingArchiveYearId(null);
      if (!res?.success || !res.data) {
        showNotice(res?.error || `Could not load full archive for S.Y. ${yId}.`, "error");
        return;
      }
      fullYear = res.data;
    }

    if (mode === "inspect") {
      setInspectingYear(fullYear);
      setInspectLevel(profile.offeredLevels === "shs_only" ? "shs" : "jhs");
      setInspectSubTab("overview");
      setInspectScheduleSectionId("");
      setInspectScheduleTeacherId("");
    } else if (mode === "reuse") {
      setReuseModalYear(fullYear);
      setReuseTargetLevel(
        profile.offeredLevels === "jhs_only"
          ? "jhs"
          : profile.offeredLevels === "shs_only"
            ? "shs"
            : "both"
      );
      setReuseOptions({
        sections: true,
        themes: true,
        subjects: true,
        faculty: true,
        ancillaries: true,
        configs: true,
        schedules: true,
      });
    } else if (mode === "export") {
      try {
        const blob = new Blob([JSON.stringify(fullYear, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `TuroTugma_Archive_${fullYear.academicYear || fullYear.yearId}.json`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        URL.revokeObjectURL(url);
        showNotice(`Exported archive snapshot for S.Y. ${fullYear.academicYear || fullYear.yearId}.`, "success");
      } catch (err) {
        showNotice("Could not export archive JSON.", "error");
      }
    }
  };

  const handleExportFullBackup = async () => {
    try {
      const payload = (await createFullSystemBackupPayloadAsync()) || createFullSystemBackupPayload();
      if (!payload) {
        showNotice("Unable to export full system backup.", "error");
        return;
      }
      const safeYear = String(payload.summary?.academicYear || profile.academicYear || "2026-2027").replace(/[^0-9-]/g, "");
      const ymd = new Date().toISOString().slice(0, 10);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `TuroTugma_FullBackup_SY${safeYear}_${ymd}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showNotice(`Downloaded full system backup (${payload.summary?.archivedYearsCount || 0} archived years + active S.Y. ${safeYear}).`, "success");
    } catch (err) {
      showNotice("Failed to export backup JSON.", "error");
    }
  };

  const handleBackupFileSelected = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBackupImportError("");
    setBackupImportPreview(null);
    const reader = new FileReader();
    reader.onload = () => {
      const res = parseBackupJsonText(reader.result);
      if (res.valid) {
        setBackupImportPreview(res);
      } else {
        setBackupImportError(res.error || "Invalid backup file.");
      }
    };
    reader.onerror = () => {
      setBackupImportError("Failed to read uploaded file.");
    };
    reader.readAsText(file);
    e.target.value = "";
  };

  const handleConfirmRestoreBackup = () => {
    if (!backupImportPreview?.valid) return;
    const res = restoreBackupPayload(backupImportPreview);
    if (res.success) {
      setHistoricalYears(res.updatedArchives || getHistoricalSchoolYears());
      if (res.backupType === "full_system") {
        const refreshedProfile = getInitialProfile();
        setProfile(refreshedProfile);
        setConfigs(getInitialConfigs());
        const yr = validateAcademicYearLabel(refreshedProfile.academicYear);
        if (yr.valid) setAcademicYearInput(yr.normalized);
        showNotice("Full system backup restored and queued for XAMPP LAN sync.", "success");
      } else {
        showNotice(`Imported archive snapshot for S.Y. ${res.importedYear?.academicYear || ""} into Historical Archives.`, "success");
      }
      setLiveDataVersion((v) => v + 1);
      setBackupImportPreview(null);
      setBackupImportError("");
    } else {
      showNotice("Restore failed: " + (res.error || "Unknown error"), "error");
    }
  };

  const handleDeleteArchive = (yearId) => {
    const res = deleteHistoricalSchoolYear(yearId);
    if (res.success) {
      setHistoricalYears(res.updatedArchives);
      setDeletingArchiveId(null);
      showNotice(`Removed S.Y. ${yearId} from Historical Archives.`, "success");
    } else {
      showNotice("Failed to remove archive entry.", "error");
    }
  };

  const escapePrintHtml = (str) =>
    String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const openA4PrintWindow = (docTitle = "Class Schedule", sheetsHtml = "") => {
    if (typeof window === "undefined" || !sheetsHtml) return;
    const win = window.open("", "_blank", "width=1180,height=820");
    if (!win) {
      showNotice("Pop-up blocked. Please allow pop-ups to print or save A4 PDF.", "warning");
      return;
    }
    const safeTitle = escapePrintHtml(docTitle);
    win.document.open();
    win.document.write(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${safeTitle}</title>
  <style>
    @page { size: A4 landscape; margin: 5mm 6mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    html, body { margin: 0; padding: 0; background: #ffffff; color: #000000; font-family: Arial, sans-serif; }
    .a4-sheet {
      width: 285mm;
      min-height: 196mm;
      margin: 0 auto;
      padding: 3.5mm 4.5mm;
      border: 1.2px solid #000000;
      background: #ffffff;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      page-break-after: always;
      break-after: page;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .a4-sheet:last-child {
      page-break-after: auto;
      break-after: auto;
    }
    @media screen {
      body { background: #e2e8f0; padding: 12px; }
      .a4-sheet { margin: 0 auto 14px; box-shadow: 0 4px 16px rgba(15, 23, 42, 0.14); }
    }
    .masthead { text-align: center; margin-bottom: 4px; }
    .deped-seal { display: flex; justify-content: center; margin-bottom: 2px; }
    .deped-seal svg, .deped-seal img { width: 32px !important; height: 32px !important; }
    .rep { font-family: 'Old English Text MT', 'UnifrakturMaguntia', 'Cloister Black', 'Times New Roman', serif; font-size: 9.5px; font-weight: 700; line-height: 1.1; }
    .dept { font-family: 'Old English Text MT', 'UnifrakturMaguntia', 'Cloister Black', 'Times New Roman', serif; font-size: 12.5px; font-weight: 800; line-height: 1.1; }
    .meta-line { font-size: 8.5px; font-weight: 600; line-height: 1.15; }
    .school-line { font-size: 10.5px; font-weight: 800; text-transform: uppercase; margin-top: 1px; line-height: 1.15; }
    .prog-title { font-size: 11px; font-weight: 800; letter-spacing: 0.04em; margin-top: 3px; line-height: 1.15; }
    .sy-line { font-size: 9px; font-weight: 700; line-height: 1.15; }
    .info-bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 8px;
      margin-top: 4px;
      padding-top: 3px;
      border-top: 1px solid #94a3b8;
      font-size: 9.5px;
      font-weight: 700;
    }
    .grid-table { width: 100%; border-collapse: collapse; border: 1.5px solid #000000; }
    .grid-table th {
      border: 1px solid #000000;
      padding: 3.5px 4px;
      text-align: center;
      font-weight: 800;
      font-size: 9.5px;
      background: #8fb6e5;
      color: #000000;
      text-transform: uppercase;
    }
    .grid-table th.sub-th { font-size: 8px; padding: 2.5px 4px; }
    .grid-table td {
      border: 1px solid #000000;
      padding: 3px 4px;
      text-align: center;
      vertical-align: middle;
      background: #ffffff;
    }
    .grid-table td.time-cell {
      background: #f8fafc;
      font-weight: 700;
      font-size: 8px;
      white-space: nowrap;
      line-height: 1.1;
    }
    .grid-table td.break-cell {
      background: #f5b301;
      color: #000000;
      font-weight: 800;
      font-size: 8.5px;
      padding: 2.5px 4px;
      letter-spacing: 0.7px;
      text-transform: uppercase;
    }
    .subj { font-weight: 800; font-size: 9px; color: #000000; text-transform: uppercase; line-height: 1.1; }
    .subline { font-size: 7.8px; font-weight: 600; color: #222222; text-transform: uppercase; line-height: 1.08; margin-top: 1px; }
    .breakout { font-size: 7.2px; font-weight: 600; color: #222222; text-transform: uppercase; line-height: 1.05; margin-top: 1px; }
    .sig-wrap { margin-top: 6px; padding-top: 5px; border-top: 1px solid #94a3b8; font-size: 8.5px; }
    .sig-row-top { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; margin-bottom: 5px; }
    .sig-prep-grid { display: grid; gap: 6px; text-align: center; }
    .sig-conformed { width: 190px; flex-shrink: 0; text-align: center; }
    .sig-row-mid { display: flex; justify-content: space-around; align-items: flex-start; gap: 20px; margin-top: 4px; }
    .sig-box { min-width: 190px; text-align: center; }
    .sig-head { font-weight: 700; color: #111111; margin-bottom: 3px; font-size: 8.5px; }
    .sig-name { font-weight: 800; text-transform: uppercase; text-decoration: underline; font-size: 8.5px; line-height: 1.1; }
    .sig-title { font-size: 7.5px; font-weight: 600; color: #222222; margin-top: 1px; line-height: 1.08; }
    .footer-bar {
      margin-top: 5px;
      padding-top: 4px;
      border-top: 1.2px solid #000000;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-size: 8px;
      color: #334155;
    }
    .footer-bar svg, .footer-bar img { width: 22px !important; height: 22px !important; }
  </style>
</head>
<body>
  ${sheetsHtml}
  <script>
    (function () {
      var sheets = document.querySelectorAll('.a4-sheet');
      var maxPx = 738;
      for (var i = 0; i < sheets.length; i++) {
        var s = sheets[i];
        var h = s.scrollHeight;
        if (h > maxPx) {
          s.style.zoom = (732 / h).toFixed(4);
        }
      }
      setTimeout(function () { window.print(); }, 250);
    })();
  </script>
</body>
</html>`);
    win.document.close();
    win.focus();
  };

  const buildArchivedA4SheetHtml = ({
    isTeacher,
    metaLeftHtml,
    metaRightHtml,
    academicYear,
    inspectLevel,
    schoolProfile,
    displayDays,
    hasShortenedColumn,
    periodNums,
    regInstr,
    shortInstr,
    regBreaks,
    regBreakById,
    shortBreakById,
    gridLookup,
    depedSealSvg = "",
    schoolSealSvg = "",
  }) => {
    const sp = schoolProfile || {};
    const lvlSig = sp.signatoriesByLevel?.[inspectLevel] || sp.signatories || {};
    const prepList = Array.isArray(lvlSig.preparedBy) ? lvlSig.preparedBy : [];
    const prepCols = Math.max(1, prepList.length);
    const fmtTime = (item, fallback) =>
      !item ? fallback : item.start12 && item.end12 ? `${item.start12} – ${item.end12}` : item.time || fallback;

    const morningAfter = regBreaks.morning?.enabled !== false ? Number(regBreaks.morning?.afterPeriod || 2) : -1;
    const lunchAfter = regBreaks.lunch?.enabled !== false ? Number(regBreaks.lunch?.afterPeriod || 4) : -1;
    const afternoonAfter = regBreaks.afternoon?.enabled ? Number(regBreaks.afternoon?.afterPeriod || 6) : -1;

    const renderBreakRow = (bKey, labelText, fallbackReg, fallbackShort) => `
      <tr>
        <td class="time-cell">${escapePrintHtml(fmtTime(regBreakById.get(bKey), fallbackReg))}</td>
        ${hasShortenedColumn ? `<td class="time-cell">${escapePrintHtml(fmtTime(shortBreakById.get(bKey), fallbackShort))}</td>` : ""}
        <td class="break-cell" colspan="${displayDays.length}">${escapePrintHtml(labelText)}</td>
      </tr>
    `;

    const periodRowsHtml = periodNums
      .map((pNum) => {
        const rSlot = regInstr.find((s) => Number(s.period) === pNum);
        const sSlot = shortInstr.find((s) => Number(s.period) === pNum);
        const dayCells = displayDays
          .map((dayName) => {
            const entry = gridLookup[`${dayName}-${pNum}`];
            if (!entry) return `<td><span style="color:#94a3b8;">—</span></td>`;
            const subHtml = entry.breakouts
              ? `<div class="breakout">${entry.breakouts
                .map((b) => `<div><strong>${escapePrintHtml(b.stream)}:</strong> ${escapePrintHtml(b.teacher)}</div>`)
                .join("")}</div>`
              : `<div class="subline">${escapePrintHtml(entry.subline)}</div>`;
            return `<td><div class="subj">${escapePrintHtml(entry.subject)}</div>${subHtml}</td>`;
          })
          .join("");

        let rows = `
          <tr>
            <td class="time-cell">${escapePrintHtml(fmtTime(rSlot, `Period ${pNum}`))}</td>
            ${hasShortenedColumn ? `<td class="time-cell">${escapePrintHtml(sSlot ? fmtTime(sSlot, "—") : "—")}</td>` : ""}
            ${dayCells}
          </tr>
        `;
        if (pNum === morningAfter) rows += renderBreakRow("break-morning", "RECESS / MORNING BREAK", "9:30 – 9:50", "9:00 – 9:15");
        if (pNum === lunchAfter) rows += renderBreakRow("break-lunch", "LUNCH BREAK", "11:50 – 12:50", "10:45 – 11:35");
        if (pNum === afternoonAfter) rows += renderBreakRow("break-afternoon", "AFTERNOON BREAK", "2:50 – 3:00", "—");
        return rows;
      })
      .join("");

    const prepHtml =
      prepList.length > 0
        ? prepList
          .map(
            (p) =>
              `<div><div class="sig-name">${escapePrintHtml(p?.name || "COORDINATOR")}</div><div class="sig-title">${escapePrintHtml(p?.title || "")}</div></div>`
          )
          .join("")
        : `<div><div class="sig-name">—</div></div>`;

    return `
      <div class="a4-sheet">
        <div>
          <div class="masthead">
            ${depedSealSvg ? `<div class="deped-seal">${depedSealSvg}</div>` : ""}
            <div class="rep">Republic of the Philippines</div>
            <div class="dept">Department of Education</div>
            ${inspectLevel !== "shs" ? `<div class="meta-line">${escapePrintHtml(sp.region || "Region II (Cagayan Valley)")}</div>` : ""}
            <div class="meta-line">${escapePrintHtml(sp.division || "Division of Nueva Vizcaya")}${sp.district ? ` • ${escapePrintHtml(sp.district)}` : ""}</div>
            <div class="school-line">${escapePrintHtml(sp.schoolName || "DIADI NATIONAL HIGH SCHOOL")}</div>
            <div class="prog-title">${isTeacher ? "TEACHER CLASS PROGRAM" : "CLASSROOM PROGRAM"}</div>
            <div class="sy-line">S.Y. ${escapePrintHtml(academicYear)}</div>
            <div class="info-bar">
              <span>${metaLeftHtml}</span>
              <span>${metaRightHtml}</span>
            </div>
          </div>

          <table class="grid-table">
            <thead>
              <tr>
                <th colspan="${hasShortenedColumn ? 2 : 1}">TIME</th>
                ${displayDays.map((d) => `<th rowspan="2">${escapePrintHtml(d)}</th>`).join("")}
              </tr>
              <tr>
                <th class="sub-th">REGULAR</th>
                ${hasShortenedColumn ? `<th class="sub-th">SHORTENED</th>` : ""}
              </tr>
            </thead>
            <tbody>
              <tr>
                <td class="time-cell">7:00 – 7:30</td>
                ${hasShortenedColumn ? `<td class="time-cell">7:00 – 7:30</td>` : ""}
                <td class="break-cell" colspan="${displayDays.length}">FLAG RAISING CEREMONY (MONDAY)</td>
              </tr>
              ${periodRowsHtml}
              <tr>
                <td class="time-cell">END</td>
                ${hasShortenedColumn ? `<td class="time-cell">END</td>` : ""}
                <td class="break-cell" colspan="${displayDays.length}">ROOM MAINTENANCE &amp; ZONE IMPROVEMENT</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div>
          <div class="sig-wrap">
            <div class="sig-row-top">
              <div style="flex:1;">
                <div class="sig-head" style="text-align:left;">Prepared by:</div>
                <div class="sig-prep-grid" style="grid-template-columns:repeat(${prepCols}, 1fr);">${prepHtml}</div>
              </div>
              <div class="sig-conformed">
                <div class="sig-head" style="text-align:left;">Conformed:</div>
                <div class="sig-name">${escapePrintHtml(lvlSig.conformed?.name || "—")}</div>
                <div class="sig-title">${escapePrintHtml(lvlSig.conformed?.title || "")}</div>
              </div>
            </div>
            <div class="sig-row-mid">
              <div class="sig-box">
                <div class="sig-head">Recommending Approval:</div>
                <div class="sig-name">${escapePrintHtml(lvlSig.recommendingApproval?.name || sp.schoolHeadName || "—")}</div>
                <div class="sig-title">${escapePrintHtml(lvlSig.recommendingApproval?.title || sp.schoolHeadTitle || "")}</div>
              </div>
              <div class="sig-box">
                <div class="sig-head">Approved:</div>
                <div class="sig-name">${escapePrintHtml(lvlSig.approved?.name || "—")}</div>
                <div class="sig-title">${escapePrintHtml(lvlSig.approved?.title || "")}</div>
              </div>
            </div>
          </div>
          <div class="footer-bar">
            <span>${escapePrintHtml(sp.address || "Poblacion, Diadi, Nueva Vizcaya")}${sp.email ? ` • ${escapePrintHtml(sp.email)}` : ""}</span>
            ${schoolSealSvg ? `<span>${schoolSealSvg}</span>` : ""}
          </div>
        </div>
      </div>
    `;
  };

  const currentLevelConfig = mergeLevelConfig(configs[activeLevel], DEFAULT_CONFIGS[activeLevel] || DEFAULT_LEVEL_CONFIG);
  const activeSessionConfig = currentLevelConfig.sessions[activeSession] || DEFAULT_SESSION_CONFIG;

  const operatingHoursError = useMemo(() => {
    const startMins = parseTimeStrToMins(currentLevelConfig.schoolStartTime, 450);
    const endMins = parseTimeStrToMins(currentLevelConfig.schoolEndTime, 1020);
    if (startMins >= endMins) {
      return "Invalid operating hours: Daily Start Time must be earlier than Daily End Time.";
    }
    return null;
  }, [currentLevelConfig.schoolStartTime, currentLevelConfig.schoolEndTime]);

  const durationError = useMemo(() => {
    const pDur = Number(activeSessionConfig.duration);
    if (!Number.isFinite(pDur) || pDur < 20 || pDur > 120) {
      return "Period Duration must be between 20 and 120 minutes.";
    }
    const brks = activeSessionConfig.breaks || {};
    for (const [label, brk] of [
      ["Morning Recess", brks.morning],
      ["Lunch Break", brks.lunch],
      ["Afternoon Break", brks.afternoon],
    ]) {
      if (brk?.enabled) {
        const bDur = Number(brk.duration);
        if (!Number.isFinite(bDur) || bDur < 5 || bDur > 90) {
          return `${label} duration must be between 5 and 90 minutes.`;
        }
      }
    }
    return null;
  }, [activeSessionConfig]);

  const periodCountError = useMemo(() => {
    const raw = activeSessionConfig.manualPeriodCount;
    const pCnt = Number(raw);
    if (raw === "" || !Number.isFinite(pCnt) || pCnt < 1 || pCnt > 10) {
      return "Periods Per Day must be between 1 and 10.";
    }
    return null;
  }, [activeSessionConfig.manualPeriodCount]);

  const handleSaveConfig = () => {
    if (operatingHoursError) {
      showNotice(operatingHoursError, "error");
      return;
    }
    if (durationError) {
      showNotice(durationError, "error");
      return;
    }
    if (periodCountError) {
      showNotice(periodCountError, "error");
      return;
    }
    try {
      window.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(configs));
      window.dispatchEvent(new Event("turotugma:config-updated"));
      setSaveStatus("saved");
      setLastSavedTime(new Date());
      showNotice(`${activeLevel.toUpperCase()} Scheduling Configuration synced successfully.`, "success");
    } catch (err) {
      setSaveStatus("error");
      showNotice("Failed to save configuration: " + err.message, "error");
    }
  };

  const handleResetConfigToDefaults = () => {
    const defaultCfg = mergeLevelConfig(DEFAULT_CONFIGS[activeLevel], DEFAULT_LEVEL_CONFIG);
    updateCurrentConfig(() => defaultCfg);
    showNotice(`Reset ${activeLevel.toUpperCase()} bell schedule and breaks to DepEd defaults.`, "info");
  };

  const updateCurrentConfig = (updater) => {
    setConfigs((prev) => {
      const nextLevel = updater(mergeLevelConfig(prev[activeLevel], DEFAULT_CONFIGS[activeLevel] || DEFAULT_LEVEL_CONFIG));
      const nextConfigs = {
        ...prev,
        [activeLevel]: nextLevel,
      };
      try {
        window.localStorage.setItem(CONFIG_STORAGE_KEY, JSON.stringify(nextConfigs));
        window.dispatchEvent(new Event("turotugma:config-updated"));
        window.dispatchEvent(new CustomEvent("turotugma_schedule_configurations_updated", { detail: nextConfigs }));
        setSaveStatus("saved");
        setLastSavedTime(new Date());
      } catch (err) {
        console.warn("Could not auto-save config:", err);
        setSaveStatus("error");
        showNotice("Auto-save failed for scheduling configuration: browser storage may be full.", "error");
      }
      return nextConfigs;
    });
  };

  const updateActiveSessionConfig = (sessionUpdater) => {
    updateCurrentConfig((cfg) => ({
      ...cfg,
      sessions: {
        ...cfg.sessions,
        [activeSession]: sessionUpdater(cfg.sessions[activeSession] || DEFAULT_SESSION_CONFIG),
      },
    }));
  };

  const subjectBellAudit = useMemo(() => {
    const bellInfo = extractBellInfoFromLevelConfig(currentLevelConfig, activeLevel);
    const levelSource =
      Array.isArray(liveSubjects) && liveSubjects.length > 0 ? liveSubjects : DEFAULT_MATATAG_SUBJECTS;
    return auditSubjectsCatalogAgainstBell(levelSource, bellInfo, activeLevel);
  }, [liveSubjects, activeLevel, currentLevelConfig]);

  const handleSyncSubjectsToBellDuration = (syncMode = "both") => {
    if (typeof window === "undefined") return;
    try {
      const resolvedMode =
        syncMode === true ? "both" : syncMode === false ? "shortfalls" : syncMode || "both";
      const bellInfo = extractBellInfoFromLevelConfig(currentLevelConfig, activeLevel);
      const raw = window.localStorage.getItem("turotugma_subjects");
      const parsed = raw ? JSON.parse(raw) : null;
      const baseList = Array.isArray(parsed) && parsed.length > 0 ? parsed : DEFAULT_MATATAG_SUBJECTS;

      const { updatedSubjects, updatedCount, bumpedCount, optimizedCount } = syncSubjectsArrayToBell(
        baseList,
        bellInfo,
        activeLevel,
        resolvedMode
      );

      window.localStorage.setItem("turotugma_subjects", JSON.stringify(updatedSubjects));
      window.dispatchEvent(new CustomEvent("turotugma_subjects_updated", { detail: updatedSubjects }));
      window.dispatchEvent(new Event("turotugma:subjects-updated"));
      setLiveSubjects(updatedSubjects);

      const actionDetails = [];
      if (bumpedCount > 0) actionDetails.push(`bumped ${bumpedCount} shortfall(s)`);
      if (optimizedCount > 0) actionDetails.push(`optimized ${optimizedCount} over-allocated`);
      const suffix = actionDetails.length > 0 ? ` (${actionDetails.join(", ")})` : "";
      showNotice(
        `Synced ${updatedCount} ${activeLevel.toUpperCase()} subject(s) to ${bellInfo.bellSummaryLabel}${suffix}.`,
        "success"
      );
    } catch (err) {
      showNotice("Could not update subjects storage: " + err.message, "error");
    }
  };

  const handleValidatedBreakUpdate = (breakKey, updatedBreak) => {
    const brks = activeSessionConfig.breaks || {};
    const periodCount = Math.max(1, Math.min(10, Number(activeSessionConfig.manualPeriodCount) || 8));
    const maxSlot = Math.max(1, periodCount - 1);

    const prevBrk = brks[breakKey] || {};
    let candidate = { ...prevBrk, ...updatedBreak };

    if (candidate.enabled && periodCount <= 1) {
      showNotice("At least 2 periods per day are required to enable a break.", "warning");
      return;
    }

    const morningAfter = brks.morning?.enabled ? Number(brks.morning.afterPeriod) : null;
    const lunchAfter = brks.lunch?.enabled ? Number(brks.lunch.afterPeriod) : null;
    const afternoonAfter = brks.afternoon?.enabled ? Number(brks.afternoon.afterPeriod) : null;

    if (candidate.enabled) {
      let targetPos = Math.max(1, Math.min(maxSlot, Number(candidate.afterPeriod) || 1));
      const isTogglingOn = !prevBrk.enabled && Boolean(candidate.enabled);

      const minPos =
        breakKey === "lunch" && morningAfter !== null
          ? morningAfter + 1
          : breakKey === "afternoon"
            ? Math.max(morningAfter !== null ? morningAfter + 1 : 1, lunchAfter !== null ? lunchAfter + 1 : 1)
            : 1;
      const maxPos =
        breakKey === "morning"
          ? Math.min(
            lunchAfter !== null ? lunchAfter - 1 : maxSlot,
            afternoonAfter !== null ? afternoonAfter - 1 : maxSlot
          )
          : breakKey === "lunch" && afternoonAfter !== null
            ? afternoonAfter - 1
            : maxSlot;

      if (minPos > maxPos) {
        showNotice("Not enough periods to place this break in chronological order. Increase Periods Per Day first.", "error");
        return;
      }

      if (targetPos < minPos || targetPos > maxPos) {
        if (isTogglingOn) {
          targetPos = Math.max(minPos, Math.min(maxPos, targetPos));
          candidate = { ...candidate, afterPeriod: targetPos };
        } else {
          if (breakKey === "morning") {
            if (lunchAfter !== null && targetPos >= lunchAfter) {
              showNotice(`Morning Recess must take place before Lunch Break (${getOrdinalPeriodLabel(lunchAfter)}).`, "error");
            } else {
              showNotice(`Morning Recess must take place before Afternoon Break (${getOrdinalPeriodLabel(afternoonAfter)}).`, "error");
            }
          } else if (breakKey === "lunch") {
            if (morningAfter !== null && targetPos <= morningAfter) {
              showNotice(`Lunch Break must take place after Morning Recess (${getOrdinalPeriodLabel(morningAfter)}).`, "error");
            } else {
              showNotice(`Lunch Break must take place before Afternoon Break (${getOrdinalPeriodLabel(afternoonAfter)}).`, "error");
            }
          } else if (breakKey === "afternoon") {
            if (lunchAfter !== null && targetPos <= lunchAfter) {
              showNotice(`Afternoon Break must take place after Lunch Break (${getOrdinalPeriodLabel(lunchAfter)}).`, "error");
            } else {
              showNotice(`Afternoon Break must take place after Morning Recess (${getOrdinalPeriodLabel(morningAfter)}).`, "error");
            }
          }
          return;
        }
      } else {
        candidate = { ...candidate, afterPeriod: targetPos };
      }
    }

    updateActiveSessionConfig((sCfg) => ({
      ...sCfg,
      breaks: {
        ...sCfg.breaks,
        [breakKey]: candidate,
      },
    }));
  };

  const handleDayClick = (dayName) => {
    const currentAssignment = currentLevelConfig.dayAssignments[dayName] || "off";
    let nextAssignment = "off";

    if (currentAssignment === activeSession) {
      const activeDayCount = Object.values(currentLevelConfig.dayAssignments || {}).filter(
        (d) => d && d !== "off"
      ).length;
      if (activeDayCount <= 1) {
        showNotice("At least one operating school day must remain active.", "warning");
        return;
      }
      // If currently assigned to active session (dark blue), clicking turns it off (unassigned)
      nextAssignment = "off";
    } else {
      // If teal (other session) or 'off' (unassigned), clicking assigns it to active session
      nextAssignment = activeSession;
    }

    updateCurrentConfig((cfg) => ({
      ...cfg,
      dayAssignments: {
        ...cfg.dayAssignments,
        [dayName]: nextAssignment,
      },
    }));
  };

  return (
    <>
      <div style={{ marginBottom: 18, display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
        <div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <h1 style={{ margin: 0, color: "#1f2c6f", fontSize: 28, fontWeight: 900 }}>School Profile & Settings</h1>
            {(() => {
              const hasTabSpecificYearError =
                (activeSubTab === "academic_years" || activeSubTab === "academic_policies" || activeSubTab === "terms" || activeSubTab === "rollover" || activeSubTab === "calendar") &&
                !activeYearValidation.valid;
              const hasTabSpecificSchedulingError =
                (activeSubTab === "scheduling" || activeSubTab === "bell" || activeSubTab === "config") &&
                Boolean(operatingHoursError || durationError || periodCountError);
              const hasValidationError =
                saveStatus === "error" ||
                hasTabSpecificYearError ||
                hasTabSpecificSchedulingError ||
                Boolean(schoolNameError || schoolIdError || emailError || websiteError);
              return (
                <div
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "3px 10px",
                    borderRadius: 999,
                    background: hasValidationError
                      ? "#fef2f2"
                      : saveStatus === "saving"
                        ? "#eff6ff"
                        : "#f0fdf4",
                    border: hasValidationError
                      ? "1px solid #fecaca"
                      : saveStatus === "saving"
                        ? "1px solid #bfdbfe"
                        : "1px solid #bbf7d0",
                    fontSize: 11,
                    fontWeight: 700,
                    color: hasValidationError
                      ? "#dc2626"
                      : saveStatus === "saving"
                        ? "#1d4ed8"
                        : "#166534",
                  }}
                >
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: "50%",
                      background: hasValidationError
                        ? "#dc2626"
                        : saveStatus === "saving"
                          ? "#3b82f6"
                          : "#22c55e",
                      display: "inline-block",
                    }}
                  />
                  <span>
                    {hasValidationError
                      ? "Validation Error — Fix highlighted input"
                      : saveStatus === "saving"
                        ? "Saving..."
                        : `Auto-saved (${formatSavedTime(lastSavedTime)})`}
                  </span>
                </div>
              );
            })()}
          </div>
          <p style={{ margin: "6px 0 0", color: "#5b6787", fontSize: 13.5 }}>
            Manage Diadi National High School letterhead, signatories (
            {profile.offeredLevels === "jhs_only"
              ? "JHS Only"
              : profile.offeredLevels === "shs_only"
                ? "SHS Only"
                : "JHS & SHS"}
            ), scheduling configurations, and academic year archives.
          </p>
        </div>

        {notice ? (
          <div
            role="status"
            aria-live="polite"
            style={{
              position: "fixed",
              top: 24,
              right: 24,
              zIndex: 100000,
              background: noticeType === "error" ? "#dc2626" : noticeType === "info" ? "#2563eb" : noticeType === "warning" ? "#d97706" : "#16a34a",
              color: "#ffffff",
              borderRadius: 10,
              padding: "12px 18px",
              fontSize: 13,
              fontWeight: 700,
              boxShadow: "0 10px 30px rgba(15, 23, 42, 0.25)",
              maxWidth: 400,
              display: "flex",
              alignItems: "center",
              gap: 8,
              pointerEvents: "none",
            }}
          >
            <span>{noticeType === "error" ? "[!]" : noticeType === "info" ? "[i]" : noticeType === "warning" ? "[!]" : ""}</span>
            <span>{notice}</span>
          </div>
        ) : null}
      </div>

      {/* 5-Segment Tab Navigation Bar */}
      <div
        style={{
          display: "flex",
          gap: 8,
          marginBottom: 20,
          borderBottom: "1px solid #e2e8f0",
          paddingBottom: 12,
          flexWrap: "wrap",
        }}
      >
        {SCHOOL_PROFILE_TABS.map((tab) => {
          const isActive = activeSubTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              id={`tab-btn-${tab.id}`}
              onClick={() => handleTabChange(tab.id)}
              style={subTabButtonStyle(isActive)}
            >
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: DNHS PROFILE & SIGNATORIES */}
      {(activeSubTab === "profile" || activeSubTab === "identity" || activeSubTab === "signatories") && (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {/* CARD 1: DIADI NHS INSTITUTIONAL IDENTITY & CURRICULAR LEVELS */}
          <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 20, boxShadow: "0 2px 8px rgba(15,23,42,0.04)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
              <div>
                <h2 style={{ margin: 0, color: "#1f2c6f", fontSize: 16, fontWeight: 800 }}>
                  Diadi National High School — Institutional Identity
                </h2>
                <p style={{ margin: "2px 0 0", color: "#64748b", fontSize: 12 }}>
                  Official DepEd institutional metadata is locked by default to prevent accidental edits; configure active curricular levels below.
                </p>
              </div>
              <button
                type="button"
                id="btn-toggle-identity-lock"
                onClick={() => setIsEditingIdentity((prev) => !prev)}
                style={{
                  border: "1px solid #cbd5e1",
                  background: isEditingIdentity ? "#eef2ff" : "#f8fafc",
                  color: isEditingIdentity ? "#3B4197" : "#475569",
                  borderRadius: 8,
                  padding: "6px 12px",
                  fontSize: 11.5,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                {isEditingIdentity ? "Lock Identity Fields" : "Unlock Identity Fields"}
              </button>
            </div>

            {/* Read-Only Institutional Banner + Curricular Levels Offered */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16, alignItems: "center" }}>
              <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: "12px 14px" }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
                  <span style={{ fontSize: 14.5, fontWeight: 900, color: "#1f2c6f" }}>
                    {profile.schoolName || "DIADI NATIONAL HIGH SCHOOL"}
                  </span>
                  {profile.schoolId && (
                    <span style={{ fontSize: 11, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: "#dbeafe", color: "#1e40af" }}>
                      School ID: {profile.schoolId}
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 12, color: "#475569", lineHeight: 1.5 }}>
                  {[profile.region, profile.division, profile.district, profile.address].filter(Boolean).join(" • ")}
                </div>
              </div>

              <Field label="Curricular Levels Offered">
                <select
                  id="select-offered-levels"
                  value={profile.offeredLevels || "both"}
                  onChange={(e) => {
                    const nextOffered = e.target.value;
                    setProfile((prev) => ({ ...prev, offeredLevels: nextOffered }));
                    if (nextOffered === "jhs_only") {
                      setActiveLevel("jhs");
                    } else if (nextOffered === "shs_only") {
                      setActiveLevel("shs");
                    }
                  }}
                  className="tt-select"
                >
                  <option value="both">Both Junior High School & Senior High School (Integrated K-12)</option>
                  <option value="jhs_only">Junior High School Only (Grades 7 to 10)</option>
                  <option value="shs_only">Senior High School Only (Grades 11 and 12)</option>
                </select>
              </Field>
            </div>

            {/* Optional Unlocked Identity & Jurisdiction Editor */}
            {isEditingIdentity && (
              <div style={{ marginTop: 16, paddingTop: 16, borderTop: "1px dashed #cbd5e1", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
                <Field label="Name of the School">
                  <input
                    type="text"
                    id="input-school-name"
                    value={profile.schoolName}
                    onChange={(e) => setProfile((prev) => ({ ...prev, schoolName: e.target.value }))}
                    className="tt-input" style={{
                      fontWeight: 700,
                      border: schoolNameError ? "1.5px solid #dc2626" : inputStyle().border,
                      background: schoolNameError ? "#fef2f2" : "#ffffff",
                    }}
                    placeholder="e.g. DIADI NATIONAL HIGH SCHOOL"
                  />
                  {schoolNameError && (
                    <div style={{ marginTop: 4, fontSize: 11, fontWeight: 700, color: "#dc2626" }}>
                      {schoolNameError}
                    </div>
                  )}
                </Field>

                <Field label="DepEd School ID (6 Digits)">
                  <input
                    type="text"
                    id="input-school-id"
                    maxLength={6}
                    value={profile.schoolId || ""}
                    onChange={(e) => setProfile((prev) => ({ ...prev, schoolId: e.target.value }))}
                    className="tt-input" style={{
                      fontWeight: 700,
                      letterSpacing: "0.05em",
                      border: schoolIdError ? "1.5px solid #dc2626" : inputStyle().border,
                      background: schoolIdError ? "#fef2f2" : "#ffffff",
                    }}
                    placeholder="e.g. 300627"
                  />
                  {schoolIdError && (
                    <div style={{ marginTop: 4, fontSize: 11, fontWeight: 700, color: "#dc2626" }}>
                      {schoolIdError}
                    </div>
                  )}
                </Field>

                <Field label="DepEd Region">
                  <input
                    type="text"
                    value={profile.region}
                    onChange={(e) => setProfile((prev) => ({ ...prev, region: e.target.value }))}
                    className="tt-input"
                    placeholder="e.g. Region II – Cagayan Valley"
                  />
                </Field>

                <Field label="Schools Division Office (SDO)">
                  <input
                    type="text"
                    value={profile.division}
                    onChange={(e) => setProfile((prev) => ({ ...prev, division: e.target.value }))}
                    className="tt-input"
                    placeholder="e.g. Schools Division of Nueva Vizcaya"
                  />
                </Field>

                <Field label="District Name">
                  <input
                    type="text"
                    value={profile.district || ""}
                    onChange={(e) => setProfile((prev) => ({ ...prev, district: e.target.value }))}
                    className="tt-input"
                    placeholder="e.g. Diadi District"
                  />
                </Field>

                <Field label="Campus Physical Address">
                  <input
                    type="text"
                    value={profile.address || ""}
                    onChange={(e) => setProfile((prev) => ({ ...prev, address: e.target.value }))}
                    className="tt-input"
                    placeholder="e.g. Poblacion, Diadi, Nueva Vizcaya"
                  />
                </Field>
              </div>
            )}
          </div>

          {/* CARD 2: TIMETABLE LETTERHEAD, SIGNATORIES & OFFICIAL SEALS */}
          <div style={{ background: "#ffffff", border: "1.5px solid #000000", borderRadius: 14, padding: 20, boxShadow: "0 4px 14px rgba(15, 23, 42, 0.06)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span
                  style={{
                    fontSize: 10.5,
                    fontWeight: 800,
                    background: "#ecfdf5",
                    color: "#065f46",
                    border: "1px solid #a7f3d0",
                    padding: "3px 9px",
                    borderRadius: 4,
                    letterSpacing: 0.5,
                    textTransform: "uppercase",
                  }}
                >
                  Live DepEd Letterhead & Signatories
                </span>
                <span style={{ fontSize: 13.5, fontWeight: 800, color: "#1e293b" }}>
                  Timetable Header, Seals & Signatories Below
                </span>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                {/* The Single Master Switch for Active Level (Toggle when both offered; static context badge when single level) */}
                {(!profile.offeredLevels || profile.offeredLevels === "both") ? (
                  <div style={{ display: "inline-flex", background: "#f1f5f9", padding: 4, borderRadius: 8, border: "1.5px solid #cbd5e1" }}>
                    <button
                      type="button"
                      id="btn-preview-level-jhs"
                      onClick={() => setActiveLevel("jhs")}
                      style={{
                        border: "none",
                        background: activeLevel === "jhs" ? "#3B4197" : "transparent",
                        color: activeLevel === "jhs" ? "#ffffff" : "#475569",
                        padding: "6px 14px",
                        borderRadius: 6,
                        fontSize: 12,
                        fontWeight: 800,
                        cursor: "pointer",
                        boxShadow: activeLevel === "jhs" ? "0 2px 6px rgba(59,65,151,0.3)" : "none",
                        transition: "all 0.15s ease",
                      }}
                    >
                      Junior High School (JHS)
                    </button>
                    <button
                      type="button"
                      id="btn-preview-level-shs"
                      onClick={() => setActiveLevel("shs")}
                      style={{
                        border: "none",
                        background: activeLevel === "shs" ? "#3B4197" : "transparent",
                        color: activeLevel === "shs" ? "#ffffff" : "#475569",
                        padding: "6px 14px",
                        borderRadius: 6,
                        fontSize: 12,
                        fontWeight: 800,
                        cursor: "pointer",
                        boxShadow: activeLevel === "shs" ? "0 2px 6px rgba(59,65,151,0.3)" : "none",
                        transition: "all 0.15s ease",
                      }}
                    >
                      Senior High School (SHS)
                    </button>
                  </div>
                ) : (
                  <span
                    style={{
                      background: "#eef2ff",
                      color: "#3B4197",
                      border: "1px solid #c7d2fe",
                      borderRadius: 999,
                      padding: "6px 13px",
                      fontSize: 12,
                      fontWeight: 700,
                    }}
                  >
                    {profile.offeredLevels === "shs_only" ? "Senior High School (SHS)" : "Junior High School (JHS)"}
                  </span>
                )}

                <button
                  type="button"
                  id="btn-toggle-header-preview"
                  onClick={() => setIsHeaderPreviewOpen((prev) => !prev)}
                  style={{
                    background: "#ffffff",
                    border: "1px solid #cbd5e1",
                    borderRadius: 6,
                    padding: "6px 12px",
                    fontSize: 11.5,
                    fontWeight: 700,
                    color: "#1e293b",
                    cursor: "pointer",
                  }}
                >
                  {isHeaderPreviewOpen ? "Collapse Live Preview" : "Expand Live Preview"}
                </button>
              </div>
            </div>

            {isHeaderPreviewOpen && (
              <div style={{ marginBottom: 20 }}>
                <LiveLetterheadPreview profile={profile} targetLevel={activeLevel} />
              </div>
            )}

            {/* OFFICIAL INSIGNIA, SEALS & MASTHEAD FORMATS (Integrated for Active Level) */}
            {(() => {
              const activeBranding = getLevelBranding(profile, activeLevel);
              return (
                <div style={{ borderTop: "1px solid #e2e8f0", paddingTop: 18, marginTop: 12, marginBottom: 20 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 12 }}>
                    <div>
                      <h2 style={{ margin: 0, color: "#1f2c6f", fontSize: 16, fontWeight: 800 }}>
                        Official Insignia, Seals & Masthead Formats ({activeLevel.toUpperCase()})
                      </h2>
                      <p style={{ margin: "2px 0 0", color: "#64748b", fontSize: 12 }}>
                        Seals and logo insignias configured here apply dynamically to the {activeLevel === "shs" ? "Senior High School" : "Junior High School"} live preview and timetable exports.
                      </p>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <span
                        style={{
                          fontSize: 10.5,
                          fontWeight: 800,
                          padding: "3px 8px",
                          borderRadius: 6,
                          background: activeLevel === "shs" ? "#ecfdf5" : "#eff6ff",
                          color: activeLevel === "shs" ? "#065f46" : "#1d4ed8",
                          border: activeLevel === "shs" ? "1px solid #a7f3d0" : "1px solid #bfdbfe",
                          textTransform: "uppercase",
                        }}
                      >
                        {activeLevel.toUpperCase()} SEALS ACTIVE
                      </span>
                      {(!profile.offeredLevels || profile.offeredLevels === "both") && (
                        <button
                          type="button"
                          onClick={() => {
                            const cur = getLevelBranding(profile, activeLevel);
                            setProfile((prev) => ({
                              ...prev,
                              brandingByLevel: {
                                jhs: { ...cur },
                                shs: { ...cur },
                              },
                            }));
                            showNotice(`Copied ${activeLevel.toUpperCase()} seals and insignia configuration to both JHS and SHS!`, "info");
                          }}
                          style={{
                            border: "1px solid #cbd5e1",
                            background: "#ffffff",
                            color: "#2563eb",
                            borderRadius: 6,
                            padding: "5px 12px",
                            fontSize: 11,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          Copy {activeLevel.toUpperCase()} Seals to Both JHS & SHS
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Master Layout Quick Presets for Active Level */}
                  <div style={{ background: "#f8fafc", border: "1px solid #cbd5e1", borderRadius: 10, padding: 12, marginBottom: 14 }}>
                    <div style={{ fontSize: 11, fontWeight: 800, color: "#1e293b", textTransform: "uppercase", letterSpacing: 0.5, marginBottom: 4 }}>
                      Standard DepEd Letterhead & Footer Presets for {activeLevel.toUpperCase()}:
                    </div>
                    <p style={{ margin: "0 0 8px", fontSize: 11, color: "#64748b" }}>
                      Header displays the Centered Circular DepEd Seal; signatories footer bar displays the DepEd corporate text logo, Bagong Pilipinas, and authentic school crest.
                    </p>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        id="btn-preset-tri-logo"
                        onClick={() => {
                          updateActiveBranding({
                            showDepEdSeal: true,
                            showDepEdWordmark: true,
                            footerLogoFormat: "tri_logo",
                            showSchoolSeal: true,
                            showBagongPilipinas: true,
                          });
                          showNotice(`Applied Prescribed Tri-Logo Footer for ${activeLevel.toUpperCase()} (DepEd Wordmark + Bagong Pilipinas + DNHS Crest).`, "success");
                        }}
                        style={{
                          background: (activeBranding.showDepEdSeal !== false && activeBranding.footerLogoFormat === "tri_logo" && activeBranding.showBagongPilipinas) ? "#166534" : "#ffffff",
                          color: (activeBranding.showDepEdSeal !== false && activeBranding.footerLogoFormat === "tri_logo" && activeBranding.showBagongPilipinas) ? "#ffffff" : "#166534",
                          border: "1px solid #86efac",
                          borderRadius: 6,
                          padding: "5px 11px",
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        Tri-Logo Footer (DepEd Wordmark + BP + School Crest)
                      </button>

                      <button
                        type="button"
                        id="btn-preset-dual-logo"
                        onClick={() => {
                          updateActiveBranding({
                            showDepEdSeal: true,
                            showDepEdWordmark: true,
                            footerLogoFormat: "deped_and_school",
                            showSchoolSeal: true,
                            showBagongPilipinas: false,
                          });
                          showNotice(`Applied Dual-Logo Footer for ${activeLevel.toUpperCase()} (DepEd Wordmark + DNHS Crest).`, "info");
                        }}
                        style={{
                          background: (activeBranding.showDepEdSeal !== false && activeBranding.footerLogoFormat === "deped_and_school") ? "#1e40af" : "#ffffff",
                          color: (activeBranding.showDepEdSeal !== false && activeBranding.footerLogoFormat === "deped_and_school") ? "#ffffff" : "#1e40af",
                          border: "1px solid #93c5fd",
                          borderRadius: 6,
                          padding: "5px 11px",
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        DepEd Wordmark + School Crest
                      </button>

                      <button
                        type="button"
                        id="btn-preset-school-only"
                        onClick={() => {
                          updateActiveBranding({
                            showDepEdSeal: true,
                            showDepEdWordmark: false,
                            footerLogoFormat: "school_only",
                            showSchoolSeal: true,
                            showBagongPilipinas: false,
                          });
                          showNotice(`Applied School Crest Only Footer for ${activeLevel.toUpperCase()}.`, "info");
                        }}
                        style={{
                          background: (activeBranding.showDepEdSeal !== false && activeBranding.footerLogoFormat === "school_only") ? "#475569" : "#ffffff",
                          color: (activeBranding.showDepEdSeal !== false && activeBranding.footerLogoFormat === "school_only") ? "#ffffff" : "#475569",
                          border: "1px solid #cbd5e1",
                          borderRadius: 6,
                          padding: "5px 11px",
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        School Crest Only Footer
                      </button>

                      <button
                        type="button"
                        id="btn-preset-text-only"
                        onClick={() => {
                          updateActiveBranding({
                            showDepEdSeal: false,
                            showDepEdWordmark: false,
                            footerLogoFormat: "text_only",
                            showSchoolSeal: false,
                            showBagongPilipinas: false,
                          });
                          showNotice(`Enabled clean Text-Only Layout for ${activeLevel.toUpperCase()} (Plain paper / pre-printed stationery).`, "warning");
                        }}
                        style={{
                          background: (activeBranding.showDepEdSeal === false && activeBranding.footerLogoFormat === "text_only") ? "#dc2626" : "#ffffff",
                          color: (activeBranding.showDepEdSeal === false && activeBranding.footerLogoFormat === "text_only") ? "#ffffff" : "#dc2626",
                          border: "1px solid #fca5a5",
                          borderRadius: 6,
                          padding: "5px 11px",
                          fontSize: 11,
                          fontWeight: 700,
                          cursor: "pointer",
                        }}
                      >
                        Text-Only (No Graphic Logos)
                      </button>
                    </div>
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                    {/* SECTION 1: HEADER MASTHEAD SEAL (UP IN HEADER) */}
                    <div style={{ border: "1.5px solid #bfdbfe", borderRadius: 10, padding: 14, background: activeBranding.showDepEdSeal === false ? "#f1f5f9" : "#eff6ff" }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6, flexWrap: "wrap", gap: 6 }}>
                        <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", margin: 0 }}>
                          <input
                            type="checkbox"
                            id="chk-show-deped-seal"
                            checked={activeBranding.showDepEdSeal !== false}
                            onChange={(e) => updateActiveBranding({ showDepEdSeal: e.target.checked })}
                            style={{ width: 17, height: 17, cursor: "pointer" }}
                          />
                          <div>
                            <span style={{ fontSize: 13, fontWeight: 800, color: "#1e3a8a" }}>
                              DepEd Circular Seal (Header Masthead — Up in Header)
                            </span>
                            <span style={{ display: "block", fontSize: 11, color: "#475569", fontWeight: 500 }}>
                              Prescribed circular coat of arms centered at the very top of the letterhead above "Republic of the Philippines"
                            </span>
                          </div>
                        </label>
                        <span style={{ fontSize: 10.5, fontWeight: 700, color: activeBranding.showDepEdSeal === false ? "#64748b" : (activeBranding.depedSealUrl || activeBranding.depedLogoUrl) ? "#15803d" : "#1e40af", background: activeBranding.showDepEdSeal === false ? "#e2e8f0" : (activeBranding.depedSealUrl || activeBranding.depedLogoUrl) ? "#dcfce7" : "#dbeafe", padding: "2px 8px", borderRadius: 4 }}>
                          {activeBranding.showDepEdSeal === false ? "Omitted" : (activeBranding.depedSealUrl || activeBranding.depedLogoUrl) ? "Custom Upload" : "Official DepEd Vector"}
                        </span>
                      </div>

                      {activeBranding.showDepEdSeal !== false && (
                        <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px dashed #bfdbfe", display: "flex", alignItems: "center", gap: 14 }}>
                          <div style={{ width: 60, height: 60, borderRadius: "50%", background: "#ffffff", border: "1.5px solid #93c5fd", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", flexShrink: 0 }}>
                            {(activeBranding.depedSealUrl || activeBranding.depedLogoUrl) ? (
                              <img src={activeBranding.depedSealUrl || activeBranding.depedLogoUrl} alt="DepEd Seal Preview" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                            ) : (
                              <DepEdOfficialSeal size={50} />
                            )}
                          </div>
                          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
                            <input
                              ref={depedFileInputRef}
                              type="file"
                              accept="image/*"
                              onChange={handleDepEdLogoUpload}
                              style={{ display: "none" }}
                            />
                            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                              <button
                                type="button"
                                id="btn-upload-deped-logo"
                                onClick={() => depedFileInputRef.current?.click()}
                                style={{
                                  border: "1px solid #93c5fd",
                                  background: "#ffffff",
                                  color: "#1e3a8a",
                                  borderRadius: 6,
                                  padding: "5px 11px",
                                  fontSize: 11,
                                  fontWeight: 700,
                                  cursor: "pointer",
                                }}
                              >
                                Upload Custom Header Seal ({activeLevel.toUpperCase()})
                              </button>
                              {(activeBranding.depedSealUrl || activeBranding.depedLogoUrl) && (
                                <button
                                  type="button"
                                  onClick={handleResetDepEdLogo}
                                  style={{
                                    border: "none",
                                    background: "transparent",
                                    color: "#dc2626",
                                    fontSize: 11,
                                    fontWeight: 600,
                                    cursor: "pointer",
                                    padding: "5px 0",
                                  }}
                                >
                                  Reset to Official DepEd Seal
                                </button>
                              )}
                            </div>
                            <span style={{ fontSize: 10.5, color: "#64748b" }}>
                              Placed exclusively at top header. Supports official DepEd seal PNG, SVG, JPG.
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* SECTION 2: SIGNATORIES FOOTER LOGOS (DOWN WITH SIGNATORIES) */}
                    <div style={{ marginTop: 4, marginBottom: 2 }}>
                      <div style={{ fontSize: 12, fontWeight: 800, color: "#1e293b", textTransform: "uppercase", letterSpacing: 0.5 }}>
                        Signatories Footer Insignia ({activeLevel.toUpperCase()})
                      </div>
                      <p style={{ margin: "2px 0 8px", fontSize: 11, color: "#64748b" }}>
                        These logos are displayed down by the approval signatories alongside school campus coordinates.
                      </p>
                    </div>

                    {/* Box A: DepEd Horizontal Corporate Wordmark (DO 001 Torch) */}
                    <div style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: 12, background: activeBranding.showDepEdWordmark === false ? "#f1f5f9" : "#f8fafc", opacity: activeBranding.showDepEdWordmark === false ? 0.7 : 1 }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6, flexWrap: "wrap", gap: 6 }}>
                        <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", margin: 0 }}>
                          <input
                            type="checkbox"
                            id="chk-show-deped-wordmark"
                            checked={activeBranding.showDepEdWordmark !== false}
                            onChange={(e) => updateActiveBranding({ showDepEdWordmark: e.target.checked })}
                            style={{ width: 16, height: 16, cursor: "pointer" }}
                          />
                          <span style={{ fontSize: 12.5, fontWeight: 800, color: "#002b7f" }}>
                            DepEd Corporate Text Logo / Wordmark (Down with Signatories — {activeLevel.toUpperCase()})
                          </span>
                        </label>
                        <span style={{ fontSize: 10.5, fontWeight: 700, color: activeBranding.showDepEdWordmark === false ? "#64748b" : activeBranding.depedWordmarkUrl ? "#15803d" : "#002b7f", background: activeBranding.showDepEdWordmark === false ? "#e2e8f0" : activeBranding.depedWordmarkUrl ? "#dcfce7" : "#e0e7ff", padding: "1px 6px", borderRadius: 4 }}>
                          {activeBranding.showDepEdWordmark === false ? "Omitted" : activeBranding.depedWordmarkUrl ? "Custom Upload" : "Official DO 001 Wordmark"}
                        </span>
                      </div>
                      <p style={{ margin: "0 0 8px", fontSize: 11, color: "#64748b", lineHeight: 1.4 }}>
                        Official DepEd corporate horizontal wordmark with red burning torch flame (DepEd Order No. 001, s. 2024), placed down beside the signatories.
                      </p>

                      {activeBranding.showDepEdWordmark !== false && (
                        <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px dashed #cbd5e1", display: "flex", alignItems: "center", gap: 12 }}>
                          <div style={{ width: 90, height: 48, borderRadius: 8, background: "#ffffff", border: "1px solid #cbd5e1", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", flexShrink: 0, padding: 4 }}>
                            {activeBranding.depedWordmarkUrl ? (
                              <img src={activeBranding.depedWordmarkUrl} alt="DepEd Wordmark Preview" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                            ) : (
                              <DepEdWordmarkLogo size={34} />
                            )}
                          </div>
                          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
                            <input
                              ref={depedWordmarkFileInputRef}
                              type="file"
                              accept="image/*"
                              onChange={handleDepEdWordmarkUpload}
                              style={{ display: "none" }}
                            />
                            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                              <button
                                type="button"
                                id="btn-upload-deped-wordmark"
                                onClick={() => depedWordmarkFileInputRef.current?.click()}
                                style={{
                                  border: "1px solid #cbd5e1",
                                  background: "#ffffff",
                                  color: "#1e293b",
                                  borderRadius: 6,
                                  padding: "5px 10px",
                                  fontSize: 11,
                                  fontWeight: 700,
                                  cursor: "pointer",
                                }}
                              >
                                Upload Custom DepEd Text Logo
                              </button>
                              {activeBranding.depedWordmarkUrl && (
                                <button
                                  type="button"
                                  onClick={handleResetDepEdWordmark}
                                  style={{
                                    border: "none",
                                    background: "transparent",
                                    color: "#dc2626",
                                    fontSize: 11,
                                    fontWeight: 600,
                                    cursor: "pointer",
                                    padding: "5px 0",
                                  }}
                                >
                                  Reset to Official DO 001 Wordmark
                                </button>
                              )}
                            </div>
                            <span style={{ fontSize: 10.5, color: "#64748b" }}>
                              Horizontal format with stylized DepEd torch. Displays down by signatories.
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Box B: "Bagong Pilipinas" National Governance Logo */}
                    <div style={{ border: "1px solid #e2e8f0", borderRadius: 10, padding: 12, background: !activeBranding.showBagongPilipinas ? "#f1f5f9" : "#f8fafc", opacity: !activeBranding.showBagongPilipinas ? 0.7 : 1 }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6, flexWrap: "wrap", gap: 6 }}>
                        <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", margin: 0 }}>
                          <input
                            type="checkbox"
                            id="chk-show-bagong-pilipinas"
                            checked={Boolean(activeBranding.showBagongPilipinas)}
                            onChange={(e) => updateActiveBranding({ showBagongPilipinas: e.target.checked })}
                            style={{ width: 16, height: 16, cursor: "pointer" }}
                          />
                          <span style={{ fontSize: 12.5, fontWeight: 800, color: "#002b7f" }}>
                            "Bagong Pilipinas" Governance Logo (Down with Signatories — {activeLevel.toUpperCase()})
                          </span>
                        </label>
                        <span style={{ fontSize: 10.5, fontWeight: 700, color: !activeBranding.showBagongPilipinas ? "#64748b" : activeBranding.bagongPilipinasLogoUrl ? "#15803d" : "#002b7f", background: !activeBranding.showBagongPilipinas ? "#e2e8f0" : activeBranding.bagongPilipinasLogoUrl ? "#dcfce7" : "#e0e7ff", padding: "1px 6px", borderRadius: 4 }}>
                          {!activeBranding.showBagongPilipinas ? "Omitted" : activeBranding.bagongPilipinasLogoUrl ? "Custom Upload" : "Official Vector"}
                        </span>
                      </div>

                      <p style={{ margin: "0 0 8px", fontSize: 11, color: "#64748b", lineHeight: 1.4 }}>
                        Prescribed under Office of the President Memorandum Circular No. 24, s. 2023 for DepEd official forms. Placed in the footer bar adjacent to school coordinates.
                      </p>

                      {activeBranding.showBagongPilipinas && (
                        <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px dashed #cbd5e1", display: "flex", alignItems: "center", gap: 12 }}>
                          <div style={{ width: 56, height: 56, borderRadius: 8, background: "#ffffff", border: "1px solid #cbd5e1", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", flexShrink: 0 }}>
                            {activeBranding.bagongPilipinasLogoUrl ? (
                              <img src={activeBranding.bagongPilipinasLogoUrl} alt="Bagong Pilipinas Logo Preview" style={{ width: "100%", height: "100%", objectFit: "contain" }} />
                            ) : (
                              <BagongPilipinasLogo size={46} />
                            )}
                          </div>
                          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
                            <input
                              ref={bagongPilipinasFileInputRef}
                              type="file"
                              accept="image/*"
                              onChange={handleBagongPilipinasUpload}
                              style={{ display: "none" }}
                            />
                            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                              <button
                                type="button"
                                id="btn-upload-bp-logo"
                                onClick={() => bagongPilipinasFileInputRef.current?.click()}
                                style={{
                                  border: "1px solid #cbd5e1",
                                  background: "#ffffff",
                                  color: "#1e293b",
                                  borderRadius: 6,
                                  padding: "5px 10px",
                                  fontSize: 11,
                                  fontWeight: 700,
                                  cursor: "pointer",
                                }}
                              >
                                Upload BP Logo ({activeLevel.toUpperCase()})
                              </button>
                              {activeBranding.bagongPilipinasLogoUrl && (
                                <button
                                  type="button"
                                  onClick={handleResetBagongPilipinas}
                                  style={{
                                    border: "none",
                                    background: "transparent",
                                    color: "#dc2626",
                                    fontSize: 11,
                                    fontWeight: 600,
                                    cursor: "pointer",
                                    padding: "5px 0",
                                  }}
                                >
                                  Reset to Official Vector
                                </button>
                              )}
                            </div>
                            <span style={{ fontSize: 10.5, color: "#64748b" }}>
                              Official Malacañang / Presidential Communications Office vector logo.
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Box C: Authentic Diadi National High School Official Crest */}
                    <div style={{ border: "1.5px solid #cbd5e1", borderRadius: 10, padding: 12, background: activeBranding.showSchoolSeal === false ? "#f1f5f9" : "#ffffff", opacity: activeBranding.showSchoolSeal === false ? 0.7 : 1 }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6, flexWrap: "wrap", gap: 6 }}>
                        <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", margin: 0 }}>
                          <input
                            type="checkbox"
                            id="chk-show-school-seal"
                            checked={activeBranding.showSchoolSeal !== false}
                            onChange={(e) => updateActiveBranding({ showSchoolSeal: e.target.checked })}
                            style={{ width: 16, height: 16, cursor: "pointer" }}
                          />
                          <span style={{ fontSize: 12.5, fontWeight: 800, color: "#1e3a8a" }}>
                            School Official Crest (Authentic Diadi NHS Logo — {activeLevel.toUpperCase()})
                          </span>
                        </label>
                        <span style={{ fontSize: 10.5, fontWeight: 700, color: activeBranding.showSchoolSeal === false ? "#64748b" : (activeBranding.schoolLogoUrl && !activeBranding.schoolLogoUrl.includes("diadi-nhs-logo")) ? "#15803d" : "#1e40af", background: activeBranding.showSchoolSeal === false ? "#e2e8f0" : (activeBranding.schoolLogoUrl && !activeBranding.schoolLogoUrl.includes("diadi-nhs-logo")) ? "#dcfce7" : "#dbeafe", padding: "1px 6px", borderRadius: 4 }}>
                          {activeBranding.showSchoolSeal === false ? "Omitted" : (activeBranding.schoolLogoUrl && !activeBranding.schoolLogoUrl.includes("diadi-nhs-logo")) ? "Custom Upload" : "Authentic DNHS Logo"}
                        </span>
                      </div>
                      <p style={{ margin: "0 0 8px", fontSize: 11, color: "#64748b", lineHeight: 1.4 }}>
                        Authentic institutional crest of Diadi National High School (Est. 1980), Poblacion, Diadi, Nueva Vizcaya. Rendered with genuine high-resolution artwork down beside the signatories.
                      </p>

                      {activeBranding.showSchoolSeal !== false && (
                        <div style={{ marginTop: 8, paddingTop: 8, borderTop: "1px dashed #cbd5e1", display: "flex", alignItems: "center", gap: 12 }}>
                          <div style={{ width: 60, height: 60, borderRadius: "50%", background: "#ffffff", border: "1.5px solid #cbd5e1", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden", flexShrink: 0, padding: 2 }}>
                            <img
                              src={activeBranding.schoolLogoUrl || "/diadi-nhs-logo.png?v=1980"}
                              alt="Diadi National High School Crest"
                              style={{ width: "100%", height: "100%", objectFit: "contain", borderRadius: "50%" }}
                            />
                          </div>
                          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 4 }}>
                            <input
                              ref={schoolFileInputRef}
                              type="file"
                              accept="image/*"
                              onChange={handleSchoolLogoUpload}
                              style={{ display: "none" }}
                            />
                            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                              <button
                                type="button"
                                id="btn-upload-school-logo"
                                onClick={() => schoolFileInputRef.current?.click()}
                                style={{
                                  border: "1px solid #cbd5e1",
                                  background: "#ffffff",
                                  color: "#1e293b",
                                  borderRadius: 6,
                                  padding: "5px 10px",
                                  fontSize: 11,
                                  fontWeight: 700,
                                  cursor: "pointer",
                                }}
                              >
                                Upload Custom School Crest ({activeLevel.toUpperCase()})
                              </button>
                              {(activeBranding.schoolLogoUrl && !activeBranding.schoolLogoUrl.includes("diadi-nhs-logo")) && (
                                <button
                                  type="button"
                                  onClick={handleResetSchoolLogo}
                                  style={{
                                    border: "none",
                                    background: "transparent",
                                    color: "#dc2626",
                                    fontSize: 11,
                                    fontWeight: 600,
                                    cursor: "pointer",
                                    padding: "5px 0",
                                  }}
                                >
                                  Reset to Official DNHS Crest
                                </button>
                              )}
                            </div>
                            <span style={{ fontSize: 10.5, color: "#64748b" }}>
                              Official Diadi National High School crest (Est. 1980). Placed in signatories footer bar.
                            </span>
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Summary Feedback Banner */}
                    {activeBranding.showDepEdSeal === false && activeBranding.showSchoolSeal === false && !activeBranding.showBagongPilipinas && !activeBranding.showDepEdWordmark ? (
                      <div style={{ background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 8, padding: "10px 14px", display: "flex", alignItems: "center", gap: 10 }}>
                        <span style={{ fontSize: 12, fontWeight: 800, color: "#991b1b" }}>[Text-Only Mode Active]</span>
                        <span style={{ fontSize: 11.5, color: "#7f1d1d" }}>
                          All seals and logos are omitted for {activeLevel.toUpperCase()}. Timetables will render with a pure, centered typographic masthead.
                        </span>
                      </div>
                    ) : (
                      <div style={{ background: "#f0fdf4", border: "1px solid #bbf7d0", borderRadius: 8, padding: "8px 12px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ fontSize: 11, fontWeight: 800, color: "#166534" }}>ACTIVE {activeLevel.toUpperCase()} LETTERHEAD:</span>
                          <span style={{ fontSize: 11, color: "#15803d" }}>
                            Header: {activeBranding.showDepEdSeal !== false ? "DepEd Circular Seal" : "Text Only"} • Footer: {[
                              activeBranding.showDepEdWordmark !== false ? "DepEd Wordmark" : null,
                              activeBranding.showBagongPilipinas ? "Bagong Pilipinas" : null,
                              activeBranding.showSchoolSeal !== false ? "DNHS Crest" : null,
                            ].filter(Boolean).join(" + ") || "School Coordinates Only"}
                          </span>
                        </div>
                        <span style={{ fontSize: 10.5, fontWeight: 700, color: "#166534" }}>
                          Synced Live with Preview & Print
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* Official Signatory Rosters Grid */}
            <div style={{ borderTop: "1.5px solid #000000", paddingTop: 18, marginTop: 12 }}>
              <div style={{ background: "#ffffff", border: "1px solid #e3e7ef", borderRadius: 14, padding: 22, boxShadow: "0 2px 10px rgba(15,23,42,0.03)" }}>
                <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 12, marginBottom: 16 }}>
                  <div>
                    <h2 style={{ margin: "0 0 6px", color: "#1f2c6f", fontSize: 18, fontWeight: 800 }}>
                      DepEd Official Signatory Rosters
                    </h2>
                    <p style={{ margin: 0, color: "#5d698d", fontSize: 13 }}>
                      Approval hierarchy matching DepEd governance for {activeLevel === "shs" ? "Senior High School (Division SDO Level • DO 017)" : "Junior High School (District Level • PSDS)"}.
                    </p>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        padding: "4px 10px",
                        borderRadius: 999,
                        background: activeLevel === "shs" ? "#ecfdf5" : "#eff6ff",
                        color: activeLevel === "shs" ? "#065f46" : "#1d4ed8",
                        border: activeLevel === "shs" ? "1px solid #a7f3d0" : "1px solid #bfdbfe",
                        whiteSpace: "nowrap",
                      }}
                    >
                      {activeLevel === "shs" ? "SDO Level (DO 017)" : "District Level (PSDS)"}
                    </span>
                  </div>
                </div>

                {/* Active Level Signatory Status & Reset Button */}
                <div style={{ background: "#f8fafc", padding: "10px 14px", borderRadius: 10, border: "1px solid #e2e8f0", marginBottom: 18, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 11, fontWeight: 800, color: "#475569", textTransform: "uppercase", letterSpacing: 0.5 }}>Active Approval Hierarchy:</span>
                    <span
                      style={{
                        fontSize: 12,
                        fontWeight: 800,
                        padding: "3px 10px",
                        borderRadius: 6,
                        background: activeLevel === "shs" ? "#ecfdf5" : "#eff6ff",
                        color: activeLevel === "shs" ? "#065f46" : "#1d4ed8",
                        border: activeLevel === "shs" ? "1px solid #a7f3d0" : "1px solid #bfdbfe",
                      }}
                    >
                      {activeLevel === "shs" ? "Senior High School (Division SDO Level • DO 017)" : "Junior High School (District Level • PSDS)"}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setProfile((prev) => {
                        const defaultForLevel = DEFAULT_SIGNATORIES_BY_LEVEL[activeLevel];
                        const nextByLevel = {
                          ...(prev.signatoriesByLevel || DEFAULT_SIGNATORIES_BY_LEVEL),
                          [signatoryLevel]: defaultForLevel,
                        };
                        return {
                          ...prev,
                          signatoriesByLevel: nextByLevel,
                          signatories: {
                            preparedBy: defaultForLevel.preparedBy,
                            conformed: defaultForLevel.conformed,
                            recommendingApproval: defaultForLevel.recommendingApproval,
                            approved: defaultForLevel.approved,
                          },
                        };
                      });
                      showNotice(`Reset ${signatoryLevel.toUpperCase()} to standard DepEd roster.`, "info");
                    }}
                    style={{ border: "none", background: "transparent", color: "#2563eb", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                  >
                    Reset {signatoryLevel.toUpperCase()} Defaults
                  </button>
                </div>

                <div style={{ background: signatoryLevel === "shs" ? "#f0fdf4" : "#f0f9ff", border: signatoryLevel === "shs" ? "1px solid #bbf7d0" : "1px solid #bae6fd", borderRadius: 8, padding: "10px 14px", marginBottom: 16 }}>
                  <div style={{ fontSize: 12, fontWeight: 800, color: signatoryLevel === "shs" ? "#166534" : "#0369a1", marginBottom: 2 }}>
                    {signatoryLevel === "shs"
                      ? "Senior High School — Schools Division Office (SDO) Statutory Approval"
                      : "Junior High School — School & District Level Operational Approval"}
                  </div>
                  <div style={{ fontSize: 11.5, color: signatoryLevel === "shs" ? "#15803d" : "#0284c7", lineHeight: 1.45 }}>
                    {signatoryLevel === "shs"
                      ? "Required for SHS Track/Strand Form 7 and official timetables. Submitted by the School Principal, reviewed by the CID Chief, recommended by ASDS, and approved by the Schools Division Superintendent (DO 017)."
                      : "Standard for JHS classroom programs (Grades 7–10). Prepared by the Subject Timetable Committee, conformed by the Assistant Principal, recommended by the Principal, and approved by the District In-Charge."}
                  </div>
                </div>

                {/* Form Fields: JHS Mode */}
                {signatoryLevel === "jhs" && (() => {
                  const jhsSig = (profile.signatoriesByLevel && profile.signatoriesByLevel.jhs) || DEFAULT_SIGNATORIES_BY_LEVEL.jhs;
                  const preparedList = jhsSig.preparedBy || DEFAULT_SIGNATORIES_BY_LEVEL.jhs.preparedBy;

                  return (
                    <div>
                      {/* Prepared By (Subject Coordinators) */}
                      <div style={{ marginBottom: 18, background: "#f8fafc", padding: 16, borderRadius: 10, border: "1px solid #e2e8f0" }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12, flexWrap: "wrap", gap: 10 }}>
                          <div>
                            <label style={{ fontSize: 13, fontWeight: 700, color: "#1e293b", display: "block" }}>
                              Prepared by (Timetable Committee / Subject Coordinators):
                            </label>
                            <span style={{ fontSize: 11, color: "#64748b" }}>
                              {preparedList.length} Coordinator{preparedList.length === 1 ? "" : "s"} configured • Add or remove signatories to match your school committee size
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              if (preparedList.length >= 6) {
                                showNotice("Maximum of 6 Timetable Committee coordinators supported.", "warning");
                                return;
                              }
                              if (preparedList.some((s) => !String(s?.name || "").trim())) {
                                showNotice("Please fill in the blank coordinator name before adding another.", "warning");
                                return;
                              }
                              setProfile((prev) => {
                                const prevJhs = (prev.signatoriesByLevel && prev.signatoriesByLevel.jhs) || DEFAULT_SIGNATORIES_BY_LEVEL.jhs;
                                const currList = [...(prevJhs.preparedBy || DEFAULT_SIGNATORIES_BY_LEVEL.jhs.preparedBy)];
                                currList.push({ name: "", title: "Subject Coordinator" });
                                const updatedJhs = { ...prevJhs, preparedBy: currList };
                                return {
                                  ...prev,
                                  signatoriesByLevel: { ...(prev.signatoriesByLevel || DEFAULT_SIGNATORIES_BY_LEVEL), jhs: updatedJhs },
                                  signatories: { ...(prev.signatories || {}), preparedBy: currList },
                                };
                              });
                            }}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 6,
                              padding: "6px 12px",
                              background: "#eff6ff",
                              color: "#1d4ed8",
                              border: "1px solid #bfdbfe",
                              borderRadius: 6,
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            + Add Coordinator
                          </button>
                        </div>

                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 12 }}>
                          {preparedList.map((sig, idx) => {
                            const isNameBlank = !String(sig.name || "").trim();
                            return (
                              <div key={idx} style={{ background: "#ffffff", padding: 10, borderRadius: 8, border: isNameBlank ? "1px solid #f59e0b" : "1px solid #cbd5e1" }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                                  <span style={{ fontSize: 10.5, fontWeight: 700, color: "#64748b" }}>
                                    Coordinator {idx + 1}
                                  </span>
                                  {preparedList.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setProfile((prev) => {
                                          const prevJhs = (prev.signatoriesByLevel && prev.signatoriesByLevel.jhs) || DEFAULT_SIGNATORIES_BY_LEVEL.jhs;
                                          const currList = [...(prevJhs.preparedBy || DEFAULT_SIGNATORIES_BY_LEVEL.jhs.preparedBy)];
                                          currList.splice(idx, 1);
                                          const updatedJhs = { ...prevJhs, preparedBy: currList };
                                          return {
                                            ...prev,
                                            signatoriesByLevel: { ...(prev.signatoriesByLevel || DEFAULT_SIGNATORIES_BY_LEVEL), jhs: updatedJhs },
                                            signatories: { ...(prev.signatories || {}), preparedBy: currList },
                                          };
                                        });
                                      }}
                                      style={{
                                        background: "transparent",
                                        border: "none",
                                        color: "#dc2626",
                                        fontSize: 11,
                                        fontWeight: 700,
                                        cursor: "pointer",
                                        padding: "1px 4px",
                                      }}
                                      title="Remove this coordinator"
                                    >
                                      Remove
                                    </button>
                                  )}
                                </div>
                                <input
                                  type="text"
                                  placeholder={`Coordinator ${idx + 1} Name`}
                                  value={sig.name || ""}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setProfile((prev) => {
                                      const prevJhs = (prev.signatoriesByLevel && prev.signatoriesByLevel.jhs) || DEFAULT_SIGNATORIES_BY_LEVEL.jhs;
                                      const currList = [...(prevJhs.preparedBy || DEFAULT_SIGNATORIES_BY_LEVEL.jhs.preparedBy)];
                                      currList[idx] = { ...currList[idx], name: val };
                                      const updatedJhs = { ...prevJhs, preparedBy: currList };
                                      return {
                                        ...prev,
                                        signatoriesByLevel: { ...(prev.signatoriesByLevel || DEFAULT_SIGNATORIES_BY_LEVEL), jhs: updatedJhs },
                                        signatories: { ...(prev.signatories || {}), preparedBy: currList },
                                      };
                                    });
                                  }}
                                  className="tt-input" style={{
                                    marginBottom: isNameBlank ? 3 : 6,
                                    fontWeight: 700,
                                    fontSize: 12,
                                    border: isNameBlank ? "1px solid #f59e0b" : inputStyle().border,
                                    background: isNameBlank ? "#fffbeb" : "#ffffff",
                                  }}
                                />
                                {isNameBlank && (
                                  <div style={{ fontSize: 10, fontWeight: 700, color: "#b45309", marginBottom: 4 }}>
                                    Required for printed timetable
                                  </div>
                                )}
                                <input
                                  type="text"
                                  placeholder="Designation (e.g. CIC, MAPEH & SPA)"
                                  value={sig.title || ""}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setProfile((prev) => {
                                      const prevJhs = (prev.signatoriesByLevel && prev.signatoriesByLevel.jhs) || DEFAULT_SIGNATORIES_BY_LEVEL.jhs;
                                      const currList = [...(prevJhs.preparedBy || DEFAULT_SIGNATORIES_BY_LEVEL.jhs.preparedBy)];
                                      currList[idx] = { ...currList[idx], title: val };
                                      const updatedJhs = { ...prevJhs, preparedBy: currList };
                                      return {
                                        ...prev,
                                        signatoriesByLevel: { ...(prev.signatoriesByLevel || DEFAULT_SIGNATORIES_BY_LEVEL), jhs: updatedJhs },
                                        signatories: { ...(prev.signatories || {}), preparedBy: currList },
                                      };
                                    });
                                  }}
                                  className="tt-input" style={{ fontSize: 11 }}
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Conformed, Recommending Approval, Approved */}
                      <div style={{ display: "grid", gridTemplateColumns: "1fr", gap: 14 }}>
                        {/* Conformed (Optional Tier) */}
                        <div style={{ background: "#f8fafc", padding: 14, borderRadius: 10, border: "1px solid #e2e8f0" }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6, flexWrap: "wrap", gap: 8 }}>
                            <div>
                              <span style={{ fontSize: 12, fontWeight: 700, color: "#1e293b", display: "block" }}>
                                Conformed (Optional):
                              </span>
                              <span style={{ fontSize: 11, color: "#64748b" }}>
                                Assistant Principal / Department Head (uncheck if school has no Assistant Principal plantilla)
                              </span>
                            </div>
                            <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, color: "#1e40af", cursor: "pointer" }}>
                              <input
                                type="checkbox"
                                checked={jhsSig.showConformed !== false}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  setProfile((prev) => {
                                    const prevJhs = (prev.signatoriesByLevel && prev.signatoriesByLevel.jhs) || DEFAULT_SIGNATORIES_BY_LEVEL.jhs;
                                    const updatedJhs = { ...prevJhs, showConformed: checked };
                                    return {
                                      ...prev,
                                      signatoriesByLevel: { ...(prev.signatoriesByLevel || DEFAULT_SIGNATORIES_BY_LEVEL), jhs: updatedJhs },
                                    };
                                  });
                                }}
                              />
                              Enable "Conformed" in Printouts
                            </label>
                          </div>
                          {jhsSig.showConformed !== false ? (
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 8 }}>
                              <input
                                type="text"
                                placeholder="Full Name (e.g. FREDIRICK R. VICMUDO, HT III)"
                                value={jhsSig.conformed?.name ?? DEFAULT_SIGNATORIES_BY_LEVEL.jhs.conformed.name}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setProfile((prev) => {
                                    const prevJhs = (prev.signatoriesByLevel && prev.signatoriesByLevel.jhs) || DEFAULT_SIGNATORIES_BY_LEVEL.jhs;
                                    const updatedJhs = { ...prevJhs, conformed: { ...(prevJhs.conformed || {}), name: val } };
                                    return {
                                      ...prev,
                                      signatoriesByLevel: { ...(prev.signatoriesByLevel || DEFAULT_SIGNATORIES_BY_LEVEL), jhs: updatedJhs },
                                      signatories: { ...(prev.signatories || {}), conformed: updatedJhs.conformed },
                                    };
                                  });
                                }}
                                className="tt-input" style={{ fontWeight: 700, fontSize: 12 }}
                              />
                              <input
                                type="text"
                                placeholder="Title (e.g. Asst. Principal Designate)"
                                value={jhsSig.conformed?.title ?? DEFAULT_SIGNATORIES_BY_LEVEL.jhs.conformed.title}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setProfile((prev) => {
                                    const prevJhs = (prev.signatoriesByLevel && prev.signatoriesByLevel.jhs) || DEFAULT_SIGNATORIES_BY_LEVEL.jhs;
                                    const updatedJhs = { ...prevJhs, conformed: { ...(prevJhs.conformed || {}), title: val } };
                                    return {
                                      ...prev,
                                      signatoriesByLevel: { ...(prev.signatoriesByLevel || DEFAULT_SIGNATORIES_BY_LEVEL), jhs: updatedJhs },
                                      signatories: { ...(prev.signatories || {}), conformed: updatedJhs.conformed },
                                    };
                                  });
                                }}
                                className="tt-input" style={{ fontSize: 11 }}
                              />
                            </div>
                          ) : (
                            <div style={{ padding: "8px 12px", background: "#f1f5f9", borderRadius: 6, fontSize: 11, color: "#64748b", fontStyle: "italic", marginTop: 6 }}>
                              "Conformed" signatory is omitted from printouts. The upper row will feature the Prepared by committee across the header.
                            </div>
                          )}
                        </div>

                        {/* Recommending Approval */}
                        <div style={{ background: "#f8fafc", padding: 14, borderRadius: 10, border: "1px solid #e2e8f0" }}>
                          <span style={{ fontSize: 12, fontWeight: 700, color: "#1e293b", display: "block", marginBottom: 2 }}>
                            Recommending Approval:
                          </span>
                          <span style={{ fontSize: 11, color: "#64748b", display: "block", marginBottom: 8 }}>
                            School Head / Principal recommending schedule for district endorsement
                          </span>
                          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                            <input
                              type="text"
                              placeholder="Full Name (e.g. GABRIEL C. ULLANI EdD)"
                              value={jhsSig.recommendingApproval?.name ?? DEFAULT_SIGNATORIES_BY_LEVEL.jhs.recommendingApproval.name}
                              onChange={(e) => {
                                const val = e.target.value;
                                setProfile((prev) => {
                                  const prevJhs = (prev.signatoriesByLevel && prev.signatoriesByLevel.jhs) || DEFAULT_SIGNATORIES_BY_LEVEL.jhs;
                                  const updatedJhs = { ...prevJhs, recommendingApproval: { ...(prevJhs.recommendingApproval || {}), name: val } };
                                  return {
                                    ...prev,
                                    signatoriesByLevel: { ...(prev.signatoriesByLevel || DEFAULT_SIGNATORIES_BY_LEVEL), jhs: updatedJhs },
                                    signatories: { ...(prev.signatories || {}), recommendingApproval: updatedJhs.recommendingApproval },
                                  };
                                });
                              }}
                              className="tt-input" style={{ fontWeight: 700, fontSize: 12 }}
                            />
                            <input
                              type="text"
                              placeholder="Title (e.g. Secondary School Principal II)"
                              value={jhsSig.recommendingApproval?.title ?? DEFAULT_SIGNATORIES_BY_LEVEL.jhs.recommendingApproval.title}
                              onChange={(e) => {
                                const val = e.target.value;
                                setProfile((prev) => {
                                  const prevJhs = (prev.signatoriesByLevel && prev.signatoriesByLevel.jhs) || DEFAULT_SIGNATORIES_BY_LEVEL.jhs;
                                  const updatedJhs = { ...prevJhs, recommendingApproval: { ...(prevJhs.recommendingApproval || {}), title: val } };
                                  return {
                                    ...prev,
                                    signatoriesByLevel: { ...(prev.signatoriesByLevel || DEFAULT_SIGNATORIES_BY_LEVEL), jhs: updatedJhs },
                                    signatories: { ...(prev.signatories || {}), recommendingApproval: updatedJhs.recommendingApproval },
                                  };
                                });
                              }}
                              className="tt-input" style={{ fontSize: 11 }}
                            />
                          </div>
                        </div>

                        {/* Approved */}
                        <div style={{ background: "#f8fafc", padding: 14, borderRadius: 10, border: "1px solid #e2e8f0" }}>
                          <span style={{ fontSize: 12, fontWeight: 700, color: "#1e293b", display: "block", marginBottom: 2 }}>
                            Approved:
                          </span>
                          <span style={{ fontSize: 11, color: "#64748b", display: "block", marginBottom: 8 }}>
                            Public Schools District Supervisor (PSDS) / District-In-Charge
                          </span>
                          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                            <input
                              type="text"
                              placeholder="Full Name (e.g. CARMELITA L. PALE EdD)"
                              value={jhsSig.approved?.name ?? DEFAULT_SIGNATORIES_BY_LEVEL.jhs.approved.name}
                              onChange={(e) => {
                                const val = e.target.value;
                                setProfile((prev) => {
                                  const prevJhs = (prev.signatoriesByLevel && prev.signatoriesByLevel.jhs) || DEFAULT_SIGNATORIES_BY_LEVEL.jhs;
                                  const updatedJhs = { ...prevJhs, approved: { ...(prevJhs.approved || {}), name: val } };
                                  return {
                                    ...prev,
                                    signatoriesByLevel: { ...(prev.signatoriesByLevel || DEFAULT_SIGNATORIES_BY_LEVEL), jhs: updatedJhs },
                                    signatories: { ...(prev.signatories || {}), approved: updatedJhs.approved },
                                  };
                                });
                              }}
                              className="tt-input" style={{ fontWeight: 700, fontSize: 12 }}
                            />
                            <input
                              type="text"
                              placeholder="Title (e.g. District-In-Charge)"
                              value={jhsSig.approved?.title ?? DEFAULT_SIGNATORIES_BY_LEVEL.jhs.approved.title}
                              onChange={(e) => {
                                const val = e.target.value;
                                setProfile((prev) => {
                                  const prevJhs = (prev.signatoriesByLevel && prev.signatoriesByLevel.jhs) || DEFAULT_SIGNATORIES_BY_LEVEL.jhs;
                                  const updatedJhs = { ...prevJhs, approved: { ...(prevJhs.approved || {}), title: val } };
                                  return {
                                    ...prev,
                                    signatoriesByLevel: { ...(prev.signatoriesByLevel || DEFAULT_SIGNATORIES_BY_LEVEL), jhs: updatedJhs },
                                    signatories: { ...(prev.signatories || {}), approved: updatedJhs.approved },
                                  };
                                });
                              }}
                              className="tt-input" style={{ fontSize: 11 }}
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {/* Form Fields: SHS Mode */}
                {signatoryLevel === "shs" && (() => {
                  const shsSig = (profile.signatoriesByLevel && profile.signatoriesByLevel.shs) || DEFAULT_SIGNATORIES_BY_LEVEL.shs;
                  const preparedList = (Array.isArray(shsSig.preparedBy) && shsSig.preparedBy.length > 0)
                    ? shsSig.preparedBy
                    : DEFAULT_SIGNATORIES_BY_LEVEL.shs.preparedBy;

                  return (
                    <div>
                      {/* Prepared By (School Principal / SHS Committee) */}
                      <div style={{ background: "#f8fafc", padding: 16, borderRadius: 10, border: "1px solid #e2e8f0", marginBottom: 14 }}>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12, flexWrap: "wrap", gap: 10 }}>
                          <div>
                            <span style={{ fontSize: 13, fontWeight: 700, color: "#1e293b", display: "block" }}>
                              Prepared by:
                            </span>
                            <span style={{ fontSize: 11, color: "#64748b" }}>
                              {preparedList.length} Signator{preparedList.length === 1 ? "y" : "ies"} configured • School Principal / Focal Person submitting the Senior High School schedule to the Division
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              if (preparedList.length >= 6) {
                                showNotice("Maximum of 6 Prepared By signatories supported.", "warning");
                                return;
                              }
                              if (preparedList.some((s) => !String(s?.name || "").trim())) {
                                showNotice("Please fill in the blank signatory name before adding another.", "warning");
                                return;
                              }
                              setProfile((prev) => {
                                const prevShs = (prev.signatoriesByLevel && prev.signatoriesByLevel.shs) || DEFAULT_SIGNATORIES_BY_LEVEL.shs;
                                const currList = [...(prevShs.preparedBy || DEFAULT_SIGNATORIES_BY_LEVEL.shs.preparedBy)];
                                currList.push({ name: "", title: "SHS Focal Person" });
                                const updatedShs = { ...prevShs, preparedBy: currList };
                                return {
                                  ...prev,
                                  signatoriesByLevel: { ...(prev.signatoriesByLevel || DEFAULT_SIGNATORIES_BY_LEVEL), shs: updatedShs },
                                };
                              });
                            }}
                            style={{
                              display: "inline-flex",
                              alignItems: "center",
                              gap: 6,
                              padding: "6px 12px",
                              background: "#eff6ff",
                              color: "#1d4ed8",
                              border: "1px solid #bfdbfe",
                              borderRadius: 6,
                              fontSize: 12,
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            + Add Signatory
                          </button>
                        </div>

                        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 12 }}>
                          {preparedList.map((sig, idx) => {
                            const isNameBlank = !String(sig.name || "").trim();
                            return (
                              <div key={idx} style={{ background: "#ffffff", padding: 12, borderRadius: 8, border: isNameBlank ? "1px solid #f59e0b" : "1px solid #cbd5e1" }}>
                                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                                  <span style={{ fontSize: 10.5, fontWeight: 700, color: "#64748b" }}>
                                    Prepared by {idx + 1}
                                  </span>
                                  {preparedList.length > 1 && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setProfile((prev) => {
                                          const prevShs = (prev.signatoriesByLevel && prev.signatoriesByLevel.shs) || DEFAULT_SIGNATORIES_BY_LEVEL.shs;
                                          const currList = [...(prevShs.preparedBy || DEFAULT_SIGNATORIES_BY_LEVEL.shs.preparedBy)];
                                          currList.splice(idx, 1);
                                          const updatedShs = { ...prevShs, preparedBy: currList };
                                          return {
                                            ...prev,
                                            signatoriesByLevel: { ...(prev.signatoriesByLevel || DEFAULT_SIGNATORIES_BY_LEVEL), shs: updatedShs },
                                          };
                                        });
                                      }}
                                      style={{
                                        background: "transparent",
                                        border: "none",
                                        color: "#dc2626",
                                        fontSize: 11,
                                        fontWeight: 700,
                                        cursor: "pointer",
                                        padding: "1px 4px",
                                      }}
                                      title="Remove this signatory"
                                    >
                                      Remove
                                    </button>
                                  )}
                                </div>
                                <input
                                  type="text"
                                  placeholder="Full Name (e.g. ROBERTO D. CUTILLON)"
                                  value={sig.name || ""}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setProfile((prev) => {
                                      const prevShs = (prev.signatoriesByLevel && prev.signatoriesByLevel.shs) || DEFAULT_SIGNATORIES_BY_LEVEL.shs;
                                      const currList = [...(prevShs.preparedBy || DEFAULT_SIGNATORIES_BY_LEVEL.shs.preparedBy)];
                                      currList[idx] = { ...currList[idx], name: val };
                                      const updatedShs = { ...prevShs, preparedBy: currList };
                                      return {
                                        ...prev,
                                        signatoriesByLevel: { ...(prev.signatoriesByLevel || DEFAULT_SIGNATORIES_BY_LEVEL), shs: updatedShs },
                                      };
                                    });
                                  }}
                                  className="tt-input" style={{
                                    marginBottom: isNameBlank ? 3 : 6,
                                    fontWeight: 700,
                                    fontSize: 12,
                                    border: isNameBlank ? "1px solid #f59e0b" : inputStyle().border,
                                    background: isNameBlank ? "#fffbeb" : "#ffffff",
                                  }}
                                />
                                {isNameBlank && (
                                  <div style={{ fontSize: 10, fontWeight: 700, color: "#b45309", marginBottom: 4 }}>
                                    Required for printed timetable
                                  </div>
                                )}
                                <input
                                  type="text"
                                  placeholder="Title (e.g. School Principal IV)"
                                  value={sig.title || ""}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    setProfile((prev) => {
                                      const prevShs = (prev.signatoriesByLevel && prev.signatoriesByLevel.shs) || DEFAULT_SIGNATORIES_BY_LEVEL.shs;
                                      const currList = [...(prevShs.preparedBy || DEFAULT_SIGNATORIES_BY_LEVEL.shs.preparedBy)];
                                      currList[idx] = { ...currList[idx], title: val };
                                      const updatedShs = { ...prevShs, preparedBy: currList };
                                      return {
                                        ...prev,
                                        signatoriesByLevel: { ...(prev.signatoriesByLevel || DEFAULT_SIGNATORIES_BY_LEVEL), shs: updatedShs },
                                      };
                                    });
                                  }}
                                  className="tt-input" style={{ fontSize: 11 }}
                                />
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Reviewed (CID Chief - Optional Tier) */}
                      <div style={{ background: "#f8fafc", padding: 14, borderRadius: 10, border: "1px solid #e2e8f0", marginBottom: 14 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6, flexWrap: "wrap", gap: 8 }}>
                          <div>
                            <span style={{ fontSize: 12, fontWeight: 700, color: "#1e293b", display: "block" }}>
                              Reviewed (Optional Division Review):
                            </span>
                            <span style={{ fontSize: 11, color: "#64748b" }}>
                              Chief Education Supervisor, Curriculum Implementation Division (CID)
                            </span>
                          </div>
                          <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 700, color: "#1e40af", cursor: "pointer" }}>
                            <input
                              type="checkbox"
                              checked={shsSig.showConformed !== false}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setProfile((prev) => {
                                  const prevShs = (prev.signatoriesByLevel && prev.signatoriesByLevel.shs) || DEFAULT_SIGNATORIES_BY_LEVEL.shs;
                                  const updatedShs = { ...prevShs, showConformed: checked };
                                  return {
                                    ...prev,
                                    signatoriesByLevel: { ...(prev.signatoriesByLevel || DEFAULT_SIGNATORIES_BY_LEVEL), shs: updatedShs },
                                  };
                                });
                              }}
                            />
                            Enable "Reviewed" in Printouts
                          </label>
                        </div>
                        {shsSig.showConformed !== false ? (
                          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginTop: 8 }}>
                            <input
                              type="text"
                              placeholder="CID Chief Name (e.g. MARICEL S. FRANCO PhD, CESE)"
                              value={shsSig.conformed?.name ?? DEFAULT_SIGNATORIES_BY_LEVEL.shs.conformed.name}
                              onChange={(e) => {
                                const val = e.target.value;
                                setProfile((prev) => {
                                  const prevShs = (prev.signatoriesByLevel && prev.signatoriesByLevel.shs) || DEFAULT_SIGNATORIES_BY_LEVEL.shs;
                                  const updatedShs = { ...prevShs, conformed: { ...(prevShs.conformed || {}), name: val } };
                                  return {
                                    ...prev,
                                    signatoriesByLevel: { ...(prev.signatoriesByLevel || DEFAULT_SIGNATORIES_BY_LEVEL), shs: updatedShs },
                                  };
                                });
                              }}
                              className="tt-input" style={{ fontWeight: 700, fontSize: 12 }}
                            />
                            <input
                              type="text"
                              placeholder="Title (e.g. Chief Education Supervisor, CID)"
                              value={shsSig.conformed?.title ?? DEFAULT_SIGNATORIES_BY_LEVEL.shs.conformed.title}
                              onChange={(e) => {
                                const val = e.target.value;
                                setProfile((prev) => {
                                  const prevShs = (prev.signatoriesByLevel && prev.signatoriesByLevel.shs) || DEFAULT_SIGNATORIES_BY_LEVEL.shs;
                                  const updatedShs = { ...prevShs, conformed: { ...(prevShs.conformed || {}), title: val } };
                                  return {
                                    ...prev,
                                    signatoriesByLevel: { ...(prev.signatoriesByLevel || DEFAULT_SIGNATORIES_BY_LEVEL), shs: updatedShs },
                                  };
                                });
                              }}
                              className="tt-input" style={{ fontSize: 11 }}
                            />
                          </div>
                        ) : (
                          <div style={{ padding: "8px 12px", background: "#f1f5f9", borderRadius: 6, fontSize: 11, color: "#64748b", fontStyle: "italic", marginTop: 6 }}>
                            "Reviewed" signatory is omitted from printouts. The upper row will feature the Prepared by signatory cleanly.
                          </div>
                        )}
                      </div>


                      {/* Recommending Approval (ASDS) */}
                      <div style={{ background: "#f8fafc", padding: 14, borderRadius: 10, border: "1px solid #e2e8f0", marginBottom: 14 }}>
                        <span style={{ fontSize: 12, fontWeight: 700, color: "#1e293b", display: "block", marginBottom: 2 }}>
                          Recommending Approval:
                        </span>
                        <span style={{ fontSize: 11, color: "#64748b", display: "block", marginBottom: 8 }}>
                          Assistant Schools Division Superintendent (ASDS)
                        </span>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                          <input
                            type="text"
                            placeholder="ASDS Name (e.g. ADONIS C. CEPEREZ EdD, CESE)"
                            value={shsSig.recommendingApproval?.name ?? DEFAULT_SIGNATORIES_BY_LEVEL.shs.recommendingApproval.name}
                            onChange={(e) => {
                              const val = e.target.value;
                              setProfile((prev) => {
                                const prevShs = (prev.signatoriesByLevel && prev.signatoriesByLevel.shs) || DEFAULT_SIGNATORIES_BY_LEVEL.shs;
                                const updatedShs = { ...prevShs, recommendingApproval: { ...(prevShs.recommendingApproval || {}), name: val } };
                                return {
                                  ...prev,
                                  signatoriesByLevel: { ...(prev.signatoriesByLevel || DEFAULT_SIGNATORIES_BY_LEVEL), shs: updatedShs },
                                };
                              });
                            }}
                            className="tt-input" style={{ fontWeight: 700, fontSize: 12 }}
                          />
                          <input
                            type="text"
                            placeholder="Title (e.g. Assistant Schools Division Superintendent)"
                            value={shsSig.recommendingApproval?.title ?? DEFAULT_SIGNATORIES_BY_LEVEL.shs.recommendingApproval.title}
                            onChange={(e) => {
                              const val = e.target.value;
                              setProfile((prev) => {
                                const prevShs = (prev.signatoriesByLevel && prev.signatoriesByLevel.shs) || DEFAULT_SIGNATORIES_BY_LEVEL.shs;
                                const updatedShs = { ...prevShs, recommendingApproval: { ...(prevShs.recommendingApproval || {}), title: val } };
                                return {
                                  ...prev,
                                  signatoriesByLevel: { ...(prev.signatoriesByLevel || DEFAULT_SIGNATORIES_BY_LEVEL), shs: updatedShs },
                                };
                              });
                            }}
                            className="tt-input" style={{ fontSize: 11 }}
                          />
                        </div>
                      </div>

                      {/* Approved (SDS) */}
                      <div style={{ background: "#f8fafc", padding: 14, borderRadius: 10, border: "1px solid #e2e8f0" }}>
                        <span style={{ fontSize: 12, fontWeight: 700, color: "#1e293b", display: "block", marginBottom: 2 }}>
                          Approved:
                        </span>
                        <span style={{ fontSize: 11, color: "#64748b", display: "block", marginBottom: 8 }}>
                          Schools Division Superintendent (SDS)
                        </span>
                        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                          <input
                            type="text"
                            placeholder="Superintendent Name (e.g. ORLANDO E. MANUEL PhD, CESO V)"
                            value={shsSig.approved?.name ?? DEFAULT_SIGNATORIES_BY_LEVEL.shs.approved.name}
                            onChange={(e) => {
                              const val = e.target.value;
                              setProfile((prev) => {
                                const prevShs = (prev.signatoriesByLevel && prev.signatoriesByLevel.shs) || DEFAULT_SIGNATORIES_BY_LEVEL.shs;
                                const updatedShs = { ...prevShs, approved: { ...(prevShs.approved || {}), name: val } };
                                return {
                                  ...prev,
                                  signatoriesByLevel: { ...(prev.signatoriesByLevel || DEFAULT_SIGNATORIES_BY_LEVEL), shs: updatedShs },
                                };
                              });
                            }}
                            className="tt-input" style={{ fontWeight: 700, fontSize: 12 }}
                          />
                          <input
                            type="text"
                            placeholder="Title (e.g. Schools Division Superintendent)"
                            value={shsSig.approved?.title ?? DEFAULT_SIGNATORIES_BY_LEVEL.shs.approved.title}
                            onChange={(e) => {
                              const val = e.target.value;
                              setProfile((prev) => {
                                const prevShs = (prev.signatoriesByLevel && prev.signatoriesByLevel.shs) || DEFAULT_SIGNATORIES_BY_LEVEL.shs;
                                const updatedShs = { ...prevShs, approved: { ...(prevShs.approved || {}), title: val } };
                                return {
                                  ...prev,
                                  signatoriesByLevel: { ...(prev.signatoriesByLevel || DEFAULT_SIGNATORIES_BY_LEVEL), shs: updatedShs },
                                };
                              });
                            }}
                            className="tt-input" style={{ fontSize: 11 }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })()}

              </div>
            </div>
          </div>

          {/* CARD 3: DNHS CONTACT COORDINATES */}
          <div style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 14, padding: 20, boxShadow: "0 2px 8px rgba(15,23,42,0.04)" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 14 }}>
              <div>
                <h2 style={{ margin: 0, color: "#1f2c6f", fontSize: 16, fontWeight: 800 }}>
                  DNHS Contact Coordinates
                </h2>
                <p style={{ margin: "2px 0 0", color: "#64748b", fontSize: 12 }}>
                  Official email and school portal URL printed in the timetable footer bar
                </p>
              </div>
              <span style={{ fontSize: 10, fontWeight: 800, background: "#f8fafc", border: "1px solid #e2e8f0", color: "#475569", padding: "2px 8px", borderRadius: 4 }}>
                CONTACT FOOTER
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 14 }}>
              <Field label="Official Institutional Email">
                <input
                  type="email"
                  value={profile.email || ""}
                  onChange={(e) => setProfile((prev) => ({ ...prev, email: e.target.value }))}
                  className="tt-input" style={{
                    border: emailError ? "1.5px solid #dc2626" : inputStyle().border,
                    background: emailError ? "#fef2f2" : "#ffffff",
                  }}
                  placeholder="e.g. 300627@deped.gov.ph"
                />
                {emailError && (
                  <div style={{ marginTop: 4, fontSize: 11, fontWeight: 700, color: "#dc2626" }}>
                    {emailError}
                  </div>
                )}
              </Field>

              <Field label="School Website / Portal">
                <input
                  type="text"
                  value={profile.website || ""}
                  onChange={(e) => setProfile((prev) => ({ ...prev, website: e.target.value }))}
                  className="tt-input" style={{
                    border: websiteError ? "1.5px solid #dc2626" : inputStyle().border,
                    background: websiteError ? "#fef2f2" : "#ffffff",
                  }}
                  placeholder="e.g. www.deped-nv.com.ph"
                />
                {websiteError && (
                  <div style={{ marginTop: 4, fontSize: 11, fontWeight: 700, color: "#dc2626" }}>
                    {websiteError}
                  </div>
                )}
              </Field>
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginTop: 4 }}>
            <span style={{ fontSize: 12, color: "#64748b" }}>
              Edits auto-save automatically to local storage and MySQL sync.
            </span>
            <button type="button" onClick={handleSaveProfile} style={primaryActionStyle()}>
              Confirm & Sync DNHS Settings
            </button>
          </div>
        </div>
      )}

      {/* TAB 3: BELL SCHEDULES & TIMELINE */}
      {(activeSubTab === "scheduling" || activeSubTab === "bell" || activeSubTab === "config") && (
        <div style={{ background: "#ffffff", border: "1px solid #e3e7ef", borderRadius: 14, padding: 20 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16, flexWrap: "wrap", gap: 10 }}>
            <div>
              <h2 style={{ margin: 0, color: "#1f2c6f", fontSize: 18, fontWeight: 800 }}>
                Scheduling Configurations
              </h2>
              <p style={{ margin: "4px 0 0", color: "#5d698d", fontSize: 13 }}>
                Configure operation hours, days of operations, period durations, breaks, and computed bell schedules for {activeLevel.toUpperCase()}.
              </p>
            </div>

            {/* Level Switcher Pill (Toggle when both offered; static context badge when single level) */}
            {(!profile.offeredLevels || profile.offeredLevels === "both") ? (
              <div style={{ display: "flex", background: "#f2f4f8", borderRadius: 10, padding: 3 }}>
                <button
                  type="button"
                  id="btn-level-jhs"
                  onClick={() => setActiveLevel("jhs")}
                  style={levelPillStyle(activeLevel === "jhs")}
                >
                  Junior High School (JHS)
                </button>
                <button
                  type="button"
                  id="btn-level-shs"
                  onClick={() => setActiveLevel("shs")}
                  style={levelPillStyle(activeLevel === "shs")}
                >
                  Senior High School (SHS)
                </button>
              </div>
            ) : (
              <span
                title="Configured Curricular Level (change in School Profile tab)"
                style={{
                  background: "#eef2ff",
                  color: "#3B4197",
                  border: "1px solid #c7d2fe",
                  borderRadius: 999,
                  padding: "6px 13px",
                  fontSize: 12,
                  fontWeight: 700,
                }}
              >
                {profile.offeredLevels === "shs_only" ? "Senior High School (SHS)" : "Junior High School (JHS)"}
              </span>
            )}
          </div>

          <SectionBlock title="School Operating Hours">
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
              <Field label="Daily Start Time">
                <input
                  type="time"
                  value={currentLevelConfig.schoolStartTime || "07:30"}
                  onChange={(e) =>
                    updateCurrentConfig((cfg) => ({ ...cfg, schoolStartTime: e.target.value }))
                  }
                  className="tt-input" style={{
                    border: operatingHoursError ? "1.5px solid #dc2626" : inputStyle().border,
                    background: operatingHoursError ? "#fef2f2" : "#ffffff",
                  }}
                />
              </Field>

              <Field label="Daily End Time">
                <input
                  type="time"
                  value={currentLevelConfig.schoolEndTime || "17:00"}
                  onChange={(e) =>
                    updateCurrentConfig((cfg) => ({ ...cfg, schoolEndTime: e.target.value }))
                  }
                  className="tt-input" style={{
                    border: operatingHoursError ? "1.5px solid #dc2626" : inputStyle().border,
                    background: operatingHoursError ? "#fef2f2" : "#ffffff",
                  }}
                />
              </Field>
            </div>
            {operatingHoursError && (
              <div
                style={{
                  marginTop: 10,
                  padding: "8px 12px",
                  background: "#fef2f2",
                  border: "1px solid #fecaca",
                  borderRadius: 8,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 8,
                  fontSize: 11.5,
                  fontWeight: 700,
                  color: "#991b1b",
                }}
              >
                <span>{operatingHoursError}</span>
                <button
                  type="button"
                  onClick={() =>
                    updateCurrentConfig((cfg) => ({ ...cfg, schoolStartTime: "07:30", schoolEndTime: "17:00" }))
                  }
                  style={{
                    background: "#dc2626",
                    color: "#ffffff",
                    border: "none",
                    borderRadius: 6,
                    padding: "4px 10px",
                    fontSize: 11,
                    fontWeight: 700,
                    cursor: "pointer",
                  }}
                >
                  Reset to 07:30 AM – 05:00 PM
                </button>
              </div>
            )}
          </SectionBlock>

          {/* Session Type & Calendar Settings */}
          <SectionBlock title="Days of Operations & Session Selector">
            <p style={{ margin: "0 0 14px", color: "#64748b", fontSize: 12 }}>
              Configure operating days (Monday to Sunday) and session allocations. Click any day pill to toggle between the active session and off day.
            </p>

            {/* Session Type Pill Selector */}
            <div style={{ marginBottom: 14 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6, marginBottom: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: "#5f6b90" }}>
                  Session Type Selector
                </span>
                <span style={{ fontSize: 11, color: "#64748b" }}>
                  Switches Operating Days, Interactive Period Schedule, Duration, and Breaks below
                </span>
              </div>
              <div style={{ display: "inline-flex", border: "1px solid #dce5ff", borderRadius: 999, padding: 3, background: "#f5f8ff" }}>
                <button
                  type="button"
                  id="btn-session-regular"
                  onClick={() => setActiveSession("regular")}
                  style={sessionTabStyle(activeSession === "regular")}
                >
                  Regular Session
                </button>
                <button
                  type="button"
                  id="btn-session-shortened"
                  onClick={() => setActiveSession("shortened")}
                  style={sessionTabStyle(activeSession === "shortened")}
                >
                  Shortened Session
                </button>
              </div>
            </div>

            {/* School Calendar Day Pills */}
            <div style={{ marginBottom: 16 }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8, flexWrap: "wrap", gap: 6 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: "#5f6b90" }}>Operating Days (Mon – Sun)</span>
                <div style={{ display: "flex", gap: 12, fontSize: 11, color: "#5d698d", flexWrap: "wrap" }}>
                  <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
                    <span style={{ width: 10, height: 10, borderRadius: "50%", background: "#2563eb" }} />
                    <strong style={{ color: "#2563eb" }}>Blue</strong>: Active ({activeSession === "regular" ? "Regular Session" : "Shortened Session"})
                  </span>
                  <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
                    <span style={{ width: 10, height: 10, borderRadius: "50%", background: "#ecfeff", border: "1.5px solid #0891b2" }} />
                    <strong style={{ color: "#0e7490" }}>Teal</strong>: {activeSession === "regular" ? "Shortened Session" : "Regular Session"}
                  </span>
                  <span style={{ display: "flex", alignItems: "center", gap: 5 }}>
                    <span style={{ width: 10, height: 10, borderRadius: "50%", background: "#f1f5f9", border: "1px solid #cbd5e1" }} />
                    <strong style={{ color: "#64748b" }}>Greyed</strong>: Not Selected (Off Day)
                  </span>
                </div>
              </div>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {DAYS.map(({ full, short }) => {
                  const currentAssignment = currentLevelConfig.dayAssignments[full] || "off";
                  const isActiveSession = currentAssignment === activeSession;
                  const isOtherSession = currentAssignment !== "off" && !isActiveSession;

                  return (
                    <button
                      key={full}
                      type="button"
                      id={`btn-day-${short.toLowerCase()}`}
                      onClick={() => handleDayClick(full)}
                      title={`${full}: ${currentAssignment.toUpperCase()}`}
                      style={dayPillStyle(isActiveSession, isOtherSession)}
                    >
                      {short}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Visual Bell Schedule & Timeline Bar */}
            <div style={{ marginBottom: 18 }}>
              <BellTimelineVisualizer
                levelConfig={currentLevelConfig}
                activeSession={activeSession}
                activeLevel={activeLevel}
                onBreakMove={(breakKey, targetAfterPeriod) => {
                  handleValidatedBreakUpdate(breakKey, {
                    ...(activeSessionConfig.breaks?.[breakKey] || {}),
                    afterPeriod: targetAfterPeriod,
                  });
                }}
                onApplyPreset={handleApplyPreset}
                onSyncOperatingHours={(newEndTime) => {
                  updateCurrentConfig((cfg) => ({ ...cfg, schoolEndTime: newEndTime }));
                  showNotice(`Updated Daily End Time to ${newEndTime} to match the bell schedule!`, "success");
                }}
                onAdjustStartTime={(newStartTime) => {
                  updateCurrentConfig((cfg) => ({ ...cfg, schoolStartTime: newStartTime }));
                  showNotice(`Adjusted Daily Start Time to ${newStartTime} to fit operating hours.`, "success");
                }}
              />
            </div>

            {/* Dynamic Period Duration & Count Panel */}
            <div style={{ border: "1px solid #dce5ff", borderRadius: 12, padding: 14, background: "#ffffff", marginBottom: 14 }}>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 14, marginBottom: 14 }}>
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6, minHeight: 25 }}>
                    <label style={{ fontSize: 12, fontWeight: 700, color: "#3B4197" }}>
                      {`Period Duration (mins) — ${activeSession === "regular" ? "Regular" : "Shortened"}`}
                    </label>
                  </div>
                  <input
                    type="number"
                    min={20}
                    max={120}
                    value={activeSessionConfig.duration}
                    onChange={(e) => {
                      const raw = e.target.value;
                      updateActiveSessionConfig((sCfg) => ({
                        ...sCfg,
                        duration: raw === "" ? "" : Number(raw),
                      }));
                    }}
                    onBlur={(e) => {
                      const clamped = clampPeriodDuration(e.target.value);
                      if (Number(e.target.value) !== clamped) {
                        updateActiveSessionConfig((sCfg) => ({ ...sCfg, duration: clamped }));
                      }
                    }}
                    className="tt-input" style={{
                      border:
                        !Number.isFinite(Number(activeSessionConfig.duration)) ||
                          Number(activeSessionConfig.duration) < 20 ||
                          Number(activeSessionConfig.duration) > 120
                          ? "1.5px solid #dc2626"
                          : inputStyle().border,
                      background:
                        !Number.isFinite(Number(activeSessionConfig.duration)) ||
                          Number(activeSessionConfig.duration) < 20 ||
                          Number(activeSessionConfig.duration) > 120
                          ? "#fef2f2"
                          : "#ffffff",
                    }}
                  />
                  {(!Number.isFinite(Number(activeSessionConfig.duration)) ||
                    Number(activeSessionConfig.duration) < 20 ||
                    Number(activeSessionConfig.duration) > 120) && (
                      <div style={{ marginTop: 4, fontSize: 11, fontWeight: 700, color: "#dc2626" }}>
                        Period Duration must be between 20 and 120 minutes.
                      </div>
                    )}
                  <div style={{ marginTop: 6, display: "flex", flexWrap: "wrap", gap: 5 }}>
                    {[
                      { mins: 60, label: "60m (DNHS)", title: "60 mins — DNHS 60m Block (4×/wk = 240m)" },
                      { mins: 55, label: "55m (Opt. B)", title: "55 mins — DepEd DO 012 Option B (5× Core / 4× FIL, AP, MAPEH, TLE)" },
                      { mins: 50, label: "50m (Opt. B)", title: "50 mins — DepEd DO 012 Option B (5× Core / 4× FIL, AP, MAPEH, TLE)" },
                      { mins: 45, label: "45m (Opt. A)", title: "45 mins — DepEd DO 012 Option A (5×/wk All Learning Areas = 225m)" },
                    ].map((preset) => {
                      const isSelected = Number(activeSessionConfig.duration) === preset.mins;
                      return (
                        <button
                          key={preset.mins}
                          type="button"
                          onClick={() => updateActiveSessionConfig((sCfg) => ({ ...sCfg, duration: preset.mins }))}
                          title={preset.title}
                          style={{
                            border: isSelected ? "1.5px solid #3B4197" : "1px solid #cbd5e1",
                            background: isSelected ? "#eef2ff" : "#ffffff",
                            color: isSelected ? "#3B4197" : "#475569",
                            fontWeight: isSelected ? 700 : 500,
                            borderRadius: 6,
                            padding: "4px 8px",
                            fontSize: 11,
                            whiteSpace: "nowrap",
                            cursor: "pointer",
                          }}
                        >
                          {isSelected ? "● " : ""}{preset.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6, minHeight: 25 }}>
                    <label style={{ fontSize: 12, fontWeight: 700, color: "#3B4197" }}>
                      Periods Per Day (Max 10)
                    </label>
                    <button
                      id="btn-period-calculator"
                      type="button"
                      onClick={() => setShowPeriodCalculator((prev) => !prev)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 5,
                        border: "1px solid #a5b4fc",
                        borderRadius: 7,
                        background: showPeriodCalculator ? "#3B4197" : "#eef2ff",
                        color: showPeriodCalculator ? "#ffffff" : "#3B4197",
                        fontSize: 11,
                        fontWeight: 700,
                        padding: "4px 9px",
                        cursor: "pointer",
                      }}
                      title="Calculate recommended period count based on subjects and school hours"
                    >
                      <span>{showPeriodCalculator ? "▾ Hide Calculator" : "▸ Period Calculator"}</span>
                    </button>
                  </div>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={activeSessionConfig.manualPeriodCount}
                    onChange={(e) => {
                      const raw = e.target.value;
                      if (raw === "") {
                        updateActiveSessionConfig((sCfg) => ({
                          ...sCfg,
                          manualPeriodCount: "",
                        }));
                        return;
                      }
                      const num = Math.round(Number(raw));
                      if (!Number.isFinite(num)) return;
                      updateActiveSessionConfig((sCfg) => ({
                        ...sCfg,
                        manualPeriodCount: num,
                        breaks:
                          num >= 1 && num <= 10
                            ? reconcileBreaksForPeriodCount(sCfg.breaks, num)
                            : sCfg.breaks,
                      }));
                    }}
                    onBlur={(e) => {
                      const raw = e.target.value;
                      const fallback = activeSession === "shortened" ? 6 : 8;
                      const parsed = raw === "" ? fallback : Math.round(Number(raw));
                      const clamped =
                        raw === ""
                          ? fallback
                          : !Number.isFinite(parsed)
                            ? fallback
                            : Math.max(1, Math.min(10, parsed));
                      if (raw === "" || Number(raw) !== clamped) {
                        updateActiveSessionConfig((sCfg) => ({
                          ...sCfg,
                          manualPeriodCount: clamped,
                          breaks: reconcileBreaksForPeriodCount(sCfg.breaks, clamped),
                        }));
                      }
                    }}
                    className="tt-input" style={{
                      border: periodCountError ? "1.5px solid #dc2626" : inputStyle().border,
                      background: periodCountError ? "#fef2f2" : "#ffffff",
                    }}
                  />
                  {periodCountError && (
                    <div style={{ marginTop: 4, fontSize: 11, fontWeight: 700, color: "#dc2626" }}>
                      {periodCountError}
                    </div>
                  )}
                  <div style={{ marginTop: 7, fontSize: 11, color: "#64748b", fontWeight: 500 }}>
                    Weekly capacity: <strong>{subjectBellAudit.weeklyBellCapacity}</strong> slots/wk ({activeSessionConfig.duration}m/slot)
                  </div>
                </div>
              </div>

              {/* Full-width Whole-Week Blended DepEd DO 012 Instructional Time & Bell Slot Fit Audit */}
              {(subjectBellAudit.shortfallSubjects.length > 0 ||
                subjectBellAudit.overallocatedSubjects.length > 0 ||
                subjectBellAudit.overflowingTracks.length > 0) ? (
                <div
                  id="period-duration-shortfall-alert"
                  style={{
                    marginBottom: 16,
                    background: subjectBellAudit.overflowingTracks.length > 0
                      ? "#fef2f2"
                      : subjectBellAudit.shortfallSubjects.length > 0
                        ? "#fffbeb"
                        : "#eef2ff",
                    border: subjectBellAudit.overflowingTracks.length > 0
                      ? "1.5px solid #f87171"
                      : subjectBellAudit.shortfallSubjects.length > 0
                        ? "1.5px solid #f59e0b"
                        : "1.5px solid #818cf8",
                    borderRadius: 10,
                    padding: "12px 14px",
                    display: "flex",
                    flexDirection: "column",
                    gap: 8,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
                    <div style={{ flex: 1, minWidth: 260 }}>
                      <div
                        style={{
                          fontSize: 12.5,
                          fontWeight: 800,
                          color: subjectBellAudit.overflowingTracks.length > 0
                            ? "#991b1b"
                            : subjectBellAudit.shortfallSubjects.length > 0
                              ? "#92400e"
                              : "#312e81",
                          marginBottom: 3,
                        }}
                      >
                        Whole-Week Audit ({subjectBellAudit.bellInfo.regularDays.length} Reg × {subjectBellAudit.bellInfo.regularDuration}m
                        {subjectBellAudit.bellInfo.shortenedDays.length > 0
                          ? ` + ${subjectBellAudit.bellInfo.shortenedDays.length} Short × ${subjectBellAudit.bellInfo.shortenedDuration}m`
                          : ""}
                        {" "}• {subjectBellAudit.weeklyBellCapacity} slots/wk)
                      </div>
                      <p style={{ margin: 0, fontSize: 11.5, color: "#475569", lineHeight: 1.5 }}>
                        {subjectBellAudit.shortfallSubjects.length > 0 && (
                          <span>
                            <strong>{subjectBellAudit.shortfallSubjects.length}</strong> subject(s) have a DepEd weekly minutes shortfall (e.g.{" "}
                            {subjectBellAudit.shortfallSubjects.slice(0, 4).map((s) => `${s.subjectCode}: ${s.weeklyLabel} < ${s.targetMins}m`).join(", ")}
                            {subjectBellAudit.shortfallSubjects.length > 4 ? "…" : ""}).{" "}
                          </span>
                        )}
                        {subjectBellAudit.overallocatedSubjects.length > 0 && (
                          <span>
                            <strong>{subjectBellAudit.overallocatedSubjects.length}</strong> subject(s) are over-allocated at higher meetings/wk (
                            {subjectBellAudit.overallocatedSubjects.slice(0, 4).map((s) => `${s.subjectCode}: ${s.classes}× → can be ${s.recommendedClasses}×`).join(", ")}
                            {subjectBellAudit.overallocatedSubjects.length > 4 ? "…" : ""}).{" "}
                          </span>
                        )}
                      </p>
                    </div>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                      {subjectBellAudit.shortfallSubjects.length > 0 && subjectBellAudit.overallocatedSubjects.length > 0 ? (
                        <button
                          type="button"
                          id="btn-sync-recommended-meetings"
                          onClick={() => handleSyncSubjectsToBellDuration("both")}
                          style={{
                            background: "#1f2c6f",
                            color: "#ffffff",
                            border: "none",
                            borderRadius: 6,
                            padding: "7px 12px",
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: "pointer",
                            whiteSpace: "nowrap",
                          }}
                        >
                          One-Click Sync All to Bell
                        </button>
                      ) : (
                        <>
                          {subjectBellAudit.shortfallSubjects.length > 0 && (
                            <button
                              type="button"
                              id="btn-sync-recommended-meetings"
                              onClick={() => handleSyncSubjectsToBellDuration("shortfalls")}
                              style={{
                                background: "#b45309",
                                color: "#ffffff",
                                border: "none",
                                borderRadius: 6,
                                padding: "7px 12px",
                                fontSize: 11.5,
                                fontWeight: 700,
                                cursor: "pointer",
                                whiteSpace: "nowrap",
                              }}
                              title="Increase meetings/wk so all subjects meet DepEd DO 012 weekly minutes"
                            >
                              Sync Meetings Up (Fix Shortfalls)
                            </button>
                          )}
                          {subjectBellAudit.overallocatedSubjects.length > 0 && (
                            <button
                              type="button"
                              id="btn-sync-recommended-meetings"
                              onClick={() => handleSyncSubjectsToBellDuration("optimize")}
                              style={{
                                background: "#1f2c6f",
                                color: "#ffffff",
                                border: "none",
                                borderRadius: 6,
                                padding: "7px 12px",
                                fontSize: 11.5,
                                fontWeight: 700,
                                cursor: "pointer",
                                whiteSpace: "nowrap",
                              }}
                              title="Reduce excess weekly meetings while maintaining full DepEd DO 012 compliance"
                            >
                              Optimize Meetings Down (e.g. 5× → 4×)
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                  {subjectBellAudit.overflowingTracks.length > 0 && (
                    <div
                      style={{
                        padding: "7px 10px",
                        borderRadius: 6,
                        background: "#fef2f2",
                        border: "1px solid #fecaca",
                        color: "#991b1b",
                        fontSize: 11.5,
                        fontWeight: 600,
                      }}
                    >
                      Slot Capacity Warning: Track demand exceeds your {subjectBellAudit.weeklyBellCapacity}-slot week for{" "}
                      {subjectBellAudit.overflowingTracks.map((t) => `${t.trackName} (${t.slots}/${t.capacity})`).join(", ")}. Optimize meetings/wk or add periods/day.
                    </div>
                  )}
                </div>
              ) : (
                <div
                  style={{
                    marginBottom: 16,
                    background: "#f0fdf4",
                    border: "1px solid #bbf7d0",
                    borderRadius: 10,
                    padding: "9px 14px",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    flexWrap: "wrap",
                    gap: 8,
                    fontSize: 12,
                    color: "#166534",
                    fontWeight: 600,
                  }}
                >
                  <span>
                    Whole-Week Compliance ({subjectBellAudit.bellInfo.bellSummaryLabel} • {subjectBellAudit.weeklyBellCapacity} slots/wk): All {subjectBellAudit.totalCount} {activeLevel.toUpperCase()} subject(s) satisfy DepEd weekly minutes with zero slot conflicts.
                  </span>
                </div>
              )}

              {/* Period Recommendation Calculator */}
              {showPeriodCalculator && (() => {
                const calcResult = calculatePeriodRecommendation({
                  startTimeStr: currentLevelConfig.schoolStartTime,
                  endTimeStr: currentLevelConfig.schoolEndTime,
                  duration: activeSessionConfig.duration,
                  breaksConfig: activeSessionConfig.breaks,
                  levelKey: activeLevel,
                  dayAssignments: currentLevelConfig.dayAssignments,
                  activeSession,
                });

                return (
                  <div
                    id="period-calculator-card"
                    style={{
                      marginBottom: 16,
                      border: "1px solid #c7d2fe",
                      borderRadius: 10,
                      background: "#f8faff",
                      padding: 14,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 10 }}>
                      <span style={{ fontSize: 13, fontWeight: 700, color: "#1f2c6f" }}>
                        Period Recommendation Calculator
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowPeriodCalculator(false)}
                        style={{ border: "none", background: "transparent", cursor: "pointer", color: "#5d698d", fontSize: 12, fontWeight: 600 }}
                      >
                        Close
                      </button>
                    </div>

                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
                      <div style={{ background: "#ffffff", border: "1px solid #dce5ff", borderRadius: 8, padding: 10 }}>
                        <div style={{ fontSize: 11, color: "#5d698d", fontWeight: 700 }}>Curriculum Demand</div>
                        <div style={{ fontSize: 17, fontWeight: 800, color: "#1f2c6f" }}>
                          {calcResult.requiredFromCurriculum} periods/day
                        </div>
                      </div>
                      <div style={{ background: "#ffffff", border: "1px solid #dce5ff", borderRadius: 8, padding: 10 }}>
                        <div style={{ fontSize: 11, color: "#5d698d", fontWeight: 700 }}>Bell Schedule Capacity</div>
                        <div style={{ fontSize: 17, fontWeight: 800, color: "#1f2c6f" }}>
                          {calcResult.timeCapacity} periods max
                        </div>
                      </div>
                    </div>

                    {calcResult.requiredFromCurriculum > calcResult.timeCapacity && (
                      <div
                        style={{
                          marginBottom: 10,
                          padding: "8px 10px",
                          borderRadius: 8,
                          background: "#fffbeb",
                          border: "1px solid #fde68a",
                          fontSize: 11.5,
                          color: "#92400e",
                          fontWeight: 600,
                        }}
                      >
                        Curriculum demand ({calcResult.requiredFromCurriculum} periods/day) exceeds current bell capacity ({calcResult.timeCapacity} periods max). Applying {calcResult.recommendedPeriods} periods will cause a Schedule Overflow unless operating hours are expanded.
                      </div>
                    )}

                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10, background: "#eef2ff", borderRadius: 8, padding: 10 }}>
                      <span style={{ fontSize: 12, color: "#3B4197" }}>
                        Recommended: <strong>{calcResult.recommendedPeriods} Periods/Day</strong>
                      </span>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        {calcResult.requiredFromCurriculum > calcResult.timeCapacity && calcResult.timeCapacity >= 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              const cap = Math.max(1, Math.min(10, calcResult.timeCapacity));
                              updateActiveSessionConfig((sCfg) => ({
                                ...sCfg,
                                manualPeriodCount: cap,
                                breaks: reconcileBreaksForPeriodCount(sCfg.breaks, cap),
                              }));
                              showNotice(`Fitted schedule to ${cap} periods/day within current operating hours.`, "info");
                            }}
                            style={{
                              border: "1px solid #d97706",
                              borderRadius: 6,
                              background: "#fffbeb",
                              color: "#92400e",
                              fontWeight: 700,
                              fontSize: 11.5,
                              padding: "6px 10px",
                              cursor: "pointer",
                            }}
                          >
                            Fit to Capacity ({calcResult.timeCapacity} Periods)
                          </button>
                        )}
                        <button
                          id="btn-apply-calculated-periods"
                          type="button"
                          onClick={() => {
                            const rec = calcResult.recommendedPeriods;
                            updateActiveSessionConfig((sCfg) => ({
                              ...sCfg,
                              manualPeriodCount: rec,
                              breaks: reconcileBreaksForPeriodCount(sCfg.breaks, rec),
                            }));
                            showNotice(`Applied recommended ${rec} periods/day.`);
                          }}
                          style={{
                            border: "none",
                            borderRadius: 6,
                            background: "#3B4197",
                            color: "#ffffff",
                            fontWeight: 700,
                            fontSize: 11.5,
                            padding: "6px 12px",
                            cursor: "pointer",
                          }}
                        >
                          Apply {calcResult.recommendedPeriods} Periods
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Break Configuration Cards (Compact 3-Column Row) */}
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 6, margin: "14px 0 8px" }}>
                <p style={{ margin: 0, color: "#25336f", fontSize: 13, fontWeight: 700 }}>
                  Break Configuration for {activeSession === "regular" ? "Regular Session" : "Shortened Session"}
                </p>
                <span style={{ fontSize: 11, color: "#64748b" }}>
                  Tip: Drag breaks in the timeline above or set durations below
                </span>
              </div>

              {(() => {
                const activeSessionPeriodCount = Math.max(1, Math.min(10, Number(activeSessionConfig.manualPeriodCount) || 8));
                const maxAllowedBreakSlot = Math.max(1, activeSessionPeriodCount - 1);
                const brks = activeSessionConfig.breaks || {};
                const mPos = brks.morning?.enabled ? Number(brks.morning.afterPeriod) : null;
                const lPos = brks.lunch?.enabled ? Number(brks.lunch.afterPeriod) : null;
                const aPos = brks.afternoon?.enabled ? Number(brks.afternoon.afterPeriod) : null;
                const allSlots = Array.from({ length: maxAllowedBreakSlot }, (_, idx) => idx + 1);

                const morningDisabled = allSlots.filter(
                  (s) => (lPos !== null && s >= lPos) || (aPos !== null && s >= aPos)
                );
                const lunchDisabled = allSlots.filter(
                  (s) => (mPos !== null && s <= mPos) || (aPos !== null && s >= aPos)
                );
                const afternoonDisabled = allSlots.filter(
                  (s) => (mPos !== null && s <= mPos) || (lPos !== null && s <= lPos)
                );

                return (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
                    <BreakCard
                      title="Morning Recess"
                      config={activeSessionConfig.breaks.morning}
                      maxPeriods={maxAllowedBreakSlot}
                      disabledSlots={morningDisabled}
                      onChange={(updated) => handleValidatedBreakUpdate("morning", updated)}
                    />

                    <BreakCard
                      title="Lunch Break"
                      config={activeSessionConfig.breaks.lunch}
                      maxPeriods={maxAllowedBreakSlot}
                      disabledSlots={lunchDisabled}
                      onChange={(updated) => handleValidatedBreakUpdate("lunch", updated)}
                    />

                    <BreakCard
                      title="Afternoon Break"
                      config={activeSessionConfig.breaks.afternoon}
                      maxPeriods={maxAllowedBreakSlot}
                      disabledSlots={afternoonDisabled}
                      onChange={(updated) => handleValidatedBreakUpdate("afternoon", updated)}
                    />
                  </div>
                );
              })()}
            </div>
          </SectionBlock>

          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginTop: 18 }}>
            <span style={{ fontSize: 12, color: "#64748b" }}>
              Edits auto-save immediately to local storage and MySQL sync.
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={handleResetConfigToDefaults}
                style={{
                  border: "1px solid #cbd5e1",
                  background: "#ffffff",
                  color: "#475569",
                  borderRadius: 10,
                  padding: "10px 15px",
                  fontSize: 12.5,
                  fontWeight: 700,
                  cursor: "pointer",
                }}
              >
                Reset to DepEd Defaults
              </button>
              <button type="button" onClick={handleSaveConfig} style={primaryActionStyle()}>
                Confirm & Sync {activeLevel.toUpperCase()} Bell Schedule
              </button>
            </div>
          </div>
        </div>
      )}



      {/* TAB 3: ACADEMIC YEARS, ARCHIVES & BACKUP */}
      {(activeSubTab === "academic_years" || activeSubTab === "academic_policies" || activeSubTab === "terms" || activeSubTab === "rollover" || activeSubTab === "calendar") && (() => {
        const currentAcademicYear = validateAcademicYearLabel(profile.academicYear).valid
          ? profile.academicYear
          : "2026-2027";
        const termOptions = getActiveTermOptions(currentAcademicYear, profile.offeredLevels);
        const storedTermVal = profile.activeTerm || profile.shsActiveTerm || termOptions[0]?.value;
        const selectedTermOption =
          termOptions.find(
            (opt) =>
              opt.value === storedTermVal ||
              opt.legacyMatch === storedTermVal ||
              opt.altLegacyMatch === storedTermVal
          ) || termOptions[0];
        const isJhsOnlyMode = profile.offeredLevels === "jhs_only";
        const isShsOnlyMode = profile.offeredLevels === "shs_only";
        const jhsRegCfg = configs.jhs?.sessions?.regular || {};
        const jhsShortCfg = configs.jhs?.sessions?.shortened || {};

        const liveSnapshot = buildLiveSchoolYearSnapshot({
          academicYear: currentAcademicYear,
          offeredLevels: profile.offeredLevels || "both",
          schoolName: profile.schoolName || "Diadi National High School",
          profileOverride: profile,
          configsOverride: configs,
        });

        const includeJhsLive = !isShsOnlyMode;
        const includeShsLive = !isJhsOnlyMode;
        const liveSectionsCount =
          (includeJhsLive ? (liveSnapshot.jhs?.sectionCount || 0) : 0) +
          (includeShsLive ? (liveSnapshot.shs?.sectionCount || 0) : 0);
        const liveThemesList = [
          ...(includeJhsLive ? Object.values(liveSnapshot.jhs?.sectionThemesByGrade || {}).map((t) => `G${t.grade}: ${t.theme}`) : []),
          ...(includeShsLive ? Object.values(liveSnapshot.shs?.sectionThemesByGrade || {}).map((t) => `G${t.grade}: ${t.theme}`) : []),
        ];
        const liveSubjectsCount =
          (includeJhsLive ? (liveSnapshot.jhs?.subjectCount || 0) : 0) +
          (includeShsLive ? (liveSnapshot.shs?.subjectCount || 0) : 0);
        const liveFacultyCount =
          (includeJhsLive ? (liveSnapshot.jhs?.facultyCount || 0) : 0) +
          (includeShsLive ? (liveSnapshot.shs?.facultyCount || 0) : 0);
        const liveAdvisersCount =
          (includeJhsLive ? (liveSnapshot.jhs?.ancillarySummary?.advisersCount || 0) : 0) +
          (includeShsLive ? (liveSnapshot.shs?.ancillarySummary?.advisersCount || 0) : 0);
        const liveCoordsCount =
          (includeJhsLive ? (liveSnapshot.jhs?.ancillarySummary?.coordinatorsCount || 0) : 0) +
          (includeShsLive ? (liveSnapshot.shs?.ancillarySummary?.coordinatorsCount || 0) : 0);

        let publishedData = {};
        if (typeof window !== "undefined") {
          try {
            const rawPub = window.localStorage.getItem("turotugma_published_schedules");
            if (rawPub) publishedData = JSON.parse(rawPub) || {};
          } catch (e) { }
        }
        const jhsSched = publishedData.jhs;
        const shsSched = publishedData["shs-first"] || publishedData.shs;

        return (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            {/* CARD 1: ACTIVE OPERATIONAL SCHOOL YEAR & LIVE RECORDS */}
            <div
              style={{
                background: "#ffffff",
                border: "1px solid #e3e7ef",
                borderRadius: 14,
                overflow: "hidden",
                boxShadow: "0 2px 10px rgba(15, 23, 42, 0.03)",
              }}
            >
              {/* Calm Mistake-Proof Header Bar */}
              <div
                style={{
                  padding: "16px 22px",
                  background: "#f8fafc",
                  borderBottom: "1px solid #e3e7ef",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  flexWrap: "wrap",
                  gap: 14,
                }}
              >
                <div>
                  <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: "0.06em", textTransform: "uppercase", color: "#64748b" }}>
                    Active School Year
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginTop: 4 }}>
                    <h2 style={{ margin: 0, fontSize: 24, fontWeight: 800, color: "#1f2c6f", letterSpacing: "-0.01em" }}>
                      S.Y. {currentAcademicYear}
                    </h2>
                    {!isJhsOnlyMode && selectedTermOption?.label ? (
                      <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 10px", borderRadius: 999, background: "#eef2ff", color: "#24326d", border: "1px solid #c7d2fe" }}>
                        {selectedTermOption.label}
                      </span>
                    ) : null}
                    {!isEditingActiveYearLabel ? (
                      <button
                        type="button"
                        onClick={() => {
                          setAcademicYearInput(currentAcademicYear);
                          setIsEditingActiveYearLabel(true);
                        }}
                        title="Only use to fix a typo in the current School Year label. Use Rollover to advance to next year."
                        style={{
                          background: "transparent",
                          border: "none",
                          padding: 0,
                          fontSize: 11.5,
                          fontWeight: 600,
                          color: "#64748b",
                          textDecoration: "underline",
                          cursor: "pointer",
                        }}
                      >
                        Correct S.Y. label
                      </button>
                    ) : null}
                  </div>
                  <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "#64748b" }}>
                    Full-year master schedule and institutional datasets for the current school year.
                  </p>

                  {isEditingActiveYearLabel && (
                    <div style={{ marginTop: 10, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
                      <input
                        type="text"
                        maxLength={9}
                        value={academicYearInput}
                        onChange={(e) => setAcademicYearInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && activeYearValidation.valid) {
                            handleSaveProfile();
                            setIsEditingActiveYearLabel(false);
                          }
                        }}
                        style={{
                          width: 130,
                          height: 34,
                          padding: "0 10px",
                          borderRadius: 6,
                          border: !activeYearValidation.valid ? "1.5px solid #dc2626" : "1px solid #cbd5e1",
                          background: !activeYearValidation.valid ? "#fef2f2" : "#ffffff",
                          color: "#0f172a",
                          fontSize: 13,
                          fontWeight: 700,
                          boxSizing: "border-box",
                        }}
                        placeholder="YYYY-YYYY"
                      />
                      <button
                        type="button"
                        disabled={!activeYearValidation.valid}
                        onClick={() => {
                          if (!activeYearValidation.valid) return;
                          handleSaveProfile();
                          setIsEditingActiveYearLabel(false);
                        }}
                        style={{
                          height: 34,
                          padding: "0 12px",
                          borderRadius: 6,
                          border: "none",
                          background: "#1f2c6f",
                          color: "#ffffff",
                          fontSize: 12,
                          fontWeight: 700,
                          cursor: !activeYearValidation.valid ? "not-allowed" : "pointer",
                          opacity: !activeYearValidation.valid ? 0.55 : 1,
                        }}
                      >
                        Save Label
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setAcademicYearInput(currentAcademicYear);
                          setIsEditingActiveYearLabel(false);
                        }}
                        style={{
                          height: 34,
                          padding: "0 10px",
                          borderRadius: 6,
                          border: "1px solid #cbd5e1",
                          background: "#ffffff",
                          color: "#475569",
                          fontSize: 12,
                          fontWeight: 600,
                          cursor: "pointer",
                        }}
                      >
                        Cancel
                      </button>
                      {!activeYearValidation.valid && (
                        <span style={{ fontSize: 11, fontWeight: 700, color: "#991b1b" }}>
                          {activeYearValidation.error}
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <button
                    type="button"
                    onClick={handleInspectLiveActiveYear}
                    style={{
                      height: 38,
                      padding: "0 14px",
                      borderRadius: 8,
                      border: "1px solid #cbd5e1",
                      background: "#ffffff",
                      color: "#1f2c6f",
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    Inspect Active Data
                  </button>
                  <button
                    type="button"
                    onClick={handleSnapshotCurrentYear}
                    title="Save a non-destructive backup checkpoint of the active school year into Historical Archives"
                    style={{
                      height: 38,
                      padding: "0 14px",
                      borderRadius: 8,
                      border: "1px solid #bbf7d0",
                      background: "#f0fdf4",
                      color: "#166534",
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    Save Checkpoint
                  </button>
                  <button
                    type="button"
                    onClick={handleOpenNewYearModal}
                    title="Safely archive the completed school year and transition to the next school year"
                    style={{
                      height: 38,
                      padding: "0 16px",
                      borderRadius: 8,
                      border: "none",
                      background: "#1f2c6f",
                      color: "#ffffff",
                      fontSize: 12.5,
                      fontWeight: 700,
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    Start Next S.Y. / Rollover →
                  </button>
                </div>
              </div>

              {/* Body: Optional SHS Term Control + Live Per-Year Recorded Datasets */}
              <div style={{ padding: "18px 22px", display: "flex", flexDirection: "column", gap: 16 }}>
                {!isJhsOnlyMode && (
                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", gap: 10, paddingBottom: 14, borderBottom: "1px solid #eef2f8" }}>
                    <div style={{ flex: "1 1 260px", maxWidth: 360 }}>
                      <label style={{ fontSize: 11.5, fontWeight: 700, color: "#475569", display: "block", marginBottom: 5 }}>
                        Active Operational Term (DepEd DO 009, s. 2026)
                      </label>
                      <select
                        value={selectedTermOption?.value || ""}
                        onChange={(e) => {
                          const val = e.target.value;
                          setProfile((prev) => ({
                            ...prev,
                            activeTerm: val,
                            shsActiveTerm: val,
                            jhsTerm: val,
                          }));
                        }}
                        style={{
                          width: "100%",
                          height: 38,
                          padding: "0 12px",
                          borderRadius: 8,
                          border: "1px solid #cbd5e1",
                          background: "#ffffff",
                          color: "#0f172a",
                          fontSize: 13,
                          fontWeight: 600,
                          boxSizing: "border-box",
                        }}
                      >
                        {termOptions.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      disabled={!activeYearValidation.valid}
                      onClick={handleSaveProfile}
                      style={{
                        height: 38,
                        padding: "0 14px",
                        borderRadius: 8,
                        border: "1px solid #cbd5e1",
                        background: "#ffffff",
                        color: "#1f2c6f",
                        fontSize: 12,
                        fontWeight: 700,
                        cursor: "pointer",
                        whiteSpace: "nowrap",
                      }}
                    >
                      Save Term
                    </button>
                  </div>
                )}

                {/* Live Per-Year Operational Data Summary */}
                <div>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                    <span style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>
                      Active S.Y. {currentAcademicYear} Recorded Datasets
                    </span>
                    <span style={{ fontSize: 11.5, color: "#64748b" }}>
                      Changes here sync to <strong>Archives</strong> when you click <strong>Save Checkpoint</strong> or <strong>Rollover</strong>.
                    </span>
                  </div>

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: 10 }}>
                    <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: "10px 12px" }}>
                      <div style={{ fontSize: 10.5, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Sections & Themes</div>
                      <div style={{ fontSize: 16, fontWeight: 800, color: "#1f2c6f", marginTop: 2 }}>{liveSectionsCount} Sections</div>
                      <div style={{ fontSize: 11, color: "#64748b", marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {liveThemesList.length > 0 ? liveThemesList.join(" • ") : "No naming themes set"}
                      </div>
                    </div>

                    <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: "10px 12px" }}>
                      <div style={{ fontSize: 10.5, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Subjects Catalog</div>
                      <div style={{ fontSize: 16, fontWeight: 800, color: "#1f2c6f", marginTop: 2 }}>{liveSubjectsCount} Subjects</div>
                      <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>
                        {Object.entries(liveSnapshot.jhs?.analytics?.subjectTypeCounts || {})
                          .map(([k, v]) => `${v} ${k}`)
                          .slice(0, 2)
                          .join(" • ") || "Curriculum catalog"}
                      </div>
                    </div>

                    <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: "10px 12px" }}>
                      <div style={{ fontSize: 10.5, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Faculty Roster</div>
                      <div style={{ fontSize: 16, fontWeight: 800, color: "#1f2c6f", marginTop: 2 }}>{liveFacultyCount} Teachers</div>
                      <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>
                        {Object.keys(liveSnapshot.jhs?.analytics?.deptCounts || {}).length || 0} Subject Majors
                      </div>
                    </div>

                    <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: "10px 12px" }}>
                      <div style={{ fontSize: 10.5, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Ancillaries & Advisers</div>
                      <div style={{ fontSize: 16, fontWeight: 800, color: "#92400e", marginTop: 2 }}>{liveAdvisersCount + liveCoordsCount} Roles</div>
                      <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>
                        {liveAdvisersCount} Advisers • {liveCoordsCount} Coordinators
                      </div>
                    </div>

                    <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: "10px 12px" }}>
                      <div style={{ fontSize: 10.5, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Bell Configuration</div>
                      <div style={{ fontSize: 15, fontWeight: 800, color: "#1e293b", marginTop: 2 }}>
                        {jhsRegCfg.duration || 60}m Reg / {jhsShortCfg.duration || 45}m Fri
                      </div>
                      <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>
                        {configs.jhs?.schoolStartTime || "07:30"} – {configs.jhs?.schoolEndTime || "16:50"} • {jhsRegCfg.manualPeriodCount || 8} periods
                      </div>
                    </div>

                    <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: "10px 12px" }}>
                      <div style={{ fontSize: 10.5, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>Published & Signatories</div>
                      <div style={{ fontSize: 15, fontWeight: 800, color: (jhsSched || shsSched) ? "#166534" : "#92400e", marginTop: 2 }}>
                        {jhsSched && shsSched ? "JHS & SHS Published" : jhsSched ? "JHS Published" : shsSched ? "SHS Published" : "No Published Sched"}
                      </div>
                      <div style={{ fontSize: 11, color: "#64748b", marginTop: 2, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
                        <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          Head: {profile.schoolHeadName || "Not set"}
                        </span>
                        {(jhsSched || shsSched) && (
                          <button
                            type="button"
                            onClick={() => {
                              if (typeof window !== "undefined") {
                                window.location.href = `/dashboard?tab=time-tables&level=${jhsSched ? "jhs" : "shs"}`;
                              }
                            }}
                            style={{
                              background: "transparent",
                              border: "none",
                              padding: 0,
                              fontSize: 11,
                              fontWeight: 700,
                              color: "#1f2c6f",
                              cursor: "pointer",
                              whiteSpace: "nowrap",
                              flexShrink: 0,
                            }}
                          >
                            View Timetable →
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* CARD 2: PREVIOUS SCHOOL YEARS REGISTRY */}
            {(() => {
              const sortedYears = [...historicalYears].sort((a, b) =>
                String(b?.academicYear || b?.yearId || "").localeCompare(String(a?.academicYear || a?.yearId || ""))
              );
              const normalizedQuery = archiveSearchQuery.trim().toLowerCase();
              const includeJhs = profile.offeredLevels !== "shs_only";
              const includeShs = profile.offeredLevels !== "jhs_only";

              const filteredYears = sortedYears.filter((hYear) => {
                const isImported = Boolean(hYear.isImportedBackup);
                const isSchool = Boolean(hYear.isLiveSnapshot) && !isImported;
                const isSample = !isSchool && !isImported;

                if (archiveTypeFilter === "school" && !isSchool) return false;
                if (archiveTypeFilter === "imported" && !isImported) return false;
                if (archiveTypeFilter === "sample" && !isSample) return false;

                if (!normalizedQuery) return true;
                const themesText = [
                  ...(includeJhs ? Object.values(hYear.jhs?.sectionThemesByGrade || {}).map((t) => `G${t.grade} ${t.theme}`) : []),
                  ...(includeShs ? Object.values(hYear.shs?.sectionThemesByGrade || {}).map((t) => `G${t.grade} ${t.theme}`) : []),
                ].join(" ");
                const searchable = `${hYear.academicYear || ""} ${hYear.label || ""} ${hYear.description || ""} ${hYear.dateRange || ""} ${themesText}`.toLowerCase();
                return searchable.includes(normalizedQuery);
              });

              const pageSize = archiveViewMode === "table" ? 10 : 6;
              const totalFiltered = filteredYears.length;
              const totalPages = Math.max(1, Math.ceil(totalFiltered / pageSize));
              const safePage = Math.min(Math.max(1, archivePage), totalPages);
              const pageStart = (safePage - 1) * pageSize;
              const pagedYears = filteredYears.slice(pageStart, pageStart + pageSize);

              const getStatusBadgeMeta = (hYear) => {
                if (hYear.isImportedBackup) {
                  return { text: "Imported", bg: "#e0e7ff", color: "#3730a3" };
                }
                if (hYear.isSeedReference || (!hYear.isLiveSnapshot && !hYear.isImportedBackup)) {
                  return { text: "Sample Data", bg: "#f1f5f9", color: "#475569" };
                }
                if ((hYear.academicYear || hYear.yearId) === currentAcademicYear) {
                  return { text: "Current Checkpoint", bg: "#dcfce7", color: "#166534" };
                }
                return { text: "Archived", bg: "#e0f2fe", color: "#075985" };
              };

              const formatCardDescription = (hYear) => {
                let desc = String(hYear.description || "").trim();
                if (isJhsOnlyMode) {
                  desc = desc
                    .replace(/\s*Strengthened SHS strands,?\s*/gi, " ")
                    .replace(/;\s*SHS offered[^.]*\./gi, ".")
                    .replace(/\s{2,}/g, " ")
                    .trim();
                }
                const cleanDateRange = String(hYear.dateRange || "").trim();
                const yearToken = String(hYear.academicYear || hYear.yearId || "");
                // Remove duplicated S.Y. prefix if dateRange or description repeats it
                desc = desc.replace(new RegExp(`^Operational snapshot for\\s*S\\.Y\\.\\s*${yearToken}\\s*at\\s*`, "i"), "Recorded datasets at ");
                if (
                  cleanDateRange &&
                  !/^S\.Y\.\s*\d{4}/i.test(cleanDateRange) &&
                  !desc.toLowerCase().includes(cleanDateRange.toLowerCase())
                ) {
                  return `${cleanDateRange} • ${desc}`;
                }
                return desc || cleanDateRange || `Academic year records for S.Y. ${yearToken}`;
              };

              return (
                <div style={{ background: "#ffffff", border: "1px solid #e3e7ef", borderRadius: 14, padding: 22, boxShadow: "0 2px 10px rgba(15,23,42,0.03)" }}>
                  <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", flexWrap: "wrap", gap: 12, marginBottom: 14 }}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 4 }}>
                        <h3 style={{ margin: 0, color: "#1f2c6f", fontSize: 17, fontWeight: 800 }}>
                          Previous School Years Registry ({profile.schoolName ? `${profile.schoolName} Archives` : "School Archives"})
                        </h3>
                        <span style={{ fontSize: 11, fontWeight: 700, padding: "3px 9px", borderRadius: 999, background: "#eef2ff", color: "#3730a3", border: "1px solid #c7d2fe" }}>
                          {historicalYears.length} {historicalYears.length === 1 ? "Year" : "Years"} Stored
                        </span>
                      </div>
                      <p style={{ margin: 0, color: "#64748b", fontSize: 12.5 }}>
                        Per-school-year snapshots stored in MySQL and loaded on demand so 40+ years stay fast without exceeding browser storage.
                      </p>
                    </div>

                    {/* Search, Filter & View Controls */}
                    {historicalYears.length > 0 && (
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <input
                          type="text"
                          value={archiveSearchQuery}
                          onChange={(e) => setArchiveSearchQuery(e.target.value)}
                          placeholder="Search S.Y. or theme..."
                          style={{
                            height: 34,
                            padding: "0 10px",
                            borderRadius: 7,
                            border: "1px solid #cbd5e1",
                            fontSize: 12,
                            color: "#1e293b",
                            minWidth: 170,
                            background: "#ffffff",
                          }}
                        />
                        <select
                          value={archiveTypeFilter}
                          onChange={(e) => setArchiveTypeFilter(e.target.value)}
                          style={{
                            height: 34,
                            padding: "0 10px",
                            borderRadius: 7,
                            border: "1px solid #cbd5e1",
                            fontSize: 12,
                            fontWeight: 600,
                            color: "#334155",
                            background: "#ffffff",
                            cursor: "pointer",
                          }}
                        >
                          <option value="all">All Types ({historicalYears.length})</option>
                          <option value="school">School Archives</option>
                          <option value="imported">Imported</option>
                          <option value="sample">Sample Data</option>
                        </select>
                        <div style={{ display: "inline-flex", border: "1px solid #cbd5e1", borderRadius: 7, overflow: "hidden", background: "#f8fafc" }}>
                          <button
                            type="button"
                            onClick={() => setArchiveViewMode("cards")}
                            style={{
                              height: 32,
                              padding: "0 10px",
                              border: "none",
                              background: archiveViewMode === "cards" ? "#1f2c6f" : "transparent",
                              color: archiveViewMode === "cards" ? "#ffffff" : "#475569",
                              fontSize: 11.5,
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            Cards
                          </button>
                          <button
                            type="button"
                            onClick={() => setArchiveViewMode("table")}
                            style={{
                              height: 32,
                              padding: "0 10px",
                              border: "none",
                              background: archiveViewMode === "table" ? "#1f2c6f" : "transparent",
                              color: archiveViewMode === "table" ? "#ffffff" : "#475569",
                              fontSize: 11.5,
                              fontWeight: 700,
                              cursor: "pointer",
                            }}
                          >
                            Table
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {historicalYears.length === 0 ? (
                    <div style={{ padding: "24px 20px", borderRadius: 10, border: "1px dashed #cbd5e1", background: "#f8fafc", textAlign: "center", fontSize: 13, color: "#64748b" }}>
                      No archived school years stored yet. Click <strong>Save Checkpoint</strong> above or import a School Year JSON below.
                    </div>
                  ) : totalFiltered === 0 ? (
                    <div style={{ padding: "22px 20px", borderRadius: 10, border: "1px dashed #cbd5e1", background: "#f8fafc", textAlign: "center", fontSize: 13, color: "#64748b" }}>
                      No archived school years match &ldquo;{archiveSearchQuery}&rdquo;.{" "}
                      <button
                        type="button"
                        onClick={() => {
                          setArchiveSearchQuery("");
                          setArchiveTypeFilter("all");
                        }}
                        style={{ background: "transparent", border: "none", color: "#1f2c6f", fontWeight: 700, cursor: "pointer", textDecoration: "underline" }}
                      >
                        Clear filters
                      </button>
                    </div>
                  ) : archiveViewMode === "table" ? (
                    <div style={{ overflowX: "auto", border: "1px solid #e2e8f0", borderRadius: 10 }}>
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                        <thead>
                          <tr style={{ background: "#f8fafc", textAlign: "left", color: "#475569", borderBottom: "1px solid #e2e8f0" }}>
                            <th style={{ padding: "10px 12px" }}>School Year</th>
                            <th style={{ padding: "10px 12px" }}>Status</th>
                            <th style={{ padding: "10px 12px" }}>Sections</th>
                            <th style={{ padding: "10px 12px" }}>Subjects</th>
                            <th style={{ padding: "10px 12px" }}>Faculty</th>
                            <th style={{ padding: "10px 12px" }}>Advisers &amp; Roles</th>
                            <th style={{ padding: "10px 12px" }}>Timetable</th>
                            <th style={{ padding: "10px 12px", textAlign: "right" }}>Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {pagedYears.map((hYear) => {
                            const yId = hYear.yearId || hYear.academicYear;
                            const badge = getStatusBadgeMeta(hYear);
                            const jhsAnc = (hYear.jhs?.ancillarySummary?.advisersCount || 0) + (hYear.jhs?.ancillarySummary?.coordinatorsCount || 0);
                            const shsAnc = (hYear.shs?.ancillarySummary?.advisersCount || 0) + (hYear.shs?.ancillarySummary?.coordinatorsCount || 0);
                            const shownSections = (includeJhs ? (hYear.jhs?.sectionCount || 0) : 0) + (includeShs ? (hYear.shs?.sectionCount || 0) : 0);
                            const shownSubjects = (includeJhs ? (hYear.jhs?.subjectCount || 0) : 0) + (includeShs ? (hYear.shs?.subjectCount || 0) : 0);
                            const shownFaculty = (includeJhs ? (hYear.jhs?.facultyCount || 0) : 0) + (includeShs ? (hYear.shs?.facultyCount || 0) : 0);
                            const shownAdvisers = (includeJhs ? (hYear.jhs?.ancillarySummary?.advisersCount || 0) : 0) + (includeShs ? (hYear.shs?.ancillarySummary?.advisersCount || 0) : 0);
                            const shownCoords = (includeJhs ? (hYear.jhs?.ancillarySummary?.coordinatorsCount || 0) : 0) + (includeShs ? (hYear.shs?.ancillarySummary?.coordinatorsCount || 0) : 0);
                            const shownAncillaries = (includeJhs ? jhsAnc : 0) + (includeShs ? shsAnc : 0);
                            const shownSchedulesCount =
                              (includeJhs && (hYear.jhs?.publishedSchedule || hYear.jhs?.hasPublishedSchedule) ? 1 : 0) +
                              (includeShs && (hYear.shs?.publishedSchedule || hYear.shs?.hasPublishedSchedule) ? 1 : 0);
                            const isConfirmingDelete = deletingArchiveId === yId;
                            const isBusy = loadingArchiveYearId === yId;

                            return (
                              <tr key={yId} style={{ borderBottom: "1px solid #f1f5f9" }}>
                                <td style={{ padding: "10px 12px", fontWeight: 800, color: "#1f2c6f", whiteSpace: "nowrap" }}>
                                  {hYear.label}
                                </td>
                                <td style={{ padding: "10px 12px" }}>
                                  <span style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: badge.bg, color: badge.color, whiteSpace: "nowrap" }}>
                                    {badge.text}
                                  </span>
                                </td>
                                <td style={{ padding: "10px 12px", fontWeight: 700, color: "#1e293b" }}>{shownSections}</td>
                                <td style={{ padding: "10px 12px", fontWeight: 700, color: "#1f2c6f" }}>{shownSubjects}</td>
                                <td style={{ padding: "10px 12px", fontWeight: 700, color: "#1e293b" }}>{shownFaculty}</td>
                                <td style={{ padding: "10px 12px", color: "#475569", whiteSpace: "nowrap" }}>
                                  {shownAdvisers} Adv • {shownCoords} Coord ({shownAncillaries})
                                </td>
                                <td style={{ padding: "10px 12px", fontWeight: 700, color: shownSchedulesCount > 0 ? "#166534" : "#64748b", whiteSpace: "nowrap" }}>
                                  {shownSchedulesCount > 0 ? `${shownSchedulesCount} Published` : "None"}
                                </td>
                                <td style={{ padding: "10px 12px", textAlign: "right", whiteSpace: "nowrap" }}>
                                  <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => openArchiveAction(hYear, "inspect")}
                                      style={{ padding: "4px 9px", borderRadius: 5, border: "1px solid #c7d2fe", background: "#ffffff", color: "#1f2c6f", fontSize: 11, fontWeight: 700, cursor: isBusy ? "wait" : "pointer" }}
                                    >
                                      {isBusy ? "Loading..." : "Inspect"}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => openArchiveAction(hYear, "reuse")}
                                      style={{ padding: "4px 9px", borderRadius: 5, border: "none", background: "#1f2c6f", color: "#ffffff", fontSize: 11, fontWeight: 700, cursor: isBusy ? "wait" : "pointer" }}
                                    >
                                      Reuse
                                    </button>
                                    <button
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => openArchiveAction(hYear, "export")}
                                      style={{ padding: "4px 8px", borderRadius: 5, border: "1px solid #cbd5e1", background: "#ffffff", color: "#475569", fontSize: 11, fontWeight: 600, cursor: isBusy ? "wait" : "pointer" }}
                                    >
                                      JSON
                                    </button>
                                    {!isConfirmingDelete ? (
                                      <button
                                        type="button"
                                        onClick={() => setDeletingArchiveId(yId)}
                                        style={{ padding: "4px 8px", borderRadius: 5, border: "1px solid #fecaca", background: "#ffffff", color: "#b91c1c", fontSize: 11, fontWeight: 600, cursor: "pointer" }}
                                      >
                                        Delete
                                      </button>
                                    ) : (
                                      <>
                                        <button
                                          type="button"
                                          onClick={() => handleDeleteArchive(yId)}
                                          style={{ padding: "4px 8px", borderRadius: 5, border: "none", background: "#dc2626", color: "#ffffff", fontSize: 11, fontWeight: 700, cursor: "pointer" }}
                                        >
                                          Confirm
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => setDeletingArchiveId(null)}
                                          style={{ padding: "4px 8px", borderRadius: 5, border: "1px solid #cbd5e1", background: "#ffffff", color: "#475569", fontSize: 11, fontWeight: 600, cursor: "pointer" }}
                                        >
                                          Cancel
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))", gap: 16 }}>
                      {pagedYears.map((hYear) => {
                        const yId = hYear.yearId || hYear.academicYear;
                        const jhsThemesList = Object.values(hYear.jhs?.sectionThemesByGrade || {}).map((t) => `G${t.grade}: ${t.theme}`);
                        const shsThemesList = Object.values(hYear.shs?.sectionThemesByGrade || {}).map((t) => `G${t.grade}: ${t.theme}`);
                        const allThemesSummary = [
                          ...(includeJhs ? jhsThemesList : []),
                          ...(includeShs ? shsThemesList : []),
                        ].join(" • ") || "Custom Naming Themes";

                        const jhsAncCount = (hYear.jhs?.ancillarySummary?.advisersCount || 0) + (hYear.jhs?.ancillarySummary?.coordinatorsCount || 0);
                        const shsAncCount = (hYear.shs?.ancillarySummary?.advisersCount || 0) + (hYear.shs?.ancillarySummary?.coordinatorsCount || 0);

                        const shownSections = (includeJhs ? (hYear.jhs?.sectionCount || 0) : 0) + (includeShs ? (hYear.shs?.sectionCount || 0) : 0);
                        const shownSubjects = (includeJhs ? (hYear.jhs?.subjectCount || 0) : 0) + (includeShs ? (hYear.shs?.subjectCount || 0) : 0);
                        const shownFaculty = (includeJhs ? (hYear.jhs?.facultyCount || 0) : 0) + (includeShs ? (hYear.shs?.facultyCount || 0) : 0);
                        const shownAncillaries = (includeJhs ? jhsAncCount : 0) + (includeShs ? shsAncCount : 0);
                        const shownThemesCount =
                          (includeJhs ? Object.keys(hYear.jhs?.sectionThemesByGrade || {}).length : 0) +
                          (includeShs ? Object.keys(hYear.shs?.sectionThemesByGrade || {}).length : 0);
                        const shownSchedulesCount =
                          (includeJhs && (hYear.jhs?.publishedSchedule || hYear.jhs?.hasPublishedSchedule) ? 1 : 0) +
                          (includeShs && (hYear.shs?.publishedSchedule || hYear.shs?.hasPublishedSchedule) ? 1 : 0);

                        const badge = getStatusBadgeMeta(hYear);
                        const cleanDesc = formatCardDescription(hYear);
                        const isConfirmingDelete = deletingArchiveId === yId;
                        const isBusy = loadingArchiveYearId === yId;

                        return (
                          <div
                            key={yId}
                            style={{
                              background: "#f8fafc",
                              border: "1px solid #cbd5e1",
                              borderRadius: 12,
                              padding: 18,
                              display: "flex",
                              flexDirection: "column",
                              justifyContent: "space-between",
                              gap: 14,
                            }}
                          >
                            <div>
                              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6, marginBottom: 6, flexWrap: "wrap" }}>
                                <span style={{ fontSize: 16, fontWeight: 800, color: "#1f2c6f" }}>
                                  {hYear.label}
                                </span>
                                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => openArchiveAction(hYear, "export")}
                                    title="Download offline JSON backup of this school year"
                                    style={{
                                      fontSize: 10.5,
                                      fontWeight: 700,
                                      padding: "2px 8px",
                                      borderRadius: 999,
                                      border: "1px solid #cbd5e1",
                                      background: "#ffffff",
                                      color: "#475569",
                                      cursor: isBusy ? "wait" : "pointer",
                                    }}
                                  >
                                    {isBusy ? "Loading..." : "Export JSON"}
                                  </button>
                                  {!isConfirmingDelete ? (
                                    <button
                                      type="button"
                                      onClick={() => setDeletingArchiveId(yId)}
                                      title="Remove this archive from the registry"
                                      style={{
                                        fontSize: 10.5,
                                        fontWeight: 700,
                                        padding: "2px 8px",
                                        borderRadius: 999,
                                        border: "1px solid #fecaca",
                                        background: "#ffffff",
                                        color: "#b91c1c",
                                        cursor: "pointer",
                                      }}
                                    >
                                      Delete
                                    </button>
                                  ) : (
                                    <>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteArchive(yId)}
                                        style={{
                                          fontSize: 10.5,
                                          fontWeight: 700,
                                          padding: "2px 8px",
                                          borderRadius: 999,
                                          border: "none",
                                          background: "#dc2626",
                                          color: "#ffffff",
                                          cursor: "pointer",
                                        }}
                                      >
                                        Confirm
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setDeletingArchiveId(null)}
                                        style={{
                                          fontSize: 10.5,
                                          fontWeight: 700,
                                          padding: "2px 8px",
                                          borderRadius: 999,
                                          border: "1px solid #cbd5e1",
                                          background: "#ffffff",
                                          color: "#475569",
                                          cursor: "pointer",
                                        }}
                                      >
                                        Cancel
                                      </button>
                                    </>
                                  )}
                                  <span
                                    style={{
                                      fontSize: 10.5,
                                      fontWeight: 700,
                                      padding: "2px 8px",
                                      borderRadius: 999,
                                      background: badge.bg,
                                      color: badge.color,
                                    }}
                                  >
                                    {badge.text}
                                  </span>
                                </div>
                              </div>

                              <div style={{ fontSize: 11.5, color: "#64748b", marginBottom: 10 }}>
                                {cleanDesc}
                              </div>

                              {/* 6-Metric Archive Analytics Grid */}
                              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 7, marginBottom: 12 }}>
                                <div style={{ background: "#ffffff", padding: "7px 8px", borderRadius: 8, border: "1px solid #e2e8f0", textAlign: "center" }}>
                                  <div style={{ fontSize: 9.5, fontWeight: 700, color: "#64748b" }}>SECTIONS</div>
                                  <div style={{ fontSize: 14, fontWeight: 800, color: "#1e293b" }}>{shownSections}</div>
                                </div>
                                <div style={{ background: "#ffffff", padding: "7px 8px", borderRadius: 8, border: "1px solid #e2e8f0", textAlign: "center" }}>
                                  <div style={{ fontSize: 9.5, fontWeight: 700, color: "#64748b" }}>SUBJECTS</div>
                                  <div style={{ fontSize: 14, fontWeight: 800, color: "#1f2c6f" }}>{shownSubjects}</div>
                                </div>
                                <div style={{ background: "#ffffff", padding: "7px 8px", borderRadius: 8, border: "1px solid #e2e8f0", textAlign: "center" }}>
                                  <div style={{ fontSize: 9.5, fontWeight: 700, color: "#64748b" }}>FACULTY</div>
                                  <div style={{ fontSize: 14, fontWeight: 800, color: "#1e293b" }}>{shownFaculty}</div>
                                </div>
                                <div style={{ background: "#ffffff", padding: "7px 8px", borderRadius: 8, border: "1px solid #e2e8f0", textAlign: "center" }}>
                                  <div style={{ fontSize: 9.5, fontWeight: 700, color: "#64748b" }}>ANCILLARY ROLES</div>
                                  <div style={{ fontSize: 13.5, fontWeight: 800, color: "#92400e" }}>{shownAncillaries} Roles</div>
                                </div>
                                <div style={{ background: "#ffffff", padding: "7px 8px", borderRadius: 8, border: "1px solid #e2e8f0", textAlign: "center" }}>
                                  <div style={{ fontSize: 9.5, fontWeight: 700, color: "#64748b" }}>NAMING THEMES</div>
                                  <div style={{ fontSize: 13.5, fontWeight: 800, color: "#4338ca" }}>{shownThemesCount} Grades</div>
                                </div>
                                <div style={{ background: "#ffffff", padding: "7px 8px", borderRadius: 8, border: "1px solid #e2e8f0", textAlign: "center" }}>
                                  <div style={{ fontSize: 9.5, fontWeight: 700, color: "#64748b" }}>TIMETABLES</div>
                                  <div style={{ fontSize: 13.5, fontWeight: 800, color: shownSchedulesCount > 0 ? "#166534" : "#64748b" }}>
                                    {shownSchedulesCount} {shownSchedulesCount === 1 ? "Schedule" : "Schedules"}
                                  </div>
                                </div>
                              </div>

                              {/* Level & Theme Details */}
                              <div style={{ display: "flex", flexDirection: "column", gap: 6, background: "#ffffff", padding: 10, borderRadius: 8, border: "1px solid #e2e8f0" }}>
                                {includeJhs && (
                                  <>
                                    <div style={{ fontSize: 11, fontWeight: 700, color: "#1e40af", display: "flex", justifyContent: "space-between" }}>
                                      <span>Junior High School (JHS):</span>
                                      <span style={{ fontWeight: 800 }}>{hYear.jhs?.sectionCount || 0} sec • {hYear.jhs?.subjectCount || 0} subj • {hYear.jhs?.facultyCount || 0} fac</span>
                                    </div>
                                    <div style={{ fontSize: 10.5, color: "#64748b" }}>
                                      {hYear.jhs?.config?.periodsPerDay || 8} Periods ({hYear.jhs?.config?.periodDuration || 60}m) • {hYear.jhs?.ancillarySummary?.advisersCount || 0} Advisers & {hYear.jhs?.ancillarySummary?.coordinatorsCount || 0} Coordinators
                                    </div>
                                  </>
                                )}

                                {includeJhs && includeShs && (
                                  <div style={{ height: 1, background: "#f1f5f9", margin: "3px 0" }} />
                                )}

                                {includeShs && (
                                  <>
                                    <div style={{ fontSize: 11, fontWeight: 700, color: "#15803d", display: "flex", justifyContent: "space-between" }}>
                                      <span>Senior High School (SHS):</span>
                                      <span style={{ fontWeight: 800 }}>{hYear.shs?.sectionCount || 0} sec • {hYear.shs?.subjectCount || 0} subj • {hYear.shs?.facultyCount || 0} fac</span>
                                    </div>
                                    <div style={{ fontSize: 10.5, color: "#64748b" }}>
                                      {hYear.shs?.ancillarySummary?.advisersCount || 0} Advisers & {hYear.shs?.ancillarySummary?.coordinatorsCount || 0} Coordinators
                                    </div>
                                  </>
                                )}

                                <div style={{ height: 1, background: "#f1f5f9", margin: "3px 0" }} />
                                <div style={{ fontSize: 10.5, color: "#4338ca", fontWeight: 600 }}>
                                  <strong>Themes:</strong> {allThemesSummary}
                                </div>
                              </div>
                            </div>

                            {/* Actions */}
                            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, paddingTop: 10, borderTop: "1px dashed #cbd5e1" }}>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => openArchiveAction(hYear, "inspect")}
                                style={{
                                  padding: "8px 12px",
                                  borderRadius: 6,
                                  border: "1px solid #c7d2fe",
                                  background: "#ffffff",
                                  color: "#1f2c6f",
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  cursor: isBusy ? "wait" : "pointer",
                                }}
                              >
                                {isBusy ? "Loading Data..." : "Inspect Data & Timetable"}
                              </button>

                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => openArchiveAction(hYear, "reuse")}
                                style={{
                                  padding: "8px 12px",
                                  borderRadius: 6,
                                  border: "none",
                                  background: "#1f2c6f",
                                  color: "#ffffff",
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  cursor: isBusy ? "wait" : "pointer",
                                }}
                              >
                                {isBusy ? "Loading..." : "Reuse Data"}
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Pagination Bar */}
                  {totalFiltered > pageSize && (
                    <div style={{ marginTop: 16, paddingTop: 12, borderTop: "1px solid #eef2f8", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
                      <span style={{ fontSize: 12, color: "#64748b" }}>
                        Showing <strong>{pageStart + 1}–{Math.min(pageStart + pageSize, totalFiltered)}</strong> of <strong>{totalFiltered}</strong> school years
                      </span>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <button
                          type="button"
                          disabled={safePage <= 1}
                          onClick={() => setArchivePage((p) => Math.max(1, p - 1))}
                          style={{
                            padding: "5px 11px",
                            borderRadius: 6,
                            border: "1px solid #cbd5e1",
                            background: "#ffffff",
                            color: safePage <= 1 ? "#94a3b8" : "#1e293b",
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: safePage <= 1 ? "not-allowed" : "pointer",
                          }}
                        >
                          ← Prev
                        </button>
                        {Array.from({ length: totalPages }, (_, idx) => idx + 1)
                          .filter((p) => p === 1 || p === totalPages || Math.abs(p - safePage) <= 1)
                          .map((p, idx, arr) => (
                            <React.Fragment key={p}>
                              {idx > 0 && arr[idx - 1] !== p - 1 && (
                                <span style={{ fontSize: 12, color: "#94a3b8", padding: "0 2px" }}>…</span>
                              )}
                              <button
                                type="button"
                                onClick={() => setArchivePage(p)}
                                style={{
                                  minWidth: 30,
                                  height: 28,
                                  padding: "0 8px",
                                  borderRadius: 6,
                                  border: p === safePage ? "none" : "1px solid #cbd5e1",
                                  background: p === safePage ? "#1f2c6f" : "#ffffff",
                                  color: p === safePage ? "#ffffff" : "#334155",
                                  fontSize: 11.5,
                                  fontWeight: 700,
                                  cursor: "pointer",
                                }}
                              >
                                {p}
                              </button>
                            </React.Fragment>
                          ))}
                        <button
                          type="button"
                          disabled={safePage >= totalPages}
                          onClick={() => setArchivePage((p) => Math.min(totalPages, p + 1))}
                          style={{
                            padding: "5px 11px",
                            borderRadius: 6,
                            border: "1px solid #cbd5e1",
                            background: "#ffffff",
                            color: safePage >= totalPages ? "#94a3b8" : "#1e293b",
                            fontSize: 11.5,
                            fontWeight: 700,
                            cursor: safePage >= totalPages ? "not-allowed" : "pointer",
                          }}
                        >
                          Next →
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* CARD 3: FULL SYSTEM BACKUP & RECOVERY HUB (+ COLLAPSIBLE ACTIVITY HISTORY) */}
            {(() => {
              let auditLogs = [];
              if (typeof window !== "undefined") {
                try {
                  const raw = window.localStorage.getItem(ROLLOVER_AUDIT_KEY);
                  if (raw) {
                    const parsed = JSON.parse(raw);
                    if (Array.isArray(parsed)) auditLogs = parsed;
                  }
                } catch { }
              }

              return (
                <div style={{ background: "#ffffff", border: "1px solid #e3e7ef", borderRadius: 14, overflow: "hidden", boxShadow: "0 2px 10px rgba(15,23,42,0.03)" }}>
                  <div style={{ padding: "14px 22px", background: "#f8fafc", borderBottom: "1px solid #e3e7ef", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                    <div>
                      <h3 style={{ margin: 0, color: "#1f2c6f", fontSize: 16, fontWeight: 800 }}>
                        Backup & Recovery Hub
                      </h3>
                      <p style={{ margin: "3px 0 0", color: "#64748b", fontSize: 12.5 }}>
                        Download an offline full-system backup (`.json`) including all MySQL archives, or restore any backup into this workstation and XAMPP sync.
                      </p>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 11, fontWeight: 700, padding: "4px 10px", borderRadius: 999, background: "#eef2ff", color: "#3730a3" }}>
                        Format: v2 JSON
                      </span>
                      <button
                        type="button"
                        onClick={() => setShowAuditHistory((prev) => !prev)}
                        style={{
                          fontSize: 11.5,
                          fontWeight: 700,
                          padding: "5px 11px",
                          borderRadius: 999,
                          border: "1px solid #cbd5e1",
                          background: showAuditHistory ? "#1f2c6f" : "#ffffff",
                          color: showAuditHistory ? "#ffffff" : "#334155",
                          cursor: "pointer",
                        }}
                      >
                        {showAuditHistory ? `Hide History (${auditLogs.length}) ▴` : `Activity History (${auditLogs.length}) ▾`}
                      </button>
                    </div>
                  </div>

                  <div style={{ padding: 20, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(290px, 1fr))", gap: 16 }}>
                    {/* Left: Export Full System Backup */}
                    <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 16, display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 12 }}>
                      <div>
                        <div style={{ fontSize: 13.5, fontWeight: 800, color: "#1f2c6f", marginBottom: 4 }}>
                          Export Full System Backup
                        </div>
                        <p style={{ margin: 0, fontSize: 12, color: "#475569", lineHeight: 1.5 }}>
                          Bundles Active S.Y. {currentAcademicYear}, all {historicalYears.length} Historical Archives, School Profile & Signatories, Bell Configurations, Sections & Themes, Faculty & Unavailable Periods, Subjects, Timetables, and Pinch-Hit Logs.
                        </p>
                      </div>
                      <div>
                        <button
                          type="button"
                          onClick={handleExportFullBackup}
                          style={{
                            padding: "9px 16px",
                            borderRadius: 8,
                            border: "none",
                            background: "#1f2c6f",
                            color: "#ffffff",
                            fontSize: 12.5,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          Download Full Backup (.json)
                        </button>
                      </div>
                    </div>

                    {/* Right: Restore / Import Backup */}
                    <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 16, display: "flex", flexDirection: "column", justifyContent: "space-between", gap: 12 }}>
                      <div>
                        <div style={{ fontSize: 13.5, fontWeight: 800, color: "#1f2c6f", marginBottom: 4 }}>
                          Restore Backup or Import Archive
                        </div>
                        <p style={{ margin: 0, fontSize: 12, color: "#475569", lineHeight: 1.5 }}>
                          Upload a TuroTugma Full Backup file to recover the complete system, or upload a single-year Archive JSON to add it to the Previous School Years Registry.
                        </p>
                      </div>

                      <input
                        ref={backupFileInputRef}
                        type="file"
                        accept=".json,application/json"
                        onChange={handleBackupFileSelected}
                        style={{ display: "none" }}
                      />

                      <div>
                        <button
                          type="button"
                          onClick={() => backupFileInputRef.current?.click()}
                          style={{
                            padding: "9px 16px",
                            borderRadius: 8,
                            border: "1px solid #c7d2fe",
                            background: "#ffffff",
                            color: "#1f2c6f",
                            fontSize: 12.5,
                            fontWeight: 700,
                            cursor: "pointer",
                          }}
                        >
                          Upload Backup or Archive (.json)
                        </button>
                      </div>

                      {backupImportError && (
                        <div style={{ padding: "8px 12px", borderRadius: 8, background: "#fef2f2", border: "1px solid #fecaca", color: "#991b1b", fontSize: 11.5, fontWeight: 700 }}>
                          {backupImportError}
                        </div>
                      )}

                      {backupImportPreview?.valid && (
                        <div style={{ padding: 12, borderRadius: 8, background: "#ffffff", border: "1px solid #c7d2fe", display: "flex", flexDirection: "column", gap: 8 }}>
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 6 }}>
                            <strong style={{ fontSize: 12.5, color: "#1f2c6f" }}>
                              {backupImportPreview.preview.title}
                            </strong>
                            <span style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "#dcfce7", color: "#166534" }}>
                              Verified JSON
                            </span>
                          </div>
                          <div style={{ fontSize: 11.5, color: "#475569", lineHeight: 1.45 }}>
                            <div><strong>School:</strong> {backupImportPreview.preview.schoolName} • <strong>S.Y.:</strong> {backupImportPreview.preview.academicYear}</div>
                            <div>
                              <strong>Contents:</strong> {backupImportPreview.preview.sectionsCount} sections • {backupImportPreview.preview.facultyCount} faculty • {backupImportPreview.preview.subjectsCount} subjects • {backupImportPreview.preview.schedulesCount} published schedules
                              {backupImportPreview.backupType === "full_system" ? ` • ${backupImportPreview.preview.archivesCount} archived years` : ""}
                            </div>
                          </div>
                          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                            <button
                              type="button"
                              onClick={handleConfirmRestoreBackup}
                              style={{
                                padding: "7px 14px",
                                borderRadius: 6,
                                border: "none",
                                background: backupImportPreview.backupType === "full_system" ? "#166534" : "#1f2c6f",
                                color: "#ffffff",
                                fontSize: 11.5,
                                fontWeight: 700,
                                cursor: "pointer",
                              }}
                            >
                              {backupImportPreview.backupType === "full_system" ? "Confirm Full System Restore" : "Import Archive into Registry"}
                            </button>
                            <button
                              type="button"
                              onClick={() => setBackupImportPreview(null)}
                              style={{
                                padding: "7px 12px",
                                borderRadius: 6,
                                border: "1px solid #cbd5e1",
                                background: "#ffffff",
                                color: "#475569",
                                fontSize: 11.5,
                                fontWeight: 600,
                                cursor: "pointer",
                              }}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Collapsible Activity History Drawer */}
                  {showAuditHistory && (
                    <div style={{ padding: "16px 20px 20px", borderTop: "1px solid #e3e7ef", background: "#f8fafc" }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                        <div>
                          <div style={{ fontSize: 13.5, fontWeight: 800, color: "#1f2c6f" }}>
                            Rollover, Checkpoint &amp; Recovery History
                          </div>
                          <div style={{ fontSize: 11.5, color: "#64748b" }}>
                            Latest {Math.min(10, auditLogs.length)} recorded checkpoints, rollovers, selective reuses, and backup restores.
                          </div>
                        </div>
                      </div>

                      {auditLogs.length === 0 ? (
                        <div style={{ padding: "14px 18px", background: "#ffffff", borderRadius: 8, border: "1px dashed #cbd5e1", textAlign: "center", fontSize: 12, color: "#64748b" }}>
                          No rollover, checkpoint, or restore operations recorded yet.
                        </div>
                      ) : (
                        <div style={{ overflowX: "auto", background: "#ffffff", borderRadius: 8, border: "1px solid #e2e8f0" }}>
                          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                            <thead>
                              <tr style={{ background: "#f1f5f9", textAlign: "left", color: "#475569" }}>
                                <th style={{ padding: "8px 12px" }}>Timestamp</th>
                                <th style={{ padding: "8px 12px" }}>Source S.Y.</th>
                                <th style={{ padding: "8px 12px" }}>Target S.Y.</th>
                                <th style={{ padding: "8px 12px" }}>Level</th>
                                <th style={{ padding: "8px 12px" }}>Data Affected</th>
                                <th style={{ padding: "8px 12px" }}>Action</th>
                              </tr>
                            </thead>
                            <tbody>
                              {auditLogs.slice(0, 10).map((log, idx) => {
                                const isCleanReset = String(log.action || "").includes("Started from Scratch");
                                const affectedSummary = isCleanReset
                                  ? (log.configurationsUpdated ? "Retained bell configs (clean reset)" : "Fresh blank slate")
                                  : [
                                    log.importedSections ? `${log.importedSections} sections` : null,
                                    log.importedThemes ? `${log.importedThemes} themes` : null,
                                    log.importedSubjects ? `${log.importedSubjects} subjects` : null,
                                    log.importedFaculty ? `${log.importedFaculty} faculty` : null,
                                    log.importedAncillaries ? `${log.importedAncillaries} ancillaries` : null,
                                    log.configurationsUpdated ? "bell configs" : null,
                                    log.importedSchedules ? `${log.importedSchedules} schedules` : null,
                                  ].filter(Boolean).join(", ") || "Fresh blank setup";

                                return (
                                  <tr key={idx} style={{ borderBottom: "1px solid #f1f5f9" }}>
                                    <td style={{ padding: "8px 12px", color: "#64748b", whiteSpace: "nowrap" }}>
                                      {log.timestamp ? new Date(log.timestamp).toLocaleString("en-US", { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—"}
                                    </td>
                                    <td style={{ padding: "8px 12px", fontWeight: 700, color: "#1f2c6f", whiteSpace: "nowrap" }}>
                                      {log.sourceYear}
                                    </td>
                                    <td style={{ padding: "8px 12px", fontWeight: 700, color: "#166534", whiteSpace: "nowrap" }}>
                                      {log.targetYear}
                                    </td>
                                    <td style={{ padding: "8px 12px" }}>
                                      <span style={{ textTransform: "uppercase", fontSize: 10.5, fontWeight: 700, padding: "2px 6px", borderRadius: 4, background: "#e2e8f0" }}>
                                        {log.level || "Both"}
                                      </span>
                                    </td>
                                    <td style={{ padding: "8px 12px", color: "#334155" }}>
                                      {affectedSummary}
                                    </td>
                                    <td style={{ padding: "8px 12px", color: "#64748b" }}>
                                      {log.action}
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* MODAL 1: INSPECT ARCHIVE MODAL */}
            {inspectingYear && (
              <div
                style={{
                  position: "fixed",
                  inset: 0,
                  background: "rgba(15, 23, 42, 0.6)",
                  backdropFilter: "blur(4px)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  zIndex: 9999,
                  padding: 16,
                }}
                onClick={() => setInspectingYear(null)}
              >
                <div
                  style={{
                    background: "#ffffff",
                    borderRadius: 16,
                    maxWidth: 980,
                    width: "100%",
                    maxHeight: "92vh",
                    overflow: "hidden",
                    display: "flex",
                    flexDirection: "column",
                    boxShadow: "0 20px 40px rgba(0,0,0,0.25)",
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Modal Header */}
                  <div style={{ padding: "18px 24px", background: "#3B4197", color: "#ffffff", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <div>
                      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                        <h3 style={{ margin: 0, fontSize: 18, fontWeight: 800 }}>
                          Historical Archive & Analytics: {inspectingYear.label}
                        </h3>
                        <span style={{ fontSize: 10.5, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: "rgba(255,255,255,0.2)" }}>
                          {inspectingYear.status}
                        </span>
                      </div>
                      <div style={{ fontSize: 12, color: "#bfdbfe", marginTop: 2 }}>
                        {inspectingYear.dateRange} • {inspectingYear.description}
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setInspectingYear(null)}
                      style={{ background: "transparent", border: "none", color: "#ffffff", fontSize: 22, cursor: "pointer", padding: 4 }}
                    >
                      ×
                    </button>
                  </div>

                  {/* Level Tabs + Sub-category Filter Pills */}
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, borderBottom: "1px solid #e2e8f0", background: "#f8fafc", padding: "8px 20px" }}>
                    <div style={{ display: "flex", gap: 4 }}>
                      {profile.offeredLevels !== "shs_only" && (
                        <button
                          type="button"
                          onClick={() => setInspectLevel("jhs")}
                          style={{
                            padding: "8px 16px",
                            border: "none",
                            borderBottom: inspectLevel === "jhs" ? "2.5px solid #3B4197" : "2.5px solid transparent",
                            background: "transparent",
                            color: inspectLevel === "jhs" ? "#3B4197" : "#64748b",
                            fontWeight: inspectLevel === "jhs" ? 800 : 600,
                            fontSize: 13,
                            cursor: "pointer",
                          }}
                        >
                          Junior High School (JHS)
                        </button>
                      )}

                      {profile.offeredLevels !== "jhs_only" && (
                        <button
                          type="button"
                          onClick={() => setInspectLevel("shs")}
                          style={{
                            padding: "8px 16px",
                            border: "none",
                            borderBottom: inspectLevel === "shs" ? "2.5px solid #3B4197" : "2.5px solid transparent",
                            background: "transparent",
                            color: inspectLevel === "shs" ? "#3B4197" : "#64748b",
                            fontWeight: inspectLevel === "shs" ? 800 : 600,
                            fontSize: 13,
                            cursor: "pointer",
                          }}
                        >
                          Senior High School (SHS)
                        </button>
                      )}
                    </div>

                    <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                      {[
                        { id: "overview", label: "All Analytics & Data" },
                        { id: "sections", label: "Sections & Themes" },
                        { id: "subjects", label: "Subjects Catalog" },
                        { id: "faculty", label: "Faculty & Ancillaries" },
                        { id: "schedules", label: "Schedules & Timings" },
                        { id: "other", label: "Other Infos" },
                      ].map((tab) => {
                        const active = inspectSubTab === tab.id;
                        return (
                          <button
                            key={tab.id}
                            type="button"
                            onClick={() => setInspectSubTab(tab.id)}
                            style={{
                              padding: "5px 10px",
                              borderRadius: 6,
                              border: active ? "1px solid #3B4197" : "1px solid #cbd5e1",
                              background: active ? "#eef2ff" : "#ffffff",
                              color: active ? "#3B4197" : "#475569",
                              fontSize: 11,
                              fontWeight: active ? 800 : 600,
                              cursor: "pointer",
                            }}
                          >
                            {tab.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Modal Body */}
                  <div style={{ padding: 22, overflowY: "auto", display: "flex", flexDirection: "column", gap: 18 }}>
                    {/* 6 KPI Summary Cards */}
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))", gap: 10 }}>
                      <div style={{ background: "#f8fafc", padding: 12, borderRadius: 8, border: "1px solid #e2e8f0" }}>
                        <div style={{ fontSize: 10.5, color: "#64748b", fontWeight: 700 }}>SECTIONS ALLOCATED</div>
                        <div style={{ fontSize: 17, fontWeight: 800, color: "#1f2c6f", marginTop: 2 }}>
                          {inspectingYear[inspectLevel]?.sectionCount || 0} Sections
                        </div>
                        <div style={{ fontSize: 10.5, color: "#64748b", marginTop: 2 }}>
                          {Object.entries(inspectingYear[inspectLevel]?.gradeCounts || {}).map(([g, c]) => `G${g}: ${c}`).join(" • ")}
                        </div>
                      </div>

                      <div style={{ background: "#f8fafc", padding: 12, borderRadius: 8, border: "1px solid #e2e8f0" }}>
                        <div style={{ fontSize: 10.5, color: "#64748b", fontWeight: 700 }}>SECTION THEMES</div>
                        <div style={{ fontSize: 17, fontWeight: 800, color: "#4338ca", marginTop: 2 }}>
                          {Object.keys(inspectingYear[inspectLevel]?.sectionThemesByGrade || {}).length || 0} Grade Themes
                        </div>
                        <div style={{ fontSize: 10.5, color: "#64748b", marginTop: 2 }}>
                          Preserved Vocabulary
                        </div>
                      </div>

                      <div style={{ background: "#f8fafc", padding: 12, borderRadius: 8, border: "1px solid #e2e8f0" }}>
                        <div style={{ fontSize: 10.5, color: "#64748b", fontWeight: 700 }}>SUBJECTS CATALOG</div>
                        <div style={{ fontSize: 17, fontWeight: 800, color: "#1f2c6f", marginTop: 2 }}>
                          {inspectingYear[inspectLevel]?.subjectCount || (inspectingYear[inspectLevel]?.subjects || []).length || 0} Subjects
                        </div>
                        <div style={{ fontSize: 10.5, color: "#64748b", marginTop: 2 }}>
                          {Object.entries(inspectingYear[inspectLevel]?.analytics?.subjectTypeCounts || inspectingYear[inspectLevel]?.subjectTypeCounts || {}).map(([t, c]) => `${t}: ${c}`).join(" • ") || "Core & Specialized"}
                        </div>
                      </div>

                      <div style={{ background: "#f8fafc", padding: 12, borderRadius: 8, border: "1px solid #e2e8f0" }}>
                        <div style={{ fontSize: 10.5, color: "#64748b", fontWeight: 700 }}>FACULTY ROSTER</div>
                        <div style={{ fontSize: 17, fontWeight: 800, color: "#1f2c6f", marginTop: 2 }}>
                          {inspectingYear[inspectLevel]?.facultyCount || 0} Teachers
                        </div>
                        <div style={{ fontSize: 10.5, color: "#64748b", marginTop: 2 }}>
                          {Object.keys(inspectingYear[inspectLevel]?.analytics?.deptCounts || inspectingYear[inspectLevel]?.deptCounts || {}).length} Specializations
                        </div>
                      </div>

                      <div style={{ background: "#f8fafc", padding: 12, borderRadius: 8, border: "1px solid #e2e8f0" }}>
                        <div style={{ fontSize: 10.5, color: "#64748b", fontWeight: 700 }}>ANCILLARY & ADVISERS</div>
                        <div style={{ fontSize: 17, fontWeight: 800, color: "#92400e", marginTop: 2 }}>
                          {inspectingYear[inspectLevel]?.ancillarySummary?.totalRolesCount ||
                            ((inspectingYear[inspectLevel]?.ancillarySummary?.advisersCount || inspectingYear[inspectLevel]?.ancillarySummary?.adviserCount || 0) +
                              (inspectingYear[inspectLevel]?.ancillarySummary?.coordinatorsCount || inspectingYear[inspectLevel]?.ancillarySummary?.coordinatorCount || 0))} Roles
                        </div>
                        <div style={{ fontSize: 10.5, color: "#64748b", marginTop: 2 }}>
                          {inspectingYear[inspectLevel]?.ancillarySummary?.advisersCount || inspectingYear[inspectLevel]?.ancillarySummary?.adviserCount || 0} Advisers • {inspectingYear[inspectLevel]?.ancillarySummary?.coordinatorsCount || inspectingYear[inspectLevel]?.ancillarySummary?.coordinatorCount || 0} Coordinators
                        </div>
                      </div>

                      <div style={{ background: "#f8fafc", padding: 12, borderRadius: 8, border: "1px solid #e2e8f0" }}>
                        <div style={{ fontSize: 10.5, color: "#64748b", fontWeight: 700 }}>PUBLISHED TIMETABLE</div>
                        <div style={{ fontSize: 16, fontWeight: 800, color: "#166534", marginTop: 2 }}>
                          {inspectingYear[inspectLevel]?.config?.periodDuration || 60}m • Archived
                        </div>
                        <div style={{ fontSize: 10.5, color: "#64748b", marginTop: 2 }}>
                          {inspectingYear[inspectLevel]?.config?.schoolStartTime || "07:30"} – {inspectingYear[inspectLevel]?.config?.schoolEndTime || "16:30"}
                        </div>
                      </div>
                    </div>

                    {/* Sections Roster (3 Clean Columns: Grade Level, Section Name + Type, Class Adviser) */}
                    {(inspectSubTab === "overview" || inspectSubTab === "sections") && (
                      <div>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                          <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: "#1f2c6f" }}>
                            {inspectLevel.toUpperCase()} Sections Roster ({inspectingYear[inspectLevel]?.sections?.length || 0})
                          </h4>
                          {Object.keys(inspectingYear[inspectLevel]?.analytics?.programCounts || inspectingYear[inspectLevel]?.programCounts || {}).length > 0 && (
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                              {Object.entries(inspectingYear[inspectLevel]?.analytics?.programCounts || inspectingYear[inspectLevel]?.programCounts || {}).map(([prog, count]) => (
                                <span key={prog} style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 8px", borderRadius: 999, background: "#eef2ff", color: "#3730a3" }}>
                                  {prog}: {count}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                        <div style={{ border: "1px solid #e2e8f0", borderRadius: 8, overflow: "hidden" }}>
                          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                            <thead>
                              <tr style={{ background: "#f1f5f9", textAlign: "left", color: "#475569" }}>
                                <th style={{ padding: "8px 12px", width: "18%" }}>Grade Level</th>
                                <th style={{ padding: "8px 12px", width: "47%" }}>Section Name</th>
                                <th style={{ padding: "8px 12px", width: "35%" }}>Class Adviser</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(inspectingYear[inspectLevel]?.sections || []).map((sec, idx) => (
                                <tr key={idx} style={{ borderBottom: "1px solid #f1f5f9" }}>
                                  <td style={{ padding: "8px 12px", fontWeight: 700, color: "#334155" }}>Grade {sec.grade}</td>
                                  <td style={{ padding: "8px 12px" }}>
                                    <div style={{ fontWeight: 700, color: "#1f2c6f" }}>{sec.name}</div>
                                    <div style={{ fontSize: 11, color: "#64748b", marginTop: 1 }}>
                                      {sec.cluster || sec.classification || "Regular"}
                                    </div>
                                  </td>
                                  <td style={{ padding: "8px 12px", color: "#334155", fontWeight: sec.adviser && sec.adviser !== "—" ? 600 : 400 }}>
                                    {sec.adviser || "—"}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* Subjects Catalog + Scheduling Configurations */}
                    {(inspectSubTab === "overview" || inspectSubTab === "subjects") && (
                      <div>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                          <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: "#1f2c6f" }}>
                            {inspectLevel.toUpperCase()} Subjects & Scheduling Rules ({(inspectingYear[inspectLevel]?.subjects || []).length})
                          </h4>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            {Object.entries(inspectingYear[inspectLevel]?.analytics?.subjectTypeCounts || inspectingYear[inspectLevel]?.subjectTypeCounts || {}).map(([type, count]) => (
                              <span key={type} style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 8px", borderRadius: 6, background: "#f1f5f9", color: "#334155" }}>
                                {type}: {count}
                              </span>
                            ))}
                          </div>
                        </div>
                        <div style={{ border: "1px solid #e2e8f0", borderRadius: 8, overflowX: "auto" }}>
                          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                            <thead>
                              <tr style={{ background: "#f1f5f9", textAlign: "left", color: "#475569" }}>
                                <th style={{ padding: "8px 12px" }}>Code</th>
                                <th style={{ padding: "8px 12px" }}>Subject Name</th>
                                <th style={{ padding: "8px 12px" }}>Grade</th>
                                <th style={{ padding: "8px 12px" }}>Type</th>
                                <th style={{ padding: "8px 12px" }}>Program / Sem</th>
                                <th style={{ padding: "8px 12px" }}>Scheduling Config</th>
                                <th style={{ padding: "8px 12px", textAlign: "right" }}>Load</th>
                              </tr>
                            </thead>
                            <tbody>
                              {(inspectingYear[inspectLevel]?.subjects || []).map((sub, idx) => {
                                const hasLock =
                                  (sub.preferredDay && sub.preferredDay !== "any") ||
                                  (sub.preferredPeriodSlot && sub.preferredPeriodSlot !== "any");
                                const reqCount = Number(sub.requiredTeachers) || 1;
                                const isMultiTeacher = sub.teachingMode === "breakout" || reqCount > 1;
                                const streamList = Array.isArray(sub.breakoutStreams)
                                  ? sub.breakoutStreams.map((st) => (typeof st === "object" && st ? st.name : String(st || ""))).filter(Boolean)
                                  : [];
                                const dayLbl = sub.preferredDay && sub.preferredDay !== "any" ? sub.preferredDay : "Any Day";
                                const slotLbl = sub.preferredPeriodSlot && sub.preferredPeriodSlot !== "any" ? `P${sub.preferredPeriodSlot}` : "Any Slot";

                                return (
                                  <tr key={idx} style={{ borderBottom: "1px solid #f1f5f9" }}>
                                    <td style={{ padding: "8px 12px", fontWeight: 800, color: "#1f2c6f", whiteSpace: "nowrap" }}>{sub.subjectCode}</td>
                                    <td style={{ padding: "8px 12px", fontWeight: 600, color: "#1e293b" }}>{sub.subjectName}</td>
                                    <td style={{ padding: "8px 12px", color: "#475569", whiteSpace: "nowrap" }}>{sub.gradeLevel || "All"}</td>
                                    <td style={{ padding: "8px 12px" }}>
                                      <span style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 6px", borderRadius: 4, background: sub.subjectType === "Core" ? "#dbeafe" : "#fef3c7", color: sub.subjectType === "Core" ? "#1e40af" : "#92400e" }}>
                                        {sub.subjectType || "Core"}
                                      </span>
                                    </td>
                                    <td style={{ padding: "8px 12px", color: "#475569" }}>{sub.programScope || sub.semester || "Universal"}</td>
                                    <td style={{ padding: "8px 12px" }}>
                                      <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                                        {sub.isDoublePeriod ? (
                                          <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 6px", borderRadius: 4, background: "#ede9fe", color: "#5b21b6" }}>
                                            Double Period (2×)
                                          </span>
                                        ) : null}
                                        {hasLock ? (
                                          <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 6px", borderRadius: 4, background: "#fef3c7", color: "#92400e" }}>
                                            Locked: {dayLbl} • {slotLbl}
                                          </span>
                                        ) : null}
                                        {isMultiTeacher ? (
                                          <span
                                            title={streamList.length > 0 ? streamList.join(", ") : ""}
                                            style={{ fontSize: 10, fontWeight: 700, padding: "2px 6px", borderRadius: 4, background: "#dcfce7", color: "#166534" }}
                                          >
                                            Multi-Teacher ({reqCount > 1 ? reqCount : 2} Teachers)
                                          </span>
                                        ) : null}
                                        {!sub.isDoublePeriod && !hasLock && !isMultiTeacher ? (
                                          <span style={{ fontSize: 11, color: "#94a3b8" }}>Standard</span>
                                        ) : null}
                                      </div>
                                      {streamList.length > 0 ? (
                                        <div style={{ fontSize: 10, color: "#64748b", marginTop: 2 }}>
                                          Streams: {streamList.join(", ")}
                                        </div>
                                      ) : null}
                                    </td>
                                    <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 700, whiteSpace: "nowrap" }}>
                                      {sub.classesPerWeek || 4}p ({sub.hoursPerWeek || 4}h/wk)
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}

                    {/* Faculty & Ancillary Assignments (5 Clean Columns: Name + Employee ID, Designation, Expertise + Grades, Ancillaries, Workload) */}
                    {(inspectSubTab === "overview" || inspectSubTab === "faculty") && (() => {
                      const lvlPub = inspectingYear[inspectLevel]?.publishedSchedule;
                      const lvlAssigns = lvlPub?.assignments && typeof lvlPub.assignments === "object" ? Object.values(lvlPub.assignments) : [];
                      const periodDurMins = Number(inspectingYear[inspectLevel]?.config?.periodDuration) || 60;
                      const slotsByTeacherKey = new Map();
                      const addSlotCount = (k) => {
                        const norm = String(k || "").trim().toLowerCase();
                        if (!norm) return;
                        slotsByTeacherKey.set(norm, (slotsByTeacherKey.get(norm) || 0) + 1);
                      };
                      lvlAssigns.forEach((cell) => {
                        if (!cell) return;
                        addSlotCount(cell.teacherId);
                        addSlotCount(cell.teacherName);
                        if (Array.isArray(cell.coTeacherIds)) {
                          cell.coTeacherIds.forEach((cid) => addSlotCount(cid));
                        }
                        if (Array.isArray(cell.breakoutAssignments)) {
                          cell.breakoutAssignments.forEach((b) => {
                            addSlotCount(b?.teacherId);
                            addSlotCount(b?.teacherName);
                          });
                        }
                      });
                      const hasSchedLoadData = lvlAssigns.length > 0;

                      return (
                        <div>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                            <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: "#1f2c6f" }}>
                              {inspectLevel.toUpperCase()} Faculty & Ancillary Assignments ({inspectingYear[inspectLevel]?.faculty?.length || 0})
                            </h4>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                              {Object.entries(inspectingYear[inspectLevel]?.analytics?.deptCounts || inspectingYear[inspectLevel]?.deptCounts || {}).map(([major, count]) => (
                                <span key={major} style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 8px", borderRadius: 6, background: "#eef2ff", color: "#3730a3" }}>
                                  {major}: {count}
                                </span>
                              ))}
                            </div>
                          </div>

                          <div style={{ border: "1px solid #e2e8f0", borderRadius: 8, overflowX: "auto" }}>
                            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                              <thead>
                                <tr style={{ background: "#f1f5f9", textAlign: "left", color: "#475569" }}>
                                  <th style={{ padding: "8px 12px" }}>Teacher Name</th>
                                  <th style={{ padding: "8px 12px" }}>Designation</th>
                                  <th style={{ padding: "8px 12px" }}>Subject Expertise & Grades</th>
                                  <th style={{ padding: "8px 12px" }}>Ancillary Duties</th>
                                  <th style={{ padding: "8px 12px", textAlign: "right" }}>Workload</th>
                                </tr>
                              </thead>
                              <tbody>
                                {(inspectingYear[inspectLevel]?.faculty || []).map((t, idx) => {
                                  const empId = t.employeeId || t.id || "—";
                                  const expertiseList =
                                    Array.isArray(t.subjectExpertise) && t.subjectExpertise.length > 0
                                      ? t.subjectExpertise
                                      : Array.from(new Set([t.major, t.minor].filter(Boolean)));
                                  const gradeList =
                                    Array.isArray(t.gradeLevelAssignments) && t.gradeLevelAssignments.length > 0
                                      ? t.gradeLevelAssignments.map((g) => (String(g).startsWith("G") ? g : `G${g}`)).join(", ")
                                      : inspectLevel === "shs"
                                        ? "G11–G12"
                                        : "All Grades";
                                  const rawAncs = Array.isArray(t.ancillaryAssignments)
                                    ? t.ancillaryAssignments
                                    : Array.isArray(t.ancillaries)
                                      ? t.ancillaries
                                      : [];
                                  const hasAdvClass = t.advisoryClass && t.advisoryClass !== "None";
                                  const otherAncs = rawAncs.filter(
                                    (a) => !(hasAdvClass && String(a).toLowerCase() === "class adviser")
                                  );

                                  const idCount = t.id ? (slotsByTeacherKey.get(String(t.id).trim().toLowerCase()) || 0) : 0;
                                  const empCount = t.employeeId ? (slotsByTeacherKey.get(String(t.employeeId).trim().toLowerCase()) || 0) : 0;
                                  const nameCount = t.name ? (slotsByTeacherKey.get(String(t.name).trim().toLowerCase()) || 0) : 0;
                                  const slotCount = Math.max(idCount, empCount, nameCount);
                                  const assignedHrs = Math.round(((slotCount * periodDurMins) / 60) * 10) / 10;
                                  const maxHrs = t.maxWeeklyHours || 24;

                                  return (
                                    <tr key={idx} style={{ borderBottom: "1px solid #f1f5f9" }}>
                                      <td style={{ padding: "8px 12px" }}>
                                        <div style={{ fontWeight: 700, color: "#1f2c6f" }}>{t.name}</div>
                                        <div style={{ fontSize: 10.5, color: "#64748b", marginTop: 1 }}>{empId}</div>
                                      </td>
                                      <td style={{ padding: "8px 12px", color: "#475569", whiteSpace: "nowrap" }}>
                                        {t.designation || "—"}
                                      </td>
                                      <td style={{ padding: "8px 12px" }}>
                                        <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                                          {expertiseList.map((exp, eIdx) => (
                                            <span key={eIdx} style={{ fontSize: 10.5, fontWeight: 700, padding: "2px 6px", borderRadius: 4, background: "#eef2ff", color: "#3730a3" }}>
                                              {exp}
                                            </span>
                                          ))}
                                        </div>
                                        <div style={{ fontSize: 10.5, color: "#64748b", marginTop: 3 }}>
                                          Grades: {gradeList}
                                        </div>
                                      </td>
                                      <td style={{ padding: "8px 12px" }}>
                                        <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                                          {hasAdvClass ? (
                                            <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 6px", borderRadius: 4, background: "#dcfce7", color: "#166534" }}>
                                              Adviser: {t.advisoryClass}
                                            </span>
                                          ) : null}
                                          {otherAncs.map((anc, aIdx) => (
                                            <span key={aIdx} style={{ fontSize: 10, fontWeight: 700, padding: "2px 6px", borderRadius: 4, background: "#fef3c7", color: "#92400e" }}>
                                              {anc}
                                            </span>
                                          ))}
                                          {!hasAdvClass && otherAncs.length === 0 ? (
                                            <span style={{ color: "#94a3b8", fontSize: 11 }}>—</span>
                                          ) : null}
                                        </div>
                                      </td>
                                      <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 700, whiteSpace: "nowrap", color: "#1e293b" }}>
                                        {hasSchedLoadData ? `${assignedHrs}h / ${maxHrs}h` : `${maxHrs}h max`}
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      );
                    })()}

                    {/* Archived Published Schedule Timetable — Printable Class & Teacher Program Format */}
                    {(inspectSubTab === "overview" || inspectSubTab === "schedules") && (() => {
                      const pubSched = inspectingYear[inspectLevel]?.publishedSchedule;
                      const assignMap = pubSched?.assignments && typeof pubSched.assignments === "object" ? pubSched.assignments : null;
                      const assignEntries = assignMap ? Object.entries(assignMap) : [];
                      const hasFullGrid = assignEntries.length > 0;
                      const schedSubjects = pubSched?.subjects || inspectingYear[inspectLevel]?.subjects || [];
                      const schedSectionsRaw = pubSched?.sections || inspectingYear[inspectLevel]?.sections || [];
                      const levelSectionsList = inspectingYear[inspectLevel]?.sections || [];
                      const levelFacultyList = inspectingYear[inspectLevel]?.faculty || [];
                      const inspCfg = inspectingYear[inspectLevel]?.config || {};
                      const sp = inspectingYear.schoolProfile || profile || {};

                      const isTeacherMode = inspectScheduleMode === "teacher";

                      const sectionOptions = hasFullGrid
                        ? (schedSectionsRaw.length > 0
                          ? schedSectionsRaw
                          : Array.from(new Set(assignEntries.map(([k]) => k.split("|")[0]))).map((sid) => ({
                            id: sid,
                            name: sid,
                          })))
                        : [];
                      const activeSectionObj =
                        sectionOptions.find((s) => s.id === inspectScheduleSectionId || s.name === inspectScheduleSectionId) ||
                        sectionOptions[0] ||
                        null;
                      const activeSectionId = activeSectionObj?.id || "";

                      const resolveSectionDisplayName = (secId, fallbackName) => {
                        const found = [...schedSectionsRaw, ...levelSectionsList].find(
                          (s) => s && (s.id === secId || s.name === secId)
                        );
                        return found?.name || fallbackName || secId || "Class Section";
                      };

                      const findTeacherDisplay = (tid, tname) => {
                        if (tname) return tname;
                        const found = levelFacultyList.find((f) => f.id === tid || f.employeeId === tid);
                        return found?.name || tid || "Assigned Teacher";
                      };

                      // Build Teacher Options list combining faculty roster + any extra IDs present in assignments
                      const teacherOptMap = new Map();
                      const seenTeacherNorms = new Set();
                      levelFacultyList.forEach((f) => {
                        const optId = f.id || f.employeeId || f.name;
                        if (!optId) return;
                        teacherOptMap.set(optId, {
                          id: optId,
                          rawId: f.id || "",
                          employeeId: f.employeeId || f.id || "",
                          name: f.name || optId,
                          designation: f.designation || "",
                          advisoryClass: f.advisoryClass || "None",
                          maxWeeklyHours: f.maxWeeklyHours || 24,
                        });
                        [f.id, f.employeeId, f.name].forEach((k) => {
                          const norm = String(k || "").trim().toLowerCase();
                          if (norm) seenTeacherNorms.add(norm);
                        });
                      });
                      if (hasFullGrid) {
                        const ensureTeacherOption = (tid, tname) => {
                          const nId = String(tid || "").trim().toLowerCase();
                          const nName = String(tname || "").trim().toLowerCase();
                          if ((nId && seenTeacherNorms.has(nId)) || (nName && seenTeacherNorms.has(nName))) return;
                          const optId = tid || tname;
                          if (!optId) return;
                          teacherOptMap.set(optId, {
                            id: optId,
                            rawId: tid || "",
                            employeeId: tid || "",
                            name: tname || tid || "Assigned Teacher",
                            designation: "",
                            advisoryClass: "None",
                            maxWeeklyHours: 24,
                          });
                          if (nId) seenTeacherNorms.add(nId);
                          if (nName) seenTeacherNorms.add(nName);
                        };
                        assignEntries.forEach(([, cell]) => {
                          if (!cell) return;
                          ensureTeacherOption(cell.teacherId, cell.teacherName);
                          if (Array.isArray(cell.coTeacherIds)) {
                            cell.coTeacherIds.forEach((cid) => ensureTeacherOption(cid, ""));
                          }
                          if (Array.isArray(cell.breakoutAssignments)) {
                            cell.breakoutAssignments.forEach((b) => ensureTeacherOption(b?.teacherId, b?.teacherName));
                          }
                        });
                      }
                      const teacherOptions = Array.from(teacherOptMap.values()).sort((a, b) =>
                        String(a.name).localeCompare(String(b.name))
                      );
                      const activeTeacherObj =
                        teacherOptions.find(
                          (t) =>
                            t.id === inspectScheduleTeacherId ||
                            t.employeeId === inspectScheduleTeacherId ||
                            t.name === inspectScheduleTeacherId
                        ) ||
                        teacherOptions[0] ||
                        null;

                      const matchedMetaSection =
                        levelSectionsList.find((s) => s.id === activeSectionId || s.name === activeSectionObj?.name) ||
                        activeSectionObj;
                      const matchedAdviserFac = levelFacultyList.find(
                        (f) => f?.advisoryClass && activeSectionObj?.name && String(f.advisoryClass).toLowerCase() === String(activeSectionObj.name).toLowerCase()
                      );
                      const sectionAdviserName = matchedAdviserFac?.name || matchedMetaSection?.adviser || "—";

                      const dayMap = inspCfg.dayAssignments || inspCfg.rawConfig?.dayAssignments || {
                        Monday: "regular",
                        Tuesday: "regular",
                        Wednesday: "regular",
                        Thursday: "regular",
                        Friday: "shortened",
                        Saturday: "off",
                        Sunday: "off",
                      };
                      const weekDays = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
                      const activeDays = weekDays.filter((d) => dayMap[d] && dayMap[d] !== "off");
                      const displayDays = activeDays.length > 0 ? activeDays : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
                      const hasShortenedColumn = displayDays.some((d) => dayMap[d] === "shortened");

                      const regTimeline = Array.isArray(inspCfg.scheds) ? inspCfg.scheds : [];
                      const shortTimeline = Array.isArray(inspCfg.shortenedScheds) ? inspCfg.shortenedScheds : [];
                      const regInstr = regTimeline.filter((s) => s.type === "instructional");
                      const shortInstr = shortTimeline.filter((s) => s.type === "instructional");
                      const regBreaks = inspCfg.breaks || inspCfg.rawConfig?.sessions?.regular?.breaks || {};

                      const slotLookup = new Map((pubSched?.slots || []).map((sl) => [String(sl.id), sl]));
                      const maxPeriodCount = pubSched?.periodsPerDay || inspCfg.periodsPerDay || 8;
                      const periodNums = Array.from({ length: maxPeriodCount }, (_, i) => i + 1);

                      const resolveSlotDayAndPeriod = (cell, slotPart) => {
                        const sl = slotLookup.get(slotPart);
                        let d = cell?.day || sl?.day || "";
                        let p = cell?.period ? Number(cell.period) : sl?.period ? Number(sl.period) : null;
                        if (!d || !p) {
                          const low = slotPart.toLowerCase();
                          if (low.includes("mon")) d = "Monday";
                          else if (low.includes("tue")) d = "Tuesday";
                          else if (low.includes("wed")) d = "Wednesday";
                          else if (low.includes("thu")) d = "Thursday";
                          else if (low.includes("fri")) d = "Friday";
                          else if (low.includes("sat")) d = "Saturday";
                          const pm = slotPart.match(/P(\d+)/i) || slotPart.match(/(\d+)$/);
                          if (pm) p = parseInt(pm[1], 10);
                        }
                        return { day: d, period: p };
                      };

                      const resolveSubjectLabel = (cell) => {
                        const matchedSub = schedSubjects.find(
                          (sb) =>
                            sb &&
                            (sb.id === cell.subjectId ||
                              sb.subjectCode === cell.subjectCode ||
                              sb.subjectCode === cell.subjectId)
                        );
                        return cell.subjectName || matchedSub?.subjectName || cell.subjectCode || cell.subjectId || "Subject";
                      };

                      const buildGridForSection = (secObj) => {
                        const map = {};
                        if (!hasFullGrid || !secObj) return map;
                        const sId = secObj.id || "";
                        const sName = secObj.name || "";
                        assignEntries.forEach(([cellKey, cell]) => {
                          const pipeIdx = cellKey.indexOf("|");
                          const secPart = pipeIdx > 0 ? cellKey.slice(0, pipeIdx) : "";
                          const slotPart = pipeIdx > 0 ? cellKey.slice(pipeIdx + 1) : cellKey;
                          if (secPart !== sId && secPart !== sName) return;

                          const { day: d, period: p } = resolveSlotDayAndPeriod(cell, slotPart);
                          if (d && p) {
                            const breakouts = Array.isArray(cell.breakoutAssignments) && cell.breakoutAssignments.length > 0
                              ? cell.breakoutAssignments.map((b) => ({
                                stream: b.stream || "Group",
                                teacher: findTeacherDisplay(b.teacherId, b.teacherName),
                              }))
                              : null;
                            const coNames = Array.isArray(cell.coTeacherIds) && cell.coTeacherIds.length > 0
                              ? [findTeacherDisplay(cell.teacherId, cell.teacherName), ...cell.coTeacherIds.map((id) => findTeacherDisplay(id, ""))]
                              : null;
                            map[`${d}-${p}`] = {
                              subject: resolveSubjectLabel(cell),
                              subline: coNames ? coNames.join(", ") : findTeacherDisplay(cell.teacherId, cell.teacherName),
                              breakouts,
                            };
                          }
                        });
                        return map;
                      };

                      const buildGridForTeacher = (tObj) => {
                        const map = {};
                        let slotCount = 0;
                        if (!hasFullGrid || !tObj) return { map, slotCount };
                        const tKeys = new Set(
                          [tObj.id, tObj.rawId, tObj.employeeId, tObj.name]
                            .map((k) => String(k || "").trim().toLowerCase())
                            .filter(Boolean)
                        );
                        const matchesTeacher = (tid, tname) => {
                          const n1 = String(tid || "").trim().toLowerCase();
                          const n2 = String(tname || "").trim().toLowerCase();
                          return (n1 && tKeys.has(n1)) || (n2 && tKeys.has(n2));
                        };

                        assignEntries.forEach(([cellKey, cell]) => {
                          if (!cell) return;
                          let matched = matchesTeacher(cell.teacherId, cell.teacherName) || matchesTeacher(cell.employeeId, "");
                          let streamLabel = "";
                          if (!matched && Array.isArray(cell.coTeacherIds)) {
                            if (cell.coTeacherIds.some((cid) => matchesTeacher(cid, ""))) {
                              matched = true;
                            }
                          }
                          if (!matched && Array.isArray(cell.breakoutAssignments)) {
                            const bMatch = cell.breakoutAssignments.find((b) => matchesTeacher(b?.teacherId, b?.teacherName));
                            if (bMatch) {
                              matched = true;
                              streamLabel = bMatch.stream || "";
                            }
                          }
                          if (!matched) return;

                          const pipeIdx = cellKey.indexOf("|");
                          const secPart = pipeIdx > 0 ? cellKey.slice(0, pipeIdx) : (cell.sectionId || "");
                          const slotPart = pipeIdx > 0 ? cellKey.slice(pipeIdx + 1) : cellKey;
                          const { day: d, period: p } = resolveSlotDayAndPeriod(cell, slotPart);
                          if (d && p) {
                            slotCount += 1;
                            const subjBase = resolveSubjectLabel(cell);
                            map[`${d}-${p}`] = {
                              subject: streamLabel ? `${subjBase} (${streamLabel})` : subjBase,
                              subline: resolveSectionDisplayName(secPart, cell.sectionName),
                              breakouts: null,
                            };
                          }
                        });
                        return { map, slotCount };
                      };

                      const teacherBuild = isTeacherMode
                        ? buildGridForTeacher(activeTeacherObj)
                        : { map: {}, slotCount: 0 };
                      const gridLookup = isTeacherMode
                        ? teacherBuild.map
                        : buildGridForSection(activeSectionObj);
                      const teacherSlotCount = teacherBuild.slotCount;

                      const teacherPeriodDur = Number(inspCfg.periodDuration) || 60;
                      const teacherWeeklyHours = Math.round(((teacherSlotCount * teacherPeriodDur) / 60) * 10) / 10;

                      const lvlSig = sp.signatoriesByLevel?.[inspectLevel] || sp.signatories || {};
                      const prepList = Array.isArray(lvlSig.preparedBy) ? lvlSig.preparedBy : [];
                      const regBreakById = new Map(regTimeline.filter((s) => s.type === "break").map((s) => [s.period, s]));
                      const shortBreakById = new Map(shortTimeline.filter((s) => s.type === "break").map((s) => [s.period, s]));

                      const formatShortTimeSpan = (item, fallback) => {
                        if (!item) return fallback;
                        if (item.start12 && item.end12) return `${item.start12} – ${item.end12}`;
                        return item.time || fallback;
                      };

                      const handleRunPrint = (batchType = "current") => {
                        const depedSealSvg = archivedPrintRef.current?.querySelector('[data-seal="deped"]')?.innerHTML || "";
                        const schoolSealSvg = archivedPrintRef.current?.querySelector('[data-seal="school"]')?.innerHTML || "";

                        const buildSectionSheet = (secObj) => {
                          const metaSec = levelSectionsList.find((s) => s.id === secObj?.id || s.name === secObj?.name) || secObj;
                          const advFac = levelFacultyList.find(
                            (f) => f?.advisoryClass && secObj?.name && String(f.advisoryClass).toLowerCase() === String(secObj.name).toLowerCase()
                          );
                          const advName = advFac?.name || metaSec?.adviser || "—";
                          const clsTag = metaSec?.cluster || metaSec?.classification;
                          return buildArchivedA4SheetHtml({
                            isTeacher: false,
                            metaLeftHtml: `Section: <strong>${escapePrintHtml(secObj?.name || "")}</strong>${clsTag ? ` (${escapePrintHtml(clsTag)})` : ""}`,
                            metaRightHtml: `Class Adviser: <strong>${escapePrintHtml(advName)}</strong>`,
                            academicYear: inspectingYear.academicYear,
                            inspectLevel,
                            schoolProfile: sp,
                            displayDays,
                            hasShortenedColumn,
                            periodNums,
                            regInstr,
                            shortInstr,
                            regBreaks,
                            regBreakById,
                            shortBreakById,
                            gridLookup: buildGridForSection(secObj),
                            depedSealSvg,
                            schoolSealSvg,
                          });
                        };

                        const buildTeacherSheet = (tObj) => {
                          const { map, slotCount } = buildGridForTeacher(tObj);
                          const tHrs = Math.round(((slotCount * teacherPeriodDur) / 60) * 10) / 10;
                          const tag = tObj?.designation || tObj?.employeeId;
                          const advText = tObj?.advisoryClass && tObj.advisoryClass !== "None" ? tObj.advisoryClass : "None";
                          return buildArchivedA4SheetHtml({
                            isTeacher: true,
                            metaLeftHtml: `Teacher: <strong>${escapePrintHtml(tObj?.name || "—")}</strong>${tag ? ` (${escapePrintHtml(tag)})` : ""}`,
                            metaRightHtml: `Advisory: <strong>${escapePrintHtml(advText)}</strong> • Load: <strong>${tHrs}h / ${tObj?.maxWeeklyHours || 24}h</strong>`,
                            academicYear: inspectingYear.academicYear,
                            inspectLevel,
                            schoolProfile: sp,
                            displayDays,
                            hasShortenedColumn,
                            periodNums,
                            regInstr,
                            shortInstr,
                            regBreaks,
                            regBreakById,
                            shortBreakById,
                            gridLookup: map,
                            depedSealSvg,
                            schoolSealSvg,
                          });
                        };

                        let sheetsHtml = "";
                        let title = "Timetable Export";
                        if (batchType === "current") {
                          sheetsHtml = isTeacherMode ? buildTeacherSheet(activeTeacherObj) : buildSectionSheet(activeSectionObj);
                          title = `${isTeacherMode ? `Teacher Program — ${activeTeacherObj?.name || ""}` : `Classroom Program — ${activeSectionObj?.name || ""}`} (${inspectingYear.academicYear})`;
                        } else if (batchType === "all_mode") {
                          sheetsHtml = isTeacherMode
                            ? teacherOptions.map(buildTeacherSheet).join("\n")
                            : sectionOptions.map(buildSectionSheet).join("\n");
                          title = `All ${isTeacherMode ? "Teacher" : "Class"} Schedules — S.Y. ${inspectingYear.academicYear}`;
                        } else {
                          sheetsHtml = [
                            ...sectionOptions.map(buildSectionSheet),
                            ...teacherOptions.map(buildTeacherSheet),
                          ].join("\n");
                          title = `All Class & Teacher Schedules — S.Y. ${inspectingYear.academicYear}`;
                        }
                        openA4PrintWindow(title, sheetsHtml);
                      };

                      return (
                        <div>
                          <div className="turotugma-no-print" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                            <h4 style={{ margin: 0, fontSize: 14, fontWeight: 800, color: "#1f2c6f" }}>
                              {inspectingYear.isLiveActivePreview ? "Active" : "Archived"} Printable {isTeacherMode ? "Teacher" : "Classroom"} Program ({inspectLevel.toUpperCase()} • S.Y. {inspectingYear.academicYear})
                            </h4>
                            <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                              {hasFullGrid && (
                                <>
                                  <div style={{ display: "inline-flex", background: "#f1f5f9", borderRadius: 7, padding: 2, border: "1px solid #cbd5e1" }}>
                                    {[
                                      { id: "section", label: "Class Schedule" },
                                      { id: "teacher", label: "Teacher Schedule" },
                                    ].map((m) => {
                                      const active = inspectScheduleMode === m.id;
                                      return (
                                        <button
                                          key={m.id}
                                          type="button"
                                          onClick={() => setInspectScheduleMode(m.id)}
                                          style={{
                                            border: "none",
                                            borderRadius: 5,
                                            padding: "4px 10px",
                                            fontSize: 11.5,
                                            fontWeight: 700,
                                            cursor: "pointer",
                                            background: active ? "#1f2c6f" : "transparent",
                                            color: active ? "#ffffff" : "#475569",
                                          }}
                                        >
                                          {m.label}
                                        </button>
                                      );
                                    })}
                                  </div>

                                  {isTeacherMode ? (
                                    <select
                                      value={activeTeacherObj?.id || ""}
                                      onChange={(e) => setInspectScheduleTeacherId(e.target.value)}
                                      style={{
                                        padding: "5px 10px",
                                        borderRadius: 6,
                                        border: "1px solid #cbd5e1",
                                        background: "#ffffff",
                                        color: "#1f2c6f",
                                        fontSize: 11.5,
                                        fontWeight: 700,
                                      }}
                                    >
                                      {teacherOptions.map((tch) => (
                                        <option key={tch.id} value={tch.id}>
                                          {tch.name}
                                        </option>
                                      ))}
                                    </select>
                                  ) : (
                                    <select
                                      value={activeSectionId}
                                      onChange={(e) => setInspectScheduleSectionId(e.target.value)}
                                      style={{
                                        padding: "5px 10px",
                                        borderRadius: 6,
                                        border: "1px solid #cbd5e1",
                                        background: "#ffffff",
                                        color: "#1f2c6f",
                                        fontSize: 11.5,
                                        fontWeight: 700,
                                      }}
                                    >
                                      {sectionOptions.map((sec) => (
                                        <option key={sec.id} value={sec.id}>
                                          {sec.name}
                                        </option>
                                      ))}
                                    </select>
                                  )}

                                  <span style={{ fontSize: 11, fontWeight: 700, color: "#166534", background: "#dcfce7", padding: "3px 8px", borderRadius: 6 }}>
                                    {isTeacherMode ? `${teacherSlotCount} Periods (${teacherWeeklyHours}h/wk)` : `${assignEntries.length} Total Slots`}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => handleRunPrint("current")}
                                    title="Print or Save PDF (A4 Landscape) for this single schedule only"
                                    style={{
                                      padding: "5px 10px",
                                      borderRadius: 6,
                                      border: "none",
                                      background: "#1f2c6f",
                                      color: "#ffffff",
                                      fontSize: 11,
                                      fontWeight: 700,
                                      cursor: "pointer",
                                    }}
                                  >
                                    Print This
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRunPrint("all_mode")}
                                    title={`Print or Save PDF (A4 Landscape) for all ${isTeacherMode ? teacherOptions.length + " Teachers" : sectionOptions.length + " Classes"}`}
                                    style={{
                                      padding: "5px 10px",
                                      borderRadius: 6,
                                      border: "1px solid #c7d2fe",
                                      background: "#eef2ff",
                                      color: "#1f2c6f",
                                      fontSize: 11,
                                      fontWeight: 700,
                                      cursor: "pointer",
                                    }}
                                  >
                                    Print All {isTeacherMode ? `Teachers (${teacherOptions.length})` : `Classes (${sectionOptions.length})`}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRunPrint("all_both")}
                                    title="Print or Save PDF (A4 Landscape) for all Class Schedules and all Teacher Schedules"
                                    style={{
                                      padding: "5px 10px",
                                      borderRadius: 6,
                                      border: "1px solid #cbd5e1",
                                      background: "#ffffff",
                                      color: "#334155",
                                      fontSize: 11,
                                      fontWeight: 700,
                                      cursor: "pointer",
                                    }}
                                  >
                                    Print All (Classes + Teachers)
                                  </button>
                                </>
                              )}
                              {!hasFullGrid && pubSched && (
                                <span style={{ fontSize: 11, fontWeight: 700, color: "#166534", background: "#dcfce7", padding: "2px 8px", borderRadius: 6 }}>
                                  Master Schedule Saved
                                </span>
                              )}
                            </div>
                          </div>

                          {hasFullGrid ? (
                            <div style={{ border: "1px solid #cbd5e1", borderRadius: 10, overflowX: "auto", background: "#ffffff" }}>
                              <div ref={archivedPrintRef} style={{ padding: "18px 22px", minWidth: 720, background: "#ffffff", color: "#000000" }}>
                                {/* Official DepEd Masthead */}
                                <div style={{ textAlign: "center", marginBottom: 10 }}>
                                  <div style={{ display: "flex", justifyContent: "center", marginBottom: 3 }}>
                                    <span data-seal="deped"><DepEdOfficialSeal size={42} /></span>
                                  </div>
                                  <div style={{ fontSize: 12, fontFamily: "'Old English Text MT', 'UnifrakturMaguntia', 'Cloister Black', 'Times New Roman', serif", fontWeight: 700, lineHeight: 1.15 }}>
                                    Republic of the Philippines
                                  </div>
                                  <div style={{ fontSize: 15.5, fontFamily: "'Old English Text MT', 'UnifrakturMaguntia', 'Cloister Black', 'Times New Roman', serif", fontWeight: 800, lineHeight: 1.15 }}>
                                    Department of Education
                                  </div>
                                  {inspectLevel !== "shs" && (
                                    <div style={{ fontSize: 11, fontWeight: 600, marginTop: 2 }}>
                                      {sp.region || "Region II (Cagayan Valley)"}
                                    </div>
                                  )}
                                  <div style={{ fontSize: 11, fontWeight: 600 }}>
                                    {sp.division || "Division of Nueva Vizcaya"} {sp.district ? `• ${sp.district}` : ""}
                                  </div>
                                  <div style={{ fontSize: 13, fontWeight: 800, textTransform: "uppercase", marginTop: 2 }}>
                                    {sp.schoolName || "DIADI NATIONAL HIGH SCHOOL"}
                                  </div>
                                  <div style={{ fontSize: 14, fontWeight: 800, marginTop: 6, letterSpacing: "0.04em" }}>
                                    {isTeacherMode ? "TEACHER CLASS PROGRAM" : "CLASSROOM PROGRAM"}
                                  </div>
                                  <div style={{ fontSize: 11.5, fontWeight: 700, marginTop: 1 }}>
                                    S.Y. {inspectingYear.academicYear}
                                  </div>

                                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8, marginTop: 8, paddingTop: 6, borderTop: "1px solid #cbd5e1", fontSize: 11.5, fontWeight: 700 }}>
                                    {isTeacherMode ? (
                                      <>
                                        <span>
                                          Teacher: <strong style={{ textTransform: "uppercase" }}>{activeTeacherObj?.name || "—"}</strong>
                                          {(activeTeacherObj?.designation || activeTeacherObj?.employeeId)
                                            ? ` (${activeTeacherObj.designation || activeTeacherObj.employeeId})`
                                            : ""}
                                        </span>
                                        <span>
                                          Advisory: <strong>{activeTeacherObj?.advisoryClass && activeTeacherObj.advisoryClass !== "None" ? activeTeacherObj.advisoryClass : "None"}</strong> • Load:{" "}
                                          <strong>{teacherWeeklyHours}h / {activeTeacherObj?.maxWeeklyHours || 24}h</strong>
                                        </span>
                                      </>
                                    ) : (
                                      <>
                                        <span>
                                          Section: <strong style={{ textTransform: "uppercase" }}>{activeSectionObj?.name}</strong>
                                          {(matchedMetaSection?.cluster || matchedMetaSection?.classification) ? ` (${matchedMetaSection.cluster || matchedMetaSection.classification})` : ""}
                                        </span>
                                        <span>
                                          Class Adviser: <strong style={{ textTransform: "uppercase" }}>{sectionAdviserName}</strong>
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>

                                {/* Official DepEd Timetable Table */}
                                <table style={{ width: "100%", borderCollapse: "collapse", border: "2px solid #000000" }}>
                                  <thead>
                                    <tr>
                                      <th
                                        colSpan={hasShortenedColumn ? 2 : 1}
                                        style={{ border: "1px solid #000000", padding: "6px 6px", textAlign: "center", fontWeight: 800, fontSize: 11.5, background: "#8fb6e5", color: "#000000" }}
                                      >
                                        TIME
                                      </th>
                                      {displayDays.map((dayName) => (
                                        <th
                                          key={dayName}
                                          rowSpan={2}
                                          style={{ border: "1px solid #000000", padding: "6px 6px", textAlign: "center", fontWeight: 800, fontSize: 11.5, background: "#8fb6e5", color: "#000000", textTransform: "uppercase" }}
                                        >
                                          {dayName}
                                        </th>
                                      ))}
                                    </tr>
                                    <tr>
                                      <th style={{ border: "1px solid #000000", padding: "4px 6px", fontWeight: 700, fontSize: 10, background: "#8fb6e5", color: "#000000", textAlign: "center" }}>
                                        REGULAR
                                      </th>
                                      {hasShortenedColumn && (
                                        <th style={{ border: "1px solid #000000", padding: "4px 6px", fontWeight: 700, fontSize: 10, background: "#8fb6e5", color: "#000000", textAlign: "center" }}>
                                          SHORTENED
                                        </th>
                                      )}
                                    </tr>
                                  </thead>
                                  <tbody>
                                    <tr>
                                      <td style={{ border: "1px solid #000000", padding: "5px 6px", fontWeight: 700, fontSize: 10.5, textAlign: "center", background: "#f8fafc", whiteSpace: "nowrap" }}>
                                        7:00 – 7:30
                                      </td>
                                      {hasShortenedColumn && (
                                        <td style={{ border: "1px solid #000000", padding: "5px 6px", fontWeight: 700, fontSize: 10.5, textAlign: "center", background: "#f8fafc", whiteSpace: "nowrap" }}>
                                          7:00 – 7:30
                                        </td>
                                      )}
                                      <td
                                        colSpan={displayDays.length}
                                        style={{ border: "1px solid #000000", padding: "6px", background: "#f5b301", color: "#000000", fontWeight: 800, fontSize: 11, textAlign: "center", letterSpacing: 0.8 }}
                                      >
                                        FLAG RAISING CEREMONY (MONDAY)
                                      </td>
                                    </tr>

                                    {periodNums.map((pNum) => {
                                      const rSlot = regInstr.find((s) => Number(s.period) === pNum);
                                      const sSlot = shortInstr.find((s) => Number(s.period) === pNum);
                                      const morningAfter = regBreaks.morning?.enabled !== false ? Number(regBreaks.morning?.afterPeriod || 2) : -1;
                                      const lunchAfter = regBreaks.lunch?.enabled !== false ? Number(regBreaks.lunch?.afterPeriod || 4) : -1;
                                      const afternoonAfter = regBreaks.afternoon?.enabled ? Number(regBreaks.afternoon?.afterPeriod || 6) : -1;

                                      const breakRow = (bKey, labelText, fallbackReg, fallbackShort) => (
                                        <tr>
                                          <td style={{ border: "1px solid #000000", padding: "4px 6px", fontWeight: 700, fontSize: 10, textAlign: "center", background: "#f8fafc", whiteSpace: "nowrap" }}>
                                            {formatShortTimeSpan(regBreakById.get(bKey), fallbackReg)}
                                          </td>
                                          {hasShortenedColumn && (
                                            <td style={{ border: "1px solid #000000", padding: "4px 6px", fontWeight: 700, fontSize: 10, textAlign: "center", background: "#f8fafc", whiteSpace: "nowrap" }}>
                                              {formatShortTimeSpan(shortBreakById.get(bKey), fallbackShort)}
                                            </td>
                                          )}
                                          <td
                                            colSpan={displayDays.length}
                                            style={{ border: "1px solid #000000", padding: "5px", background: "#f5b301", color: "#000000", fontWeight: 800, fontSize: 10.5, textAlign: "center", letterSpacing: 1 }}
                                          >
                                            {labelText}
                                          </td>
                                        </tr>
                                      );

                                      return (
                                        <React.Fragment key={pNum}>
                                          <tr>
                                            <td style={{ border: "1px solid #000000", padding: "7px 6px", fontWeight: 700, fontSize: 10.5, textAlign: "center", background: "#f8fafc", whiteSpace: "nowrap" }}>
                                              {formatShortTimeSpan(rSlot, `Period ${pNum}`)}
                                            </td>
                                            {hasShortenedColumn && (
                                              <td style={{ border: "1px solid #000000", padding: "7px 6px", fontWeight: 700, fontSize: 10.5, textAlign: "center", background: "#f8fafc", whiteSpace: "nowrap" }}>
                                                {sSlot ? formatShortTimeSpan(sSlot, "—") : "—"}
                                              </td>
                                            )}
                                            {displayDays.map((dayName) => {
                                              const entry = gridLookup[`${dayName}-${pNum}`];
                                              return (
                                                <td
                                                  key={dayName}
                                                  style={{ border: "1px solid #000000", padding: "6px 5px", textAlign: "center", verticalAlign: "middle", background: "#ffffff" }}
                                                >
                                                  {entry ? (
                                                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 2 }}>
                                                      <div style={{ fontWeight: 800, fontSize: 11, color: "#000000", textTransform: "uppercase", lineHeight: 1.15 }}>
                                                        {entry.subject}
                                                      </div>
                                                      {entry.breakouts ? (
                                                        <div style={{ fontSize: 8.5, fontWeight: 600, color: "#222222", textTransform: "uppercase", lineHeight: 1.15 }}>
                                                          {entry.breakouts.map((b, bIdx) => (
                                                            <div key={bIdx}><strong>{b.stream}:</strong> {b.teacher}</div>
                                                          ))}
                                                        </div>
                                                      ) : (
                                                        <div style={{ fontSize: 9.5, fontWeight: 600, color: "#222222", textTransform: "uppercase", lineHeight: 1.15 }}>
                                                          {entry.subline}
                                                        </div>
                                                      )}
                                                    </div>
                                                  ) : (
                                                    <span style={{ color: "#94a3b8", fontSize: 10 }}>—</span>
                                                  )}
                                                </td>
                                              );
                                            })}
                                          </tr>
                                          {pNum === morningAfter && breakRow("break-morning", "RECESS / MORNING BREAK", "9:30 – 9:50", "9:00 – 9:15")}
                                          {pNum === lunchAfter && breakRow("break-lunch", "LUNCH BREAK", "11:50 – 12:50", "10:45 – 11:35")}
                                          {pNum === afternoonAfter && breakRow("break-afternoon", "AFTERNOON BREAK", "2:50 – 3:00", "—")}
                                        </React.Fragment>
                                      );
                                    })}

                                    <tr>
                                      <td style={{ border: "1px solid #000000", padding: "5px 6px", fontWeight: 700, fontSize: 10, textAlign: "center", background: "#f8fafc" }}>
                                        END
                                      </td>
                                      {hasShortenedColumn && (
                                        <td style={{ border: "1px solid #000000", padding: "5px 6px", fontWeight: 700, fontSize: 10, textAlign: "center", background: "#f8fafc" }}>
                                          END
                                        </td>
                                      )}
                                      <td
                                        colSpan={displayDays.length}
                                        style={{ border: "1px solid #000000", padding: "6px", background: "#f5b301", color: "#000000", fontWeight: 800, fontSize: 11, textAlign: "center", letterSpacing: 1 }}
                                      >
                                        ROOM MAINTENANCE & ZONE IMPROVEMENT
                                      </td>
                                    </tr>
                                  </tbody>
                                </table>

                                {/* Official DepEd 2-Row Signatories Block */}
                                <div style={{ marginTop: 10, paddingTop: 8, borderTop: "1px solid #cbd5e1", fontSize: 10 }}>
                                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, marginBottom: 8 }}>
                                    <div style={{ flex: 1 }}>
                                      <div style={{ fontWeight: 700, color: "#111111", marginBottom: 4 }}>Prepared by:</div>
                                      <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.max(1, prepList.length)}, 1fr)`, gap: 8, textAlign: "center" }}>
                                        {prepList.length > 0 ? (
                                          prepList.map((p, pIdx) => (
                                            <div key={pIdx}>
                                              <div style={{ fontWeight: 800, textTransform: "uppercase", textDecoration: "underline", fontSize: 9.5, lineHeight: 1.15 }}>{p.name}</div>
                                              <div style={{ fontSize: 8.5, fontWeight: 600, color: "#334155", marginTop: 2 }}>{p.title}</div>
                                            </div>
                                          ))
                                        ) : (
                                          <div>—</div>
                                        )}
                                      </div>
                                    </div>
                                    <div style={{ width: 205, flexShrink: 0, textAlign: "center" }}>
                                      <div style={{ fontWeight: 700, color: "#111111", marginBottom: 4, textAlign: "left" }}>Conformed:</div>
                                      <div style={{ fontWeight: 800, textTransform: "uppercase", textDecoration: "underline", fontSize: 9.5, lineHeight: 1.15 }}>{lvlSig.conformed?.name || "—"}</div>
                                      <div style={{ fontSize: 8.5, fontWeight: 600, color: "#334155", marginTop: 2 }}>{lvlSig.conformed?.title || ""}</div>
                                    </div>
                                  </div>
                                  <div style={{ display: "flex", justifyContent: "space-around", alignItems: "flex-start", gap: 24, marginTop: 4 }}>
                                    <div style={{ textAlign: "center", minWidth: 195 }}>
                                      <div style={{ fontWeight: 700, color: "#111111", marginBottom: 4 }}>Recommending Approval:</div>
                                      <div style={{ fontWeight: 800, textTransform: "uppercase", textDecoration: "underline", fontSize: 9.5, lineHeight: 1.15 }}>{lvlSig.recommendingApproval?.name || sp.schoolHeadName || "—"}</div>
                                      <div style={{ fontSize: 8.5, fontWeight: 600, color: "#334155", marginTop: 2 }}>{lvlSig.recommendingApproval?.title || sp.schoolHeadTitle || ""}</div>
                                    </div>
                                    <div style={{ textAlign: "center", minWidth: 195 }}>
                                      <div style={{ fontWeight: 700, color: "#111111", marginBottom: 4 }}>Approved:</div>
                                      <div style={{ fontWeight: 800, textTransform: "uppercase", textDecoration: "underline", fontSize: 9.5, lineHeight: 1.15 }}>{lvlSig.approved?.name || "—"}</div>
                                      <div style={{ fontSize: 8.5, fontWeight: 600, color: "#334155", marginTop: 2 }}>{lvlSig.approved?.title || ""}</div>
                                    </div>
                                  </div>
                                </div>

                                <div style={{ marginTop: 8, paddingTop: 5, borderTop: "1.2px solid #000000", display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 9, color: "#334155" }}>
                                  <span>{sp.address || "Poblacion, Diadi, Nueva Vizcaya"} {sp.email ? `• ${sp.email}` : ""}</span>
                                  <span data-seal="school"><SchoolOfficialSeal size={30} schoolName={sp.schoolName} /></span>
                                </div>
                              </div>
                            </div>
                          ) : (
                            <div style={{ border: "1px solid #e2e8f0", borderRadius: 8, overflow: "hidden" }}>
                              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                                <thead>
                                  <tr style={{ background: "#f1f5f9", textAlign: "left", color: "#475569" }}>
                                    <th style={{ padding: "8px 12px" }}>Day</th>
                                    <th style={{ padding: "8px 12px" }}>Period</th>
                                    <th style={{ padding: "8px 12px" }}>Time Span</th>
                                    <th style={{ padding: "8px 12px" }}>Subject</th>
                                    <th style={{ padding: "8px 12px" }}>Assigned Teacher</th>
                                    <th style={{ padding: "8px 12px" }}>Class Section</th>
                                  </tr>
                                </thead>
                                <tbody>
                                  {(pubSched?.timetableSnippet || []).length > 0 ? (
                                    (pubSched?.timetableSnippet || []).map((item, idx) => (
                                      <tr key={idx} style={{ borderBottom: "1px solid #f1f5f9" }}>
                                        <td style={{ padding: "8px 12px", fontWeight: 700 }}>{item.day}</td>
                                        <td style={{ padding: "8px 12px" }}>Period {item.period}</td>
                                        <td style={{ padding: "8px 12px", color: "#64748b" }}>{item.time}</td>
                                        <td style={{ padding: "8px 12px", fontWeight: 700, color: "#1e40af" }}>{item.subject}</td>
                                        <td style={{ padding: "8px 12px", color: "#166534" }}>{item.teacher}</td>
                                        <td style={{ padding: "8px 12px", fontWeight: 600 }}>{item.section}</td>
                                      </tr>
                                    ))
                                  ) : (
                                    <tr>
                                      <td colSpan={6} style={{ padding: "14px 12px", textAlign: "center", color: "#64748b" }}>
                                        {pubSched
                                          ? "Published timetable stored without per-slot grid entries."
                                          : "No published timetable was recorded for this level in this school year."}
                                      </td>
                                    </tr>
                                  )}
                                </tbody>
                              </table>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Complete Saved Scheduling Configurations & Constraints */}
                    {(inspectSubTab === "overview" || inspectSubTab === "schedules") && (() => {
                      const inspCfg = inspectingYear[inspectLevel]?.config || {};
                      const rawCfg = inspCfg.rawConfig || {};
                      const regBreaks = rawCfg?.sessions?.regular?.breaks || inspCfg.breaks || {};
                      const shortBreaks = rawCfg?.sessions?.shortened?.breaks || inspCfg.shortenedBreaks || regBreaks;
                      const constraints = rawCfg.constraints || inspCfg.constraints || {};
                      const dayAssignments = rawCfg.dayAssignments || inspCfg.dayAssignments || {};
                      const sp = inspectingYear.schoolProfile || {};

                      const formatBreakSummary = (bMap, defMorning = 20, defLunch = 60, defAft = 10) =>
                        [
                          bMap?.morning?.enabled !== false ? `Recess ${bMap?.morning?.duration || defMorning}m (after P${bMap?.morning?.afterPeriod || 2})` : null,
                          bMap?.lunch?.enabled !== false ? `Lunch ${bMap?.lunch?.duration || defLunch}m (after P${bMap?.lunch?.afterPeriod || 4})` : null,
                          bMap?.afternoon?.enabled ? `Afternoon ${bMap?.afternoon?.duration || defAft}m (after P${bMap?.afternoon?.afterPeriod || 6})` : null,
                        ].filter(Boolean).join(", ") || "No breaks enabled";

                      return (
                        <div>
                          <h4 style={{ margin: "0 0 8px", fontSize: 14, fontWeight: 800, color: "#1f2c6f" }}>
                            {inspectLevel.toUpperCase()} Complete Saved Scheduling Configurations
                          </h4>
                          <div style={{ background: "#f8fafc", padding: 14, borderRadius: 8, border: "1px solid #e2e8f0", display: "flex", flexDirection: "column", gap: 12 }}>
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 10, fontSize: 12 }}>
                              <div style={{ background: "#ffffff", padding: "8px 10px", borderRadius: 6, border: "1px solid #e2e8f0" }}>
                                <span style={{ color: "#64748b", display: "block" }}>Operating Hours & Shift Mode</span>
                                <strong style={{ color: "#1e293b" }}>
                                  {inspCfg.schoolStartTime || "07:30"} – {inspCfg.schoolEndTime || "16:50"} • {sp.shiftMode === "double_shift" ? "Double Shift" : "Single Shift"}
                                </strong>
                              </div>
                              <div style={{ background: "#ffffff", padding: "8px 10px", borderRadius: 6, border: "1px solid #e2e8f0" }}>
                                <span style={{ color: "#64748b", display: "block" }}>Regular Session</span>
                                <strong style={{ color: "#1e293b" }}>
                                  {rawCfg?.sessions?.regular?.duration || inspCfg.periodDuration || 60}m × {rawCfg?.sessions?.regular?.manualPeriodCount || inspCfg.periodsPerDay || 8} periods/day
                                </strong>
                                <div style={{ fontSize: 10.5, color: "#64748b", marginTop: 2 }}>{formatBreakSummary(regBreaks)}</div>
                              </div>
                              <div style={{ background: "#ffffff", padding: "8px 10px", borderRadius: 6, border: "1px solid #e2e8f0" }}>
                                <span style={{ color: "#64748b", display: "block" }}>Shortened Session</span>
                                <strong style={{ color: "#1e293b" }}>
                                  {rawCfg?.sessions?.shortened?.duration || inspCfg.shortenedDuration || 45}m × {rawCfg?.sessions?.shortened?.manualPeriodCount || inspCfg.shortenedPeriodsPerDay || 6} periods/day
                                </strong>
                                <div style={{ fontSize: 10.5, color: "#64748b", marginTop: 2 }}>{formatBreakSummary(shortBreaks, 15, 50, 10)}</div>
                              </div>
                            </div>

                            {/* Day Assignments Mon-Sun */}
                            {Object.keys(dayAssignments).length > 0 && (
                              <div style={{ borderTop: "1px dashed #cbd5e1", paddingTop: 10 }}>
                                <span style={{ fontSize: 11.5, fontWeight: 700, color: "#334155", display: "block", marginBottom: 6 }}>
                                  Day Assignments (Monday – Sunday):
                                </span>
                                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                                  {["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"].map((d) => {
                                    const mode = dayAssignments[d] || "off";
                                    const badgeStyle =
                                      mode === "regular"
                                        ? { bg: "#eef2ff", color: "#1e40af", border: "#c7d2fe" }
                                        : mode === "shortened"
                                          ? { bg: "#fef3c7", color: "#92400e", border: "#fde68a" }
                                          : { bg: "#f1f5f9", color: "#64748b", border: "#e2e8f0" };
                                    return (
                                      <span
                                        key={d}
                                        style={{ fontSize: 10.5, fontWeight: 700, padding: "3px 8px", borderRadius: 6, background: badgeStyle.bg, color: badgeStyle.color, border: `1px solid ${badgeStyle.border}` }}
                                      >
                                        {d.slice(0, 3)}: {mode.toUpperCase()}
                                      </span>
                                    );
                                  })}
                                </div>
                              </div>
                            )}

                            {/* Scheduling Constraints & Policies */}
                            <div style={{ borderTop: "1px dashed #cbd5e1", paddingTop: 10 }}>
                              <span style={{ fontSize: 11.5, fontWeight: 700, color: "#334155", display: "block", marginBottom: 6 }}>
                                Saved Scheduling Constraints & Solver Policies:
                              </span>
                              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(195px, 1fr))", gap: 8, fontSize: 11 }}>
                                <div style={{ background: "#ffffff", padding: "6px 9px", borderRadius: 6, border: "1px solid #e2e8f0" }}>
                                  <strong>Assignment Policy:</strong> {constraints.teacherAssignmentPolicy || "consolidated_balanced"}
                                </div>
                                <div style={{ background: "#ffffff", padding: "6px 9px", borderRadius: 6, border: "1px solid #e2e8f0" }}>
                                  <strong>Max Teaching Load:</strong> {constraints.enforceMaxLoadCap !== false ? `${constraints.maxTeachingLoadCap || 24}h/wk` : "Disabled"}
                                </div>
                                <div style={{ background: "#ffffff", padding: "6px 9px", borderRadius: 6, border: "1px solid #e2e8f0" }}>
                                  <strong>DO 005 Credits:</strong> {constraints.applyDO005AdvisoryAncillaryCredits !== false ? "Enabled" : "Disabled"}
                                </div>
                                <div style={{ background: "#ffffff", padding: "6px 9px", borderRadius: 6, border: "1px solid #e2e8f0" }}>
                                  <strong>Max Subject Preps:</strong> {constraints.enforceMaxPreparations !== false ? `${constraints.maxDistinctPreparations || 3} distinct` : "Disabled"}
                                </div>
                                <div style={{ background: "#ffffff", padding: "6px 9px", borderRadius: 6, border: "1px solid #e2e8f0" }}>
                                  <strong>Flag Ceremony:</strong> {constraints.flagCeremonyDay || "Monday"} • P{constraints.flagCeremonyPeriod || 1}
                                </div>
                                <div style={{ background: "#ffffff", padding: "6px 9px", borderRadius: 6, border: "1px solid #e2e8f0" }}>
                                  <strong>Rule Toggles:</strong>{" "}
                                  {[
                                    constraints.enforceNoDoubleBooking !== false ? "No Double-Book" : null,
                                    constraints.enforceUnavailablePeriods !== false ? "Teacher Blocks" : null,
                                    constraints.enforceExpertiseAndGradeMatch !== false ? "Expertise Match" : null,
                                    constraints.enforceFixedPeriods !== false ? "Fixed Slots" : null,
                                    constraints.enforceStudentCoreBalance !== false ? "Core Balance" : null,
                                  ].filter(Boolean).join(" • ")}
                                </div>
                              </div>
                            </div>

                            {Array.isArray(inspCfg.scheds) && (
                              <div style={{ borderTop: "1px dashed #cbd5e1", paddingTop: 10 }}>
                                <span style={{ fontSize: 11.5, fontWeight: 700, color: "#334155", display: "block", marginBottom: 6 }}>
                                  Regular Daily Schedules Timeline:
                                </span>
                                <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                                  {inspCfg.scheds.map((s, sIdx) => (
                                    <div
                                      key={sIdx}
                                      style={{
                                        fontSize: 10.5,
                                        padding: "4px 8px",
                                        borderRadius: 6,
                                        background: s.type === "break" ? "#fef3c7" : "#e0e7ff",
                                        color: s.type === "break" ? "#92400e" : "#1e40af",
                                        fontWeight: 700,
                                        border: s.type === "break" ? "1px solid #fde68a" : "1px solid #c7d2fe",
                                      }}
                                    >
                                      {s.label}: {s.time}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })()}

                    {/* OTHER INFOS: Section Naming Themes Library (Scheme Data), Signatories & Teacher Restrictions */}
                    {(inspectSubTab === "overview" || inspectSubTab === "other") && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                        {/* Section Naming Themes Vocabulary Library */}
                        <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 14 }}>
                          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                            <div>
                              <h4 style={{ margin: 0, fontSize: 13.5, fontWeight: 800, color: "#1f2c6f" }}>
                                Section Naming Themes Library (Saved Scheme Data)
                              </h4>
                              <div style={{ fontSize: 11, color: "#64748b", marginTop: 2 }}>
                                Full reusable naming schemes and section vocabularies archived for this school year.
                              </div>
                            </div>
                            <span style={{ fontSize: 11, fontWeight: 700, color: "#4338ca", background: "#eef2ff", padding: "2px 8px", borderRadius: 6 }}>
                              {Object.keys(inspectingYear.namingSchemes || {}).length} Themes Saved
                            </span>
                          </div>

                          {Object.keys(inspectingYear.namingSchemes || {}).length > 0 ? (
                            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 10 }}>
                              {Object.entries(inspectingYear.namingSchemes || {}).map(([schemeName, words]) => (
                                <div key={schemeName} style={{ background: "#ffffff", border: "1px solid #e2e8f0", borderRadius: 8, padding: "10px 12px" }}>
                                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                                    <span style={{ fontSize: 12, fontWeight: 800, color: "#1f2c6f" }}>{schemeName}</span>
                                    <span style={{ fontSize: 10.5, fontWeight: 700, color: "#475569", background: "#f1f5f9", padding: "1px 6px", borderRadius: 4 }}>
                                      {Array.isArray(words) ? words.length : 0} names
                                    </span>
                                  </div>
                                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                                    {(Array.isArray(words) ? words : []).map((w, wIdx) => (
                                      <span key={wIdx} style={{ fontSize: 10.5, padding: "2px 6px", borderRadius: 4, background: "#f8fafc", border: "1px solid #e2e8f0", color: "#334155", fontWeight: 600 }}>
                                        {w}
                                      </span>
                                    ))}
                                  </div>
                                </div>
                              ))}
                            </div>
                          ) : (
                            <div style={{ fontSize: 12, color: "#64748b" }}>
                              No custom naming scheme library recorded for this snapshot.
                            </div>
                          )}
                        </div>

                        {/* Archived School Profile & Signatories */}
                        {inspectingYear.schoolProfile && (
                          <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 14 }}>
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
                              <h4 style={{ margin: 0, fontSize: 13.5, fontWeight: 800, color: "#1f2c6f" }}>
                                Archived School Profile & Approval Signatories
                              </h4>
                              <span style={{ fontSize: 11, fontWeight: 700, color: "#475569" }}>
                                {inspectingYear.schoolProfile.schoolName || "Diadi National High School"}
                                {inspectingYear.schoolProfile.schoolId ? ` (ID: ${inspectingYear.schoolProfile.schoolId})` : ""}
                              </span>
                            </div>
                            {(() => {
                              const sp = inspectingYear.schoolProfile;
                              const lvlSig = sp.signatoriesByLevel?.[inspectLevel] || sp.signatories || {};
                              const prepNames = Array.isArray(lvlSig.preparedBy)
                                ? lvlSig.preparedBy.map((p) => p?.name).filter(Boolean).join(", ")
                                : "";
                              return (
                                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 10, fontSize: 11.5 }}>
                                  <div style={{ background: "#ffffff", padding: "8px 10px", borderRadius: 6, border: "1px solid #e2e8f0" }}>
                                    <span style={{ color: "#64748b", display: "block" }}>School Head / Principal</span>
                                    <strong style={{ color: "#1e293b" }}>{sp.schoolHeadName || lvlSig.recommendingApproval?.name || "—"}</strong>
                                  </div>
                                  <div style={{ background: "#ffffff", padding: "8px 10px", borderRadius: 6, border: "1px solid #e2e8f0" }}>
                                    <span style={{ color: "#64748b", display: "block" }}>Conformed / Reviewed By</span>
                                    <strong style={{ color: "#1e293b" }}>{lvlSig.conformed?.name || "—"}</strong>
                                  </div>
                                  <div style={{ background: "#ffffff", padding: "8px 10px", borderRadius: 6, border: "1px solid #e2e8f0" }}>
                                    <span style={{ color: "#64748b", display: "block" }}>Approving Authority</span>
                                    <strong style={{ color: "#1e293b" }}>{lvlSig.approved?.name || "—"}</strong>
                                  </div>
                                  <div style={{ background: "#ffffff", padding: "8px 10px", borderRadius: 6, border: "1px solid #e2e8f0" }}>
                                    <span style={{ color: "#64748b", display: "block" }}>Prepared By ({inspectLevel.toUpperCase()})</span>
                                    <strong style={{ color: "#1e293b" }}>{prepNames || "—"}</strong>
                                  </div>
                                </div>
                              );
                            })()}
                          </div>
                        )}

                        {/* Teacher Unavailable Periods Summary */}
                        <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 14 }}>
                          <h4 style={{ margin: "0 0 6px", fontSize: 13.5, fontWeight: 800, color: "#1f2c6f" }}>
                            Faculty Scheduling Restrictions & Unavailable Periods
                          </h4>
                          {(() => {
                            const unavailObj = inspectingYear.unavailablePeriods || {};
                            const entries = Object.entries(unavailObj).filter(([, list]) => Array.isArray(list) && list.length > 0);
                            if (entries.length === 0) {
                              return (
                                <div style={{ fontSize: 12, color: "#64748b" }}>
                                  No blocked teacher-period restrictions recorded for this school year (all faculty open for full bell window).
                                </div>
                              );
                            }
                            const facList = inspectingYear[inspectLevel]?.faculty || [];
                            return (
                              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                                {entries.map(([tid, slotsArr]) => {
                                  const fac = facList.find((f) => f.id === tid || f.employeeId === tid);
                                  return (
                                    <span key={tid} style={{ fontSize: 11, fontWeight: 600, padding: "4px 9px", borderRadius: 6, background: "#ffffff", border: "1px solid #cbd5e1", color: "#334155" }}>
                                      <strong>{fac?.name || tid}:</strong> {slotsArr.length} blocked slot{slotsArr.length === 1 ? "" : "s"}
                                    </span>
                                  );
                                })}
                              </div>
                            );
                          })()}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Modal Footer */}
                  <div style={{ padding: "14px 22px", background: "#f8fafc", borderTop: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <button
                      type="button"
                      onClick={() => setInspectingYear(null)}
                      style={{ padding: "8px 16px", borderRadius: 6, border: "1px solid #cbd5e1", background: "#ffffff", color: "#475569", fontWeight: 600, fontSize: 12, cursor: "pointer" }}
                    >
                      Close
                    </button>

                    {!inspectingYear.isLiveActivePreview && (
                      <div style={{ display: "flex", gap: 8 }}>
                        <button
                          type="button"
                          onClick={() => {
                            const targetYear = inspectingYear;
                            setInspectingYear(null);
                            setReuseModalYear(targetYear);
                            setReuseTargetLevel(inspectLevel);
                            setReuseOptions({ sections: true, themes: true, subjects: true, faculty: true, ancillaries: true, configs: true, schedules: true });
                          }}
                          style={{
                            padding: "8px 16px",
                            borderRadius: 6,
                            border: "none",
                            background: "#1f2c6f",
                            color: "#ffffff",
                            fontWeight: 700,
                            fontSize: 12,
                            cursor: "pointer",
                          }}
                        >
                          Reuse This Year&apos;s Data ({inspectLevel.toUpperCase()})
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* MODAL 2: REUSE DATA CONFIRMATION MODAL */}
            {reuseModalYear && (
              <div
                style={{
                  position: "fixed",
                  inset: 0,
                  background: "rgba(15, 23, 42, 0.6)",
                  backdropFilter: "blur(4px)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  zIndex: 9999,
                  padding: 16,
                }}
                onClick={() => setReuseModalYear(null)}
              >
                <div
                  style={{
                    background: "#ffffff",
                    borderRadius: 16,
                    maxWidth: 600,
                    width: "100%",
                    boxShadow: "0 20px 40px rgba(0,0,0,0.25)",
                    overflow: "hidden",
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Header */}
                  <div style={{ padding: "18px 22px", background: "#3B4197", color: "#ffffff" }}>
                    <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
                      Selective Data Reuse from {reuseModalYear.label}
                    </h3>
                    <p style={{ margin: "4px 0 0", fontSize: 12, color: "#bfdbfe" }}>
                      Pick and choose which archived datasets to import into active S.Y. {profile.academicYear || "2026-2027"}.
                    </p>
                  </div>

                  {/* Body */}
                  <div style={{ padding: 22, display: "flex", flexDirection: "column", gap: 16 }}>
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 700, color: "#334155", display: "block", marginBottom: 6 }}>
                        Apply to Academic Level:
                      </label>
                      <div style={{ display: "grid", gridTemplateColumns: (!profile.offeredLevels || profile.offeredLevels === "both") ? "repeat(3, 1fr)" : "1fr", gap: 8 }}>
                        {[
                          { id: "both", label: "Both JHS & SHS" },
                          { id: "jhs", label: "JHS Only" },
                          { id: "shs", label: "SHS Only" },
                        ]
                          .filter((lvl) => {
                            if (profile.offeredLevels === "jhs_only") return lvl.id === "jhs";
                            if (profile.offeredLevels === "shs_only") return lvl.id === "shs";
                            return true;
                          })
                          .map((lvl) => {
                            const active = reuseTargetLevel === lvl.id;
                            return (
                              <button
                                key={lvl.id}
                                type="button"
                                onClick={() => setReuseTargetLevel(lvl.id)}
                                style={{
                                  padding: "8px 6px",
                                  borderRadius: 6,
                                  border: active ? "2px solid #3B4197" : "1px solid #cbd5e1",
                                  background: active ? "#eef2ff" : "#ffffff",
                                  color: active ? "#3B4197" : "#475569",
                                  fontSize: 11.5,
                                  fontWeight: active ? 800 : 600,
                                  cursor: "pointer",
                                }}
                              >
                                {lvl.label}
                              </button>
                            );
                          })}
                      </div>
                    </div>

                    <div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                        <label style={{ fontSize: 12, fontWeight: 700, color: "#334155" }}>
                          Select Archive Categories to Copy:
                        </label>
                        <div style={{ display: "flex", gap: 8 }}>
                          <button
                            type="button"
                            onClick={() => setReuseOptions({ sections: true, themes: true, subjects: true, faculty: true, ancillaries: true, configs: true, schedules: false })}
                            style={{ fontSize: 11, fontWeight: 700, color: "#3B4197", background: "none", border: "none", cursor: "pointer", padding: 0 }}
                          >
                            Setup Only (No Schedule)
                          </button>
                          <span style={{ color: "#cbd5e1" }}>|</span>
                          <button
                            type="button"
                            onClick={() => setReuseOptions({ sections: true, themes: true, subjects: true, faculty: true, ancillaries: true, configs: true, schedules: true })}
                            style={{ fontSize: 11, fontWeight: 700, color: "#166534", background: "none", border: "none", cursor: "pointer", padding: 0 }}
                          >
                            Select All
                          </button>
                        </div>
                      </div>

                      <div style={{ display: "flex", flexDirection: "column", gap: 8, background: "#f8fafc", padding: 12, borderRadius: 8, border: "1px solid #e2e8f0" }}>
                        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "#1e293b", cursor: "pointer" }}>
                          <input
                            type="checkbox"
                            checked={reuseOptions.sections}
                            onChange={(e) => setReuseOptions((prev) => ({ ...prev, sections: e.target.checked }))}
                          />
                          <span>
                            <strong>Grades & Section Structures</strong> (copies grade allocations, section names, and tracks)
                          </span>
                        </label>

                        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "#1e293b", cursor: "pointer" }}>
                          <input
                            type="checkbox"
                            checked={reuseOptions.themes}
                            onChange={(e) => setReuseOptions((prev) => ({ ...prev, themes: e.target.checked }))}
                          />
                          <span>
                            <strong>Section Naming Themes & Vocabulary</strong> (restores grade-level naming themes like Gems, Native Trees, Core Values)
                          </span>
                        </label>

                        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "#1e293b", cursor: "pointer" }}>
                          <input
                            type="checkbox"
                            checked={reuseOptions.subjects}
                            onChange={(e) => setReuseOptions((prev) => ({ ...prev, subjects: e.target.checked }))}
                          />
                          <span>
                            <strong>Subjects & Curriculum Catalog</strong> (copies Core, Applied, and Specialized subjects and weekly hours)
                          </span>
                        </label>

                        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "#1e293b", cursor: "pointer" }}>
                          <input
                            type="checkbox"
                            checked={reuseOptions.faculty}
                            onChange={(e) => setReuseOptions((prev) => ({ ...prev, faculty: e.target.checked }))}
                          />
                          <span>
                            <strong>Teachers & Faculty Roster</strong> (copies teacher profiles, ranks, and majors)
                          </span>
                        </label>

                        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: reuseOptions.faculty ? "#1e293b" : "#94a3b8", cursor: reuseOptions.faculty ? "pointer" : "not-allowed" }}>
                          <input
                            type="checkbox"
                            disabled={!reuseOptions.faculty}
                            checked={Boolean(reuseOptions.faculty && reuseOptions.ancillaries)}
                            onChange={(e) => setReuseOptions((prev) => ({ ...prev, ancillaries: e.target.checked }))}
                          />
                          <span>
                            <strong>Ancillary Duties & Advisory Assignments</strong>{" "}
                            {reuseOptions.faculty
                              ? "(copies class advisers and committee coordinators)"
                              : "(Requires Teachers & Faculty Roster)"}
                          </span>
                        </label>

                        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "#1e293b", cursor: "pointer" }}>
                          <input
                            type="checkbox"
                            checked={reuseOptions.configs}
                            onChange={(e) => setReuseOptions((prev) => ({ ...prev, configs: e.target.checked }))}
                          />
                          <span>
                            <strong>Scheduling Configurations & Bell Timings</strong> (copies 60m bell schedules, periods, and break hours)
                          </span>
                        </label>

                        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, color: "#1e293b", cursor: "pointer" }}>
                          <input
                            type="checkbox"
                            checked={reuseOptions.schedules}
                            onChange={(e) => setReuseOptions((prev) => ({ ...prev, schedules: e.target.checked }))}
                          />
                          <span>
                            <strong>Published Master Schedules</strong> (restores complete published timetable into active system)
                          </span>
                        </label>
                      </div>
                    </div>

                    <div style={{ padding: "10px 12px", background: "#fef3c7", border: "1px solid #fde68a", borderRadius: 8, fontSize: 11.5, color: "#92400e" }}>
                      Notice: Carrying over data will import these selected categories into your active system for S.Y. {profile.academicYear}.
                    </div>
                    {confirmFullRollover && (
                      <div style={{ padding: "10px 12px", background: "#fef2f2", border: "1px solid #fecaca", borderRadius: 8, fontSize: 11.5, color: "#991b1b", fontWeight: 600 }}>
                        Confirm Full Rollover ({(profile.offeredLevels === "jhs_only" ? "JHS" : profile.offeredLevels === "shs_only" ? "SHS" : reuseTargetLevel).toUpperCase()}): This will overwrite active sections, subjects, faculty, bell configs, and published schedules with S.Y. {reuseModalYear.academicYear} data.
                      </div>
                    )}
                  </div>

                  {/* Footer */}
                  {(() => {
                    const hasAnyReuseCategory = Boolean(
                      reuseOptions.sections ||
                      reuseOptions.themes ||
                      reuseOptions.subjects ||
                      reuseOptions.faculty ||
                      reuseOptions.configs ||
                      reuseOptions.schedules
                    );
                    return (
                      <div style={{ padding: "14px 22px", background: "#f8fafc", borderTop: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                        <button
                          type="button"
                          onClick={() => setReuseModalYear(null)}
                          style={{ padding: "8px 16px", borderRadius: 6, border: "1px solid #cbd5e1", background: "#ffffff", color: "#475569", fontWeight: 600, fontSize: 12, cursor: "pointer" }}
                        >
                          Cancel
                        </button>

                        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          {!confirmFullRollover ? (
                            <button
                              type="button"
                              onClick={() => setConfirmFullRollover(true)}
                              style={{
                                padding: "8px 14px",
                                borderRadius: 6,
                                border: "1px solid #16a34a",
                                background: "#f0fdf4",
                                color: "#166534",
                                fontWeight: 700,
                                fontSize: 12,
                                cursor: "pointer",
                              }}
                              title="Perform a complete one-step rollover of all data"
                            >
                              Full Rollover
                            </button>
                          ) : (
                            <>
                              <button
                                type="button"
                                onClick={() => setConfirmFullRollover(false)}
                                style={{
                                  padding: "8px 12px",
                                  borderRadius: 6,
                                  border: "1px solid #cbd5e1",
                                  background: "#ffffff",
                                  color: "#475569",
                                  fontWeight: 700,
                                  fontSize: 12,
                                  cursor: "pointer",
                                }}
                              >
                                Back
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  handleFullRollover(reuseModalYear);
                                  setConfirmFullRollover(false);
                                  setReuseModalYear(null);
                                }}
                                style={{
                                  padding: "8px 14px",
                                  borderRadius: 6,
                                  border: "none",
                                  background: "#dc2626",
                                  color: "#ffffff",
                                  fontWeight: 800,
                                  fontSize: 12,
                                  cursor: "pointer",
                                }}
                              >
                                Confirm Full Rollover
                              </button>
                            </>
                          )}

                          <button
                            type="button"
                            disabled={!hasAnyReuseCategory}
                            onClick={handleExecuteReuse}
                            style={{
                              padding: "8px 16px",
                              borderRadius: 6,
                              border: "none",
                              background: hasAnyReuseCategory ? "linear-gradient(135deg, #3B4197 0%, #2563eb 100%)" : "#94a3b8",
                              color: "#ffffff",
                              fontWeight: 700,
                              fontSize: 12,
                              cursor: hasAnyReuseCategory ? "pointer" : "not-allowed",
                            }}
                          >
                            Import Selected Data
                          </button>
                        </div>
                      </div>
                    );
                  })()}
                </div>
              </div>
            )}

            {/* MODAL 3: START NEXT SCHOOL YEAR / ROLLOVER WIZARD */}
            {newYearModalOpen && (
              <div
                style={{
                  position: "fixed",
                  inset: 0,
                  background: "rgba(15, 23, 42, 0.6)",
                  backdropFilter: "blur(4px)",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  zIndex: 9999,
                  padding: 16,
                }}
                onClick={() => setNewYearModalOpen(false)}
              >
                <div
                  style={{
                    background: "#ffffff",
                    borderRadius: 16,
                    maxWidth: 660,
                    width: "100%",
                    maxHeight: "92vh",
                    overflow: "hidden",
                    display: "flex",
                    flexDirection: "column",
                    boxShadow: "0 20px 40px rgba(0,0,0,0.25)",
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  {/* Header */}
                  <div style={{ padding: "18px 24px", background: "#3B4197", color: "#ffffff", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <div>
                      <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
                        Start Next School Year & Archive S.Y. {profile.academicYear || "2026-2027"}
                      </h3>
                      <p style={{ margin: "4px 0 0", fontSize: 12, color: "#bfdbfe" }}>
                        Snapshots current active records into Historical Archives and initializes the upcoming school year.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setNewYearModalOpen(false)}
                      style={{ background: "transparent", border: "none", color: "#ffffff", fontSize: 22, cursor: "pointer", padding: 4 }}
                    >
                      ×
                    </button>
                  </div>

                  {/* Body */}
                  <div style={{ padding: 22, overflowY: "auto", display: "flex", flexDirection: "column", gap: 16 }}>
                    {/* Step 1: Snapshot Preview */}
                    <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 10, padding: 14 }}>
                      <div style={{ fontSize: 11.5, fontWeight: 800, color: "#1f2c6f", textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 8 }}>
                        Step 1: Automatic Archive Snapshot of S.Y. {profile.academicYear || "2026-2027"}
                      </div>
                      <p style={{ margin: "0 0 10px", fontSize: 12, color: "#475569", lineHeight: 1.45 }}>
                        Before transitioning, the system automatically saves a complete snapshot of your current school year into the Historical Archives Registry:
                      </p>
                      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                        <div style={{ background: "#ffffff", padding: "8px 10px", borderRadius: 6, border: "1px solid #e2e8f0", fontSize: 11.5 }}>
                          <strong style={{ color: "#1f2c6f", display: "block" }}>Sections & Themes</strong>
                          <span style={{ color: "#64748b" }}>
                            {(profile.offeredLevels !== "shs_only" ? activeStats.jhsSections : 0) +
                              (profile.offeredLevels !== "jhs_only" ? activeStats.shsSections : 0)}{" "}
                            Sections + Naming Themes
                          </span>
                        </div>
                        <div style={{ background: "#ffffff", padding: "8px 10px", borderRadius: 6, border: "1px solid #e2e8f0", fontSize: 11.5 }}>
                          <strong style={{ color: "#1f2c6f", display: "block" }}>Faculty & Ancillaries</strong>
                          <span style={{ color: "#64748b" }}>
                            {(profile.offeredLevels !== "shs_only" ? activeStats.jhsFaculty : 0) +
                              (profile.offeredLevels !== "jhs_only" ? activeStats.shsFaculty : 0)}{" "}
                            Profiles + Advisers
                          </span>
                        </div>
                        <div style={{ background: "#ffffff", padding: "8px 10px", borderRadius: 6, border: "1px solid #e2e8f0", fontSize: 11.5 }}>
                          <strong style={{ color: "#1f2c6f", display: "block" }}>Subjects & Logs</strong>
                          <span style={{ color: "#64748b" }}>Catalog + Pinch-Hit Logs Archived</span>
                        </div>
                      </div>
                    </div>

                    {/* Step 2: Target Academic Year Label */}
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 800, color: "#1f2c6f", display: "block", marginBottom: 6 }}>
                        Step 2: Target Operational School Year (Format: YYYY-YYYY)
                      </label>
                      <input
                        type="text"
                        maxLength={9}
                        value={nextYearLabelInput}
                        onChange={(e) => setNextYearLabelInput(e.target.value)}
                        placeholder="e.g. 2027-2028"
                        style={{
                          width: "100%",
                          padding: "9px 12px",
                          borderRadius: 8,
                          border: !nextYearValidation.valid ? "1.5px solid #dc2626" : "1px solid #cbd5e1",
                          background: !nextYearValidation.valid ? "#fef2f2" : "#ffffff",
                          fontSize: 13.5,
                          fontWeight: 700,
                          color: "#1e293b",
                          boxSizing: "border-box",
                        }}
                      />

                      {!nextYearValidation.valid && (
                        <div
                          style={{
                            marginTop: 6,
                            padding: "8px 10px",
                            borderRadius: 8,
                            background: "#fef2f2",
                            border: "1px solid #fecaca",
                            color: "#991b1b",
                            fontSize: 11.5,
                            fontWeight: 700,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 10,
                          }}
                        >
                          <span>{nextYearValidation.error}</span>
                          {nextYearValidation.expected && (
                            <button
                              type="button"
                              onClick={() => setNextYearLabelInput(nextYearValidation.expected)}
                              style={{
                                padding: "4px 10px",
                                borderRadius: 6,
                                border: "none",
                                background: "#dc2626",
                                color: "#ffffff",
                                fontSize: 11,
                                fontWeight: 800,
                                cursor: "pointer",
                                whiteSpace: "nowrap",
                              }}
                            >
                              Auto-Fix → {nextYearValidation.expected}
                            </button>
                          )}
                        </div>
                      )}

                      {nextYearValidation.valid && nextYearValidation.warning && (
                        <div
                          style={{
                            marginTop: 6,
                            padding: "8px 10px",
                            borderRadius: 8,
                            background: "#fffbeb",
                            border: "1px solid #fde68a",
                            color: "#92400e",
                            fontSize: 11.5,
                            fontWeight: 700,
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 10,
                          }}
                        >
                          <span>{nextYearValidation.warning}</span>
                          {nextYearValidation.expected && (
                            <button
                              type="button"
                              onClick={() => setNextYearLabelInput(nextYearValidation.expected)}
                              style={{
                                padding: "4px 10px",
                                borderRadius: 6,
                                border: "1px solid #d97706",
                                background: "#ffffff",
                                color: "#92400e",
                                fontSize: 11,
                                fontWeight: 800,
                                cursor: "pointer",
                                whiteSpace: "nowrap",
                              }}
                            >
                              Use {nextYearValidation.expected}
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Step 3: Initialization Mode */}
                    <div>
                      <label style={{ fontSize: 12, fontWeight: 800, color: "#1f2c6f", display: "block", marginBottom: 8 }}>
                        Step 3: Choose How to Initialize S.Y. {nextYearValidation.valid ? nextYearValidation.normalized : "Next Year"}
                      </label>

                      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                        {/* Mode A: Recommended Default */}
                        <div
                          onClick={() => setNewYearMode("recommended")}
                          style={{
                            padding: "12px 14px",
                            borderRadius: 10,
                            border: newYearMode === "recommended" ? "2px solid #3B4197" : "1px solid #cbd5e1",
                            background: newYearMode === "recommended" ? "#eef2ff" : "#ffffff",
                            cursor: "pointer",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <strong style={{ fontSize: 13, color: "#1f2c6f" }}>
                              Carry Over Setup, Fresh Schedule (Recommended Default)
                            </strong>
                            <span style={{ fontSize: 10, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: "#3B4197", color: "#ffffff" }}>
                              DEFAULT
                            </span>
                          </div>
                          <p style={{ margin: "4px 0 0", fontSize: 11.5, color: "#475569", lineHeight: 1.4 }}>
                            Retains your Teachers, Subjects Catalog, Sections, Section Naming Themes, Ancillary Duties, and Bell Configurations, while clearing old timetables so you can generate a fresh conflict-free schedule for the new school year.
                          </p>
                        </div>

                        {/* Mode B: Selective Carry-Over */}
                        <div
                          onClick={() => setNewYearMode("selective")}
                          style={{
                            padding: "12px 14px",
                            borderRadius: 10,
                            border: newYearMode === "selective" ? "2px solid #3B4197" : "1px solid #cbd5e1",
                            background: newYearMode === "selective" ? "#eef2ff" : "#ffffff",
                            cursor: "pointer",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <strong style={{ fontSize: 13, color: "#1f2c6f" }}>
                              Selective Carry-Over (Pick & Choose Specific Data)
                            </strong>
                            <span style={{ fontSize: 10, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: "#e0e7ff", color: "#3730a3" }}>
                              CUSTOM
                            </span>
                          </div>
                          <p style={{ margin: "4px 0 0", fontSize: 11.5, color: "#475569", lineHeight: 1.4 }}>
                            Choose exactly which records to keep (e.g., keep Teachers and Subjects only, or keep Section Naming Themes only) and reset unselected categories.
                          </p>

                          {newYearMode === "selective" && (
                            <div
                              onClick={(e) => e.stopPropagation()}
                              style={{ marginTop: 10, padding: 12, background: "#ffffff", borderRadius: 8, border: "1px solid #cbd5e1", display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}
                            >
                              {[
                                { key: "sections", label: "Sections & Grade Counts" },
                                { key: "themes", label: "Section Naming Themes" },
                                { key: "subjects", label: "Subjects & Curriculum Catalog" },
                                { key: "faculty", label: "Teachers & Faculty Roster" },
                                { key: "ancillaries", label: "Ancillary Roles & Advisers" },
                                { key: "configs", label: "Bell Timings & Period Configs" },
                                { key: "schedules", label: "Active & Published Schedules" },
                              ].map((item) => (
                                <label key={item.key} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: "#1e293b", cursor: "pointer", fontWeight: 600 }}>
                                  <input
                                    type="checkbox"
                                    checked={Boolean(newYearKeepOptions[item.key])}
                                    onChange={(e) => setNewYearKeepOptions((prev) => ({ ...prev, [item.key]: e.target.checked }))}
                                  />
                                  <span>{item.label}</span>
                                </label>
                              ))}
                            </div>
                          )}
                        </div>

                        {/* Mode C: Start Completely From Scratch */}
                        <div
                          onClick={() => setNewYearMode("scratch")}
                          style={{
                            padding: "12px 14px",
                            borderRadius: 10,
                            border: newYearMode === "scratch" ? "2px solid #dc2626" : "1px solid #cbd5e1",
                            background: newYearMode === "scratch" ? "#fef2f2" : "#ffffff",
                            cursor: "pointer",
                          }}
                        >
                          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                            <strong style={{ fontSize: 13, color: "#991b1b" }}>
                              Start Completely From Scratch (Blank Slate)
                            </strong>
                            <span style={{ fontSize: 10, fontWeight: 800, padding: "2px 8px", borderRadius: 999, background: "#fee2e2", color: "#991b1b" }}>
                              CLEAN RESET
                            </span>
                          </div>
                          <p style={{ margin: "4px 0 0", fontSize: 11.5, color: "#7f1d1d", lineHeight: 1.4 }}>
                            Archives S.Y. {profile.academicYear} safely into Historical Archives, then clears active Sections, Teachers, Subjects, and Timetables so you can build the new school year from zero (or selectively import from any archive later).
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Footer */}
                  <div style={{ padding: "14px 24px", background: "#f8fafc", borderTop: "1px solid #e2e8f0", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                    <button
                      type="button"
                      onClick={() => setNewYearModalOpen(false)}
                      style={{ padding: "8px 16px", borderRadius: 6, border: "1px solid #cbd5e1", background: "#ffffff", color: "#475569", fontWeight: 600, fontSize: 12, cursor: "pointer" }}
                    >
                      Cancel
                    </button>

                    <button
                      type="button"
                      disabled={!nextYearValidation.valid}
                      onClick={handleConfirmStartNextSchoolYear}
                      style={{
                        padding: "9px 18px",
                        borderRadius: 8,
                        border: "none",
                        background: !nextYearValidation.valid
                          ? "#94a3b8"
                          : newYearMode === "scratch"
                            ? "#dc2626"
                            : "linear-gradient(135deg, #3B4197 0%, #2563eb 100%)",
                        color: "#ffffff",
                        fontWeight: 800,
                        fontSize: 12.5,
                        cursor: !nextYearValidation.valid ? "not-allowed" : "pointer",
                        boxShadow: !nextYearValidation.valid ? "none" : "0 4px 12px rgba(59, 65, 151, 0.25)",
                        whiteSpace: "nowrap",
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                      }}
                    >
                      <span>Archive S.Y. {profile.academicYear} & Start S.Y. {nextYearValidation.valid ? nextYearValidation.normalized : "Next Year"}</span>
                      <span>→</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

          </div>
        );
      })()}



    </>
  );
}


function SectionBlock({ title, children }) {
  return (
    <div style={{ border: "1px solid #e3e7ef", borderRadius: 12, padding: 14, marginBottom: 16, background: "#fbfcff" }}>
      <h3 style={{ margin: "0 0 12px", color: "#1f2c6f", fontSize: 15 }}>{title}</h3>
      {children}
    </div>
  );
}

const DEFAULT_MATATAG_SUBJECTS = [
  // JHS Core & Applied Subjects (Diadi NHS Standard: 4 meetings × 60 mins = 4 hrs/wk)
  { id: "jhs-eng", subjectName: "English", subjectCode: "ENG", schoolLevel: "jhs", subjectType: "Core", dailyMinutes: 60, classesPerWeek: 4, hoursPerWeek: 4, gradeLevel: "Grades 7–10", programScope: "Universal" },
  { id: "jhs-math", subjectName: "Mathematics", subjectCode: "MATH", schoolLevel: "jhs", subjectType: "Core", dailyMinutes: 60, classesPerWeek: 4, hoursPerWeek: 4, gradeLevel: "Grades 7–10", programScope: "Universal" },
  { id: "jhs-sci", subjectName: "Science", subjectCode: "SCI", schoolLevel: "jhs", subjectType: "Core", dailyMinutes: 60, classesPerWeek: 4, hoursPerWeek: 4, gradeLevel: "Grades 7–10", programScope: "Universal" },
  { id: "jhs-fil", subjectName: "Filipino", subjectCode: "FIL", schoolLevel: "jhs", subjectType: "Core", dailyMinutes: 60, classesPerWeek: 4, hoursPerWeek: 4, gradeLevel: "Grades 7–10", programScope: "Universal" },
  { id: "jhs-ap", subjectName: "Araling Panlipunan", subjectCode: "AP", schoolLevel: "jhs", subjectType: "Core", dailyMinutes: 60, classesPerWeek: 4, hoursPerWeek: 4, gradeLevel: "Grades 7–10", programScope: "Universal" },
  { id: "jhs-ve", subjectName: "Values Education", subjectCode: "VE", schoolLevel: "jhs", subjectType: "Core", dailyMinutes: 60, classesPerWeek: 4, hoursPerWeek: 4, gradeLevel: "Grades 7–10", programScope: "Universal" },
  { id: "jhs-mapeh", subjectName: "MAPEH", subjectCode: "MAPEH", schoolLevel: "jhs", subjectType: "Core", dailyMinutes: 60, classesPerWeek: 4, hoursPerWeek: 4, gradeLevel: "Grades 7–10", programScope: "Universal" },
  // JHS Guidance (Diadi NHS Standard: 1 meeting × 60 mins = 1 hr/wk)
  { id: "jhs-hgp", subjectName: "HGP", subjectCode: "HGP", schoolLevel: "jhs", subjectType: "Enrichment", dailyMinutes: 60, classesPerWeek: 1, hoursPerWeek: 1, gradeLevel: "Grades 7–10", programScope: "Universal" },
  // JHS Intervention / Enrichment (Diadi NHS: 1 meeting × 60 mins = 1 hr/wk)
  { id: "jhs-aral", subjectName: "Aral Program", subjectCode: "ARAL", schoolLevel: "jhs", subjectType: "Enrichment", dailyMinutes: 60, classesPerWeek: 1, hoursPerWeek: 1, gradeLevel: "Grades 7–10", programScope: "Regular" },
  // JHS Specialized & Special Programs (4 meetings × 60 mins = 4 hrs/wk)
  { id: "jhs-tle", subjectName: "Technology and Livelihood Education (TLE)", subjectCode: "TLE", schoolLevel: "jhs", subjectType: "Specialized", dailyMinutes: 60, classesPerWeek: 4, hoursPerWeek: 4, gradeLevel: "Grades 7–10", programScope: "Regular, SPA" },
  { id: "jhs-spaspec", subjectName: "SPA Specialization", subjectCode: "SPASPEC", schoolLevel: "jhs", subjectType: "Specialized", dailyMinutes: 60, classesPerWeek: 4, hoursPerWeek: 4, gradeLevel: "Grades 7–10", programScope: "SPA" },
  { id: "jhs-ict-spj", subjectName: "ICT (SPJ)", subjectCode: "ICT-SPJ", schoolLevel: "jhs", subjectType: "Specialized", dailyMinutes: 60, classesPerWeek: 4, hoursPerWeek: 4, gradeLevel: "Grades 7–10", programScope: "SPJ" },
  { id: "jhs-ict-stem", subjectName: "ICT (SP-STEM)", subjectCode: "ICT-STEM", schoolLevel: "jhs", subjectType: "Specialized", dailyMinutes: 60, classesPerWeek: 3, hoursPerWeek: 3, gradeLevel: "Grades 7–10", programScope: "SP-STEM" },
  // JHS Enhanced STEM Subjects (Diadi NHS Standard: ELEMALG and ENVSCI 3 hrs/wk, DEVREAD 1 hr/wk)
  { id: "jhs-devread", subjectName: "Developmental Reading", subjectCode: "DEVREAD", schoolLevel: "jhs", subjectType: "Specialized", dailyMinutes: 60, classesPerWeek: 1, hoursPerWeek: 1, gradeLevel: "7", programScope: "SP-STEM" },
  { id: "jhs-elemalg", subjectName: "Elementary Algebra", subjectCode: "ELEMALG", schoolLevel: "jhs", subjectType: "Specialized", dailyMinutes: 60, classesPerWeek: 3, hoursPerWeek: 3, gradeLevel: "7", programScope: "SP-STEM" },
  { id: "jhs-envsci", subjectName: "Environmental Science", subjectCode: "ENVSCI", schoolLevel: "jhs", subjectType: "Specialized", dailyMinutes: 60, classesPerWeek: 3, hoursPerWeek: 3, gradeLevel: "7", programScope: "SP-STEM" },
  // SHS Core Subjects
  { id: "shs-oralcom", subjectName: "Oral Communication in Context", subjectCode: "ORALCOM", schoolLevel: "shs", subjectType: "Core", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "11", semester: "First Semester" },
  { id: "shs-genmath", subjectName: "General Mathematics", subjectCode: "GENMATH", schoolLevel: "shs", subjectType: "Core", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "11", semester: "First Semester" },
  { id: "shs-earthsci", subjectName: "Earth and Life Science", subjectCode: "EARTHSCI", schoolLevel: "shs", subjectType: "Core", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "11", semester: "First Semester" },
  { id: "shs-kompan", subjectName: "Komunikasyon at Pananaliksik", subjectCode: "KOMPAN", schoolLevel: "shs", subjectType: "Core", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "11", semester: "First Semester" },
  { id: "shs-peh1", subjectName: "Physical Education and Health 1", subjectCode: "PEH1", schoolLevel: "shs", subjectType: "Core", dailyMinutes: 50, classesPerWeek: 2, hoursPerWeek: 1.67, gradeLevel: "11", semester: "First Semester" },
  { id: "shs-lit21", subjectName: "21st Century Literature", subjectCode: "LIT21", schoolLevel: "shs", subjectType: "Core", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "11", semester: "Last Semester" },
  { id: "shs-statprob", subjectName: "Statistics and Probability", subjectCode: "STATPROB", schoolLevel: "shs", subjectType: "Core", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "11", semester: "Last Semester" },
  { id: "shs-physci", subjectName: "Physical Science", subjectCode: "PHYSCI", schoolLevel: "shs", subjectType: "Core", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "11", semester: "Last Semester" },
  { id: "shs-perdev", subjectName: "Personal Development", subjectCode: "PERDEV", schoolLevel: "shs", subjectType: "Core", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "11", semester: "Last Semester" },
  { id: "shs-peh2", subjectName: "Physical Education and Health 2", subjectCode: "PEH2", schoolLevel: "shs", subjectType: "Core", dailyMinutes: 50, classesPerWeek: 2, hoursPerWeek: 1.67, gradeLevel: "11", semester: "Last Semester" },
  { id: "shs-ucsp", subjectName: "Understanding Culture, Society, and Politics", subjectCode: "UCSP", schoolLevel: "shs", subjectType: "Core", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "12", semester: "First Semester" },
  { id: "shs-mil", subjectName: "Media and Information Literacy", subjectCode: "MIL", schoolLevel: "shs", subjectType: "Core", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "12", semester: "First Semester" },
  // SHS Applied Subjects
  { id: "shs-emptech", subjectName: "Empowerment Technologies", subjectCode: "EMPTECH", schoolLevel: "shs", subjectType: "Applied", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "11", semester: "First Semester" },
  { id: "shs-eapp", subjectName: "English for Academic and Professional Purposes", subjectCode: "EAPP", schoolLevel: "shs", subjectType: "Applied", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "11", semester: "Last Semester" },
  { id: "shs-pracres1", subjectName: "Practical Research 1", subjectCode: "PRACRES1", schoolLevel: "shs", subjectType: "Applied", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "11", semester: "Last Semester" },
  { id: "shs-pracres2", subjectName: "Practical Research 2", subjectCode: "PRACRES2", schoolLevel: "shs", subjectType: "Applied", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "12", semester: "First Semester" },
  { id: "shs-entrep", subjectName: "Entrepreneurship", subjectCode: "ENTREP", schoolLevel: "shs", subjectType: "Applied", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "12", semester: "Last Semester" },
  // SHS Specialized - STEM Strand
  { id: "shs-precalc", subjectName: "Pre-Calculus", subjectCode: "PRECALC", schoolLevel: "shs", subjectType: "Specialized", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "11", semester: "First Semester", strand: "STEM" },
  { id: "shs-bascalc", subjectName: "Basic Calculus", subjectCode: "BASCALC", schoolLevel: "shs", subjectType: "Specialized", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "11", semester: "Last Semester", strand: "STEM" },
  { id: "shs-genphys1", subjectName: "General Physics 1", subjectCode: "GENPHYS1", schoolLevel: "shs", subjectType: "Specialized", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "12", semester: "First Semester", strand: "STEM" },
  { id: "shs-genphys2", subjectName: "General Physics 2", subjectCode: "GENPHYS2", schoolLevel: "shs", subjectType: "Specialized", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "12", semester: "Last Semester", strand: "STEM" },
  { id: "shs-genchem1", subjectName: "General Chemistry 1", subjectCode: "GENCHEM1", schoolLevel: "shs", subjectType: "Specialized", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "11", semester: "First Semester", strand: "STEM" },
  { id: "shs-genchem2", subjectName: "General Chemistry 2", subjectCode: "GENCHEM2", schoolLevel: "shs", subjectType: "Specialized", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "11", semester: "Last Semester", strand: "STEM" },
  // SHS Specialized - HUMSS Strand
  { id: "shs-crewrite", subjectName: "Creative Writing", subjectCode: "CREWRITE", schoolLevel: "shs", subjectType: "Specialized", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "11", semester: "First Semester", strand: "HUMSS" },
  { id: "shs-ppg", subjectName: "Philippine Politics and Governance", subjectCode: "PPG", schoolLevel: "shs", subjectType: "Specialized", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "11", semester: "Last Semester", strand: "HUMSS" },
  // SHS Specialized - ABM Strand
  { id: "shs-fabm1", subjectName: "Fundamentals of ABM 1", subjectCode: "FABM1", schoolLevel: "shs", subjectType: "Specialized", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "11", semester: "First Semester", strand: "ABM" },
  { id: "shs-fabm2", subjectName: "Fundamentals of ABM 2", subjectCode: "FABM2", schoolLevel: "shs", subjectType: "Specialized", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "11", semester: "Last Semester", strand: "ABM" },
  // SHS Specialized - TVL Track
  { id: "shs-css1", subjectName: "Computer Systems Servicing 1", subjectCode: "CSS1", schoolLevel: "shs", subjectType: "Specialized", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "11", semester: "First Semester", strand: "TVL" },
  { id: "shs-css2", subjectName: "Computer Systems Servicing 2", subjectCode: "CSS2", schoolLevel: "shs", subjectType: "Specialized", dailyMinutes: 50, classesPerWeek: 4, hoursPerWeek: 3.33, gradeLevel: "11", semester: "Last Semester", strand: "TVL" },
];

function SubjectPlacementRulesManager({ activeLevel, activeSession, levelConfig, updateLevelConfig, showNotice }) {
  const [subjects, setSubjects] = useState([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);
  const [selectedSubject, setSelectedSubject] = useState(null);

  // Dynamic Period Structure derived from levelConfig (Sections 1, 2, and 3)
  const actualPeriodStructure = useMemo(() => {
    const sessionConfig =
      (activeSession && levelConfig?.sessions?.[activeSession]) ||
      levelConfig?.sessions?.regular ||
      (levelConfig?.sessions && Object.values(levelConfig.sessions)[0]) ||
      {};
    const startTimeStr = levelConfig?.schoolStartTime || "07:30";
    const endTimeStr = levelConfig?.schoolEndTime || "17:00";
    const duration = clampPeriodDuration(sessionConfig.duration || 50);
    const breaks = sessionConfig.breaks || {};
    const manualCount = Number(sessionConfig.manualPeriodCount || levelConfig?.manualPeriodCount) || 8;
    const count = Math.max(1, Math.min(10, manualCount));

    const [startH, startM] = (startTimeStr || "07:30").split(":").map(Number);
    const parsedStartH = Number.isFinite(startH) ? startH : 7;
    const parsedStartM = Number.isFinite(startM) ? startM : 30;
    let currentMins = parsedStartH * 60 + parsedStartM;

    const formatTime = (totalMins) => {
      let hrs = Math.floor(totalMins / 60) % 24;
      let mins = totalMins % 60;
      const ampm = hrs >= 12 ? "PM" : "AM";
      let displayH = hrs % 12;
      if (displayH === 0) displayH = 12;
      const strH = String(displayH).padStart(2, "0");
      const strM = String(mins).padStart(2, "0");
      return `${strH}:${strM} ${ampm}`;
    };

    const periods = [];
    const lunchAfter = breaks.lunch?.enabled
      ? Math.min(count - 1, Number(breaks.lunch.afterPeriod))
      : Math.floor(count / 2);

    for (let p = 1; p <= count; p++) {
      const pStart = currentMins;
      const pEnd = currentMins + duration;
      const startStr = formatTime(pStart);
      const endStr = formatTime(pEnd);
      periods.push({
        num: p,
        label: getOrdinalPeriodLabel(p),
        startTime: startStr,
        endTime: endStr,
        timeSpan: `${startStr} – ${endStr}`,
        isMorning: p <= lunchAfter,
        isAfternoon: p > lunchAfter,
      });
      currentMins = pEnd;

      if (breaks.morning?.enabled && Number(breaks.morning.afterPeriod) === p) {
        currentMins += clampBreakDuration(breaks.morning.duration);
      }
      if (breaks.lunch?.enabled && Number(breaks.lunch.afterPeriod) === p) {
        currentMins += clampBreakDuration(breaks.lunch.duration || 45);
      }
      if (breaks.afternoon?.enabled && Number(breaks.afternoon.afterPeriod) === p) {
        currentMins += clampBreakDuration(breaks.afternoon.duration);
      }
    }

    const consecutivePairs = [];
    for (let p = 1; p < count; p++) {
      const p1 = periods[p - 1];
      const p2 = periods[p];
      const crossesLunch = breaks.lunch?.enabled && Number(breaks.lunch.afterPeriod) === p;
      consecutivePairs.push({
        value: `${p}-${p + 1}`,
        label: `${getOrdinalPeriodPairLabel(p, p + 1)} (${p1?.startTime || ""} – ${p2?.endTime || ""})${crossesLunch ? " [Crosses Lunch Break]" : ""
          }`,
        shortLabel: getOrdinalPeriodPairLabel(p, p + 1),
        crossesLunch,
      });
    }

    return {
      count,
      duration,
      startTimeStr,
      endTimeStr,
      periods,
      consecutivePairs,
      lunchAfter,
    };
  }, [levelConfig, activeLevel, activeSession]);

  // Form states
  const [dayPlacement, setDayPlacement] = useState("any");
  const [periodMode, setPeriodMode] = useState("single"); // "single" | "consecutive"
  const [singleSlot, setSingleSlot] = useState("any");
  const [consecutiveType, setConsecutiveType] = useState("any_consecutive"); // "any_consecutive" | "specific_consecutive"
  const [specificConsecutiveSlot, setSpecificConsecutiveSlot] = useState("1-2");
  const [editingRuleId, setEditingRuleId] = useState(null);

  const comboboxRef = useRef(null);
  const formBoxRef = useRef(null);

  // Ensure selected consecutive slot matches available pairs
  useEffect(() => {
    if (actualPeriodStructure.consecutivePairs.length > 0) {
      const exists = actualPeriodStructure.consecutivePairs.some(
        (cp) => cp.value === specificConsecutiveSlot
      );
      if (!exists) {
        setSpecificConsecutiveSlot(actualPeriodStructure.consecutivePairs[0].value);
      }
    }
  }, [actualPeriodStructure, specificConsecutiveSlot]);

  // Load subjects for current school level from live storage with auto-seed fallback and Diadi NHS workload sync
  const loadSubjects = () => {
    if (typeof window === "undefined") return [];
    try {
      const raw = window.localStorage.getItem("turotugma_subjects");
      let parsed = null;
      if (raw) {
        try {
          parsed = JSON.parse(raw);
        } catch {
          parsed = null;
        }
      }

      if (!Array.isArray(parsed) || parsed.length === 0) {
        window.localStorage.setItem("turotugma_subjects", JSON.stringify(DEFAULT_MATATAG_SUBJECTS));
        parsed = DEFAULT_MATATAG_SUBJECTS;
      } else {
        // Only backfill missing/zero workload fields; preserve admin edits (e.g., 45m/50m or updated classesPerWeek)
        let needsSync = false;
        parsed = parsed.map((s) => {
          if (!s) return s;
          const code = String(s.subjectCode || "").trim().toUpperCase();
          const scope = String(s.programScope || "").toLowerCase();
          const hasValidDaily = Number(s.dailyMinutes) > 0;
          const hasValidClasses = Number(s.classesPerWeek) > 0;
          const daily = hasValidDaily ? Number(s.dailyMinutes) : 60;
          let fallbackClasses = 4;
          if (code === "DEVREAD" || code === "HGP" || code === "ARAL" || s.subjectType === "Enrichment") {
            fallbackClasses = 1;
          } else if (code === "ELEMALG" || code === "ENVSCI" || code === "ICT-STEM" || (code === "ICT" && scope.includes("stem") && !scope.includes("spj"))) {
            fallbackClasses = 3;
          }
          const classes = hasValidClasses ? Number(s.classesPerWeek) : fallbackClasses;
          const computedHours = Math.round(((daily * classes) / 60) * 100) / 100;
          const hasValidHours = Number(s.hoursPerWeek) > 0;
          const targetWeeklyMinutes = Number(s.targetWeeklyMinutes) > 0 ? Number(s.targetWeeklyMinutes) : getSubjectTargetWeeklyMinutes(s);

          if (!hasValidDaily || !hasValidClasses || !hasValidHours || !Number(s.targetWeeklyMinutes)) {
            needsSync = true;
            return {
              ...s,
              dailyMinutes: daily,
              classesPerWeek: classes,
              hoursPerWeek: hasValidHours ? Number(s.hoursPerWeek) : computedHours,
              targetWeeklyMinutes,
            };
          }
          return s;
        });

        if (needsSync) {
          window.localStorage.setItem("turotugma_subjects", JSON.stringify(parsed));
          window.dispatchEvent(new CustomEvent("turotugma_subjects_updated", { detail: parsed }));
        }
      }

      const levelSubs = parsed.filter((s) => {
        if (!s) return false;
        const lvl = String(s.schoolLevel || s.educationLevel || s.level || "").toLowerCase();
        if (activeLevel === "shs") return lvl.includes("shs") || lvl.includes("senior");
        return lvl.includes("jhs") || lvl.includes("junior") || !lvl;
      });
      setSubjects(levelSubs);
      return levelSubs;
    } catch (e) {
      // fallback
    }
    return [];
  };

  useEffect(() => {
    loadSubjects();
    handleResetForm();

    const handleStorage = (e) => {
      if (!e.key || e.key === "turotugma_subjects") {
        loadSubjects();
      }
    };
    const handleSubjectsUpdated = () => {
      loadSubjects();
    };

    window.addEventListener("storage", handleStorage);
    window.addEventListener("turotugma_subjects_updated", handleSubjectsUpdated);

    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("turotugma_subjects_updated", handleSubjectsUpdated);
    };
  }, [activeLevel]);

  // Close dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e) => {
      if (comboboxRef.current && !comboboxRef.current.contains(e.target)) {
        setIsDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleLoadOfficialSubjects = () => {
    try {
      window.localStorage.setItem("turotugma_subjects", JSON.stringify(DEFAULT_MATATAG_SUBJECTS));
      window.dispatchEvent(new CustomEvent("turotugma_subjects_updated", { detail: DEFAULT_MATATAG_SUBJECTS }));
      loadSubjects();
      if (showNotice) {
        showNotice(`Official DepEd curriculum catalog (${DEFAULT_MATATAG_SUBJECTS.length} subjects) loaded successfully.`, "success");
      }
    } catch {
      if (showNotice) {
        showNotice("Could not load curriculum catalog.", "error");
      }
    }
  };

  const handleResetForm = () => {
    setSelectedSubject(null);
    setSearchQuery("");
    setDayPlacement("any");
    setPeriodMode("single");
    setSingleSlot("any");
    setConsecutiveType("any_consecutive");
    setSpecificConsecutiveSlot(actualPeriodStructure?.consecutivePairs?.[0]?.value || "1-2");
    setEditingRuleId(null);
    setIsDropdownOpen(false);
  };

  const handleSelectSubject = (subj) => {
    if (!subj) return;
    setSelectedSubject(subj);
    setSearchQuery(`${subj.subjectCode || ""} — ${subj.subjectName || ""}`.trim());
    setIsDropdownOpen(false);

    // Check if rule already exists for this subject
    const placementRules = Array.isArray(levelConfig?.constraints?.subjectPlacementRules)
      ? levelConfig.constraints.subjectPlacementRules
      : [];
    const fromRule = placementRules.find(
      (r) => r.subjectId === subj.id || (subj.subjectCode && r.subjectCode === subj.subjectCode)
    );

    const hasDouble = Boolean(fromRule?.isDoublePeriod ?? subj.isDoublePeriod);
    const day = fromRule?.preferredDay || subj.preferredDay || "any";
    const slot = fromRule?.preferredPeriodSlot || subj.preferredPeriodSlot || "any";
    const consType =
      fromRule?.consecutiveType ||
      (subj.consecutiveType ? subj.consecutiveType : slot.includes("-") ? "specific_consecutive" : "any_consecutive");

    setDayPlacement(day);
    setPeriodMode(hasDouble ? "consecutive" : "single");

    if (hasDouble) {
      setConsecutiveType(consType);
      if (slot.includes("-")) {
        setSpecificConsecutiveSlot(slot);
      } else {
        setSpecificConsecutiveSlot(actualPeriodStructure?.consecutivePairs?.[0]?.value || "1-2");
      }
    } else {
      setSingleSlot(slot);
    }

    if (
      fromRule ||
      subj.isDoublePeriod ||
      (subj.preferredDay && subj.preferredDay !== "any") ||
      (subj.preferredPeriodSlot && subj.preferredPeriodSlot !== "any")
    ) {
      setEditingRuleId(subj.id);
    } else {
      setEditingRuleId(null);
    }
  };

  const handleEditRule = (ruleItem) => {
    const targetSubject = subjects.find(
      (s) => s.id === ruleItem.subjectId || s.subjectCode === ruleItem.subjectCode
    );
    const base = targetSubject || {
      id: ruleItem.subjectId,
      subjectCode: ruleItem.subjectCode,
      subjectName: ruleItem.subjectName,
      gradeLevel: ruleItem.gradeLevel,
    };

    setSelectedSubject(base);
    setSearchQuery(`${base.subjectCode || ""} — ${base.subjectName || ""}`.trim());
    setDayPlacement(ruleItem.preferredDay || "any");

    const isDouble = Boolean(ruleItem.isDoublePeriod);
    setPeriodMode(isDouble ? "consecutive" : "single");

    const slot = ruleItem.preferredPeriodSlot || "any";
    const consType =
      ruleItem.consecutiveType || (slot.includes("-") ? "specific_consecutive" : "any_consecutive");

    if (isDouble) {
      setConsecutiveType(consType);
      if (slot.includes("-")) {
        setSpecificConsecutiveSlot(slot);
      } else {
        setSpecificConsecutiveSlot(actualPeriodStructure?.consecutivePairs?.[0]?.value || "1-2");
      }
    } else {
      setSingleSlot(slot);
    }

    setEditingRuleId(ruleItem.subjectId || ruleItem.subjectCode);

    if (formBoxRef.current) {
      formBoxRef.current.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  };

  const handleSaveRule = () => {
    if (!selectedSubject) {
      if (showNotice) showNotice("Please choose a subject using the search lookup first.", "error");
      return;
    }

    const subjectId = selectedSubject.id;
    const subjectCode = selectedSubject.subjectCode || selectedSubject.subjectName || subjectId;
    const subjectName = selectedSubject.subjectName || subjectCode;
    const isDouble = periodMode === "consecutive";
    const effectiveSlot = isDouble
      ? consecutiveType === "specific_consecutive"
        ? specificConsecutiveSlot
        : "any"
      : singleSlot;
    const specificPeriods =
      isDouble && consecutiveType === "specific_consecutive" && effectiveSlot.includes("-")
        ? effectiveSlot.split("-").map(Number)
        : [];

    const newRule = {
      subjectId,
      subjectCode,
      subjectName,
      gradeLevel: selectedSubject.gradeLevel || "",
      isDoublePeriod: isDouble,
      consecutiveType: isDouble ? consecutiveType : "single",
      preferredDay: dayPlacement,
      preferredPeriodSlot: effectiveSlot,
      specificPeriods,
      updatedAt: new Date().toISOString(),
    };

    // 1. Sync to local storage turotugma_subjects
    try {
      const raw = window.localStorage.getItem("turotugma_subjects");
      if (raw) {
        const parsed = JSON.parse(raw);
        const updated = parsed.map((s) => {
          if (s.id === subjectId || s.subjectCode === subjectCode) {
            return {
              ...s,
              isDoublePeriod: isDouble,
              consecutiveType: isDouble ? consecutiveType : "single",
              preferredDay: dayPlacement,
              preferredPeriodSlot: effectiveSlot,
              specificPeriods,
              updatedAt: new Date().toISOString(),
            };
          }
          return s;
        });
        window.localStorage.setItem("turotugma_subjects", JSON.stringify(updated));
        window.dispatchEvent(new CustomEvent("turotugma_subjects_updated", { detail: updated }));
        loadSubjects();
      }
    } catch (e) {
      // fallback
    }

    // 2. Sync to levelConfig constraints
    const existingRules = Array.isArray(levelConfig?.constraints?.subjectPlacementRules)
      ? levelConfig.constraints.subjectPlacementRules
      : [];
    const otherRules = existingRules.filter((r) => r.subjectId !== subjectId && r.subjectCode !== subjectCode);
    const updatedRules = [...otherRules, newRule];

    updateLevelConfig((cfg) => ({
      ...cfg,
      constraints: {
        ...(cfg.constraints || {}),
        subjectPlacementRules: updatedRules,
      },
    }));

    // 3. Immediately persist to localStorage turotugma_schedule_configurations
    try {
      const configRaw = window.localStorage.getItem("turotugma_schedule_configurations");
      if (configRaw) {
        const parsedCfg = JSON.parse(configRaw);
        const activeKey = activeLevel === "shs" ? "shs" : "jhs";
        parsedCfg[activeKey] = {
          ...(parsedCfg[activeKey] || {}),
          constraints: {
            ...((parsedCfg[activeKey] && parsedCfg[activeKey].constraints) || {}),
            subjectPlacementRules: updatedRules,
          },
        };
        parsedCfg.constraints = {
          ...(parsedCfg.constraints || {}),
          subjectPlacementRules: updatedRules,
        };
        window.localStorage.setItem("turotugma_schedule_configurations", JSON.stringify(parsedCfg));
        window.dispatchEvent(new CustomEvent("turotugma_config_updated", { detail: parsedCfg }));
      }
    } catch (e) {
      // fallback
    }

    setEditingRuleId(subjectId);
    if (showNotice) {
      showNotice(`Placement rule saved for ${subjectName}.`, "success");
    }
  };

  const handleDeleteRule = (subjectId) => {
    if (!subjectId) return;

    const targetSubject = subjects.find((s) => s.id === subjectId);
    const subjectCode = targetSubject?.subjectCode || targetSubject?.subjectName || subjectId;
    const subjectName = targetSubject?.subjectName || subjectCode;

    try {
      const raw = window.localStorage.getItem("turotugma_subjects");
      if (raw) {
        const parsed = JSON.parse(raw);
        const updated = parsed.map((s) => {
          if (s.id === subjectId || s.subjectCode === subjectCode) {
            return {
              ...s,
              isDoublePeriod: false,
              consecutiveType: "single",
              preferredDay: "any",
              preferredPeriodSlot: "any",
              specificPeriods: [],
              updatedAt: new Date().toISOString(),
            };
          }
          return s;
        });
        window.localStorage.setItem("turotugma_subjects", JSON.stringify(updated));
        window.dispatchEvent(new CustomEvent("turotugma_subjects_updated", { detail: updated }));
        loadSubjects();
      }
    } catch (e) {
      // fallback
    }

    const existingRules = Array.isArray(levelConfig?.constraints?.subjectPlacementRules)
      ? levelConfig.constraints.subjectPlacementRules
      : [];
    const remainingRules = existingRules.filter((r) => r.subjectId !== subjectId && r.subjectCode !== subjectCode);

    updateLevelConfig((cfg) => ({
      ...cfg,
      constraints: {
        ...(cfg.constraints || {}),
        subjectPlacementRules: remainingRules,
      },
    }));

    // Immediately persist to localStorage turotugma_schedule_configurations
    try {
      const configRaw = window.localStorage.getItem("turotugma_schedule_configurations");
      if (configRaw) {
        const parsedCfg = JSON.parse(configRaw);
        const activeKey = activeLevel === "shs" ? "shs" : "jhs";
        parsedCfg[activeKey] = {
          ...(parsedCfg[activeKey] || {}),
          constraints: {
            ...((parsedCfg[activeKey] && parsedCfg[activeKey].constraints) || {}),
            subjectPlacementRules: remainingRules,
          },
        };
        parsedCfg.constraints = {
          ...(parsedCfg.constraints || {}),
          subjectPlacementRules: remainingRules,
        };
        window.localStorage.setItem("turotugma_schedule_configurations", JSON.stringify(parsedCfg));
        window.dispatchEvent(new CustomEvent("turotugma_config_updated", { detail: parsedCfg }));
      }
    } catch (e) {
      // fallback
    }

    if (selectedSubject?.id === subjectId) {
      handleResetForm();
    }

    if (showNotice) {
      showNotice(`Placement rule removed for ${subjectName}.`, "info");
    }
  };

  const handleClearAllRules = () => {
    if (
      !window.confirm(
        `Are you sure you want to clear all subject placement rules for ${activeLevel.toUpperCase()}? This will revert all subjects to standard flexible placement.`
      )
    ) {
      return;
    }

    try {
      const raw = window.localStorage.getItem("turotugma_subjects");
      if (raw) {
        const parsed = JSON.parse(raw);
        const updated = parsed.map((s) => {
          const lvl = String(s.schoolLevel || s.educationLevel || s.level || "").toLowerCase();
          const matchesLevel =
            activeLevel === "shs"
              ? lvl.includes("shs") || lvl.includes("senior")
              : lvl.includes("jhs") || lvl.includes("junior") || !lvl;
          if (matchesLevel) {
            return {
              ...s,
              isDoublePeriod: false,
              consecutiveType: "single",
              preferredDay: "any",
              preferredPeriodSlot: "any",
              specificPeriods: [],
              updatedAt: new Date().toISOString(),
            };
          }
          return s;
        });
        window.localStorage.setItem("turotugma_subjects", JSON.stringify(updated));
        window.dispatchEvent(new CustomEvent("turotugma_subjects_updated", { detail: updated }));
        loadSubjects();
      }
    } catch (e) {
      // fallback
    }

    updateLevelConfig((cfg) => ({
      ...cfg,
      constraints: {
        ...(cfg.constraints || {}),
        subjectPlacementRules: [],
      },
    }));

    // Immediately persist to localStorage turotugma_schedule_configurations
    try {
      const configRaw = window.localStorage.getItem("turotugma_schedule_configurations");
      if (configRaw) {
        const parsedCfg = JSON.parse(configRaw);
        const activeKey = activeLevel === "shs" ? "shs" : "jhs";
        parsedCfg[activeKey] = {
          ...(parsedCfg[activeKey] || {}),
          constraints: {
            ...((parsedCfg[activeKey] && parsedCfg[activeKey].constraints) || {}),
            subjectPlacementRules: [],
          },
        };
        parsedCfg.constraints = {
          ...(parsedCfg.constraints || {}),
          subjectPlacementRules: [],
        };
        window.localStorage.setItem("turotugma_schedule_configurations", JSON.stringify(parsedCfg));
        window.dispatchEvent(new CustomEvent("turotugma_config_updated", { detail: parsedCfg }));
      }
    } catch (e) {
      // fallback
    }

    handleResetForm();
    if (showNotice) {
      showNotice(`All ${activeLevel.toUpperCase()} subject placement rules have been cleared.`, "info");
    }
  };

  // Compile active configured rules
  const placementRulesMap = new Map();
  (Array.isArray(levelConfig?.constraints?.subjectPlacementRules)
    ? levelConfig.constraints.subjectPlacementRules
    : []
  ).forEach((r) => {
    if (
      r.isDoublePeriod ||
      (r.preferredDay && r.preferredDay !== "any") ||
      (r.preferredPeriodSlot && r.preferredPeriodSlot !== "any")
    ) {
      placementRulesMap.set(r.subjectId || r.subjectCode, r);
    }
  });

  const configuredRules = useMemo(() => {
    const rulesList = [];
    const handledKeys = new Set();

    subjects.forEach((s) => {
      const fromRule = placementRulesMap.get(s.id) || placementRulesMap.get(s.subjectCode);
      const isDoublePeriod = Boolean(s.isDoublePeriod || fromRule?.isDoublePeriod);
      const preferredDay =
        s.preferredDay && s.preferredDay !== "any" ? s.preferredDay : fromRule?.preferredDay || "any";
      const preferredPeriodSlot =
        s.preferredPeriodSlot && s.preferredPeriodSlot !== "any"
          ? s.preferredPeriodSlot
          : fromRule?.preferredPeriodSlot || "any";
      const consecutiveType =
        s.consecutiveType ||
        fromRule?.consecutiveType ||
        (preferredPeriodSlot.includes("-") ? "specific_consecutive" : "any_consecutive");

      if (isDoublePeriod || preferredDay !== "any" || preferredPeriodSlot !== "any") {
        rulesList.push({
          id: s.id,
          subjectId: s.id,
          subjectCode: s.subjectCode,
          subjectName: s.subjectName,
          gradeLevel: s.gradeLevel,
          isDoublePeriod,
          preferredDay,
          preferredPeriodSlot,
          consecutiveType,
        });
        handledKeys.add(s.id);
        if (s.subjectCode) handledKeys.add(s.subjectCode);
      }
    });

    // Also include any rules directly stored in levelConfig that might not yet be in subjects array
    placementRulesMap.forEach((rule, key) => {
      if (!handledKeys.has(key) && !handledKeys.has(rule.subjectId) && !handledKeys.has(rule.subjectCode)) {
        rulesList.push({
          id: rule.subjectId || rule.subjectCode || key,
          ...rule,
        });
        handledKeys.add(key);
      }
    });

    return rulesList;
  }, [subjects, placementRulesMap]);

  // Filtered subjects for hybrid dropdown
  const filteredSubjects = subjects.filter((s) => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      (s.subjectCode || "").toLowerCase().includes(q) ||
      (s.subjectName || "").toLowerCase().includes(q) ||
      String(s.gradeLevel || "").toLowerCase().includes(q)
    );
  });

  const hasExistingRuleForSelected = Boolean(
    selectedSubject &&
    (placementRulesMap.has(selectedSubject.id) ||
      (selectedSubject.subjectCode && placementRulesMap.has(selectedSubject.subjectCode)) ||
      selectedSubject.isDoublePeriod ||
      (selectedSubject.preferredDay && selectedSubject.preferredDay !== "any") ||
      (selectedSubject.preferredPeriodSlot && selectedSubject.preferredPeriodSlot !== "any"))
  );

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {/* Dynamic Data Connectivity & Schedule Profile Header */}
      <div
        style={{
          border: "1px solid #c7d2fe",
          borderRadius: 8,
          padding: "10px 14px",
          background: "#f0f4ff",
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          flexWrap: "wrap",
          gap: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <span
            style={{
              width: 8,
              height: 8,
              borderRadius: "50%",
              background: subjects.length > 0 ? "#10b981" : "#f59e0b",
              display: "inline-block",
            }}
          />
          <span style={{ fontSize: 12, fontWeight: 700, color: "#1f2c6f" }}>Live Subject Catalog:</span>
          <span style={{ fontSize: 12, color: "#3B4197", fontWeight: 600 }}>
            {subjects.length} active {activeLevel.toUpperCase()} subjects connected
          </span>
          {subjects.length === 0 ? (
            <button
              type="button"
              onClick={handleLoadOfficialSubjects}
              style={{
                background: "#3B4197",
                color: "#ffffff",
                border: "none",
                borderRadius: 4,
                padding: "3px 8px",
                fontSize: 11,
                fontWeight: 600,
                cursor: "pointer",
              }}
            >
              Load Official DepEd Catalog
            </button>
          ) : null}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 700, color: "#1f2c6f" }}>Configured Timeline:</span>
          <span style={{ fontSize: 12, color: "#3B4197", fontWeight: 600 }}>
            {actualPeriodStructure.count} Periods/Day ({actualPeriodStructure.duration}m each • {actualPeriodStructure.periods[0]?.startTime || "07:30 AM"} – {actualPeriodStructure.periods[actualPeriodStructure.count - 1]?.endTime || "04:30 PM"})
          </span>
        </div>
      </div>

      {/* Interactive Rule Builder Card */}
      <div
        ref={formBoxRef}
        style={{
          border: "1px solid #dce5ff",
          borderRadius: 10,
          padding: 16,
          background: "#ffffff",
          display: "grid",
          gap: 16,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: "#1f2c6f" }}>
            {editingRuleId ? "Edit Placement Rule" : "Configure Subject Placement Rule"}
          </span>
          {selectedSubject ? (
            <button
              type="button"
              onClick={handleResetForm}
              style={{
                background: "transparent",
                border: "none",
                color: "#3B4197",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                padding: "2px 6px",
                textDecoration: "underline",
              }}
            >
              Clear Selection / New Rule
            </button>
          ) : null}
        </div>

        {/* 1. Hybrid Searchable Combobox Lookup */}
        <div style={{ position: "relative" }} ref={comboboxRef}>
          <label style={{ display: "block", fontSize: 12, fontWeight: 600, color: "#1f2c6f", marginBottom: 6 }}>
            Subject Lookup (Type to search by code or name)
          </label>
          <div style={{ display: "flex", alignItems: "center", position: "relative" }}>
            <span
              style={{
                position: "absolute",
                left: 12,
                color: "#3B4197",
                pointerEvents: "none",
                display: "flex",
                alignItems: "center",
              }}
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="11" cy="11" r="8" />
                <line x1="21" y1="21" x2="16.65" y2="16.65" />
              </svg>
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => {
                setSearchQuery(e.target.value);
                setIsDropdownOpen(true);
                if (selectedSubject) setSelectedSubject(null);
              }}
              onFocus={() => setIsDropdownOpen(true)}
              placeholder="Type subject code or title (e.g. MATH, Homeroom, Science, ESP)..."
              style={{
                width: "100%",
                padding: "9px 36px 9px 34px",
                border: "1px solid #bfdbfe",
                borderRadius: 6,
                fontSize: 13,
                color: "#1f2c6f",
                background: "#ffffff",
                outline: "none",
              }}
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={handleResetForm}
                title="Clear lookup"
                style={{
                  position: "absolute",
                  right: 10,
                  background: "transparent",
                  border: "none",
                  color: "#64748b",
                  cursor: "pointer",
                  display: "flex",
                  alignItems: "center",
                  padding: 4,
                }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            ) : null}
          </div>

          {/* Dropdown Results Box */}
          {isDropdownOpen ? (
            <div
              style={{
                position: "absolute",
                top: "calc(100% + 4px)",
                left: 0,
                right: 0,
                zIndex: 60,
                background: "#ffffff",
                border: "1px solid #bfdbfe",
                borderRadius: 8,
                boxShadow: "0 6px 20px rgba(59, 65, 151, 0.12)",
                maxHeight: 260,
                overflowY: "auto",
              }}
            >
              {filteredSubjects.length === 0 ? (
                <div style={{ padding: "12px 14px", fontSize: 12, color: "#64748b", textAlign: "center" }}>
                  No matching subjects found in {activeLevel.toUpperCase()} catalog.
                </div>
              ) : (
                filteredSubjects.map((s) => {
                  const hasRule =
                    placementRulesMap.has(s.id) ||
                    placementRulesMap.has(s.subjectCode) ||
                    s.isDoublePeriod ||
                    (s.preferredDay && s.preferredDay !== "any") ||
                    (s.preferredPeriodSlot && s.preferredPeriodSlot !== "any");
                  const isCurrent = selectedSubject?.id === s.id;

                  return (
                    <div
                      key={s.id}
                      onClick={() => handleSelectSubject(s)}
                      style={{
                        padding: "9px 12px",
                        borderBottom: "1px solid #f1f5f9",
                        cursor: "pointer",
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        background: isCurrent ? "#eff6ff" : "#ffffff",
                        transition: "background 0.1s ease",
                      }}
                      onMouseEnter={(e) => {
                        if (!isCurrent) e.currentTarget.style.background = "#f4f7ff";
                      }}
                      onMouseLeave={(e) => {
                        if (!isCurrent) e.currentTarget.style.background = "#ffffff";
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span style={{ fontSize: 12, fontWeight: 700, color: "#1f2c6f" }}>
                          {s.subjectCode}
                        </span>
                        <span style={{ fontSize: 12, color: "#475569" }}>
                          {s.subjectName}
                        </span>
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 600,
                            background: "#eff6ff",
                            color: "#1e40af",
                            border: "1px solid #dce5ff",
                            padding: "1px 6px",
                            borderRadius: 4,
                          }}
                        >
                          Grade {s.gradeLevel || "All"}
                        </span>
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 600,
                            background: "#f1f5f9",
                            color: "#475569",
                            padding: "1px 6px",
                            borderRadius: 4,
                          }}
                        >
                          {s.subjectType || "Core"}
                        </span>
                        <span style={{ fontSize: 11, color: "#64748b" }}>
                          {s.classesPerWeek || 4}x/wk ({s.dailyMinutes || 60}m)
                        </span>
                      </div>
                      {hasRule ? (
                        <span
                          style={{
                            fontSize: 10,
                            fontWeight: 600,
                            background: "#3B4197",
                            color: "#ffffff",
                            padding: "2px 6px",
                            borderRadius: 4,
                            flexShrink: 0,
                          }}
                        >
                          Rule Configured
                        </span>
                      ) : null}
                    </div>
                  );
                })
              )}
            </div>
          ) : null}
        </div>

        {/* Selected Subject Info Pill */}
        {selectedSubject ? (
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              background: "#f4f7ff",
              border: "1px solid #bfdbfe",
              borderRadius: 6,
              padding: "8px 12px",
              fontSize: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <span style={{ fontWeight: 700, color: "#1f2c6f" }}>
                Target: {selectedSubject.subjectCode} — {selectedSubject.subjectName}
              </span>
              <span style={{ color: "#475569" }}>
                ({selectedSubject.classesPerWeek || 4} meeting/wk • {selectedSubject.dailyMinutes || 60} min)
              </span>
            </div>
            <span
              style={{
                fontSize: 11,
                fontWeight: 600,
                color: "#3B4197",
              }}
            >
              {hasExistingRuleForSelected ? "[Active Rule Loaded]" : "[New Rule Setup]"}
            </span>
          </div>
        ) : null}

        {/* 2. Rule Configuration Grid */}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))", gap: 16 }}>
          {/* Day Lock Control */}
          <div style={{ display: "grid", gap: 6 }}>
            <label style={{ fontSize: 12, fontWeight: 600, color: "#1f2c6f" }}>
              Day Placement Lock
            </label>
            <select
              value={dayPlacement}
              onChange={(e) => setDayPlacement(e.target.value)}
              className="tt-select"
            >
              <option value="any">Any Day (Flexible across all school days)</option>
              <option value="Monday">Monday Only</option>
              <option value="Tuesday">Tuesday Only</option>
              <option value="Wednesday">Wednesday Only</option>
              <option value="Thursday">Thursday Only</option>
              <option value="Friday">Friday Only</option>
              <option value="Saturday">Saturday Only</option>
            </select>
            <span style={{ fontSize: 11, color: "#64748b" }}>
              Lock this subject strictly to a single day, or allow scheduling across any day.
            </span>
          </div>

          {/* Period Mode Segmented Control */}
          <div style={{ display: "grid", gap: 6 }}>
            <label style={{ fontSize: 12, fontWeight: 600, color: "#1f2c6f" }}>
              Meeting Duration & Consecutive Mode
            </label>
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                background: "#eef2ff",
                padding: 3,
                borderRadius: 6,
                border: "1px solid #c7d2fe",
              }}
            >
              <button
                type="button"
                onClick={() => setPeriodMode("single")}
                style={{
                  padding: "7px 10px",
                  fontSize: 12,
                  fontWeight: 600,
                  border: "none",
                  borderRadius: 4,
                  cursor: "pointer",
                  background: periodMode === "single" ? "#3B4197" : "transparent",
                  color: periodMode === "single" ? "#ffffff" : "#4338ca",
                  transition: "all 0.15s ease",
                }}
              >
                Single Period (1 Period)
              </button>
              <button
                type="button"
                onClick={() => setPeriodMode("consecutive")}
                style={{
                  padding: "7px 10px",
                  fontSize: 12,
                  fontWeight: 600,
                  border: "none",
                  borderRadius: 4,
                  cursor: "pointer",
                  background: periodMode === "consecutive" ? "#3B4197" : "transparent",
                  color: periodMode === "consecutive" ? "#ffffff" : "#4338ca",
                  transition: "all 0.15s ease",
                }}
              >
                Consecutive Double Period
              </button>
            </div>
            <span style={{ fontSize: 11, color: "#64748b" }}>
              Choose single meeting or double-period back-to-back block.
            </span>
          </div>
        </div>

        {/* 3. Granular Period Slot Controls */}
        <div style={{ borderTop: "1px solid #f1f5f9", paddingTop: 14 }}>
          {periodMode === "single" ? (
            <div style={{ display: "grid", gap: 6, maxWidth: 540 }}>
              <label style={{ fontSize: 12, fontWeight: 600, color: "#1f2c6f" }}>
                Period Slot Placement Lock
              </label>
              <select
                value={singleSlot}
                onChange={(e) => setSingleSlot(e.target.value)}
                className="tt-select"
              >
                <option value="any">Any Period (Flexible across all {actualPeriodStructure.count} periods)</option>
                {actualPeriodStructure.periods.map((p) => (
                  <option key={p.num} value={String(p.num)}>
                    {p.label} ({p.timeSpan}) {p.num === 1 ? "— Homeroom / Start of Day" : p.num === actualPeriodStructure.count ? "— Last Period of Day" : ""}
                  </option>
                ))}
                {actualPeriodStructure.lunchAfter > 0 && actualPeriodStructure.lunchAfter < actualPeriodStructure.count ? (
                  <>
                    <option value="morning">
                      Morning Classes ({getOrdinalPeriodLabel(1)} – {getOrdinalPeriodLabel(actualPeriodStructure.lunchAfter)})
                    </option>
                    <option value="afternoon">
                      Afternoon Classes ({getOrdinalPeriodLabel(actualPeriodStructure.lunchAfter + 1)} – {getOrdinalPeriodLabel(actualPeriodStructure.count)})
                    </option>
                  </>
                ) : null}
                <option value="last">
                  Last Period of Day ({getOrdinalPeriodLabel(actualPeriodStructure.count)})
                </option>
              </select>
              <span style={{ fontSize: 11, color: "#64748b" }}>
                Target a single slot lock, dynamically aligned with your configured schedule timeline.
              </span>
            </div>
          ) : (
            <div style={{ display: "grid", gap: 12 }}>
              <div style={{ display: "grid", gap: 6 }}>
                <label style={{ fontSize: 12, fontWeight: 600, color: "#1f2c6f" }}>
                  Consecutive Timing Type
                </label>
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                  <label
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      fontSize: 13,
                      color: "#1f2c6f",
                      cursor: "pointer",
                      padding: "8px 12px",
                      borderRadius: 6,
                      border: "1px solid",
                      borderColor: consecutiveType === "any_consecutive" ? "#3B4197" : "#cbd5e1",
                      background: consecutiveType === "any_consecutive" ? "#eff6ff" : "#ffffff",
                    }}
                  >
                    <input
                      type="radio"
                      name="consecutiveType"
                      value="any_consecutive"
                      checked={consecutiveType === "any_consecutive"}
                      onChange={() => setConsecutiveType("any_consecutive")}
                    />
                    <span style={{ fontWeight: consecutiveType === "any_consecutive" ? 700 : 500 }}>
                      Consecutive Random Periods (Any 2 consecutive slots)
                    </span>
                  </label>

                  <label
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      fontSize: 13,
                      color: "#1f2c6f",
                      cursor: "pointer",
                      padding: "8px 12px",
                      borderRadius: 6,
                      border: "1px solid",
                      borderColor: consecutiveType === "specific_consecutive" ? "#3B4197" : "#cbd5e1",
                      background: consecutiveType === "specific_consecutive" ? "#eff6ff" : "#ffffff",
                    }}
                  >
                    <input
                      type="radio"
                      name="consecutiveType"
                      value="specific_consecutive"
                      checked={consecutiveType === "specific_consecutive"}
                      onChange={() => setConsecutiveType("specific_consecutive")}
                    />
                    <span style={{ fontWeight: consecutiveType === "specific_consecutive" ? 700 : 500 }}>
                      Specified Consecutive Periods (Strict pair)
                    </span>
                  </label>
                </div>
              </div>

              {consecutiveType === "specific_consecutive" ? (
                <div style={{ display: "grid", gap: 6, maxWidth: 480, marginTop: 4 }}>
                  <label style={{ fontSize: 12, fontWeight: 600, color: "#1f2c6f" }}>
                    Select Exact Consecutive Period Pair
                  </label>
                  <select
                    value={specificConsecutiveSlot}
                    onChange={(e) => setSpecificConsecutiveSlot(e.target.value)}
                    className="tt-select"
                  >
                    {actualPeriodStructure.consecutivePairs.map((pair) => (
                      <option key={pair.value} value={pair.value}>
                        {pair.label}
                      </option>
                    ))}
                  </select>
                  <span style={{ fontSize: 11, color: "#64748b" }}>
                    The solver will strictly schedule this subject in this dynamic consecutive pair.
                  </span>
                </div>
              ) : (
                <span style={{ fontSize: 11, color: "#64748b" }}>
                  The solver will automatically schedule 2 continuous periods together at any open consecutive slot.
                </span>
              )}
            </div>
          )}
        </div>

        {/* 4. Action Buttons */}
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 6, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={handleSaveRule}
            style={{
              padding: "9px 20px",
              fontSize: 13,
              fontWeight: 700,
              borderRadius: 8,
              background: "#3B4197",
              color: "#ffffff",
              border: "1px solid #3B4197",
              cursor: "pointer",
              transition: "background 0.15s ease",
            }}
          >
            {editingRuleId ? "Update Placement Rule" : "Save Placement Rule"}
          </button>

          {editingRuleId || selectedSubject ? (
            <button
              type="button"
              onClick={handleResetForm}
              style={{
                padding: "8px 14px",
                fontSize: 12,
                fontWeight: 600,
                borderRadius: 8,
                background: "#ffffff",
                color: "#1f2c6f",
                border: "1px solid #bfdbfe",
                cursor: "pointer",
              }}
            >
              Cancel
            </button>
          ) : null}

          {editingRuleId ? (
            <button
              type="button"
              onClick={() => handleDeleteRule(editingRuleId)}
              style={{
                padding: "8px 14px",
                fontSize: 12,
                fontWeight: 600,
                borderRadius: 8,
                background: "#ffffff",
                color: "#b91c1c",
                border: "1px solid #fecaca",
                cursor: "pointer",
              }}
            >
              Delete This Rule
            </button>
          ) : null}
        </div>
      </div>

      {/* 5. Active Configured Rules Table */}
      <div style={{ display: "grid", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <span style={{ fontSize: 13, fontWeight: 700, color: "#1f2c6f" }}>
            Active Configured Placement Rules ({configuredRules.length})
          </span>
          {configuredRules.length > 0 ? (
            <button
              type="button"
              onClick={handleClearAllRules}
              style={{
                background: "transparent",
                border: "none",
                color: "#b91c1c",
                fontSize: 12,
                fontWeight: 600,
                cursor: "pointer",
                padding: "2px 6px",
              }}
            >
              Clear All Rules
            </button>
          ) : null}
        </div>

        {configuredRules.length > 0 ? (
          <div style={{ display: "grid", gap: 8 }}>
            {configuredRules.map((rule) => {
              const isDouble = Boolean(rule.isDoublePeriod);
              const day = rule.preferredDay || "any";
              const slot = rule.preferredPeriodSlot || "any";
              const consType = rule.consecutiveType || (slot.includes("-") ? "specific_consecutive" : "any_consecutive");

              let periodLabel = "Flexible Period";
              let isOutOfRange = false;
              if (isDouble) {
                if (consType === "specific_consecutive" && slot.includes("-")) {
                  const [p1Num, p2Num] = slot.split("-").map(Number);
                  if (p1Num > actualPeriodStructure.count || p2Num > actualPeriodStructure.count) {
                    isOutOfRange = true;
                  }
                  const matchedPair = actualPeriodStructure.consecutivePairs.find((cp) => cp.value === slot);
                  periodLabel = matchedPair ? matchedPair.label : getOrdinalPeriodPairLabel(p1Num, p2Num);
                } else {
                  periodLabel = "Any 2 Consecutive Periods";
                }
              } else {
                if (slot === "first" || slot === "1") {
                  const p1 = actualPeriodStructure.periods[0];
                  periodLabel = `${getOrdinalPeriodLabel(1)} (${p1?.timeSpan || "07:30 AM – 08:20 AM"})`;
                } else if (slot === "last") {
                  const pLast = actualPeriodStructure.periods[actualPeriodStructure.periods.length - 1];
                  periodLabel = `Last Period (${getOrdinalPeriodLabel(actualPeriodStructure.count)}${pLast ? ` • ${pLast.timeSpan}` : ""})`;
                } else if (slot === "morning") {
                  periodLabel = `Morning Classes (${getOrdinalPeriodLabel(1)} – ${getOrdinalPeriodLabel(actualPeriodStructure.lunchAfter)})`;
                } else if (slot === "afternoon") {
                  periodLabel = `Afternoon Classes (${getOrdinalPeriodLabel(actualPeriodStructure.lunchAfter + 1)} – ${getOrdinalPeriodLabel(actualPeriodStructure.count)})`;
                } else if (slot !== "any") {
                  const pNum = Number(slot);
                  if (pNum > actualPeriodStructure.count) {
                    isOutOfRange = true;
                  }
                  const matchedP = actualPeriodStructure.periods.find((p) => p.num === pNum);
                  periodLabel = matchedP ? `${matchedP.label} (${matchedP.timeSpan})` : getOrdinalPeriodLabel(slot);
                }
              }

              const isBeingEdited = editingRuleId === rule.id || editingRuleId === rule.subjectCode;

              return (
                <div
                  key={rule.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    background: isBeingEdited ? "#eff6ff" : "#ffffff",
                    border: "1px solid",
                    borderColor: isBeingEdited ? "#3B4197" : "#dce5ff",
                    padding: "10px 14px",
                    borderRadius: 8,
                    fontSize: 12,
                    gap: 12,
                    flexWrap: "wrap",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                    <span style={{ fontWeight: 700, color: "#1f2c6f", fontSize: 13 }}>
                      {rule.subjectCode}
                    </span>
                    <span style={{ color: "#334155", fontSize: 13 }}>
                      {rule.subjectName}
                    </span>
                    <span
                      style={{
                        fontSize: 10,
                        fontWeight: 600,
                        background: "#eff6ff",
                        color: "#1e40af",
                        border: "1px solid #dce5ff",
                        padding: "1px 6px",
                        borderRadius: 4,
                      }}
                    >
                      Grade {rule.gradeLevel || "All"}
                    </span>
                  </div>

                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    {/* Day Badge */}
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        background: day !== "any" ? "#3B4197" : "#eff6ff",
                        color: day !== "any" ? "#ffffff" : "#1e40af",
                        padding: "3px 8px",
                        borderRadius: 4,
                        border: "1px solid",
                        borderColor: day !== "any" ? "#3B4197" : "#bfdbfe",
                      }}
                    >
                      {day !== "any" ? `${day} Only` : "Any Day"}
                    </span>

                    {/* Period Badge */}
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 600,
                        background: isOutOfRange ? "#fffbeb" : "#f4f7ff",
                        color: isOutOfRange ? "#92400e" : "#1f2c6f",
                        padding: "3px 8px",
                        borderRadius: 4,
                        border: "1px solid",
                        borderColor: isOutOfRange ? "#fde68a" : "#bfdbfe",
                      }}
                    >
                      {periodLabel}
                    </span>

                    {isOutOfRange ? (
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          background: "#fef2f2",
                          color: "#991b1b",
                          padding: "3px 8px",
                          borderRadius: 4,
                          border: "1px solid #fecaca",
                        }}
                      >
                        Exceeds {actualPeriodStructure.count}-Period Limit
                      </span>
                    ) : null}

                    {/* Double Period Pill */}
                    {isDouble ? (
                      <span
                        style={{
                          fontSize: 10,
                          fontWeight: 700,
                          background: "#e0e7ff",
                          color: "#3730a3",
                          padding: "3px 6px",
                          borderRadius: 4,
                          border: "1px solid #c7d2fe",
                        }}
                      >
                        Double Period Block
                      </span>
                    ) : null}

                    {/* Actions */}
                    <button
                      type="button"
                      onClick={() => handleEditRule(rule)}
                      style={{
                        padding: "4px 10px",
                        borderRadius: 6,
                        background: "#eff6ff",
                        border: "1px solid #bfdbfe",
                        color: "#1d4ed8",
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      Edit
                    </button>

                    <button
                      type="button"
                      onClick={() => handleDeleteRule(rule.id)}
                      style={{
                        padding: "4px 10px",
                        borderRadius: 6,
                        background: "#ffffff",
                        border: "1px solid #fecaca",
                        color: "#b91c1c",
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      Delete
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div
            style={{
              padding: "24px 16px",
              textAlign: "center",
              background: "#f4f7ff",
              border: "1px dashed #bfdbfe",
              borderRadius: 8,
              color: "#5d698f",
              fontSize: 12,
            }}
          >
            No custom subject placement rules configured for {activeLevel.toUpperCase()}. Use the subject lookup above to set day locks or consecutive period requirements.
          </div>
        )}
      </div>
    </div>
  );
}

function BreakCard({ title, config, onChange, maxPeriods = 9, disabledSlots = [] }) {
  const isEnabled = config?.enabled ?? true;
  const dur = config?.duration ?? 15;
  const durNum = Number(dur);
  const isDurInvalid = dur === "" || !Number.isFinite(durNum) || durNum < 5 || durNum > 90;
  const afterP = Math.min(maxPeriods, Math.max(1, config?.afterPeriod ?? 2));
  const slotOptions = Array.from({ length: maxPeriods }, (_, idx) => idx + 1);
  const disabledSet = new Set(disabledSlots);

  return (
    <div style={{ border: "1px solid #e3e7ef", borderRadius: 10, padding: 12, background: isEnabled ? "#ffffff" : "#f8fafc" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: isEnabled ? 8 : 4 }}>
        <span style={{ fontSize: 13, fontWeight: 700, color: "#1f2c6f" }}>{title}</span>
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontWeight: 600, color: "#334155", cursor: "pointer" }}>
          <input
            type="checkbox"
            checked={isEnabled}
            onChange={(e) => onChange({ ...config, enabled: e.target.checked })}
          />
          Enabled
        </label>
      </div>

      {isEnabled ? (
        <div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <Field label="Duration (mins)">
              <input
                type="number"
                min={5}
                max={90}
                value={dur}
                onChange={(e) => {
                  const raw = e.target.value;
                  onChange({ ...config, duration: raw === "" ? "" : Number(raw) });
                }}
                onBlur={(e) => {
                  const clamped = clampBreakDuration(e.target.value);
                  if (Number(e.target.value) !== clamped) {
                    onChange({ ...config, duration: clamped });
                  }
                }}
                className="tt-input" style={{
                  border: isDurInvalid ? "1.5px solid #dc2626" : inputStyle().border,
                  background: isDurInvalid ? "#fef2f2" : "#ffffff",
                }}
              />
            </Field>

            <Field label="Placement">
              <select
                value={afterP}
                onChange={(e) => {
                  const val = Math.min(maxPeriods, Math.max(1, Number(e.target.value) || 1));
                  onChange({ ...config, afterPeriod: val });
                }}
                className="tt-input"
              >
                {slotOptions.map((slot) => (
                  <option key={slot} value={slot} disabled={disabledSet.has(slot) && slot !== afterP}>
                    After {getOrdinalPeriodLabel(slot)}
                    {disabledSet.has(slot) && slot !== afterP ? " (Out of order)" : ""}
                  </option>
                ))}
              </select>
            </Field>
          </div>
          {isDurInvalid && (
            <div style={{ marginTop: 4, fontSize: 10.5, fontWeight: 700, color: "#dc2626" }}>
              Break duration must be between 5 and 90 minutes.
            </div>
          )}
        </div>
      ) : (
        <p style={{ margin: 0, color: "#8a96b6", fontSize: 12 }}>Break disabled for this session.</p>
      )}
    </div>
  );
}

function CheckboxRule({ label, description, checked, onChange }) {
  return (
    <label style={{ display: "flex", alignItems: "flex-start", gap: 10, cursor: "pointer" }}>
      <input
        type="checkbox"
        checked={checked ?? false}
        onChange={(e) => onChange(e.target.checked)}
        style={{ marginTop: 3 }}
      />
      <div>
        <span style={{ color: "#1f2c6f", fontSize: 13, fontWeight: 700 }}>{label}</span>
        <p style={{ margin: "2px 0 0", color: "#5d698d", fontSize: 12 }}>{description}</p>
      </div>
    </label>
  );
}

function Field({ label, children }) {
  return (
    <label style={{ display: "grid", gap: 4 }}>
      <span style={{ margin: 0, color: "#5f6b90", fontSize: 12, fontWeight: 600 }}>{label}</span>
      {children}
    </label>
  );
}

function inputStyle() {
  return {
    width: "100%",
    height: 36,
    border: "1px solid #cfd7ef",
    borderRadius: 9,
    padding: "0 10px",
    fontSize: 13,
    color: "#1f2c6f",
    boxSizing: "border-box",
    background: "#ffffff",
  };
}

function selectStyle() {
  return {
    ...inputStyle(),
    appearance: "none",
  };
}

function subTabButtonStyle(active) {
  return {
    border: active ? "1.5px solid #3B4197" : "1px solid #dce5ff",
    background: active ? "#3B4197" : "#ffffff",
    color: active ? "#ffffff" : "#475569",
    borderRadius: 10,
    padding: "9px 15px",
    fontSize: 13,
    fontWeight: active ? 700 : 600,
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: 7,
    boxShadow: active ? "0 4px 12px rgba(59, 65, 151, 0.2)" : "0 1px 3px rgba(0,0,0,0.02)",
    transition: "all 0.15s ease",
  };
}

function levelPillStyle(active) {
  return {
    border: "none",
    background: active ? "#3B4197" : "transparent",
    color: active ? "#ffffff" : "#4d5a84",
    borderRadius: 8,
    padding: "6px 12px",
    fontSize: 12,
    fontWeight: 700,
    cursor: "pointer",
  };
}

function sessionTabStyle(active) {
  return {
    border: "none",
    background: active ? "#ffffff" : "transparent",
    color: active ? "#2c3886" : "#5d698d",
    borderRadius: 999,
    padding: "6px 16px",
    fontSize: 13,
    fontWeight: active ? 700 : 500,
    cursor: "pointer",
    boxShadow: active ? "0 2px 6px rgba(44, 56, 134, 0.15)" : "none",
  };
}

function dayPillStyle(isActiveSession, isOtherSession) {
  if (isActiveSession) {
    return {
      border: "1.5px solid #1d4ed8",
      background: "#2563eb",
      color: "#ffffff",
      borderRadius: 999,
      padding: "6px 18px",
      fontSize: 13,
      fontWeight: 700,
      cursor: "pointer",
      boxShadow: "0 2px 6px rgba(37, 99, 235, 0.25)",
      transition: "all 0.15s ease",
    };
  }

  if (isOtherSession) {
    return {
      border: "1.5px solid #0891b2",
      background: "#ecfeff",
      color: "#0e7490",
      borderRadius: 999,
      padding: "6px 18px",
      fontSize: 13,
      fontWeight: 700,
      cursor: "pointer",
      transition: "all 0.15s ease",
    };
  }

  // Not selected (off day) - greyed out
  return {
    border: "1px solid #cbd5e1",
    background: "#f1f5f9",
    color: "#94a3b8",
    borderRadius: 999,
    padding: "6px 18px",
    fontSize: 13,
    fontWeight: 500,
    cursor: "pointer",
    opacity: 0.85,
    transition: "all 0.15s ease",
  };
}

function primaryActionStyle(variant = "primary") {
  const isSuccess = variant === "success";
  return {
    border: "none",
    background: isSuccess ? "#16a34a" : "#3B4197",
    color: "#ffffff",
    borderRadius: 10,
    minHeight: 48,
    padding: "12px 26px",
    fontSize: 14,
    fontWeight: 700,
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    boxShadow: isSuccess ? "0 4px 14px rgba(22, 163, 74, 0.28)" : "0 4px 14px rgba(59, 65, 151, 0.28)",
    transition: "all 0.18s ease",
  };
}

function mergeLevelConfig(incoming, defaultConfig) {
  if (!incoming || typeof incoming !== "object") return defaultConfig;

  const defaultDays = {
    Monday: "regular",
    Tuesday: "regular",
    Wednesday: "regular",
    Thursday: "regular",
    Friday: "shortened",
    Saturday: "off",
    Sunday: "off",
  };

  const dayAssignments = {
    ...defaultDays,
    ...(defaultConfig.dayAssignments || {}),
    ...(incoming.dayAssignments || {}),
  };

  // Backwards compatibility: If legacy saved Saturday as shortened and Friday as regular, migrate to requested default
  if (incoming.dayAssignments && incoming.dayAssignments.Friday === "regular" && incoming.dayAssignments.Saturday === "shortened") {
    dayAssignments.Friday = "shortened";
    dayAssignments.Saturday = "off";
  }

  // Backwards compatibility for daySessions
  if (incoming.daySessions) {
    Object.entries(incoming.daySessions).forEach(([d, val]) => {
      dayAssignments[d] = val;
    });
  }

  const mode = "manual";
  const periodCalculationMode = "manual";
  const periodStructureMode = "configured";

  const defaultReg = defaultConfig.sessions.regular;
  const defaultShort = defaultConfig.sessions.shortened;

  const incomingReg = incoming.sessions?.regular || {};
  const incomingShort = incoming.sessions?.shortened || {};

  return {
    schoolStartTime: incoming.schoolStartTime || defaultConfig.schoolStartTime || "07:30",
    schoolEndTime: (incoming.schoolEndTime === "16:30" || !incoming.schoolEndTime) ? (defaultConfig.schoolEndTime || "17:00") : incoming.schoolEndTime,
    periodCalculationMode,
    periodStructureMode,
    dayAssignments,
    sessions: {
      regular: {
        duration: Number(incomingReg.duration ?? incoming.sessionDurations?.regular ?? defaultReg.duration) || 60,
        manualPeriodCount: Number(incomingReg.manualPeriodCount ?? incoming.manualPeriodCount ?? defaultReg.manualPeriodCount) || 8,
        breaks: {
          morning: { ...defaultReg.breaks.morning, ...(incomingReg.breaks?.morning || incoming.breaks?.morning || {}) },
          lunch: { ...defaultReg.breaks.lunch, ...(incomingReg.breaks?.lunch || incoming.breaks?.lunch || {}) },
          afternoon: { ...defaultReg.breaks.afternoon, ...(incomingReg.breaks?.afternoon || incoming.breaks?.afternoon || {}) },
        },
      },
      shortened: {
        duration: Number(incomingShort.duration ?? incoming.sessionDurations?.shortened ?? defaultShort.duration) || 45,
        manualPeriodCount: Number(incomingShort.manualPeriodCount ?? defaultShort.manualPeriodCount) || 6,
        breaks: {
          morning: { ...defaultShort.breaks.morning, ...(incomingShort.breaks?.morning || {}) },
          lunch: { ...defaultShort.breaks.lunch, ...(incomingShort.breaks?.lunch || {}) },
          afternoon: { ...defaultShort.breaks.afternoon, ...(incomingShort.breaks?.afternoon || {}) },
        },
      },
    },
    constraints: {
      ...defaultConfig.constraints,
      ...(incoming.constraints || {}),
    },
  };
}

function getInitialProfile() {
  if (typeof window === "undefined") return DEFAULT_PROFILE;
  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) return DEFAULT_PROFILE;
    const parsed = JSON.parse(raw);
    const yearCheck = validateAcademicYearLabel(parsed.academicYear);
    const safeAcademicYear = yearCheck.valid ? yearCheck.normalized : DEFAULT_PROFILE.academicYear;
    const initialSchoolLogo = (parsed.schoolLogoUrl && parsed.schoolLogoUrl.startsWith("data:"))
      ? parsed.schoolLogoUrl
      : "/diadi-nhs-logo.png?v=1980";
    const jhsLogo = (parsed.brandingByLevel?.jhs?.schoolLogoUrl && parsed.brandingByLevel?.jhs?.schoolLogoUrl.startsWith("data:"))
      ? parsed.brandingByLevel.jhs.schoolLogoUrl
      : initialSchoolLogo;
    const shsLogo = (parsed.brandingByLevel?.shs?.schoolLogoUrl && parsed.brandingByLevel?.shs?.schoolLogoUrl.startsWith("data:"))
      ? parsed.brandingByLevel.shs.schoolLogoUrl
      : initialSchoolLogo;
    const repaired = {
      ...DEFAULT_PROFILE,
      ...parsed,
      academicYear: safeAcademicYear,
      schoolLogoUrl: initialSchoolLogo,
      brandingByLevel: {
        jhs: {
          ...DEFAULT_PROFILE.brandingByLevel.jhs,
          ...(parsed.brandingByLevel?.jhs || {}),
          schoolLogoUrl: jhsLogo,
        },
        shs: {
          ...DEFAULT_PROFILE.brandingByLevel.shs,
          ...(parsed.brandingByLevel?.shs || {}),
          schoolLogoUrl: shsLogo,
        },
      },
      schoolType: parsed.schoolType || DEFAULT_PROFILE.schoolType,
      signatoryMode: parsed.signatoryMode || DEFAULT_PROFILE.signatoryMode,
      signatoriesByLevel: {
        jhs: {
          ...DEFAULT_PROFILE.signatoriesByLevel.jhs,
          ...(parsed.signatoriesByLevel?.jhs || {}),
        },
        shs: {
          ...DEFAULT_PROFILE.signatoriesByLevel.shs,
          ...(parsed.signatoriesByLevel?.shs || {}),
        },
      },
      signatories: {
        ...DEFAULT_PROFILE.signatories,
        ...(parsed.signatories || {}),
      },
    };
    if (!yearCheck.valid) {
      try {
        window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(repaired));
      } catch (e) { }
    }
    return repaired;
  } catch {
    return DEFAULT_PROFILE;
  }
}

function getInitialConfigs() {
  if (typeof window === "undefined") return DEFAULT_CONFIGS;
  try {
    const raw = window.localStorage.getItem(CONFIG_STORAGE_KEY);
    if (!raw) return DEFAULT_CONFIGS;
    const parsed = JSON.parse(raw);
    return {
      jhs: mergeLevelConfig(parsed?.jhs, DEFAULT_CONFIGS.jhs),
      shs: mergeLevelConfig(parsed?.shs, DEFAULT_CONFIGS.shs),
    };
  } catch {
    return DEFAULT_CONFIGS;
  }
}

function calculatePeriodRecommendation({
  startTimeStr = "07:30",
  endTimeStr = "17:00",
  duration = 50,
  breaksConfig = {},
  levelKey = "jhs",
  dayAssignments = {},
  activeSession = "regular",
}) {
  // Count total active instructional days across the school week (excluding 'off' days)
  const totalSchoolDays = Object.values(dayAssignments || {}).filter(
    (s) => s !== "off"
  ).length || 5;

  let maxSectionWeeklyPeriods = 0;
  let maxSectionLabel = "";

  if (typeof window !== "undefined") {
    try {
      const rawSections = window.localStorage.getItem("turotugma_sections_created");
      const rawSubjects = window.localStorage.getItem("turotugma_subjects");
      const parsedSubjects = rawSubjects ? JSON.parse(rawSubjects) : [];
      const targetLevel = String(levelKey || "jhs").toLowerCase();

      // Filter subjects for target school level
      const activeSubjects = Array.isArray(parsedSubjects) ? parsedSubjects.filter((s) => {
        if (!s) return false;
        const sLevel = String(s.schoolLevel || s.educationLevel || s.level || "").toLowerCase();
        const gNum = parseInt(String(s.gradeLevel || s.yearLevel || "").replace(/\D/g, ""), 10);
        const isShsGrade = gNum === 11 || gNum === 12;
        const isJhsGrade = gNum >= 7 && gNum <= 10;
        if (targetLevel.startsWith("shs")) return sLevel.includes("shs") || sLevel.includes("senior") || isShsGrade;
        return sLevel.includes("jhs") || sLevel.includes("junior") || isJhsGrade || (!sLevel && !isShsGrade);
      }) : [];

      let sectionsList = [];
      if (rawSections) {
        try {
          const parsedSec = JSON.parse(rawSections);
          if (Array.isArray(parsedSec)) {
            sectionsList = parsedSec.filter((sec) => {
              const gNum = parseInt(String(sec.grade || sec.gradeLevel || "").replace(/\D/g, ""), 10);
              if (targetLevel.startsWith("shs")) return gNum === 11 || gNum === 12;
              return gNum >= 7 && gNum <= 10;
            });
          }
        } catch (e) { }
      }

      if (sectionsList.length > 0) {
        // Calculate true per-section weekly period load based on track & curriculum
        sectionsList.forEach((sec) => {
          const secClassification = String(sec.track || sec.classification || "Regular").toUpperCase();
          const secGrade = parseInt(String(sec.grade || sec.gradeLevel || "7").replace(/\D/g, ""), 10);

          let secWeeklyPeriods = 0;
          activeSubjects.forEach((sub) => {
            const subGrade = parseInt(String(sub.gradeLevel || "").replace(/\D/g, ""), 10);
            if (subGrade && subGrade !== secGrade && !String(sub.gradeLevel).includes("7–10") && !String(sub.gradeLevel).includes("7-10")) {
              return;
            }

            const code = String(sub.subjectCode || "").toUpperCase();
            const name = String(sub.subjectName || "").toUpperCase();
            const type = String(sub.subjectType || "").toLowerCase();
            const scope = String(sub.programScope || "").toUpperCase();

            let matches = false;
            if (type === "core" || scope.includes("UNIVERSAL") || scope === "ALL") {
              matches = true;
            } else if (scope.includes("REGULAR") && (secClassification === "REGULAR" || secClassification === "GENERAL")) {
              matches = true;
            } else if (scope.includes("SPA") && secClassification === "SPA") {
              matches = true;
            } else if (scope.includes("SPJ") && secClassification === "SPJ") {
              matches = true;
            } else if ((scope.includes("STEM") || scope.includes("STE")) && secClassification.includes("STEM")) {
              matches = true;
            } else if (type === "specialized" && (name.includes(secClassification) || code.includes(secClassification))) {
              matches = true;
            }

            if (matches) {
              const p = Number(sub.classesPerWeek || sub.weeklyPeriods || sub.hoursPerWeek || 4);
              secWeeklyPeriods += (isNaN(p) || p <= 0 ? 4 : Math.min(10, p));
            }
          });

          if (secWeeklyPeriods > maxSectionWeeklyPeriods) {
            maxSectionWeeklyPeriods = secWeeklyPeriods;
            maxSectionLabel = `${sec.name || `Grade ${secGrade}`} (${sec.track || "Regular"})`;
          }
        });
      }

      // Fallback: DepEd standard section curriculum load is ~35-37 weekly periods
      if (maxSectionWeeklyPeriods === 0) {
        maxSectionWeeklyPeriods = 37;
        maxSectionLabel = "Standard DepEd Curriculum (Core + Specialization)";
      }
    } catch (e) {
      maxSectionWeeklyPeriods = 37;
      maxSectionLabel = "Standard DepEd Curriculum";
    }
  } else {
    maxSectionWeeklyPeriods = 37;
    maxSectionLabel = "Standard DepEd Curriculum";
  }

  // Calculate daily curriculum demand: weekly periods divided across all active school days
  const requiredFromCurriculum = Math.ceil(maxSectionWeeklyPeriods / Math.max(1, totalSchoolDays));

  const parseMins = (t) => {
    const parts = String(t).split(":").map(Number);
    if (parts.length < 2 || isNaN(parts[0]) || isNaN(parts[1])) return 0;
    return parts[0] * 60 + parts[1];
  };
  const startMins = parseMins(startTimeStr);
  const endMins = parseMins(endTimeStr);

  const totalSchoolMins = endMins > startMins ? endMins - startMins : 0;
  let totalBreakMins = 0;
  if (breaksConfig?.morning?.enabled) totalBreakMins += clampBreakDuration(breaksConfig.morning.duration);
  if (breaksConfig?.lunch?.enabled) totalBreakMins += clampBreakDuration(breaksConfig.lunch.duration);
  if (breaksConfig?.afternoon?.enabled) totalBreakMins += clampBreakDuration(breaksConfig.afternoon.duration);

  const netTeachingMins = Math.max(0, totalSchoolMins - totalBreakMins);
  const dur = clampPeriodDuration(duration || 50);
  const timeCapacity = dur > 0 ? Math.floor(netTeachingMins / dur) : 8;

  // The recommended periods is based on curriculum demand (capped at 10)
  const recommendedPeriods = Math.max(1, Math.min(10, requiredFromCurriculum || 8));

  return {
    recommendedPeriods,
    activeDaysCount: totalSchoolDays,
    requiredFromCurriculum,
    maxGradeWeeklyPeriods: maxSectionWeeklyPeriods,
    maxGradeLabel: maxSectionLabel,
    totalSchoolMins,
    totalBreakMins,
    netTeachingMins,
    timeCapacity,
  };
}

function BellTimelineVisualizer({
  levelConfig,
  activeSession,
  activeLevel,
  onBreakMove,
  onApplyPreset,
  onSyncOperatingHours,
  onAdjustStartTime,
}) {
  const sessionConfig = levelConfig?.sessions?.[activeSession] || {};
  const startTimeStr = levelConfig?.schoolStartTime || "07:30";
  const duration = clampPeriodDuration(sessionConfig.duration);
  const periodCount = Math.max(1, Math.min(10, Number(sessionConfig.manualPeriodCount || levelConfig?.manualPeriodCount) || 8));
  const breaks = sessionConfig.breaks || {};
  const constraints = levelConfig?.constraints || {};

  const [draggedBreakKey, setDraggedBreakKey] = useState(null);
  const [hoveredPeriodNum, setHoveredPeriodNum] = useState(null);

  const [startH, startM] = (startTimeStr || "07:30").split(":").map(Number);
  const parsedStartH = Number.isFinite(startH) ? startH : 7;
  const parsedStartM = Number.isFinite(startM) ? startM : 30;
  let currentMins = parsedStartH * 60 + parsedStartM;
  const dayStartMins = currentMins;

  const formatTime = (totalMins) => {
    let hrs = Math.floor(totalMins / 60) % 24;
    let mins = totalMins % 60;
    const ampm = hrs >= 12 ? "PM" : "AM";
    let displayH = hrs % 12;
    if (displayH === 0) displayH = 12;
    const strH = String(displayH).padStart(2, "0");
    const strM = String(mins).padStart(2, "0");
    return `${strH}:${strM} ${ampm}`;
  };

  const format24Time = (totalMins) => {
    const hrs = Math.floor(totalMins / 60) % 24;
    const mins = totalMins % 60;
    return `${String(hrs).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
  };

  const items = [];
  const activeBreaks = [
    { key: "morning", name: "Morning Recess", color: "#b45309", bg: "#fffbeb", border: "#f59e0b", ...(breaks.morning || {}) },
    { key: "lunch", name: "Lunch Break", color: "#b45309", bg: "#fffbeb", border: "#f59e0b", ...(breaks.lunch || {}) },
    { key: "afternoon", name: "Afternoon Break", color: "#b45309", bg: "#fffbeb", border: "#f59e0b", ...(breaks.afternoon || {}) },
  ];

  const lunchAfterPeriod = breaks.lunch?.enabled ? Number(breaks.lunch.afterPeriod) : 4;
  const flagPeriod = constraints.enforceFixedPeriods ? Number(constraints.flagCeremonyPeriod) : null;

  for (let p = 1; p <= periodCount; p++) {
    const periodStart = currentMins;
    const periodEnd = currentMins + duration;
    items.push({
      type: "period",
      num: p,
      label: getOrdinalPeriodLabel(p),
      duration,
      startMins: periodStart,
      endMins: periodEnd,
      startTimeStr: formatTime(periodStart),
      endTimeStr: formatTime(periodEnd),
    });
    currentMins = periodEnd;

    activeBreaks.forEach((brk) => {
      if (brk.enabled && Number(brk.afterPeriod) === p) {
        const brkDuration = clampBreakDuration(brk.duration);
        const brkStart = currentMins;
        const brkEnd = currentMins + brkDuration;
        items.push({
          type: "break",
          key: brk.key,
          name: brk.name,
          duration: brkDuration,
          startMins: brkStart,
          endMins: brkEnd,
          afterPeriod: p,
          startTimeStr: formatTime(brkStart),
          endTimeStr: formatTime(brkEnd),
          color: brk.color,
          bg: brk.bg,
          border: brk.border,
        });
        currentMins = brkEnd;
      }
    });
  }

  const dayEndMins = currentMins;
  const totalScheduleMins = Math.max(1, dayEndMins - dayStartMins);
  const totalInstructionalMins = periodCount * duration;
  const totalBreakMins = totalScheduleMins - totalInstructionalMins;
  const efficiencyRatio = Math.round((totalInstructionalMins / totalScheduleMins) * 100);

  const dayMap = levelConfig?.dayAssignments || {};
  const regDaysCount = Object.values(dayMap).filter((v) => v === "regular").length;
  const shortDaysCount = Object.values(dayMap).filter((v) => v === "shortened").length;
  const regPeriodsCount = Number(levelConfig?.sessions?.regular?.manualPeriodCount || levelConfig?.manualPeriodCount) || 8;
  const shortPeriodsCount = Number(levelConfig?.sessions?.shortened?.manualPeriodCount || levelConfig?.manualPeriodCount) || 6;
  const regDurMins = clampPeriodDuration(levelConfig?.sessions?.regular?.duration);
  const shortDurMins = clampPeriodDuration(levelConfig?.sessions?.shortened?.duration || 45);
  const weeklyPeriodsTotal = regDaysCount * regPeriodsCount + shortDaysCount * shortPeriodsCount;
  const weeklyContactHrs = Math.round(((regDaysCount * regPeriodsCount * regDurMins + shortDaysCount * shortPeriodsCount * shortDurMins) / 60) * 10) / 10;

  return (
    <div
      style={{
        border: "1px solid #dce5ff",
        borderRadius: 14,
        padding: 18,
        background: "#ffffff",
        boxShadow: "0 4px 14px rgba(31, 44, 111, 0.05)",
      }}
    >
      {/* Header: Interactive Period Timeline */}
      <div style={{ marginBottom: 10, display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <h4 style={{ margin: 0, color: "#1f2c6f", fontSize: 15, fontWeight: 800 }}>
            Interactive Period Schedule
          </h4>
          <span style={{ fontSize: 11, fontWeight: 700, color: "#1e40af", background: "#eff6ff", border: "1px solid #bfdbfe", padding: "2px 8px", borderRadius: 6 }}>
            {activeLevel.toUpperCase()} • {activeSession === "regular" ? "Regular Session" : "Shortened Session"} ({periodCount} Periods)
          </span>
        </div>
        <span style={{ fontSize: 11.5, color: "#64748b" }}>
          {formatTime(dayStartMins)} – {formatTime(dayEndMins)} • Drag or use arrows (▲/▼) to reposition breaks
        </span>
      </div>

      {/* Weekly Capacity & Timeline Color Legend */}
      <div
        style={{
          marginBottom: 12,
          padding: "7px 12px",
          background: "#f8fafc",
          border: "1px solid #e2e8f0",
          borderRadius: 8,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          flexWrap: "wrap",
          gap: 8,
          fontSize: 11,
          color: "#475569",
        }}
      >
        <div>
          <strong style={{ color: "#1f2c6f" }}>Weekly Capacity:</strong>{" "}
          {regDaysCount}d Regular ({regPeriodsCount}p × {regDurMins}m)
          {shortDaysCount > 0 ? ` + ${shortDaysCount}d Shortened (${shortPeriodsCount}p × ${shortDurMins}m)` : ""}{" "}
          ={" "}
          <strong style={{ color: "#1e40af" }}>
            {weeklyPeriodsTotal} periods/wk ({weeklyContactHrs} contact hrs)
          </strong>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <span style={{ width: 9, height: 9, borderRadius: 3, background: "#eff6ff", border: "1px solid #60a5fa" }} />
            AM Session
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <span style={{ width: 9, height: 9, borderRadius: 3, background: "#f0fdf4", border: "1px solid #4ade80" }} />
            PM Session
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
            <span style={{ width: 9, height: 9, borderRadius: 3, background: "#fffbeb", border: "1px dashed #f59e0b" }} />
            Breaks ({totalBreakMins}m)
          </span>
        </div>
      </div>

      {/* Overflow Alert if schedule exceeds Daily End Time */}
      {(() => {
        const configuredEndStr = levelConfig?.schoolEndTime || "17:00";
        const [endH, endM] = configuredEndStr.split(":").map(Number);
        const configuredEndMins = (isNaN(endH) ? 17 : endH) * 60 + (isNaN(endM) ? 0 : endM);
        const clashMins = dayEndMins - configuredEndMins;

        if (clashMins > 0) {
          return (
            <div style={{ marginBottom: 12, background: "#fff7ed", border: "1px solid #fdba74", borderRadius: 8, padding: "8px 12px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <span style={{ fontSize: 11.5, color: "#9a3412" }}>
                <strong>Schedule Overflow (+{clashMins} mins):</strong> Schedule finishes at <strong>{formatTime(dayEndMins)}</strong>, exceeding Daily End Time ({formatTime(configuredEndMins)}).
              </span>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                {onAdjustStartTime && dayStartMins > 450 && (
                  <button
                    type="button"
                    onClick={() => onAdjustStartTime("07:30")}
                    style={{
                      background: "#ffffff",
                      color: "#9a3412",
                      border: "1px solid #fdba74",
                      borderRadius: 6,
                      padding: "4px 10px",
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Start at 07:30 AM
                  </button>
                )}
                {onSyncOperatingHours && (
                  <button
                    type="button"
                    onClick={() => onSyncOperatingHours(format24Time(dayEndMins))}
                    style={{
                      background: "#ea580c",
                      color: "#ffffff",
                      border: "none",
                      borderRadius: 6,
                      padding: "4px 10px",
                      fontSize: 11,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    Sync End Time to {formatTime(dayEndMins)}
                  </button>
                )}
              </div>
            </div>
          );
        }
        return null;
      })()}

      {/* Vertical Interactive Periods & Breaks List */}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {items.map((item, idx) => {
          if (item.type === "break") {
            const isBeingDragged = draggedBreakKey === item.key;
            return (
              <div
                key={`break-${item.key}-${idx}`}
                draggable={true}
                onDragStart={(e) => {
                  e.dataTransfer.setData("text/plain", item.key);
                  e.dataTransfer.effectAllowed = "move";
                  setDraggedBreakKey(item.key);
                }}
                onDragEnd={() => {
                  setDraggedBreakKey(null);
                  setHoveredPeriodNum(null);
                }}
                style={{
                  border: isBeingDragged ? "2px solid #d97706" : `1.5px dashed ${item.border || "#f59e0b"}`,
                  background: isBeingDragged ? "#fef3c7" : item.bg || "#fffbeb",
                  borderRadius: 10,
                  padding: "9px 14px",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  color: item.color || "#92400e",
                  fontSize: 13,
                  fontWeight: 700,
                  cursor: "grab",
                  opacity: isBeingDragged ? 0.6 : 1,
                  userSelect: "none",
                  transition: "all 0.15s ease",
                }}
                title="Drag to reposition break or click buttons to adjust"
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ cursor: "grab", color: item.color || "#b45309", fontSize: 12, fontWeight: 800 }}>
                    :::
                  </span>
                  <span>{item.name}</span>
                  <span style={{ fontSize: 11, fontWeight: 600, opacity: 0.85 }}>
                    (After {getOrdinalPeriodLabel(item.afterPeriod)})
                  </span>
                </div>

                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>
                    {item.startTimeStr} – {item.endTimeStr} ({item.duration}m)
                  </span>

                  <div style={{ display: "inline-flex", gap: 4 }}>
                    <button
                      type="button"
                      disabled={item.afterPeriod <= 1}
                      onClick={() => onBreakMove && onBreakMove(item.key, item.afterPeriod - 1)}
                      style={{
                        border: "1px solid #cbd5e1",
                        background: "#ffffff",
                        borderRadius: 4,
                        padding: "1px 6px",
                        fontSize: 10,
                        fontWeight: 700,
                        cursor: item.afterPeriod <= 1 ? "not-allowed" : "pointer",
                        opacity: item.afterPeriod <= 1 ? 0.4 : 1,
                      }}
                      title="Move break 1 period earlier"
                    >
                      ▲
                    </button>
                    <button
                      type="button"
                      disabled={item.afterPeriod >= periodCount - 1}
                      onClick={() => onBreakMove && onBreakMove(item.key, item.afterPeriod + 1)}
                      style={{
                        border: "1px solid #cbd5e1",
                        background: "#ffffff",
                        borderRadius: 4,
                        padding: "1px 6px",
                        fontSize: 10,
                        fontWeight: 700,
                        cursor: item.afterPeriod >= periodCount - 1 ? "not-allowed" : "pointer",
                        opacity: item.afterPeriod >= periodCount - 1 ? 0.4 : 1,
                      }}
                      title="Move break 1 period later"
                    >
                      ▼
                    </button>
                  </div>
                </div>
              </div>
            );
          }

          const isDropTarget = hoveredPeriodNum === item.num;
          const isMorningPeriod = item.num <= lunchAfterPeriod;
          const isAllowedSlot = isBreakDropAllowed(draggedBreakKey, item.num, breaks);

          let pillStyle = isMorningPeriod
            ? {
              border: isDropTarget
                ? isAllowedSlot ? "2px dashed #2563eb" : "2px dashed #ef4444"
                : "1px solid #bfdbfe",
              background: isDropTarget
                ? isAllowedSlot ? "#dbeafe" : "#fef2f2"
                : "#eff6ff",
              color: isDropTarget && !isAllowedSlot ? "#991b1b" : "#1e40af",
            }
            : {
              border: isDropTarget
                ? isAllowedSlot ? "2px dashed #059669" : "2px dashed #ef4444"
                : "1px solid #bbf7d0",
              background: isDropTarget
                ? isAllowedSlot ? "#bbf7d0" : "#fef2f2"
                : "#f0fdf4",
              color: isDropTarget && !isAllowedSlot ? "#991b1b" : "#15803d",
            };

          if (draggedBreakKey && !isAllowedSlot && !isDropTarget) {
            pillStyle = {
              ...pillStyle,
              opacity: 0.45,
              border: "1.5px dashed #fca5a5",
            };
          }

          const isFlagSlot = item.num === flagPeriod;

          return (
            <div
              key={`period-${item.num}`}
              onDragOver={(e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = isAllowedSlot ? "move" : "none";
                setHoveredPeriodNum(item.num);
              }}
              onDragLeave={() => {
                setHoveredPeriodNum(null);
              }}
              onDrop={(e) => {
                e.preventDefault();
                const breakKey = e.dataTransfer.getData("text/plain") || draggedBreakKey;
                setHoveredPeriodNum(null);
                setDraggedBreakKey(null);
                if (breakKey && onBreakMove) {
                  onBreakMove(breakKey, item.num);
                }
              }}
              style={{
                ...pillStyle,
                borderRadius: 10,
                padding: "10px 14px",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                fontSize: 13,
                fontWeight: 700,
                transition: "all 0.15s ease",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <span>{item.label}</span>
                {item.num === 1 && (
                  <span style={{ fontSize: 9.5, fontWeight: 800, background: "#ffffff", color: "#2563eb", border: "1px solid #bfdbfe", padding: "1px 6px", borderRadius: 999 }}>
                    AM Session
                  </span>
                )}
                {item.num === lunchAfterPeriod + 1 && (
                  <span style={{ fontSize: 9.5, fontWeight: 800, background: "#ffffff", color: "#15803d", border: "1px solid #bbf7d0", padding: "1px 6px", borderRadius: 999 }}>
                    PM Session
                  </span>
                )}
                {isFlagSlot ? (
                  <span style={{ fontSize: 10, fontWeight: 700, background: "#dbeafe", color: "#1e40af", padding: "2px 6px", borderRadius: 4 }}>
                    Mon Flag Ceremony / HGP Slot
                  </span>
                ) : null}
              </div>
              <span style={{ fontSize: 12, fontWeight: 600 }}>
                {isDropTarget
                  ? isAllowedSlot
                    ? `Drop break after ${item.label}`
                    : `Cannot drop here (Must keep chronological order)`
                  : `${item.startTimeStr} – ${item.endTimeStr}`}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Backward compatibility alias
function VisualSchedulePreview(props) {
  return <BellTimelineVisualizer {...props} />;
}

function LiveLetterheadPreview({ profile, targetLevel = "jhs" }) {
  const isShs = targetLevel === "shs";
  const branding = getLevelBranding(profile, targetLevel);
  const showDepEd = branding.showDepEdSeal !== false;
  const depedLogo = branding.depedSealUrl || branding.depedLogoUrl;

  const levelData = (profile?.signatoriesByLevel && profile?.signatoriesByLevel[targetLevel])
    ? profile.signatoriesByLevel[targetLevel]
    : (DEFAULT_SIGNATORIES_BY_LEVEL[targetLevel] || DEFAULT_SIGNATORIES_BY_LEVEL.jhs);

  const preparedByList = (Array.isArray(levelData.preparedBy) && levelData.preparedBy.length > 0)
    ? levelData.preparedBy
    : (profile?.signatories?.preparedBy || DEFAULT_PROFILE.signatories.preparedBy);
  const conformed = levelData.conformed || profile?.signatories?.conformed || DEFAULT_PROFILE.signatories.conformed;
  const recommending = levelData.recommendingApproval || profile?.signatories?.recommendingApproval || DEFAULT_PROFILE.signatories.recommendingApproval;
  const approved = levelData.approved || profile?.signatories?.approved || DEFAULT_PROFILE.signatories.approved;
  const showConformed = levelData.showConformed !== false && Boolean(conformed?.name?.trim());

  return (
    <div
      style={{
        background: "#ffffff",
        border: "1.5px solid #000",
        borderRadius: 8,
        padding: "20px 24px",
        boxShadow: "0 4px 18px rgba(15, 23, 42, 0.08)",
        position: "relative",
      }}
    >
      <div
        style={{
          position: "absolute",
          top: 10,
          right: 14,
          fontSize: 10,
          fontWeight: 800,
          background: isShs ? "#ecfdf5" : "#eff6ff",
          color: isShs ? "#065f46" : "#1e40af",
          border: isShs ? "1px solid #a7f3d0" : "1px solid #bfdbfe",
          padding: "2px 8px",
          borderRadius: 4,
          letterSpacing: 0.5,
          textTransform: "uppercase",
        }}
      >
        {isShs ? "Senior High School (SHS) Preview" : "Junior High School (JHS) Preview"}
      </div>

      {/* 1. TOP MASTHEAD (Circular Seal + Blackletter Headings) */}
      <div style={{ textAlign: "center", marginBottom: 6, paddingTop: 4 }}>
        {showDepEd && (
          <div style={{ display: "flex", justifyContent: "center", marginBottom: 4 }}>
            {depedLogo ? (
              <img src={depedLogo} alt="DepEd Seal" style={{ width: 48, height: 48, objectFit: "contain", borderRadius: "50%" }} />
            ) : (
              <DepEdOfficialSeal size={48} />
            )}
          </div>
        )}

        <div
          style={{
            fontSize: 13,
            fontFamily: "'Old English Text MT', 'UnifrakturMaguntia', 'Cloister Black', 'Times New Roman', serif",
            fontWeight: 700,
            color: "#000",
            lineHeight: 1.15,
          }}
        >
          Republic of the Philippines
        </div>
        <div
          style={{
            fontSize: 17,
            fontFamily: "'Old English Text MT', 'UnifrakturMaguntia', 'Cloister Black', 'Times New Roman', serif",
            fontWeight: 800,
            color: "#000",
            marginTop: 1,
            lineHeight: 1.15,
          }}
        >
          Department of Education
        </div>

        {/* Region line: included in JHS, omitted in SHS */}
        {!isShs && (
          <div
            style={{
              fontSize: 11.5,
              fontFamily: "Arial, 'Times New Roman', sans-serif",
              fontWeight: 600,
              color: "#111",
              marginTop: 2,
              lineHeight: 1.2,
            }}
          >
            {profile?.region || "Region II – Cagayan Valley"}
          </div>
        )}

        <div
          style={{
            fontSize: 11.5,
            fontFamily: "Arial, 'Times New Roman', sans-serif",
            fontWeight: 600,
            color: "#111",
            marginTop: isShs ? 2 : 1,
            lineHeight: 1.2,
          }}
        >
          {profile?.division || "Schools Division of Nueva Vizcaya"}
        </div>

        <div
          style={{
            fontSize: 13,
            fontFamily: "Arial, 'Times New Roman', sans-serif",
            fontWeight: isShs ? 700 : 800,
            color: "#000",
            marginTop: 2,
            lineHeight: 1.2,
            textTransform: isShs ? "none" : "uppercase",
          }}
        >
          {isShs
            ? (profile?.schoolName || "Diadi National High School")
            : (profile?.schoolName || "DIADI NATIONAL HIGH SCHOOL").toUpperCase()}
        </div>

        {/* Both after header is a horizontal line */}
        <hr style={{ border: "none", borderTop: "1.5px solid #000", margin: "10px 0 8px 0" }} />

        {/* Document Program Title & Metadata */}
        <div
          style={{
            fontFamily: "Georgia, 'Times New Roman', serif",
            fontWeight: 800,
            fontSize: 13.5,
            letterSpacing: 0.8,
            color: "#000",
            textTransform: "uppercase",
            lineHeight: 1.15,
          }}
        >
          CLASSROOM PROGRAM
        </div>
        <div
          style={{
            fontFamily: "Georgia, 'Times New Roman', serif",
            fontWeight: 700,
            fontSize: 11,
            color: "#222",
            marginTop: 2,
            lineHeight: 1.15,
          }}
        >
          S.Y. {profile?.academicYear || "2026 - 2027"}
        </div>
        <div
          style={{
            fontFamily: "Arial, sans-serif",
            fontWeight: 800,
            fontSize: 14,
            letterSpacing: 0.6,
            color: "#000",
            textTransform: "uppercase",
            marginTop: 3,
            lineHeight: 1.15,
          }}
        >
          {isShs ? "11 STEM - ALBERT EINSTEIN" : "7 ALBERT EINSTEIN"}
        </div>
      </div>

      {/* 2. DOCUMENT BODY MOCKUP */}
      <div
        style={{
          border: "1px dashed #cbd5e1",
          borderRadius: 6,
          background: "#f8fafc",
          padding: "8px 12px",
          marginBottom: 12,
          fontSize: 10,
          color: "#64748b",
          textAlign: "center",
        }}
      >
        <span style={{ fontWeight: 700, color: "#1e293b" }}>[Timetable Grid / Teaching Load Schedule]</span>
        <div style={{ display: "flex", justifyContent: "space-around", marginTop: 4, fontSize: 9.5 }}>
          <span>07:30 - 08:30 English</span>
          <span>08:30 - 09:30 Mathematics</span>
          <span>09:50 - 10:50 Science</span>
          <span>10:50 - 11:50 Filipino</span>
        </div>
      </div>

      {/* 3. SIGNATORIES ROW PREVIEW (Unified with Header & Timetable - Live Level Synced) */}
      <div style={{ marginTop: 10, marginBottom: 12, borderTop: "1px dashed #cbd5e1", paddingTop: 10 }}>
        {isShs ? (
          <div>
            <div style={{ fontSize: 9, fontWeight: 800, color: "#1e3a8a", textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 6, textAlign: "left" }}>
              SDO Statutory Approval Hierarchy (Grades 11 & 12 • DepEd Order No. 017 / Form 7):
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 10, textAlign: "center" }}>
              <div>
                <div style={{ fontSize: 9, fontWeight: 700, color: "#475569", marginBottom: 14 }}>Prepared by:</div>
                <div style={{ borderBottom: "1px solid #000", margin: "0 auto", width: "90%" }} />
                <div style={{ fontSize: 9.5, fontWeight: 800, textTransform: "uppercase", marginTop: 4 }}>
                  {preparedByList?.[0]?.name || "ROBERTO D. CUTILLON"}
                </div>
                <div style={{ fontSize: 8.5, color: "#334155" }}>
                  {preparedByList?.[0]?.title || "School Principal IV"}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 9, fontWeight: 700, color: "#475569", marginBottom: 14 }}>Reviewed:</div>
                <div style={{ borderBottom: "1px solid #000", margin: "0 auto", width: "90%" }} />
                <div style={{ fontSize: 9.5, fontWeight: 800, textTransform: "uppercase", marginTop: 4 }}>
                  {conformed?.name || "MARICEL S. FRANCO PhD, CESE"}
                </div>
                <div style={{ fontSize: 8.5, color: "#334155" }}>
                  {conformed?.title || "Chief Education Supervisor, CID"}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 9, fontWeight: 700, color: "#475569", marginBottom: 14 }}>Recommending Approval:</div>
                <div style={{ borderBottom: "1px solid #000", margin: "0 auto", width: "90%" }} />
                <div style={{ fontSize: 9.5, fontWeight: 800, textTransform: "uppercase", marginTop: 4 }}>
                  {recommending?.name || "ADONIS C. CEPEREZ EdD, CESE"}
                </div>
                <div style={{ fontSize: 8.5, color: "#334155" }}>
                  {recommending?.title || "Assistant Schools Division Superintendent"}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 9, fontWeight: 700, color: "#475569", marginBottom: 14 }}>Approved:</div>
                <div style={{ borderBottom: "1px solid #000", margin: "0 auto", width: "90%" }} />
                <div style={{ fontSize: 9.5, fontWeight: 800, textTransform: "uppercase", marginTop: 4 }}>
                  {approved?.name || "ORLANDO E. MANUEL PhD, CESO V"}
                </div>
                <div style={{ fontSize: 8.5, color: "#334155" }}>
                  {approved?.title || "Schools Division Superintendent"}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div>
            <div style={{ fontSize: 9, fontWeight: 800, color: "#1e3a8a", textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 6, textAlign: "left" }}>
              School & District Operational Approval Hierarchy (Grades 7–10):
            </div>
            {/* Prepared by Coordinators */}
            <div style={{ marginBottom: 10 }}>
              <div style={{ fontSize: 8.5, fontWeight: 700, color: "#64748b", marginBottom: 4, textAlign: "left" }}>
                Prepared by (Timetable Committee / Subject Coordinators):
              </div>
              <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(4, Math.max(1, preparedByList.length))}, 1fr)`, gap: 8, textAlign: "center" }}>
                {preparedByList.map((sig, idx) => (
                  <div key={idx} style={{ padding: "0 4px" }}>
                    <div style={{ borderBottom: "1px solid #000", margin: "14px auto 0", width: "90%" }} />
                    <div style={{ fontSize: 9, fontWeight: 800, textTransform: "uppercase", marginTop: 3, lineHeight: 1.2 }}>
                      {sig.name || "—"}
                    </div>
                    <div style={{ fontSize: 8, color: "#334155", marginTop: 1, lineHeight: 1.2 }}>
                      {sig.title || "—"}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Conformed, Recommending, Approved */}
            <div style={{ display: "grid", gridTemplateColumns: showConformed ? "repeat(3, 1fr)" : "repeat(2, 1fr)", gap: 12, textAlign: "center", marginTop: 6 }}>
              {showConformed && (
                <div>
                  <div style={{ fontSize: 9, fontWeight: 700, color: "#475569", marginBottom: 14 }}>Conformed:</div>
                  <div style={{ borderBottom: "1px solid #000", margin: "0 auto", width: "90%" }} />
                  <div style={{ fontSize: 9.5, fontWeight: 800, textTransform: "uppercase", marginTop: 4 }}>
                    {conformed?.name || "FREDIRICK R. VICMUDO, HT III"}
                  </div>
                  <div style={{ fontSize: 8.5, color: "#334155" }}>
                    {conformed?.title || "Asst. Principal Designate"}
                  </div>
                </div>
              )}
              <div>
                <div style={{ fontSize: 9, fontWeight: 700, color: "#475569", marginBottom: 14 }}>Recommending Approval:</div>
                <div style={{ borderBottom: "1px solid #000", margin: "0 auto", width: "90%" }} />
                <div style={{ fontSize: 9.5, fontWeight: 800, textTransform: "uppercase", marginTop: 4 }}>
                  {recommending?.name || "GABRIEL C. ULLANI EdD"}
                </div>
                <div style={{ fontSize: 8.5, color: "#334155" }}>
                  {recommending?.title || "Secondary School Principal II"}
                </div>
              </div>
              <div>
                <div style={{ fontSize: 9, fontWeight: 700, color: "#475569", marginBottom: 14 }}>Approved:</div>
                <div style={{ borderBottom: "1px solid #000", margin: "0 auto", width: "90%" }} />
                <div style={{ fontSize: 9.5, fontWeight: 800, textTransform: "uppercase", marginTop: 4 }}>
                  {approved?.name || "CARMELITA L. PALE EdD"}
                </div>
                <div style={{ fontSize: 8.5, color: "#334155" }}>
                  {approved?.title || "District In-Charge"}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* 4. OFFICIAL FOOTER BAR (Logos on Left + Contact Coordinates) */}
      <div
        style={{
          borderTop: "1.5px solid #000",
          paddingTop: 8,
          display: "flex",
          alignItems: "center",
          justifyContent: "flex-start",
          gap: 16,
          flexWrap: "wrap",
        }}
      >
        {/* Footer Logos for target level */}
        {(() => {
          const footerMode = branding.footerLogoFormat || "tri_logo";
          if (footerMode === "text_only") return null;

          const showDepEdWordmark = branding.showDepEdWordmark !== false && footerMode !== "school_only";
          const showBagongPilipinas = (Boolean(branding.showBagongPilipinas) || isShs) && footerMode === "tri_logo";
          const showSchoolSeal = branding.showSchoolSeal !== false;

          const schoolLogo = (branding.schoolLogoUrl && branding.schoolLogoUrl.startsWith("data:"))
            ? branding.schoolLogoUrl
            : (profile?.schoolLogoUrl && profile.schoolLogoUrl.startsWith("data:"))
              ? profile.schoolLogoUrl
              : "/diadi-nhs-logo.png?v=1980";
          const bagongPilipinasLogo = branding.bagongPilipinasLogoUrl || profile?.bagongPilipinasLogoUrl;
          const depedWordmark = branding.depedWordmarkUrl;

          return (
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
              {showDepEdWordmark && (
                depedWordmark ? (
                  <img src={depedWordmark} alt="DepEd Wordmark" style={{ height: 32, width: "auto", objectFit: "contain" }} />
                ) : (
                  <DepEdWordmarkLogo size={32} />
                )
              )}
              {showBagongPilipinas && (
                bagongPilipinasLogo ? (
                  <img src={bagongPilipinasLogo} alt="Bagong Pilipinas" style={{ width: 34, height: 34, objectFit: "contain" }} />
                ) : (
                  <BagongPilipinasLogo size={34} />
                )
              )}
              {showSchoolSeal && (
                schoolLogo ? (
                  <img
                    src={schoolLogo}
                    alt={`${profile?.schoolName || "Diadi National High School"} Crest`}
                    style={{ width: 40, height: 40, objectFit: "contain", borderRadius: "50%" }}
                  />
                ) : (
                  <SchoolOfficialSeal size={40} schoolName={profile?.schoolName} />
                )
              )}
            </div>
          );
        })()}

        {/* School Coordinates */}
        <div style={{ fontSize: 9.5, lineHeight: 1.35, color: "#000" }}>
          <div><strong>Address:</strong> {profile?.address || "Poblacion, Diadi, Nueva Vizcaya"}</div>
          <div><strong>E-mail:</strong> <span style={{ color: "#002b7f", textDecoration: "underline" }}>{profile?.email || "300627@deped.gov.ph"}</span></div>
          {profile?.website && <div><strong>Website:</strong> {profile.website}</div>}
        </div>
      </div>
    </div>
  );
}

function LiveSignatoriesPreview({ profile, targetLevel = "jhs" }) {
  const isShs = targetLevel === "shs";
  const levelData = (profile?.signatoriesByLevel && profile?.signatoriesByLevel[targetLevel])
    ? profile.signatoriesByLevel[targetLevel]
    : (DEFAULT_SIGNATORIES_BY_LEVEL[targetLevel] || DEFAULT_SIGNATORIES_BY_LEVEL.jhs);

  const preparedByList = (Array.isArray(levelData.preparedBy) && levelData.preparedBy.length > 0)
    ? levelData.preparedBy
    : (profile?.signatories?.preparedBy || DEFAULT_PROFILE.signatories.preparedBy);
  const conformed = levelData.conformed || profile?.signatories?.conformed || DEFAULT_PROFILE.signatories.conformed;
  const recommending = levelData.recommendingApproval || profile?.signatories?.recommendingApproval || DEFAULT_PROFILE.signatories.recommendingApproval;
  const approved = levelData.approved || profile?.signatories?.approved || DEFAULT_PROFILE.signatories.approved;

  const showConformed = levelData.showConformed !== false && Boolean(conformed?.name?.trim());

  return (
    <div
      style={{
        background: "#ffffff",
        border: "1px solid #1e293b",
        borderRadius: 10,
        padding: "18px 20px",
        boxShadow: "0 4px 14px rgba(15, 23, 42, 0.06)",
        fontFamily: "'Segoe UI', Arial, sans-serif",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, borderBottom: "1.5px solid #0f172a", paddingBottom: 8 }}>
        <div>
          <span style={{ fontSize: 12, fontWeight: 800, color: "#1f2c6f", textTransform: "uppercase", letterSpacing: 0.6 }}>
            {isShs ? "Official SHS Division Print Preview" : "Official JHS District Print Preview"}
          </span>
          <div style={{ fontSize: 10.5, color: "#64748b" }}>
            {isShs
              ? "Division Office SDO Statutory Approval • Grades 11 & 12 Form 7"
              : "School & District Operational Approval • Grades 7 to 10 Timetables"}
          </div>
        </div>
        <span
          style={{
            fontSize: 10,
            fontWeight: 800,
            background: isShs ? "#eff6ff" : "#f1f5f9",
            color: isShs ? "#1d4ed8" : "#334155",
            padding: "3px 8px",
            borderRadius: 4,
            border: isShs ? "1px solid #bfdbfe" : "1px solid #cbd5e1",
          }}
        >
          {isShs ? "SDO Endorsed (DO 017)" : "District Level Format"}
        </span>
      </div>

      {/* Section 1: Prepared by */}
      <div style={{ marginBottom: 16 }}>
        <div style={{ fontSize: 10.5, fontWeight: 800, color: "#1e293b", textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 8 }}>
          {isShs ? "Prepared by:" : "Prepared by (Timetable Committee / Subject Coordinators):"}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.max(1, preparedByList.length)}, 1fr)`, gap: 12, textAlign: "center" }}>
          {preparedByList.map((sig, idx) => (
            <div key={idx} style={{ padding: "0 4px" }}>
              <div style={{ borderBottom: "1px solid #000000", height: 26 }} />
              <div style={{ fontSize: 10.5, fontWeight: 800, color: "#000000", marginTop: 4, textTransform: "uppercase", lineHeight: 1.2 }}>
                {sig.name || "—"}
              </div>
              <div style={{ fontSize: 9, color: "#334155", marginTop: 2, lineHeight: 1.2 }}>
                {sig.title || "—"}
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Section 2: Conformed / Reviewed (Optional) */}
      {showConformed && (
        <div style={{ marginBottom: 16, borderTop: "1px dashed #e2e8f0", paddingTop: 12 }}>
          <div style={{ fontSize: 10.5, fontWeight: 800, color: "#1e293b", textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 6 }}>
            {isShs ? "Reviewed:" : "Conformed:"}
          </div>
          <div style={{ maxWidth: 280, margin: "0 auto", textAlign: "center" }}>
            <div style={{ borderBottom: "1px solid #000000", height: 24 }} />
            <div style={{ fontSize: 11, fontWeight: 800, color: "#000000", marginTop: 4, textTransform: "uppercase" }}>
              {conformed?.name || "—"}
            </div>
            <div style={{ fontSize: 9.5, color: "#334155", marginTop: 2 }}>
              {conformed?.title || "—"}
            </div>
          </div>
        </div>
      )}

      {/* Section 3: Recommending Approval & Approved */}
      <div style={{ borderTop: "1px dashed #e2e8f0", paddingTop: 12, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16 }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 10, fontWeight: 800, color: "#1e293b", textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 6, textAlign: "left" }}>
            Recommending Approval:
          </div>
          <div style={{ borderBottom: "1px solid #000000", height: 24 }} />
          <div style={{ fontSize: 10.5, fontWeight: 800, color: "#000000", marginTop: 4, textTransform: "uppercase" }}>
            {recommending?.name || "—"}
          </div>
          <div style={{ fontSize: 9, color: "#334155", marginTop: 2 }}>
            {recommending?.title || "—"}
          </div>
        </div>

        <div style={{ textAlign: "center" }}>
          <div style={{ fontSize: 10, fontWeight: 800, color: "#1e293b", textTransform: "uppercase", letterSpacing: 0.4, marginBottom: 6, textAlign: "left" }}>
            Approved:
          </div>
          <div style={{ borderBottom: "1px solid #000000", height: 24 }} />
          <div style={{ fontSize: 10.5, fontWeight: 800, color: "#000000", marginTop: 4, textTransform: "uppercase" }}>
            {approved?.name || "—"}
          </div>
          <div style={{ fontSize: 9, color: "#334155", marginTop: 2 }}>
            {approved?.title || "—"}
          </div>
        </div>
      </div>
    </div>
  );
}

function DepEdDO005Scorecard({
  teachingHours = 20,
  isAdviser = true,
  isAncillary = false,
  onTeachingHoursChange,
  onAdviserChange,
  onAncillaryChange,
}) {
  const advisoryCredit = isAdviser ? 5 : 0;
  const ancillaryCredit = isAncillary ? 4 : 0;
  const totalStatutoryLoad = Number(teachingHours) + advisoryCredit + ancillaryCredit;

  const isBalanced = totalStatutoryLoad >= 20 && totalStatutoryLoad <= 25;
  const isWithinCeiling = totalStatutoryLoad <= 30;
  const isOverload = totalStatutoryLoad > 30;

  return (
    <div
      style={{
        border: "1px solid #c7d2fe",
        borderRadius: 12,
        background: "#ffffff",
        padding: "16px 18px",
        boxShadow: "0 2px 8px rgba(31, 44, 111, 0.04)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 14, fontWeight: 800, color: "#1f2c6f" }}>
            DepEd DO 005, s. 2024 Statutory Workload Scorecard & Simulator
          </span>
        </div>
        <span
          style={{
            fontSize: 11,
            fontWeight: 700,
            padding: "3px 10px",
            borderRadius: 999,
            background: isBalanced ? "#dcfce7" : isWithinCeiling ? "#fef3c7" : "#fee2e2",
            color: isBalanced ? "#166534" : isWithinCeiling ? "#92400e" : "#991b1b",
          }}
        >
          {isBalanced ? "DepEd Balanced Load (20-25h)" : isWithinCeiling ? "Approaching Ceiling (<=30h)" : "Statutory Overload (>30h)"}
        </span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, marginBottom: 14 }}>
        <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: "8px 12px" }}>
          <div style={{ fontSize: 11, color: "#64748b", fontWeight: 700, textTransform: "uppercase" }}>Balanced Standard</div>
          <div style={{ fontSize: 16, fontWeight: 800, color: "#166534", marginTop: 2 }}>20 – 25 hrs/wk</div>
          <div style={{ fontSize: 10, color: "#64748b" }}>4 to 5 teaching sections</div>
        </div>
        <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: "8px 12px" }}>
          <div style={{ fontSize: 11, color: "#64748b", fontWeight: 700, textTransform: "uppercase" }}>Statutory Ceiling</div>
          <div style={{ fontSize: 16, fontWeight: 800, color: "#1e3a8a", marginTop: 2 }}>30 hrs/wk Max</div>
          <div style={{ fontSize: 10, color: "#64748b" }}>RA 4670 Magna Carta Cap</div>
        </div>
        <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: "8px 12px" }}>
          <div style={{ fontSize: 11, color: "#64748b", fontWeight: 700, textTransform: "uppercase" }}>Advisory Credit</div>
          <div style={{ fontSize: 16, fontWeight: 800, color: "#2563eb", marginTop: 2 }}>5 hrs/wk Offset</div>
          <div style={{ fontSize: 10, color: "#64748b" }}>Equivalent to 1 teaching load</div>
        </div>
        <div style={{ background: "#f8fafc", border: "1px solid #e2e8f0", borderRadius: 8, padding: "8px 12px" }}>
          <div style={{ fontSize: 11, color: "#64748b", fontWeight: 700, textTransform: "uppercase" }}>Major Ancillary</div>
          <div style={{ fontSize: 16, fontWeight: 800, color: "#7c3aed", marginTop: 2 }}>4 hrs/wk Offset</div>
          <div style={{ fontSize: 10, color: "#64748b" }}>DRRM, ICT, Property, Guidance</div>
        </div>
      </div>

      {/* Simulator Widget */}
      <div style={{ background: "#f1f5f9", borderRadius: 10, padding: "12px 14px", border: "1px solid #cbd5e1" }}>
        <span style={{ fontSize: 12, fontWeight: 700, color: "#334155", display: "block", marginBottom: 8 }}>
          Interactive Teacher Workload Calculator:
        </span>
        <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <label style={{ fontSize: 11.5, fontWeight: 600, color: "#475569" }}>Classroom Teaching:</label>
            <input
              type="number"
              min={10}
              max={30}
              value={teachingHours}
              onChange={(e) => onTeachingHoursChange && onTeachingHoursChange(Number(e.target.value))}
              style={{ width: 54, padding: "4px 6px", borderRadius: 6, border: "1px solid #94a3b8", fontWeight: 700, textAlign: "center" }}
            />
            <span style={{ fontSize: 11, color: "#64748b" }}>hrs/wk</span>
          </div>

          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, fontWeight: 600, color: "#334155", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={isAdviser}
              onChange={(e) => onAdviserChange && onAdviserChange(e.target.checked)}
            />
            Class Adviser (+5h Credit)
          </label>

          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11.5, fontWeight: 600, color: "#334155", cursor: "pointer" }}>
            <input
              type="checkbox"
              checked={isAncillary}
              onChange={(e) => onAncillaryChange && onAncillaryChange(e.target.checked)}
            />
            Major Ancillary Coordinator (+4h Credit)
          </label>
        </div>

        <div style={{ marginTop: 10, paddingTop: 8, borderTop: "1px dashed #cbd5e1", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <span style={{ fontSize: 12, color: "#1e293b" }}>
            Total DO 005 Statutory Workload: <strong>{totalStatutoryLoad} hours/week</strong> ({teachingHours}h teaching + {advisoryCredit}h advisory + {ancillaryCredit}h ancillary)
          </span>
          <span style={{ fontSize: 11, fontWeight: 700, color: isOverload ? "#dc2626" : isBalanced ? "#16a34a" : "#2563eb" }}>
            {isOverload
              ? `Exceeds 30h statutory ceiling by ${totalStatutoryLoad - 30}h (Overload compensation mandated)`
              : isBalanced
                ? `Optimal load (${30 - totalStatutoryLoad}h buffer remaining under ceiling)`
                : `Within statutory ceiling (${30 - totalStatutoryLoad}h buffer)`}
          </span>
        </div>
      </div>
    </div>
  );
}

function DepEdShiftSettingsCard({ profile, setProfile }) {
  const isDoubleShift = profile.shiftMode === "double_shift";

  const parseShiftDuration = (start, end) => {
    if (!start || !end) return 6;
    const [h1, m1] = start.split(":").map(Number);
    const [h2, m2] = end.split(":").map(Number);
    const diff = (h2 * 60 + m2) - (h1 * 60 + m1);
    return Math.max(0, (diff / 60)).toFixed(1);
  };

  const morningHours = parseShiftDuration(profile.morningShiftStartTime || "06:00", profile.morningShiftEndTime || "12:00");
  const afternoonHours = parseShiftDuration(profile.afternoonShiftStartTime || "12:00", profile.afternoonShiftEndTime || "18:00");

  return (
    <div style={{ border: "1px solid #dce5ff", borderRadius: 12, padding: "16px 18px", background: "#ffffff", boxShadow: "0 2px 8px rgba(31, 44, 111, 0.04)" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <span style={{ fontSize: 14, fontWeight: 800, color: "#1f2c6f" }}>
            DepEd Shift System & Operating Model
          </span>
        </div>
        <span style={{ fontSize: 11, fontWeight: 700, color: "#1e40af", background: "#eff6ff", border: "1px solid #bfdbfe", padding: "3px 10px", borderRadius: 999 }}>
          {isDoubleShift ? "Double-Shift Mode Active" : "Single Whole-Day Mode"}
        </span>
      </div>
      <p style={{ margin: "0 0 14px", fontSize: 12, color: "#64748b" }}>
        Configure whether classes operate on a standard single whole-day timetable or a double-shift system for classroom density management.
      </p>

      {/* Mode Selector */}
      <div style={{ display: "flex", gap: 12, marginBottom: 16, flexWrap: "wrap" }}>
        <label
          style={{
            flex: "1 1 240px",
            border: !isDoubleShift ? "2px solid #3B4197" : "1px solid #cbd5e1",
            background: !isDoubleShift ? "#eef2ff" : "#ffffff",
            borderRadius: 10,
            padding: "12px 14px",
            cursor: "pointer",
            display: "flex",
            alignItems: "flex-start",
            gap: 10,
          }}
        >
          <input
            type="radio"
            name="shiftModeRadio"
            value="single_day"
            checked={!isDoubleShift}
            onChange={() => setProfile((prev) => ({ ...prev, shiftMode: "single_day" }))}
            style={{ marginTop: 2 }}
          />
          <div>
            <span style={{ fontSize: 13, fontWeight: 700, color: "#1f2c6f" }}>Single Whole-Day Session</span>
            <p style={{ margin: "3px 0 0", fontSize: 11, color: "#64748b" }}>
              Standard 7:30 AM – 5:00 PM schedule (Official DNHS Operating Window). All sections attend throughout the full day with morning and lunch breaks.
            </p>
          </div>
        </label>

        <label
          style={{
            flex: "1 1 240px",
            border: isDoubleShift ? "2px solid #3B4197" : "1px solid #cbd5e1",
            background: isDoubleShift ? "#eef2ff" : "#ffffff",
            borderRadius: 10,
            padding: "12px 14px",
            cursor: "pointer",
            display: "flex",
            alignItems: "flex-start",
            gap: 10,
          }}
        >
          <input
            type="radio"
            name="shiftModeRadio"
            value="double_shift"
            checked={isDoubleShift}
            onChange={() => setProfile((prev) => ({ ...prev, shiftMode: "double_shift" }))}
            style={{ marginTop: 2 }}
          />
          <div>
            <span style={{ fontSize: 13, fontWeight: 700, color: "#1f2c6f" }}>Double-Shift Mode (Morning & Afternoon)</span>
            <p style={{ margin: "3px 0 0", fontSize: 11, color: "#64748b" }}>
              Enables split sessions (Morning 6:00 AM – 12:00 PM / Afternoon 12:00 PM – 6:00 PM) to maximize room utilization.
            </p>
          </div>
        </label>
      </div>

      {/* Double Shift Configuration Panel */}
      {isDoubleShift && (
        <div style={{ background: "#f8faff", border: "1px solid #c7d2fe", borderRadius: 10, padding: "14px 16px", marginTop: 10 }}>
          <span style={{ fontSize: 12.5, fontWeight: 700, color: "#1f2c6f", display: "block", marginBottom: 10 }}>
            Shift Operating Hours & Timetable Segments
          </span>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
            {/* Morning Shift */}
            <div style={{ background: "#ffffff", border: "1px solid #bfdbfe", borderRadius: 8, padding: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: "#1e40af" }}>Morning Shift</span>
                <span style={{ fontSize: 11, fontWeight: 700, color: "#1e40af", background: "#eff6ff", padding: "2px 6px", borderRadius: 4 }}>
                  {morningHours} hrs duration
                </span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <Field label="Shift Start Time">
                  <input
                    type="time"
                    value={profile.morningShiftStartTime || "06:00"}
                    onChange={(e) => setProfile((prev) => ({ ...prev, morningShiftStartTime: e.target.value }))}
                    className="tt-input"
                  />
                </Field>
                <Field label="Shift End Time">
                  <input
                    type="time"
                    value={profile.morningShiftEndTime || "12:00"}
                    onChange={(e) => setProfile((prev) => ({ ...prev, morningShiftEndTime: e.target.value }))}
                    className="tt-input"
                  />
                </Field>
              </div>
              <p style={{ margin: "6px 0 0", fontSize: 11, color: "#64748b" }}>
                Recommended allocation: Grades 7 & 8 (Junior High School early session).
              </p>
            </div>

            {/* Afternoon Shift */}
            <div style={{ background: "#ffffff", border: "1px solid #ddd6fe", borderRadius: 8, padding: 12 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 700, color: "#6d28d9" }}>Afternoon Shift</span>
                <span style={{ fontSize: 11, fontWeight: 700, color: "#6d28d9", background: "#f5f3ff", padding: "2px 6px", borderRadius: 4 }}>
                  {afternoonHours} hrs duration
                </span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                <Field label="Shift Start Time">
                  <input
                    type="time"
                    value={profile.afternoonShiftStartTime || "12:00"}
                    onChange={(e) => setProfile((prev) => ({ ...prev, afternoonShiftStartTime: e.target.value }))}
                    className="tt-input"
                  />
                </Field>
                <Field label="Shift End Time">
                  <input
                    type="time"
                    value={profile.afternoonShiftEndTime || "18:00"}
                    onChange={(e) => setProfile((prev) => ({ ...prev, afternoonShiftEndTime: e.target.value }))}
                    className="tt-input"
                  />
                </Field>
              </div>
              <p style={{ margin: "6px 0 0", fontSize: 11, color: "#64748b" }}>
                Recommended allocation: Grades 9 & 10 (or Senior High School late session).
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


function isBreakDropAllowed(breakKey, periodNum, breaks) {
  if (!breakKey) return true;

  const morningAfter = breaks.morning?.enabled ? Number(breaks.morning.afterPeriod) : 0;
  const lunchAfter = breaks.lunch?.enabled ? Number(breaks.lunch.afterPeriod) : 99;
  const afternoonAfter = breaks.afternoon?.enabled ? Number(breaks.afternoon.afterPeriod) : 999;

  if (breakKey === "morning") {
    if (breaks.lunch?.enabled && periodNum >= lunchAfter) return false;
    if (breaks.afternoon?.enabled && periodNum >= afternoonAfter) return false;
  }

  if (breakKey === "lunch") {
    if (breaks.morning?.enabled && periodNum <= morningAfter) return false;
    if (breaks.afternoon?.enabled && periodNum >= afternoonAfter) return false;
  }

  if (breakKey === "afternoon") {
    if (breaks.lunch?.enabled && periodNum <= lunchAfter) return false;
    if (breaks.morning?.enabled && periodNum <= morningAfter) return false;
  }

  return true;
}
