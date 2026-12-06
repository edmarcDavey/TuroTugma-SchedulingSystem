/**
 * @file features/dashboard/school-profile/defaults.js
 * @module dashboard/school-profile/defaults
 * @description Default DNHS profile, JHS/SHS signatory rosters, bell presets, and period calculators.
 */

import { validateAcademicYearLabel } from "../../../utils/historicalSchoolYears";

export const PROFILE_STORAGE_KEY = "turotugma_school_profile";
export const CONFIG_STORAGE_KEY = "turotugma_schedule_configurations";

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


export const DAYS = [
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

export function parseTimeStrToMins(timeStr, fallbackMins = 450) {
  const parts = String(timeStr || "").split(":").map(Number);
  if (parts.length < 2 || !Number.isFinite(parts[0]) || !Number.isFinite(parts[1])) {
    return fallbackMins;
  }
  return parts[0] * 60 + parts[1];
}

export function clampPeriodDuration(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return 60;
  return Math.max(20, Math.min(120, Math.round(n)));
}

export function clampBreakDuration(val) {
  const n = Number(val);
  if (!Number.isFinite(n) || n <= 0) return 15;
  return Math.max(5, Math.min(90, Math.round(n)));
}

export function getDepEdSubjectRule(sub, bellDuration = 60) {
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

export function getSubjectTargetWeeklyMinutes(sub, bellDuration = 60) {
  return getDepEdSubjectRule(sub, bellDuration).targetWeeklyMinutes;
}

export function reconcileBreaksForPeriodCount(breaks = {}, nextPeriodCount = 8) {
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

export const DEFAULT_PROFILE = {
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


export const DEFAULT_SESSION_CONFIG = {
  duration: 60,
  manualPeriodCount: 8,
  breaks: {
    morning: { enabled: true, duration: 20, afterPeriod: 2 },
    lunch: { enabled: true, duration: 60, afterPeriod: 4 },
    afternoon: { enabled: false, duration: 15, afterPeriod: 6 },
  },
};

export const DEFAULT_LEVEL_CONFIG = {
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
    teacherAssignmentPolicy: "ratio_adaptive", // Unified Ratio-Adaptive DO 005 Policy (Healthy=Equal, Surplus=Floor-First, Shortage=Cap+Spillover)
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

export const DEFAULT_CONFIGS = {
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

export const DEFAULT_MATATAG_SUBJECTS = [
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

export function mergeLevelConfig(incoming, defaultConfig) {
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

export function getInitialProfile() {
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

export function getInitialConfigs() {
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

export function calculatePeriodRecommendation({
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

export function isBreakDropAllowed(breakKey, periodNum, breaks) {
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

