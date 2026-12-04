/**
 * Historical School Years Registry, Snapshot Engine, Rollover & Backup Hub
 * Tailored for Diadi National High School (DNHS)
 *
 * Captures per-school-year operational datasets:
 * 1. Scheduling Configurations (bell timings, sessions, dayAssignments, breaks, raw config)
 * 2. Grades & Sections + Section Naming Themes & Class Advisers
 * 3. Faculty Roster, Designations, Majors/Minors, Ancillaries & Teacher Unavailable Periods
 * 4. Subjects & Curriculum Catalog
 * 5. Published Master Schedules (full conflict-free assignment grids) + Draft Counts
 * 6. School Profile & Approval Signatories + Pinch-Hit Logs
 *
 * NOTE: DNHS does NOT track physical rooms or student headcount enrollments.
 */

export const ARCHIVE_SCHEMA_VERSION = 3;
export const HISTORICAL_STORAGE_KEY = "turotugma_school_year_archives";
export const ROLLOVER_AUDIT_KEY = "turotugma_rollover_audit";
export const PUBLISHED_STORAGE_KEY = "turotugma_published_schedules";

const LOCAL_ARCHIVE_SOFT_LIMIT_BYTES = 1500000;
const archivePayloadCache = new Map();

function getArchiveApiUrl() {
  if (typeof window === "undefined") {
    return "http://localhost/SchedulingSystem/api/sync.php";
  }
  const host = window.location.hostname || "localhost";
  const protocol = window.location.protocol === "https:" ? "https:" : "http:";
  return `${protocol}//${host}/SchedulingSystem/api/sync.php`;
}

function sortYearsDescending(list = []) {
  return [...list].sort((a, b) =>
    String(b?.academicYear || b?.yearId || "").localeCompare(String(a?.academicYear || a?.yearId || ""))
  );
}

export function stripArchiveBloat(yearObj) {
  if (!yearObj || typeof yearObj !== "object") return yearObj;
  let cloned;
  try {
    cloned = JSON.parse(JSON.stringify(yearObj));
  } catch {
    cloned = { ...yearObj };
  }
  delete cloned._isSummaryOnly;
  ["jhs", "shs"].forEach((lvl) => {
    if (cloned?.[lvl]?.config && typeof cloned[lvl].config === "object") {
      delete cloned[lvl].config.scheds;
      delete cloned[lvl].config.shortenedScheds;
    }
  });
  return cloned;
}

export function buildArchiveSummaryCard(yearObj) {
  if (!yearObj || typeof yearObj !== "object") return yearObj;
  const source = yearObj._isSummaryOnly ? yearObj : enrichHistoricalYearAnalytics(yearObj);
  const summarizeLevel = (lvl) => {
    if (!lvl || typeof lvl !== "object") {
      return {
        sectionCount: 0,
        facultyCount: 0,
        subjectCount: 0,
        gradeCounts: {},
        sectionThemesByGrade: {},
        ancillarySummary: { advisersCount: 0, coordinatorsCount: 0, totalRolesCount: 0 },
        hasPublishedSchedule: false,
        config: null,
      };
    }
    const compactThemes = {};
    Object.entries(lvl.sectionThemesByGrade || {}).forEach(([gk, tv]) => {
      if (tv && typeof tv === "object") {
        compactThemes[gk] = {
          grade: tv.grade,
          theme: tv.theme,
          count: tv.count,
        };
      }
    });
    return {
      sectionCount: lvl.sectionCount ?? (Array.isArray(lvl.sections) ? lvl.sections.length : 0),
      facultyCount: lvl.facultyCount ?? (Array.isArray(lvl.faculty) ? lvl.faculty.length : 0),
      subjectCount: lvl.subjectCount ?? (Array.isArray(lvl.subjects) ? lvl.subjects.length : 0),
      sectionThemesByGrade: compactThemes,
      ancillarySummary: {
        advisersCount: lvl.ancillarySummary?.advisersCount || 0,
        coordinatorsCount: lvl.ancillarySummary?.coordinatorsCount || 0,
        totalRolesCount: lvl.ancillarySummary?.totalRolesCount || 0,
      },
      hasPublishedSchedule: Boolean(lvl.publishedSchedule || lvl.hasPublishedSchedule),
      config: lvl.config
        ? {
            schoolStartTime: lvl.config.schoolStartTime || "07:30",
            schoolEndTime: lvl.config.schoolEndTime || "16:50",
            periodDuration: lvl.config.periodDuration || 60,
            periodsPerDay: lvl.config.periodsPerDay || 8,
            shortenedDuration: lvl.config.shortenedDuration || 45,
            shortenedPeriodsPerDay: lvl.config.shortenedPeriodsPerDay || 6,
          }
        : null,
    };
  };

  return {
    _isSummaryOnly: true,
    archiveSchemaVersion: source.archiveSchemaVersion || ARCHIVE_SCHEMA_VERSION,
    yearId: source.yearId || source.academicYear,
    academicYear: source.academicYear || source.yearId,
    label: source.label || `S.Y. ${String(source.academicYear || source.yearId || "").replace("-", "–")}`,
    status: source.status || "Archived",
    isLiveSnapshot: Boolean(source.isLiveSnapshot),
    isImportedBackup: Boolean(source.isImportedBackup),
    isSeedReference: Boolean(source.isSeedReference),
    snapshotAt: source.snapshotAt || null,
    description: source.description || "",
    dateRange: source.dateRange || "",
    publishedSchedulesCount: source.publishedSchedulesCount || 0,
    draftSchedulesCount: source.draftSchedulesCount || 0,
    totalSections: source.totalSections || 0,
    totalFaculty: source.totalFaculty || 0,
    totalSubjects: source.totalSubjects || 0,
    totalAncillaries: source.totalAncillaries || 0,
    totalThemes: source.totalThemes || 0,
    jhs: summarizeLevel(source.jhs),
    shs: summarizeLevel(source.shs),
  };
}

export const BACKUP_STORAGE_KEYS = [
  "turotugma_school_profile",
  "turotugma_schedule_configurations",
  "turotugma_sections_created",
  "turotugma_naming_schemes",
  "turotugma_section_advisers",
  "turotugma_subjects",
  "turotugma_faculty",
  "turotugma_schedule_unavailable_periods",
  "turotugma_published_schedules",
  "turotugma_schedule_drafts",
  "turotugma_pinch_hit_assignments",
  "turotugma_pinch_hit_absences",
  "turotugma_pinch_hit_cancelled",
  "turotugma_school_year_archives",
  "turotugma_rollover_audit",
  "turotugma_activity_log",
];

const WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const SHORT_DAY = { Monday: "Mon", Tuesday: "Tue", Wednesday: "Wed", Thursday: "Thu", Friday: "Fri" };

function parseTimeToMinutes(str = "07:30") {
  const [h, m] = String(str || "07:30").split(":").map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 450;
  return h * 60 + m;
}

function formatMins24(totalMins) {
  const h = Math.floor(totalMins / 60) % 24;
  const m = totalMins % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function formatMins12(totalMins) {
  const h24 = Math.floor(totalMins / 60) % 24;
  const m = totalMins % 60;
  const ampm = h24 >= 12 ? "PM" : "AM";
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}

function getOrd(n) {
  const mod100 = n % 100;
  const mod10 = n % 10;
  const s = mod100 >= 11 && mod100 <= 13 ? "th" : mod10 === 1 ? "st" : mod10 === 2 ? "nd" : mod10 === 3 ? "rd" : "th";
  return `${n}${s}`;
}

/**
 * Generates human-readable daily timeline items (instructional periods + breaks)
 * from an actual bell schedule configuration object.
 */
function buildScheduleTimelineFromConfig(levelCfg = {}, sessionKey = "regular") {
  const isShort = sessionKey === "shortened";
  const sess = isShort ? (levelCfg?.sessions?.shortened || {}) : (levelCfg?.sessions?.regular || {});
  const startTime = levelCfg?.schoolStartTime || "07:30";
  const duration = Number(sess.duration) || (isShort ? (Number(levelCfg?.shortenedDuration) || 45) : (Number(levelCfg?.periodDuration) || 60));
  const periodCount = Number(sess.manualPeriodCount) || (isShort ? (Number(levelCfg?.shortenedPeriodsPerDay) || 6) : (Number(levelCfg?.periodsPerDay) || 8));
  const breaks = sess.breaks || (isShort ? levelCfg?.shortenedBreaks : levelCfg?.breaks) || (isShort
    ? {
        morning: { enabled: true, duration: 15, afterPeriod: 2 },
        lunch: { enabled: true, duration: 50, afterPeriod: 4 },
        afternoon: { enabled: false, duration: 10, afterPeriod: 6 },
      }
    : {
        morning: { enabled: true, duration: 20, afterPeriod: 2 },
        lunch: { enabled: true, duration: 60, afterPeriod: 4 },
        afternoon: { enabled: true, duration: 10, afterPeriod: 6 },
      });

  let cursor = parseTimeToMinutes(startTime);
  const timeline = [];

  for (let p = 1; p <= periodCount; p++) {
    const pStart = cursor;
    const pEnd = cursor + duration;
    timeline.push({
      period: p,
      time: `${formatMins24(pStart)} – ${formatMins24(pEnd)}`,
      start12: formatMins12(pStart),
      end12: formatMins12(pEnd),
      type: "instructional",
      label: `${getOrd(p)} Period (${duration}m)`,
    });
    cursor = pEnd;

    [
      { key: "morning", label: "Morning Recess" },
      { key: "lunch", label: "Lunch Break" },
      { key: "afternoon", label: "Afternoon Break" },
    ].forEach((bDef) => {
      const b = breaks?.[bDef.key];
      if (b?.enabled && Number(b.afterPeriod) === p && Number(b.duration) > 0) {
        const bDur = Number(b.duration);
        const bStart = cursor;
        const bEnd = cursor + bDur;
        timeline.push({
          period: `break-${bDef.key}`,
          time: `${formatMins24(bStart)} – ${formatMins24(bEnd)}`,
          start12: formatMins12(bStart),
          end12: formatMins12(bEnd),
          type: "break",
          label: `${bDef.label} (${bDur}m)`,
        });
        cursor = bEnd;
      }
    });
  }
  return timeline;
}

const DEFAULT_ARCHIVE_SUBJECTS_JHS = [
  { id: "jhs-eng", subjectCode: "ENG", subjectName: "English", schoolLevel: "jhs", subjectType: "Core", gradeLevel: "Grades 7–10", classesPerWeek: 4, dailyMinutes: 60, hoursPerWeek: 4, programScope: "Universal", isDoublePeriod: false, teachingMode: "single", requiredTeachers: 1, preferredDay: "any", preferredPeriodSlot: "any" },
  { id: "jhs-math", subjectCode: "MATH", subjectName: "Mathematics", schoolLevel: "jhs", subjectType: "Core", gradeLevel: "Grades 7–10", classesPerWeek: 4, dailyMinutes: 60, hoursPerWeek: 4, programScope: "Universal", isDoublePeriod: false, teachingMode: "single", requiredTeachers: 1, preferredDay: "any", preferredPeriodSlot: "any" },
  { id: "jhs-sci", subjectCode: "SCI", subjectName: "Science", schoolLevel: "jhs", subjectType: "Core", gradeLevel: "Grades 7–10", classesPerWeek: 4, dailyMinutes: 60, hoursPerWeek: 4, programScope: "Universal", isDoublePeriod: false, teachingMode: "single", requiredTeachers: 1, preferredDay: "any", preferredPeriodSlot: "any" },
  { id: "jhs-fil", subjectCode: "FIL", subjectName: "Filipino", schoolLevel: "jhs", subjectType: "Core", gradeLevel: "Grades 7–10", classesPerWeek: 4, dailyMinutes: 60, hoursPerWeek: 4, programScope: "Universal", isDoublePeriod: false, teachingMode: "single", requiredTeachers: 1, preferredDay: "any", preferredPeriodSlot: "any" },
  { id: "jhs-ap", subjectCode: "AP", subjectName: "Araling Panlipunan", schoolLevel: "jhs", subjectType: "Core", gradeLevel: "Grades 7–10", classesPerWeek: 4, dailyMinutes: 60, hoursPerWeek: 4, programScope: "Universal", isDoublePeriod: false, teachingMode: "single", requiredTeachers: 1, preferredDay: "any", preferredPeriodSlot: "any" },
  { id: "jhs-ve", subjectCode: "VE", subjectName: "Values Education", schoolLevel: "jhs", subjectType: "Core", gradeLevel: "Grades 7–10", classesPerWeek: 4, dailyMinutes: 60, hoursPerWeek: 4, programScope: "Universal", isDoublePeriod: false, teachingMode: "single", requiredTeachers: 1, preferredDay: "any", preferredPeriodSlot: "any" },
  { id: "jhs-mapeh", subjectCode: "MAPEH", subjectName: "MAPEH", schoolLevel: "jhs", subjectType: "Core", gradeLevel: "Grades 7–10", classesPerWeek: 4, dailyMinutes: 60, hoursPerWeek: 4, programScope: "Universal", isDoublePeriod: false, teachingMode: "single", requiredTeachers: 1, preferredDay: "any", preferredPeriodSlot: "any" },
  { id: "jhs-hgp", subjectCode: "HGP", subjectName: "HGP", schoolLevel: "jhs", subjectType: "Enrichment", gradeLevel: "Grades 7–10", classesPerWeek: 1, dailyMinutes: 60, hoursPerWeek: 1, programScope: "Universal", isDoublePeriod: false, teachingMode: "single", requiredTeachers: 1, preferredDay: "Monday", preferredPeriodSlot: "1" },
  { id: "jhs-aral", subjectCode: "ARAL", subjectName: "Aral Program", schoolLevel: "jhs", subjectType: "Enrichment", gradeLevel: "Grades 7–10", classesPerWeek: 1, dailyMinutes: 60, hoursPerWeek: 1, programScope: "Regular", isDoublePeriod: false, teachingMode: "single", requiredTeachers: 1, preferredDay: "Friday", preferredPeriodSlot: "6" },
  { id: "jhs-tle", subjectCode: "TLE", subjectName: "Technology and Livelihood Education (TLE)", schoolLevel: "jhs", subjectType: "Specialized", gradeLevel: "Grades 7–10", classesPerWeek: 4, dailyMinutes: 60, hoursPerWeek: 4, programScope: "Regular, SPA", isDoublePeriod: false, teachingMode: "single", requiredTeachers: 1, preferredDay: "any", preferredPeriodSlot: "any" },
  { id: "jhs-spaspec", subjectCode: "SPASPEC", subjectName: "SPA Specialization", schoolLevel: "jhs", subjectType: "Specialized", gradeLevel: "Grades 7–10", classesPerWeek: 4, dailyMinutes: 60, hoursPerWeek: 4, programScope: "SPA", isDoublePeriod: false, teachingMode: "breakout", requiredTeachers: 3, breakoutStreams: ["Media Arts", "Dance Arts", "Instrumental Music"], preferredDay: "any", preferredPeriodSlot: "any" },
  { id: "jhs-ict-spj", subjectCode: "ICT-SPJ", subjectName: "ICT (SPJ)", schoolLevel: "jhs", subjectType: "Specialized", gradeLevel: "Grades 7–10", classesPerWeek: 4, dailyMinutes: 60, hoursPerWeek: 4, programScope: "SPJ", isDoublePeriod: false, teachingMode: "single", requiredTeachers: 1, preferredDay: "any", preferredPeriodSlot: "any" },
  { id: "jhs-ict-stem", subjectCode: "ICT-STEM", subjectName: "ICT (SP-STEM)", schoolLevel: "jhs", subjectType: "Specialized", gradeLevel: "Grades 7–10", classesPerWeek: 3, dailyMinutes: 60, hoursPerWeek: 3, programScope: "SP-STEM", isDoublePeriod: false, teachingMode: "single", requiredTeachers: 1, preferredDay: "any", preferredPeriodSlot: "any" },
  { id: "jhs-devread", subjectCode: "DEVREAD", subjectName: "Developmental Reading", schoolLevel: "jhs", subjectType: "Specialized", gradeLevel: "7", classesPerWeek: 1, dailyMinutes: 60, hoursPerWeek: 1, programScope: "SP-STEM", isDoublePeriod: false, teachingMode: "single", requiredTeachers: 1, preferredDay: "any", preferredPeriodSlot: "any" },
  { id: "jhs-elemalg", subjectCode: "ELEMALG", subjectName: "Elementary Algebra", schoolLevel: "jhs", subjectType: "Specialized", gradeLevel: "7", classesPerWeek: 3, dailyMinutes: 60, hoursPerWeek: 3, programScope: "SP-STEM", isDoublePeriod: false, teachingMode: "single", requiredTeachers: 1, preferredDay: "any", preferredPeriodSlot: "any" },
  { id: "jhs-envsci", subjectCode: "ENVSCI", subjectName: "Environmental Science", schoolLevel: "jhs", subjectType: "Specialized", gradeLevel: "7", classesPerWeek: 3, dailyMinutes: 60, hoursPerWeek: 3, programScope: "SP-STEM", isDoublePeriod: false, teachingMode: "single", requiredTeachers: 1, preferredDay: "any", preferredPeriodSlot: "any" },
];

const DEFAULT_ARCHIVE_SUBJECTS_SHS = [
  { id: "shs-oralcom", subjectCode: "ORALCOM", subjectName: "Oral Communication in Context", schoolLevel: "shs", subjectType: "Core", gradeLevel: "11", classesPerWeek: 4, dailyMinutes: 60, hoursPerWeek: 4, semester: "First Semester", isDoublePeriod: false, teachingMode: "single", requiredTeachers: 1, preferredDay: "any", preferredPeriodSlot: "any" },
  { id: "shs-genmath", subjectCode: "GENMATH", subjectName: "General Mathematics", schoolLevel: "shs", subjectType: "Core", gradeLevel: "11", classesPerWeek: 4, dailyMinutes: 60, hoursPerWeek: 4, semester: "First Semester", isDoublePeriod: false, teachingMode: "single", requiredTeachers: 1, preferredDay: "any", preferredPeriodSlot: "any" },
  { id: "shs-earthsci", subjectCode: "EARTHSCI", subjectName: "Earth and Life Science", schoolLevel: "shs", subjectType: "Core", gradeLevel: "11", classesPerWeek: 4, dailyMinutes: 60, hoursPerWeek: 4, semester: "First Semester", isDoublePeriod: false, teachingMode: "single", requiredTeachers: 1, preferredDay: "any", preferredPeriodSlot: "any" },
  { id: "shs-kompan", subjectCode: "KOMPAN", subjectName: "Komunikasyon at Pananaliksik", schoolLevel: "shs", subjectType: "Core", gradeLevel: "11", classesPerWeek: 4, dailyMinutes: 60, hoursPerWeek: 4, semester: "First Semester", isDoublePeriod: false, teachingMode: "single", requiredTeachers: 1, preferredDay: "any", preferredPeriodSlot: "any" },
  { id: "shs-perdev", subjectCode: "PERDEV", subjectName: "Personal Development", schoolLevel: "shs", subjectType: "Core", gradeLevel: "11", classesPerWeek: 4, dailyMinutes: 60, hoursPerWeek: 4, semester: "First Semester", isDoublePeriod: false, teachingMode: "single", requiredTeachers: 1, preferredDay: "any", preferredPeriodSlot: "any" },
  { id: "shs-peh1", subjectCode: "PEH1", subjectName: "Physical Education and Health 1", schoolLevel: "shs", subjectType: "Core", gradeLevel: "11", classesPerWeek: 2, dailyMinutes: 60, hoursPerWeek: 2, semester: "First Semester", isDoublePeriod: false, teachingMode: "single", requiredTeachers: 1, preferredDay: "Friday", preferredPeriodSlot: "5" },
  { id: "shs-emptech", subjectCode: "EMPTECH", subjectName: "Empowerment Technologies", schoolLevel: "shs", subjectType: "Applied", gradeLevel: "11", classesPerWeek: 4, dailyMinutes: 60, hoursPerWeek: 4, semester: "First Semester", isDoublePeriod: false, teachingMode: "single", requiredTeachers: 1, preferredDay: "any", preferredPeriodSlot: "any" },
  { id: "shs-precalc", subjectCode: "PRECALC", subjectName: "Pre-Calculus", schoolLevel: "shs", subjectType: "Specialized", gradeLevel: "11", classesPerWeek: 4, dailyMinutes: 60, hoursPerWeek: 4, strand: "STEM", semester: "First Semester", isDoublePeriod: false, teachingMode: "single", requiredTeachers: 1, preferredDay: "any", preferredPeriodSlot: "any" },
  { id: "shs-genchem1", subjectCode: "GENCHEM1", subjectName: "General Chemistry 1", schoolLevel: "shs", subjectType: "Specialized", gradeLevel: "11", classesPerWeek: 4, dailyMinutes: 60, hoursPerWeek: 4, strand: "STEM", semester: "First Semester", isDoublePeriod: false, teachingMode: "single", requiredTeachers: 1, preferredDay: "any", preferredPeriodSlot: "any" },
  { id: "shs-crewrite", subjectCode: "CREWRITE", subjectName: "Creative Writing", schoolLevel: "shs", subjectType: "Specialized", gradeLevel: "11", classesPerWeek: 4, dailyMinutes: 60, hoursPerWeek: 4, strand: "HUMSS", semester: "First Semester", isDoublePeriod: false, teachingMode: "single", requiredTeachers: 1, preferredDay: "any", preferredPeriodSlot: "any" },
  { id: "shs-css1", subjectCode: "CSS1", subjectName: "Computer Systems Servicing 1", schoolLevel: "shs", subjectType: "Specialized", gradeLevel: "11", classesPerWeek: 2, dailyMinutes: 60, hoursPerWeek: 4, strand: "TVL", semester: "First Semester", isDoublePeriod: true, teachingMode: "single", requiredTeachers: 1, preferredDay: "any", preferredPeriodSlot: "any" },
];

const DNHS_SEED_NAMING_SCHEMES = {
  Gems: ["Diamond", "Emerald", "Ruby", "Sapphire", "Topaz", "Amethyst", "Opal", "Jade", "Pearl", "Garnet"],
  Trees: ["Narra", "Molave", "Mahogany", "Acacia", "Yakal", "Kamagong", "Ipil", "Dao"],
  Flowers: ["Sampaguita", "Gumamela", "Rosal", "Orchid", "Sunflower", "Camia", "Jasmine", "Dahlia"],
  Values: ["Integrity", "Respect", "Excellence", "Discipline", "Compassion", "Honesty", "Service", "Unity"],
  "Philippine Heroes": ["Rizal", "Bonifacio", "Mabini", "Luna", "Del Pilar", "Jacinto", "Silang", "Quezon"],
  Scientists: ["Newton", "Einstein", "Curie", "Galileo", "Tesla", "Faraday", "Darwin", "Kepler"],
  Constellations: ["Orion", "Lyra", "Aquila", "Draco", "Hydra", "Phoenix", "Cygnus", "Pegasus"],
  Mountains: ["Apo", "Pulag", "Banahaw", "Mayon", "Makiling", "Kanlaon", "Pinatubo", "Arayat"],
  Rivers: ["Cagayan", "Agos", "Magat", "Marikina", "Pampanga", "Agusan", "Abra", "Pasig"],
};

const DNHS_SEED_PROFILE_BASE = {
  schoolName: "Diadi National High School",
  schoolId: "300627",
  region: "Region II (Cagayan Valley)",
  division: "Nueva Vizcaya",
  district: "Diadi District",
  address: "Poblacion, Diadi, Nueva Vizcaya",
  schoolHeadName: "GABRIEL C. ULLANI EdD",
  schoolHeadTitle: "Secondary School Principal II",
  signatoryMode: "level_specific",
  signatoriesByLevel: {
    jhs: {
      level: "jhs",
      workflowType: "district",
      workflowLabel: "School & District Level Operational Approval",
      preparedBy: [
        { name: "RANDY V. GALGO, MTI", title: "CIC, MAPEH & SPA" },
        { name: "GILBERT B. MIGANO, MTI", title: "CIC, SCIENCE & MATHEMATICS" },
        { name: "CORNELIA V. DELA CRUZ, MTI", title: "CIC, AP, EsP & TLE" },
        { name: "ARLEE M. VICMUDO, MTI", title: "CIC, Language & SPJ" },
      ],
      conformed: { name: "FREDIRICK R. VICMUDO, HT III", title: "Asst. Principal Designate" },
      recommendingApproval: { name: "GABRIEL C. ULLANI EdD", title: "Secondary School Principal II" },
      approved: { name: "CARMELITA L. PALE EdD", title: "District In-Charge" },
    },
    shs: {
      level: "shs",
      workflowType: "division",
      workflowLabel: "Schools Division Office (SDO) Statutory Approval",
      preparedBy: [{ name: "ROBERTO D. CUTILLON", title: "School Principal IV" }],
      conformed: { name: "MARICEL S. FRANCO PhD, CESE", title: "Chief Education Supervisor, CID" },
      recommendingApproval: { name: "ADONIS C. CEPEREZ EdD, CESE", title: "Assistant Schools Division Superintendent" },
      approved: { name: "ORLANDO E. MANUEL PhD, CESO V", title: "Schools Division Superintendent" },
    },
  },
};

function makeStandardBellConfig(startTime = "07:30", periodDur = 60, periodsPerDay = 8, shortenedDur = 45) {
  const rawConfig = {
    schoolStartTime: startTime,
    schoolEndTime: "16:50",
    periodCalculationMode: "manual",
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
        duration: periodDur,
        manualPeriodCount: periodsPerDay,
        breaks: {
          morning: { enabled: true, duration: 20, afterPeriod: 2 },
          lunch: { enabled: true, duration: 60, afterPeriod: 4 },
          afternoon: { enabled: true, duration: 10, afterPeriod: 6 },
        },
      },
      shortened: {
        duration: shortenedDur,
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
      teacherAssignmentPolicy: "consolidated_balanced",
      enforceMaxLoadCap: true,
      maxTeachingLoadCap: 24,
      applyDO005AdvisoryAncillaryCredits: true,
      enforceMaxPreparations: true,
      maxDistinctPreparations: 3,
      enforceStudentCoreBalance: true,
      flagCeremonyDay: "Monday",
      flagCeremonyPeriod: 1,
      subjectPlacementRules: [],
    },
  };

  return {
    schoolStartTime: rawConfig.schoolStartTime,
    schoolEndTime: rawConfig.schoolEndTime,
    periodCalculationMode: rawConfig.periodCalculationMode,
    periodDuration: periodDur,
    periodsPerDay,
    shortenedDuration: shortenedDur,
    shortenedPeriodsPerDay: rawConfig.sessions.shortened.manualPeriodCount,
    dayAssignments: rawConfig.dayAssignments,
    breaks: rawConfig.sessions.regular.breaks,
    shortenedBreaks: rawConfig.sessions.shortened.breaks,
    constraints: rawConfig.constraints,
    scheds: buildScheduleTimelineFromConfig(rawConfig, "regular"),
    shortenedScheds: buildScheduleTimelineFromConfig(rawConfig, "shortened"),
    rawConfig,
  };
}

function doesSubjectMatchSection(sub, section) {
  const scope = String(sub.programScope || "Universal").toLowerCase();
  const cls = String(section.classification || "Regular").toLowerCase();
  if (scope !== "universal") {
    const scopeParts = scope.split(",").map((p) => p.trim());
    if (!scopeParts.includes(cls)) return false;
  }
  const gl = String(sub.gradeLevel || "").trim();
  if (/^\d+$/.test(gl) && Number(gl) !== Number(section.grade)) {
    return false;
  }
  return true;
}

function findBestTeacherForSubject(sub, section, faculty, busySet, preferName = "") {
  const code = String(sub.subjectCode || "").toUpperCase();
  const nameLow = String(sub.subjectName || "").toLowerCase();

  if (code === "HGP" && section.adviser) {
    const adv = faculty.find(
      (f) => f.name.toLowerCase() === String(section.adviser).toLowerCase() && !busySet.has(f.id)
    );
    if (adv) return adv;
  }

  const keywordMatch = (teacher) => {
    const m = `${teacher.major || ""} ${teacher.minor || ""} ${(teacher.ancillaries || []).join(" ")}`.toLowerCase();
    if (code === "ENG" || code === "DEVREAD" || code === "ORALCOM" || code === "CREWRITE") return m.includes("english") || m.includes("language");
    if (code === "MATH" || code === "ELEMALG" || code === "GENMATH" || code === "PRECALC") return m.includes("math") || m.includes("stem");
    if (code === "SCI" || code === "ENVSCI" || code === "EARTHSCI" || code === "GENCHEM1") return m.includes("science") || m.includes("chem") || m.includes("bio") || m.includes("stem");
    if (code === "FIL" || code === "KOMPAN") return m.includes("filipino") || m.includes("language");
    if (code === "AP" || code === "PERDEV") return m.includes("araling") || m.includes("social") || m.includes("humss");
    if (code === "VE") return m.includes("values") || m.includes("esp");
    if (code === "MAPEH" || code === "PEH1") return m.includes("mapeh") || m.includes("music") || m.includes("pe");
    if (code === "TLE" || code === "CSS1" || code === "EMPTECH") return m.includes("tle") || m.includes("ict") || m.includes("tvl");
    if (code === "SPASPEC") return m.includes("spa") || m.includes("arts") || m.includes("mapeh");
    if (code.includes("ICT")) return m.includes("ict") || m.includes("spj") || m.includes("tle");
    if (code === "ARAL") return m.includes("reading") || m.includes("english") || m.includes("math") || m.includes("filipino");
    if (nameLow.includes("research")) return m.includes("research") || m.includes("english");
    return false;
  };

  if (preferName) {
    const pref = faculty.find((f) => f.name === preferName && !busySet.has(f.id));
    if (pref) return pref;
  }

  const specialist = faculty.find((f) => !busySet.has(f.id) && keywordMatch(f));
  if (specialist) return specialist;

  return faculty.find((f) => !busySet.has(f.id)) || faculty[0] || null;
}

/**
 * Generates a realistic, conflict-free master schedule object compatible with
 * ScheduleGenerator, SectionScheduleView, and CurrentAssignmentView.
 */
function buildSeedPublishedSchedule(levelKey, yearId, sections, faculty, subjects, configObj) {
  const startYear = parseInt(String(yearId).split("-")[0], 10) || 2025;
  const publishedAt = `${startYear}-06-16T08:30:00.000Z`;
  const timeline = (configObj?.scheds || []).filter((item) => item.type === "instructional");
  const regPeriodCount = configObj?.periodsPerDay || 8;
  const shortPeriodCount = configObj?.rawConfig?.sessions?.shortened?.manualPeriodCount || 6;

  const slots = [];
  WEEKDAYS.forEach((day) => {
    const maxP = day === "Friday" ? shortPeriodCount : regPeriodCount;
    for (let p = 1; p <= maxP; p++) {
      const tEntry = timeline.find((t) => Number(t.period) === p);
      slots.push({
        id: `${day}-P${p}`,
        day,
        period: p,
        start12: tEntry?.start12 || formatMins12(450 + (p - 1) * 60),
        end12: tEntry?.end12 || formatMins12(510 + (p - 1) * 60),
        time: tEntry?.time || "",
      });
    }
  });

  const busyBySlot = new Map();
  slots.forEach((s) => busyBySlot.set(s.id, new Set()));

  const assignments = {};
  const snippetSource = sections[0];
  const timetableSnippet = [];

  sections.forEach((section, secIdx) => {
    const applicable =
      levelKey === "shs"
        ? subjects.filter((sub) => {
            if (sub.subjectType !== "Specialized") return true;
            const c = String(section.cluster || "").toUpperCase();
            return !sub.strand || c.includes(sub.strand);
          })
        : subjects.filter((sub) => doesSubjectMatchSection(sub, section));

    const queue = [];
    applicable.forEach((sub) => {
      const count = Math.min(Number(sub.classesPerWeek) || 4, 5);
      for (let i = 0; i < count; i++) {
        queue.push(sub);
      }
    });

    // Distribute subjects evenly across slots (rotating offset by section to prevent collisions)
    const offsetSlots = slots.map((_, i) => slots[(i + secIdx * 3) % slots.length]);
    const assignedDaysBySub = new Map();

    offsetSlots.forEach((slot) => {
      if (queue.length === 0) return;
      const busySet = busyBySlot.get(slot.id);

      let chosenIdx = queue.findIndex((sub) => {
        const usedDays = assignedDaysBySub.get(sub.subjectCode) || new Set();
        return !usedDays.has(slot.day);
      });
      if (chosenIdx === -1) chosenIdx = 0;

      const [sub] = queue.splice(chosenIdx, 1);
      if (!sub) return;

      const teacher = findBestTeacherForSubject(sub, section, faculty, busySet);
      if (!teacher) return;

      busySet.add(teacher.id);
      if (!assignedDaysBySub.has(sub.subjectCode)) {
        assignedDaysBySub.set(sub.subjectCode, new Set());
      }
      assignedDaysBySub.get(sub.subjectCode).add(slot.day);

      const key = `${section.id}|${slot.id}`;
      assignments[key] = {
        sectionId: section.id,
        sectionName: section.name,
        slotId: slot.id,
        day: slot.day,
        period: slot.period,
        subjectId: sub.id,
        subjectCode: sub.subjectCode,
        subjectName: sub.subjectName,
        teacherId: teacher.id,
        teacherName: teacher.name,
      };
    });

    if (section === snippetSource) {
      for (let p = 1; p <= Math.min(8, regPeriodCount); p++) {
        const slotId = `Monday-P${p}`;
        const cell = assignments[`${section.id}|${slotId}`];
        const sObj = slots.find((s) => s.id === slotId);
        if (cell) {
          timetableSnippet.push({
            day: "Mon",
            period: p,
            time: sObj ? `${sObj.start12} – ${sObj.end12}` : "",
            subject: cell.subjectName,
            teacher: cell.teacherName,
            section: section.name,
          });
        }
      }
    }
  });

  return {
    id: `sched-${levelKey}-${yearId}`,
    status: "published",
    scheduleType: levelKey === "shs" ? "shs-first" : "jhs",
    schoolYear: yearId,
    publishedAt,
    periodsPerDay: regPeriodCount,
    slots,
    sections: sections.map((s) => ({
      id: s.id,
      grade: s.grade,
      name: s.name,
      classification: s.classification,
      track: s.track,
      cluster: s.cluster,
    })),
    subjects,
    assignments,
    timetableSnippet,
  };
}

function buildDnhsFacultyRoster(yearId, yearTag, sections, extraCount = 0) {
  const baseList = [
    { name: "Randy V. Galgo", sex: "Male", designation: "Master Teacher I", major: "MAPEH", minor: "SPA Theater Arts", ancillaries: ["Class Adviser", "CIC, MAPEH & SPA"], gradeLevelAssignments: ["7", "8", "9", "10"] },
    { name: "Gilbert B. Migano", sex: "Male", designation: "Master Teacher I", major: "Science", minor: "Mathematics", ancillaries: ["Class Adviser", "CIC, Science & Mathematics", "SP-STEM Lead"], gradeLevelAssignments: ["7", "8", "9", "10"] },
    { name: "Cornelia V. Dela Cruz", sex: "Female", designation: "Master Teacher I", major: "Araling Panlipunan", minor: "Values Education", ancillaries: ["Class Adviser", "CIC, AP, EsP & TLE"], gradeLevelAssignments: ["7", "8", "9", "10"] },
    { name: "Arlee M. Vicmudo", sex: "Male", designation: "Master Teacher I", major: "English", minor: "Journalism", ancillaries: ["Class Adviser", "CIC, Language & SPJ"], gradeLevelAssignments: ["7", "8", "9", "10"] },
    { name: "Fredirick R. Vicmudo", sex: "Male", designation: "Head Teacher III", major: "Mathematics", minor: "Physics", ancillaries: ["Asst. Principal Designate"], gradeLevelAssignments: ["9", "10"] },
    { name: "Jasmine Y. Santos", sex: "Female", designation: "Teacher III", major: "English", minor: "Developmental Reading", ancillaries: ["Class Adviser", "Reading Coordinator"], gradeLevelAssignments: ["7", "8"] },
    { name: "Dominic F. Torres", sex: "Male", designation: "Teacher III", major: "Mathematics", minor: "Elementary Algebra", ancillaries: ["Class Adviser", "Math Club Adviser"], gradeLevelAssignments: ["7", "8"] },
    { name: "Angelica M. Castillo", sex: "Female", designation: "Teacher II", major: "Science", minor: "Environmental Science", ancillaries: ["Class Adviser", "Science Lab In-Charge"], gradeLevelAssignments: ["7", "8"] },
    { name: "Jennifer K. Pascual", sex: "Female", designation: "Teacher III", major: "Filipino", minor: "Literature", ancillaries: ["Class Adviser", "Filipino Coordinator"], gradeLevelAssignments: ["7", "9"] },
    { name: "Jose B. Reyes", sex: "Male", designation: "Teacher II", major: "TLE", minor: "ICT", ancillaries: ["Class Adviser", "ICT Lab Coordinator"], gradeLevelAssignments: ["7", "8"] },
    { name: "Josefina A. Manalo", sex: "Female", designation: "Teacher III", major: "Values Education", minor: "Guidance", ancillaries: ["Class Adviser", "EsP Guidance Focal"], gradeLevelAssignments: ["8", "9"] },
    { name: "Jennifer G. Mendoza", sex: "Female", designation: "Teacher II", major: "MAPEH", minor: "Dance & Music", ancillaries: ["Class Adviser", "SPA Cultural Coordinator"], gradeLevelAssignments: ["8", "10"] },
    { name: "Ricardo X. Santiago", sex: "Male", designation: "Teacher II", major: "Araling Panlipunan", minor: "Economics", ancillaries: ["Class Adviser", "DRRM Coordinator"], gradeLevelAssignments: ["8", "10"] },
    { name: "Victor T. Valenzuela", sex: "Male", designation: "Teacher III", major: "Mathematics", minor: "Statistics", ancillaries: ["Class Adviser", "Assessment Focal"], gradeLevelAssignments: ["9", "10"] },
    { name: "Stephen D. Valdez", sex: "Male", designation: "Teacher II", major: "Science", minor: "Biology", ancillaries: ["Class Adviser", "YES-O Adviser"], gradeLevelAssignments: ["9", "10"] },
    { name: "Alpha Mae Ambatali", sex: "Female", designation: "Teacher I", major: "English", minor: "SPJ Journalism", ancillaries: ["Class Adviser", "School Paper Adviser"], gradeLevelAssignments: ["8", "9"] },
    { name: "Gabriel R. Miranda", sex: "Male", designation: "Teacher II", major: "Filipino", minor: "Araling Panlipunan", ancillaries: ["Class Adviser"], gradeLevelAssignments: ["9", "10"] },
    { name: "Gwendolyn W. Perez", sex: "Female", designation: "Teacher I", major: "Values Education", minor: "English", ancillaries: ["Class Adviser", "ARAL Remediation Focal"], gradeLevelAssignments: ["7", "10"] },
    { name: "Maricar D. Dizon", sex: "Female", designation: "Teacher II", major: "TLE", minor: "Home Economics", ancillaries: ["Class Adviser", "Canteen Manager"], gradeLevelAssignments: ["9", "10"] },
    { name: "Rolando C. Pascual", sex: "Male", designation: "Teacher III", major: "MAPEH", minor: "Physical Education", ancillaries: ["Class Adviser", "Sports Coordinator"], gradeLevelAssignments: ["7", "10"] },
    { name: "Beverly S. Cruz", sex: "Female", designation: "Teacher I", major: "SPA Specialization", minor: "Visual & Performing Arts", ancillaries: ["SPA Performing Arts Coach"], gradeLevelAssignments: ["7", "8", "9", "10"] },
    { name: "Christopher B. David", sex: "Male", designation: "Teacher II", major: "ICT", minor: "TLE Computer Systems", ancillaries: ["LIS / ICT Focal"], gradeLevelAssignments: ["7", "8", "9", "10"] },
    { name: "Cynthia L. Flores", sex: "Female", designation: "Teacher II", major: "Mathematics", minor: "Science", ancillaries: ["DRRM Assistant"], gradeLevelAssignments: ["7", "8", "9"] },
    { name: "Mary Jane R. Ocampo", sex: "Female", designation: "Teacher I", major: "Filipino", minor: "Values Education", ancillaries: ["ARAL Reading Coach"], gradeLevelAssignments: ["7", "8"] },
  ];

  const count = Math.min(baseList.length, 20 + extraCount);
  const subset = baseList.slice(0, count);

  const adviserAssignments = new Map();
  sections.forEach((sec, idx) => {
    const teacher = subset[idx % subset.length];
    if (teacher && !adviserAssignments.has(teacher.name)) {
      adviserAssignments.set(teacher.name, sec.name);
      sec.adviser = teacher.name;
    }
  });

  return subset.map((t, idx) => {
    const empId = `EMP-${yearTag}-${String(idx + 1).padStart(3, "0")}`;
    const advSec = adviserAssignments.get(t.name) || "None";
    const ancs = advSec !== "None"
      ? Array.from(new Set(["Class Adviser", ...t.ancillaries]))
      : t.ancillaries.filter((a) => a !== "Class Adviser");
    const expertise = Array.from(new Set([t.major, t.minor].filter(Boolean)));
    return {
      id: empId,
      employeeId: empId,
      name: t.name,
      sex: t.sex,
      designation: t.designation,
      employmentStatus: "Permanent",
      workingArrangement: "Full-Time",
      major: t.major,
      minor: t.minor,
      subjectExpertise: expertise,
      advisoryClass: advSec,
      isClassAdviser: advSec !== "None",
      ancillaries: ancs,
      ancillaryAssignments: ancs,
      gradeLevelAssignments: t.gradeLevelAssignments,
      maxWeeklyHours: 24,
      schoolLevel: "jhs",
    };
  });
}

function buildDnhsSectionsForSpec(yearTag, gradeSpecs) {
  const list = [];
  const themesByGrade = {};

  gradeSpecs.forEach(({ grade, theme, names }) => {
    const secsForGrade = names.map((item, idxInGrade) => {
      const nameStr = `Grade ${grade} - ${item.name}`;
      const secObj = {
        id: `jhs-${grade}-${idxInGrade}`,
        grade,
        name: nameStr,
        classification: item.cls,
        theme,
        adviser: "—",
      };
      list.push(secObj);
      return item.name;
    });

    themesByGrade[grade] = {
      grade,
      theme,
      count: names.length,
      sampleNames: secsForGrade.slice(0, 5),
    };
  });

  return { list, themesByGrade };
}

function buildShsDataForYear(yearId, yearTag, sectionCount = 6, facultyCount = 12) {
  const shsSectionsPool = [
    { id: `shs-11-0`, grade: 11, name: "Grade 11 - STEM Newton", track: "Academic", cluster: "STEM (Science, Tech, Eng, Math)", theme: "Scientists", adviser: "Dr. Fernando Castro" },
    { id: `shs-11-1`, grade: 11, name: "Grade 11 - HUMSS Rizal", track: "Academic", cluster: "Arts, Social Sciences & Humanities (HUMSS)", theme: "Philippine Heroes", adviser: "Liza Macaraeg" },
    { id: `shs-11-2`, grade: 11, name: "Grade 11 - TVL Tesla", track: "TechPro", cluster: "ICT (Information & Comm Tech)", theme: "Scientists", adviser: "Engr. Daniel Panganiban" },
    { id: `shs-12-0`, grade: 12, name: "Grade 12 - STEM Einstein", track: "Academic", cluster: "STEM (Science, Tech, Eng, Math)", theme: "Scientists", adviser: "Ronald Gutierrez" },
    { id: `shs-12-1`, grade: 12, name: "Grade 12 - HUMSS Mabini", track: "Academic", cluster: "Arts, Social Sciences & Humanities (HUMSS)", theme: "Philippine Heroes", adviser: "Jocelyn Navarro" },
    { id: `shs-12-2`, grade: 12, name: "Grade 12 - TVL Edison", track: "TechPro", cluster: "Industrial Arts & Maritime", theme: "Scientists", adviser: "Jonathan Santos" },
  ].slice(0, sectionCount);

  const shsFacultyPool = [
    { id: `EMP-SHS-${yearTag}-01`, name: "Dr. Fernando Castro", sex: "Male", designation: "Master Teacher II", employmentStatus: "Permanent", workingArrangement: "Full-Time", major: "STEM", minor: "Physics & Calculus", advisoryClass: "Grade 11 - STEM Newton", ancillaries: ["Class Adviser", "SHS Research Coordinator"], maxWeeklyHours: 24, schoolLevel: "shs" },
    { id: `EMP-SHS-${yearTag}-02`, name: "Liza Macaraeg", sex: "Female", designation: "Teacher III", employmentStatus: "Permanent", workingArrangement: "Full-Time", major: "HUMSS", minor: "Politics & Literature", advisoryClass: "Grade 11 - HUMSS Rizal", ancillaries: ["Class Adviser", "HUMSS Strand Coordinator"], maxWeeklyHours: 24, schoolLevel: "shs" },
    { id: `EMP-SHS-${yearTag}-03`, name: "Engr. Daniel Panganiban", sex: "Male", designation: "Teacher II", employmentStatus: "Permanent", workingArrangement: "Full-Time", major: "TVL", minor: "Computer Systems Servicing", advisoryClass: "Grade 11 - TVL Tesla", ancillaries: ["Class Adviser", "TVL Workshop In-Charge"], maxWeeklyHours: 24, schoolLevel: "shs" },
    { id: `EMP-SHS-${yearTag}-04`, name: "Ronald Gutierrez", sex: "Male", designation: "Teacher II", employmentStatus: "Permanent", workingArrangement: "Full-Time", major: "Science", minor: "Chemistry & Biology", advisoryClass: "Grade 12 - STEM Einstein", ancillaries: ["Class Adviser", "STEM Strand Coordinator"], maxWeeklyHours: 24, schoolLevel: "shs" },
    { id: `EMP-SHS-${yearTag}-05`, name: "Jocelyn Navarro", sex: "Female", designation: "Teacher III", employmentStatus: "Permanent", workingArrangement: "Full-Time", major: "English", minor: "Research & EAPP", advisoryClass: "Grade 12 - HUMSS Mabini", ancillaries: ["Class Adviser", "Work Immersion Focal Person"], maxWeeklyHours: 24, schoolLevel: "shs" },
    { id: `EMP-SHS-${yearTag}-06`, name: "Jonathan Santos", sex: "Male", designation: "Teacher II", employmentStatus: "Permanent", workingArrangement: "Full-Time", major: "TVL", minor: "Electronics & TechPro", advisoryClass: "Grade 12 - TVL Edison", ancillaries: ["Class Adviser", "Electrical Lab In-Charge"], maxWeeklyHours: 24, schoolLevel: "shs" },
    { id: `EMP-SHS-${yearTag}-07`, name: "Angela Soriano", sex: "Female", designation: "Teacher I", employmentStatus: "Permanent", workingArrangement: "Full-Time", major: "ABM", minor: "Entrepreneurship", advisoryClass: "None", ancillaries: ["Entrepreneurship / ABM Coordinator"], maxWeeklyHours: 24, schoolLevel: "shs" },
    { id: `EMP-SHS-${yearTag}-08`, name: "Ryan Villanueva", sex: "Male", designation: "Teacher II", employmentStatus: "Permanent", workingArrangement: "Full-Time", major: "MAPEH", minor: "PE & Health 1-4", advisoryClass: "None", ancillaries: ["SHS Sports Coordinator"], maxWeeklyHours: 24, schoolLevel: "shs" },
    { id: `EMP-SHS-${yearTag}-09`, name: "Melanie Cortez", sex: "Female", designation: "Teacher I", employmentStatus: "Permanent", workingArrangement: "Full-Time", major: "Social Sciences", minor: "Philosophy & UCSP", advisoryClass: "None", ancillaries: ["Guidance Counselor Designate"], maxWeeklyHours: 24, schoolLevel: "shs" },
    { id: `EMP-SHS-${yearTag}-10`, name: "Gregoria Valdez", sex: "Female", designation: "Teacher III", employmentStatus: "Permanent", workingArrangement: "Full-Time", major: "Humanities", minor: "Contemporary Arts", advisoryClass: "None", ancillaries: ["Arts & Culture Coordinator"], maxWeeklyHours: 24, schoolLevel: "shs" },
    { id: `EMP-SHS-${yearTag}-11`, name: "Katherine Ilagan", sex: "Female", designation: "Teacher I", employmentStatus: "Permanent", workingArrangement: "Full-Time", major: "English", minor: "Media & Info Literacy", advisoryClass: "None", ancillaries: ["School Publication Associate"], maxWeeklyHours: 24, schoolLevel: "shs" },
    { id: `EMP-SHS-${yearTag}-12`, name: "Victoriano Ramos", sex: "Male", designation: "Teacher II", employmentStatus: "Permanent", workingArrangement: "Full-Time", major: "Mathematics", minor: "Statistics & Probability", advisoryClass: "None", ancillaries: ["Senior High Assessment Focal"], maxWeeklyHours: 24, schoolLevel: "shs" },
  ]
    .slice(0, facultyCount)
    .map((f) => ({
      ...f,
      employeeId: f.id,
      subjectExpertise: Array.from(new Set([f.major, f.minor].filter(Boolean))),
      gradeLevelAssignments: ["11", "12"],
      ancillaryAssignments: f.ancillaries,
    }));

  const config = makeStandardBellConfig("07:30", 60, 8, 45);
  const subjects = DEFAULT_ARCHIVE_SUBJECTS_SHS.map((s) => ({ ...s }));
  const publishedSchedule = buildSeedPublishedSchedule("shs", yearId, shsSectionsPool, shsFacultyPool, subjects, config);

  return {
    sectionCount: shsSectionsPool.length,
    facultyCount: shsFacultyPool.length,
    sections: shsSectionsPool,
    faculty: shsFacultyPool,
    subjects,
    config,
    publishedSchedule,
  };
}

function buildSeedHistoricalYears() {
  const yearConfigs = [
    {
      yearId: "2025-2026",
      yearTag: "2025",
      dateRange: "June 2025 – April 2026",
      description:
        "Diadi NHS Reference Archive: 20 MATATAG JHS sections across SP-STEM, SPA, SPJ & Regular programs with 60m regular / 45m shortened Friday bell config.",
      extraFaculty: 4, // 24 faculty
      shsSecs: 6,
      shsFac: 12,
      gradeSpecs: [
        {
          grade: 7,
          theme: "Gems",
          names: [
            { name: "Diamond", cls: "SP-STEM" },
            { name: "Amethyst", cls: "SPA" },
            { name: "Emerald", cls: "SPJ" },
            { name: "Ruby", cls: "Regular" },
            { name: "Sapphire", cls: "Regular" },
          ],
        },
        {
          grade: 8,
          theme: "Constellations",
          names: [
            { name: "Orion", cls: "SP-STEM" },
            { name: "Lyra", cls: "SPA" },
            { name: "Aquila", cls: "SPJ" },
            { name: "Draco", cls: "Regular" },
            { name: "Hydra", cls: "Regular" },
          ],
        },
        {
          grade: 9,
          theme: "Trees",
          names: [
            { name: "Narra", cls: "SP-STEM" },
            { name: "Molave", cls: "SPA" },
            { name: "Mahogany", cls: "SPJ" },
            { name: "Acacia", cls: "Regular" },
            { name: "Yakal", cls: "Regular" },
          ],
        },
        {
          grade: 10,
          theme: "Flowers",
          names: [
            { name: "Sampaguita", cls: "SP-STEM" },
            { name: "Gumamela", cls: "SPA" },
            { name: "Rosal", cls: "SPJ" },
            { name: "Orchid", cls: "Regular" },
            { name: "Sunflower", cls: "Regular" },
          ],
        },
      ],
    },
    {
      yearId: "2024-2025",
      yearTag: "2024",
      dateRange: "July 2024 – April 2025",
      description:
        "Diadi NHS Archive: 18 JHS sections using Gems, Philippine Native Trees, Flowers & DepEd Values naming themes with full faculty loads and published timetables.",
      extraFaculty: 2, // 22 faculty
      shsSecs: 6,
      shsFac: 11,
      gradeSpecs: [
        {
          grade: 7,
          theme: "Gems",
          names: [
            { name: "Diamond", cls: "SP-STEM" },
            { name: "Amethyst", cls: "SPA" },
            { name: "Emerald", cls: "SPJ" },
            { name: "Topaz", cls: "Regular" },
            { name: "Opal", cls: "Regular" },
          ],
        },
        {
          grade: 8,
          theme: "Trees",
          names: [
            { name: "Narra", cls: "SP-STEM" },
            { name: "Molave", cls: "SPA" },
            { name: "Kamagong", cls: "SPJ" },
            { name: "Ipil", cls: "Regular" },
            { name: "Dao", cls: "Regular" },
          ],
        },
        {
          grade: 9,
          theme: "Flowers",
          names: [
            { name: "Sampaguita", cls: "SP-STEM" },
            { name: "Camia", cls: "SPA" },
            { name: "Jasmine", cls: "SPJ" },
            { name: "Dahlia", cls: "Regular" },
          ],
        },
        {
          grade: 10,
          theme: "Values",
          names: [
            { name: "Excellence", cls: "SP-STEM" },
            { name: "Integrity", cls: "SPA" },
            { name: "Respect", cls: "SPJ" },
            { name: "Discipline", cls: "Regular" },
          ],
        },
      ],
    },
    {
      yearId: "2023-2024",
      yearTag: "2023",
      dateRange: "August 2023 – May 2024",
      description:
        "Diadi NHS Baseline Archive: 16 JHS sections across Core Values, Philippine Heroes, Mountains & Rivers themes with complete MATATAG/BEC subjects and bell schedule.",
      extraFaculty: 0, // 20 faculty
      shsSecs: 5,
      shsFac: 10,
      gradeSpecs: [
        {
          grade: 7,
          theme: "Values",
          names: [
            { name: "Excellence", cls: "SP-STEM" },
            { name: "Integrity", cls: "SPA" },
            { name: "Respect", cls: "SPJ" },
            { name: "Honesty", cls: "Regular" },
          ],
        },
        {
          grade: 8,
          theme: "Philippine Heroes",
          names: [
            { name: "Rizal", cls: "SP-STEM" },
            { name: "Silang", cls: "SPA" },
            { name: "Mabini", cls: "SPJ" },
            { name: "Bonifacio", cls: "Regular" },
          ],
        },
        {
          grade: 9,
          theme: "Mountains",
          names: [
            { name: "Pulag", cls: "SP-STEM" },
            { name: "Makiling", cls: "SPA" },
            { name: "Mayon", cls: "SPJ" },
            { name: "Banahaw", cls: "Regular" },
          ],
        },
        {
          grade: 10,
          theme: "Rivers",
          names: [
            { name: "Cagayan", cls: "SP-STEM" },
            { name: "Magat", cls: "SPA" },
            { name: "Agos", cls: "SPJ" },
            { name: "Abra", cls: "Regular" },
          ],
        },
      ],
    },
  ];

  return yearConfigs.map((spec) => {
    const jhsSecData = buildDnhsSectionsForSpec(spec.yearTag, spec.gradeSpecs);
    const jhsFaculty = buildDnhsFacultyRoster(spec.yearId, spec.yearTag, jhsSecData.list, spec.extraFaculty);
    const jhsSubjects = DEFAULT_ARCHIVE_SUBJECTS_JHS.map((s) => ({ ...s }));
    const jhsConfig = makeStandardBellConfig("07:30", 60, 8, 45);
    const jhsPublished = buildSeedPublishedSchedule("jhs", spec.yearId, jhsSecData.list, jhsFaculty, jhsSubjects, jhsConfig);

    const shsData = buildShsDataForYear(spec.yearId, spec.yearTag, spec.shsSecs, spec.shsFac);

    return enrichHistoricalYearAnalytics({
      archiveSchemaVersion: ARCHIVE_SCHEMA_VERSION,
      isSeedReference: true,
      yearId: spec.yearId,
      academicYear: spec.yearId,
      label: `S.Y. ${spec.yearId.replace("-", "–")}`,
      status: "Reference Archive",
      description: spec.description,
      dateRange: spec.dateRange,
      publishedSchedulesCount: 2,
      namingSchemes: DNHS_SEED_NAMING_SCHEMES,
      schoolProfile: {
        ...DNHS_SEED_PROFILE_BASE,
        academicYear: spec.yearId,
        activeTerm: "Term 3",
      },
      jhs: {
        sectionCount: jhsSecData.list.length,
        facultyCount: jhsFaculty.length,
        sections: jhsSecData.list,
        sectionThemesByGrade: jhsSecData.themesByGrade,
        faculty: jhsFaculty,
        subjects: jhsSubjects,
        config: jhsConfig,
        publishedSchedule: jhsPublished,
      },
      shs: shsData,
    });
  });
}

export const DEFAULT_HISTORICAL_YEARS = buildSeedHistoricalYears();

function inferThemeFromSectionNames(sections = [], yearId = "") {
  const joined = sections.map((s) => s?.name || "").join(" ").toLowerCase();
  if (joined.includes("diamond") || joined.includes("ruby") || joined.includes("emerald") || joined.includes("sapphire")) return "Gems";
  if (joined.includes("narra") || joined.includes("molave") || joined.includes("mahogany") || joined.includes("acacia")) return "Trees";
  if (joined.includes("sampaguita") || joined.includes("gumamela") || joined.includes("rosal") || joined.includes("orchid")) return "Flowers";
  if (joined.includes("integrity") || joined.includes("respect") || joined.includes("excellence") || joined.includes("discipline")) return "Values";
  if (joined.includes("newton") || joined.includes("einstein") || joined.includes("curie") || joined.includes("tesla")) return "Scientists";
  if (joined.includes("rizal") || joined.includes("mabini") || joined.includes("bonifacio") || joined.includes("silang")) return "Philippine Heroes";
  if (joined.includes("orion") || joined.includes("lyra") || joined.includes("aquila") || joined.includes("draco")) return "Constellations";
  if (joined.includes("pulag") || joined.includes("makiling") || joined.includes("mayon")) return "Mountains";
  if (joined.includes("cagayan") || joined.includes("magat") || joined.includes("agos")) return "Rivers";
  return yearId ? `Custom (${yearId})` : "Custom Theme";
}

function stripGradePrefixText(txt) {
  return String(txt || "").replace(/^Grade\s*\d+\s*[-–—]\s*/i, "").trim().toLowerCase();
}

/**
 * Extracts Class Advisers from Homeroom Guidance Program (HGP) assignments in either
 * Array format ([{ sectionId, sectionName, subjectCode, teacherName }]) or
 * ScheduleGenerator object-map format ({ "jhs-7-2|Monday-P1": { subjectId, teacherId, auditInfo } }).
 */
function extractHgpAdvisersFromPublishedSchedule(publishedSched, facultyList = [], sectionsList = []) {
  const bySectionKey = new Map();
  const byTeacherName = new Map();
  if (!publishedSched || typeof publishedSched !== "object") {
    return { bySectionKey, byTeacherName };
  }

  const teacherNameById = new Map();
  [
    ...(Array.isArray(facultyList) ? facultyList : []),
    ...(Array.isArray(publishedSched.teachers) ? publishedSched.teachers : []),
  ].forEach((t) => {
    if (!t || !t.name) return;
    if (t.id) teacherNameById.set(String(t.id), t.name);
    if (t.employeeId) teacherNameById.set(String(t.employeeId), t.name);
  });

  const sectionNameById = new Map();
  [
    ...(Array.isArray(sectionsList) ? sectionsList : []),
    ...(Array.isArray(publishedSched.sections) ? publishedSched.sections : []),
  ].forEach((s) => {
    if (s?.id && s?.name) sectionNameById.set(String(s.id), s.name);
  });

  const hgpSubjectIds = new Set();
  if (Array.isArray(publishedSched.subjects)) {
    publishedSched.subjects.forEach((sub) => {
      const code = String(sub?.subjectCode || "").toUpperCase();
      const sName = String(sub?.subjectName || "").toLowerCase();
      if (code === "HGP" || sName.includes("homeroom guidance")) {
        if (sub.id) hgpSubjectIds.add(String(sub.id));
        if (sub.subjectCode) hgpSubjectIds.add(String(sub.subjectCode));
      }
    });
  }

  const recordMatch = (sectionId, sectionName, teacherName) => {
    if (!teacherName) return;
    if (sectionId) bySectionKey.set(String(sectionId), teacherName);
    const resolvedSecName = sectionName || (sectionId ? sectionNameById.get(String(sectionId)) : "") || "";
    if (resolvedSecName) {
      bySectionKey.set(String(resolvedSecName).trim().toLowerCase(), teacherName);
      const shortSec = stripGradePrefixText(resolvedSecName);
      if (shortSec) bySectionKey.set(shortSec, teacherName);
      byTeacherName.set(String(teacherName).trim().toLowerCase(), resolvedSecName);
    }
  };

  const assignments = publishedSched.assignments;
  if (Array.isArray(assignments)) {
    assignments.forEach((a) => {
      if (!a) return;
      const code = String(a.subjectCode || "").toUpperCase();
      const sName = String(a.subjectName || "").toLowerCase();
      const subId = String(a.subjectId || "");
      const audit = String(a.auditInfo || "").toLowerCase();
      const isHgp =
        code === "HGP" ||
        sName.includes("homeroom guidance") ||
        subId.toUpperCase().includes("HGP") ||
        hgpSubjectIds.has(subId) ||
        audit.includes("class adviser");
      if (!isHgp) return;
      const tName = a.teacherName || (a.teacherId ? teacherNameById.get(String(a.teacherId)) : "");
      recordMatch(a.sectionId, a.sectionName, tName);
    });
  } else if (assignments && typeof assignments === "object") {
    Object.entries(assignments).forEach(([slotKey, val]) => {
      if (!val || typeof val !== "object") return;
      const secId = String(slotKey || "").split("|")[0] || val.sectionId || "";
      const code = String(val.subjectCode || "").toUpperCase();
      const sName = String(val.subjectName || "").toLowerCase();
      const subId = String(val.subjectId || "");
      const audit = String(val.auditInfo || "").toLowerCase();
      const isHgp =
        code === "HGP" ||
        sName.includes("homeroom guidance") ||
        subId.toUpperCase().includes("HGP") ||
        hgpSubjectIds.has(subId) ||
        audit.includes("class adviser");
      if (!isHgp) return;
      const tName = val.teacherName || (val.teacherId ? teacherNameById.get(String(val.teacherId)) : "");
      recordMatch(secId, val.sectionName, tName);
    });
  }

  return { bySectionKey, byTeacherName };
}

export function enrichHistoricalYearAnalytics(yearObj) {
  if (!yearObj || yearObj._isSummaryOnly) return yearObj;

  const stripGradePrefix = stripGradePrefixText;

  const enrichLevel = (lvlData, levelKey) => {
    if (!lvlData) return lvlData;
    const rawSections = Array.isArray(lvlData.sections) ? lvlData.sections : [];
    const faculty = Array.isArray(lvlData.faculty) ? lvlData.faculty : [];
    const subjects = yearObj.isLiveSnapshot
      ? (Array.isArray(lvlData.subjects) ? lvlData.subjects : [])
      : (Array.isArray(lvlData.subjects) && lvlData.subjects.length > 0
          ? lvlData.subjects
          : (levelKey === "shs" ? DEFAULT_ARCHIVE_SUBJECTS_SHS : DEFAULT_ARCHIVE_SUBJECTS_JHS));

    const enrichedConfig = lvlData.config
      ? {
          ...lvlData.config,
          scheds:
            Array.isArray(lvlData.config.scheds) && lvlData.config.scheds.length > 0
              ? lvlData.config.scheds
              : buildScheduleTimelineFromConfig(lvlData.config.rawConfig || lvlData.config, "regular"),
          shortenedScheds:
            Array.isArray(lvlData.config.shortenedScheds) && lvlData.config.shortenedScheds.length > 0
              ? lvlData.config.shortenedScheds
              : buildScheduleTimelineFromConfig(lvlData.config.rawConfig || lvlData.config, "shortened"),
        }
      : lvlData.config;

    const { bySectionKey: hgpAdviserBySection } = extractHgpAdvisersFromPublishedSchedule(
      lvlData.publishedSchedule,
      faculty,
      rawSections
    );

    const sections = rawSections.map((s) => {
      const existingAdv = s?.adviser && s.adviser !== "—" ? String(s.adviser).trim() : "";
      if (existingAdv) return s;
      const fullLower = String(s?.name || "").trim().toLowerCase();
      const shortLower = stripGradePrefix(s?.name);
      const matchedFac = faculty.find((f) => {
        const cand = String(
          f?.advisorySection ||
            f?.autoAdvisorySection ||
            (f?.advisoryClass && f.advisoryClass !== "None" ? f.advisoryClass : "") ||
            ""
        ).trim();
        if (!cand) return false;
        const cLow = cand.toLowerCase();
        return cLow === fullLower || (shortLower && stripGradePrefix(cand) === shortLower);
      });
      const hgpAdv =
        (s?.id && hgpAdviserBySection.get(String(s.id))) ||
        hgpAdviserBySection.get(fullLower) ||
        (shortLower ? hgpAdviserBySection.get(shortLower) : "");
      return {
        ...s,
        adviser: matchedFac?.name || hgpAdv || s?.adviser || "—",
      };
    });

    const sectionByTeacher = new Map();
    sections.forEach((s) => {
      if (s?.adviser && s.adviser !== "—") {
        sectionByTeacher.set(String(s.adviser).trim().toLowerCase(), s.name);
      }
    });

    const grades = levelKey === "shs" ? [11, 12] : [7, 8, 9, 10];
    const gradeCounts = {};
    const sectionThemesByGrade = { ...(lvlData.sectionThemesByGrade || {}) };

    grades.forEach((g) => {
      const gSecs = sections.filter((s) => Number(s.grade) === g);
      if (gSecs.length > 0) gradeCounts[g] = gSecs.length;
      if (!sectionThemesByGrade[g] && gSecs.length > 0) {
        sectionThemesByGrade[g] = {
          grade: g,
          theme: gSecs[0]?.theme || inferThemeFromSectionNames(gSecs, yearObj.yearId),
          count: gSecs.length,
          sampleNames: gSecs.map((s) => String(s.name || "").replace(/^Grade\s*\d+\s*[-–—]\s*/i, "")).slice(0, 5),
        };
      }
    });

    const advisersList = [];
    const coordinatorsList = [];
    faculty.forEach((f) => {
      const anc = Array.isArray(f.ancillaries)
        ? f.ancillaries
        : Array.isArray(f.ancillaryAssignments)
          ? f.ancillaryAssignments
          : [];
      const rawAdv =
        f.advisorySection ||
        f.autoAdvisorySection ||
        (f.advisoryClass && f.advisoryClass !== "None" ? f.advisoryClass : "");
      const resolvedAdv = String(
        rawAdv || sectionByTeacher.get(String(f.name || "").trim().toLowerCase()) || ""
      ).trim();
      const hasClassAdviserAnc = anc.some(
        (role) => String(role || "").trim().toLowerCase() === "class adviser"
      );

      if (resolvedAdv || f.isClassAdviser || hasClassAdviserAnc) {
        advisersList.push({
          teacherName: f.name,
          sectionName: resolvedAdv || "Assigned Advisory",
          major: f.major || f.department || "General",
        });
      }

      anc.forEach((role) => {
        if (String(role || "").trim().toLowerCase() !== "class adviser") {
          coordinatorsList.push({
            teacherName: f.name,
            role,
            designation: f.designation || f.position || "Teacher",
          });
        }
      });
    });

    const deptCounts = {};
    faculty.forEach((f) => {
      const m = f.major || f.department || "General";
      deptCounts[m] = (deptCounts[m] || 0) + 1;
    });

    const programCounts = {};
    sections.forEach((s) => {
      const p = levelKey === "shs" ? (s.cluster ? s.cluster.split(" (")[0] : (s.track || "Academic")) : (s.classification || "Regular");
      programCounts[p] = (programCounts[p] || 0) + 1;
    });

    const subjectTypeCounts = {};
    let totalWeeklyPeriodsPerSection = 0;
    subjects.forEach((sub) => {
      const t = sub.subjectType || "Core";
      subjectTypeCounts[t] = (subjectTypeCounts[t] || 0) + 1;
      if (t === "Core" || sub.programScope === "Universal") {
        totalWeeklyPeriodsPerSection += Number(sub.classesPerWeek) || 4;
      }
    });

    return {
      ...lvlData,
      sections,
      config: enrichedConfig,
      hasPublishedSchedule: Boolean(lvlData.publishedSchedule || lvlData.hasPublishedSchedule),
      sectionCount: sections.length,
      facultyCount: faculty.length,
      subjectCount: subjects.length,
      subjects,
      gradeCounts,
      sectionThemesByGrade,
      ancillarySummary: {
        advisersCount: advisersList.length,
        coordinatorsCount: coordinatorsList.length,
        totalRolesCount: advisersList.length + coordinatorsList.length,
        advisersList,
        coordinatorsList,
      },
      analytics: {
        deptCounts,
        programCounts,
        subjectTypeCounts,
        totalWeeklyPeriodsAssigned: sections.length * Math.max(30, totalWeeklyPeriodsPerSection),
        conflictsCount: 0,
      },
    };
  };

  const enrichedJhs = enrichLevel(yearObj.jhs, "jhs");
  const enrichedShs = enrichLevel(yearObj.shs, "shs");

  const totalSubjects = (enrichedJhs?.subjectCount || 0) + (enrichedShs?.subjectCount || 0);
  const totalAncillaries =
    (enrichedJhs?.ancillarySummary?.totalRolesCount || 0) +
    (enrichedShs?.ancillarySummary?.totalRolesCount || 0);
  const totalThemes =
    Object.keys(enrichedJhs?.sectionThemesByGrade || {}).length +
    Object.keys(enrichedShs?.sectionThemesByGrade || {}).length;

  return {
    ...yearObj,
    totalSections: (enrichedJhs?.sectionCount || 0) + (enrichedShs?.sectionCount || 0),
    totalFaculty: (enrichedJhs?.facultyCount || 0) + (enrichedShs?.facultyCount || 0),
    totalSubjects,
    totalAncillaries,
    totalThemes,
    jhs: enrichedJhs,
    shs: enrichedShs,
  };
}

/**
 * Validates an academic year string (e.g. "2026-2027").
 */
export function validateAcademicYearLabel(rawVal, options = {}) {
  const { isRolloverTarget = false, currentYear = "" } = options;
  const trimmed = String(rawVal || "").trim().replace(/–/g, "-");

  if (!trimmed) {
    return {
      valid: false,
      normalized: "",
      error: "Academic Year label is required (format: YYYY-YYYY, e.g., 2026-2027).",
    };
  }

  if (/[a-zA-Z]/.test(trimmed)) {
    return {
      valid: false,
      normalized: trimmed,
      error: "Invalid characters: Letters are not allowed. Enter two 4-digit years separated by a hyphen (e.g., 2026-2027).",
    };
  }

  const match = trimmed.match(/^(\d{4})\s*-\s*(\d{4})$/);
  if (!match) {
    return {
      valid: false,
      normalized: trimmed,
      error: "Invalid format: Must follow YYYY-YYYY format (e.g., 2026-2027).",
    };
  }

  const startYear = parseInt(match[1], 10);
  const endYear = parseInt(match[2], 10);
  const normalized = `${startYear}-${endYear}`;

  if (startYear < 1950 || startYear > 2199 || endYear < 1951 || endYear > 2200) {
    return {
      valid: false,
      normalized,
      error: `Out of range (${normalized}): Academic year must be between 1950-1951 and 2199-2200.`,
    };
  }

  if (endYear <= startYear) {
    return {
      valid: false,
      normalized,
      expected: `${startYear}-${startYear + 1}`,
      error: `Year mismatch (${normalized}): End year (${endYear}) must be 1 year after start year (${startYear}). Expected ${startYear}-${startYear + 1}.`,
    };
  }

  if (endYear !== startYear + 1) {
    return {
      valid: false,
      normalized,
      expected: `${startYear}-${startYear + 1}`,
      error: `Year span mismatch (${normalized}): School year must span 1 consecutive academic year (${startYear}-${startYear + 1}), not ${endYear - startYear} years.`,
    };
  }

  if (isRolloverTarget && currentYear) {
    const cleanCur = String(currentYear).trim().replace(/–/g, "-");
    const curMatch = cleanCur.match(/^(\d{4})-(\d{4})$/);
    if (curMatch) {
      const curStart = parseInt(curMatch[1], 10);
      const expectedNext = `${curStart + 1}-${curStart + 2}`;
      if (normalized === cleanCur) {
        return {
          valid: false,
          normalized,
          expected: expectedNext,
          error: `Duplicate year mismatch: S.Y. ${normalized} is already the current active school year. Expected ${expectedNext}.`,
        };
      }
      if (startYear < curStart) {
        return {
          valid: false,
          normalized,
          expected: expectedNext,
          error: `Chronological mismatch: Target year (${normalized}) is earlier than current active year (${cleanCur}). Expected ${expectedNext}.`,
        };
      }
      if (startYear > curStart + 1) {
        return {
          valid: true,
          normalized,
          expected: expectedNext,
          warning: `Notice: Skipping ahead ${startYear - curStart} years from ${cleanCur} to ${normalized} (consecutive next year is ${expectedNext}).`,
        };
      }
    }
  }

  return { valid: true, normalized, startYear, endYear, error: null, warning: null };
}

/**
 * Saves a single full archive payload per school year into XAMPP MySQL `historical_archives`.
 */
export async function saveArchivePayloadToServer(fullYearObj) {
  if (typeof window === "undefined" || !fullYearObj || fullYearObj._isSummaryOnly) {
    return { ok: false };
  }
  const yearId = fullYearObj.yearId || fullYearObj.academicYear;
  if (!yearId) return { ok: false };
  try {
    const cleanPayload = stripArchiveBloat(enrichHistoricalYearAnalytics(fullYearObj));
    const summary = buildArchiveSummaryCard(cleanPayload);
    archivePayloadCache.set(yearId, cleanPayload);
    const res = await fetch(getArchiveApiUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "archive_upsert",
        yearId,
        summary,
        payload: cleanPayload,
      }),
    });
    if (!res.ok) return { ok: false };
    return await res.json();
  } catch {
    return { ok: false };
  }
}

export async function deleteArchiveFromServer(yearId) {
  if (typeof window === "undefined" || !yearId) return { ok: false };
  try {
    const res = await fetch(getArchiveApiUrl(), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "archive_delete",
        yearId,
      }),
    });
    if (!res.ok) return { ok: false };
    return await res.json();
  } catch {
    return { ok: false };
  }
}

/**
 * Loads a complete enriched school year payload on demand (memory cache -> MySQL -> localStorage -> seed).
 */
export async function loadFullHistoricalYear(yearObjOrId) {
  const yearId =
    typeof yearObjOrId === "string"
      ? yearObjOrId
      : (yearObjOrId?.yearId || yearObjOrId?.academicYear || "");
  if (!yearId) {
    return { success: false, error: "Invalid school year identifier." };
  }

  if (typeof yearObjOrId === "object" && yearObjOrId && !yearObjOrId._isSummaryOnly) {
    const enriched = enrichHistoricalYearAnalytics(yearObjOrId);
    archivePayloadCache.set(yearId, enriched);
    return { success: true, data: enriched };
  }

  if (archivePayloadCache.has(yearId)) {
    const cached = enrichHistoricalYearAnalytics(archivePayloadCache.get(yearId));
    archivePayloadCache.set(yearId, cached);
    return { success: true, data: cached };
  }

  if (typeof window !== "undefined") {
    try {
      const controller = new AbortController();
      const tid = setTimeout(() => controller.abort(), 3500);
      const res = await fetch(
        `${getArchiveApiUrl()}?action=archive_get&yearId=${encodeURIComponent(yearId)}&_t=${Date.now()}`,
        { method: "GET", signal: controller.signal }
      );
      clearTimeout(tid);
      if (res.ok) {
        const json = await res.json();
        if (json?.ok && json.archive) {
          const enriched = enrichHistoricalYearAnalytics(json.archive);
          archivePayloadCache.set(yearId, enriched);
          return { success: true, data: enriched };
        }
      }
    } catch {}

    try {
      const raw = window.localStorage.getItem(HISTORICAL_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) {
          const localMatch = parsed.find(
            (y) => y && (y.yearId === yearId || y.academicYear === yearId) && !y._isSummaryOnly
          );
          if (localMatch) {
            const enriched = enrichHistoricalYearAnalytics(localMatch);
            archivePayloadCache.set(yearId, enriched);
            return { success: true, data: enriched };
          }
        }
      }
    } catch {}
  }

  const seedMatch = DEFAULT_HISTORICAL_YEARS.find(
    (y) => y.yearId === yearId || y.academicYear === yearId
  );
  if (seedMatch) {
    const enriched = enrichHistoricalYearAnalytics(seedMatch);
    archivePayloadCache.set(yearId, enriched);
    return { success: true, data: enriched };
  }

  return {
    success: false,
    error: `Full archive data for S.Y. ${yearId} is stored on the XAMPP server and could not be reached offline.`,
  };
}

/**
 * Synchronizes Historical Archives metadata with XAMPP MySQL and compacts localStorage to ~1 KB per year
 * so 40+ years never hit the 5 MB browser localStorage ceiling.
 */
export async function syncHistoricalArchivesWithServer() {
  if (typeof window === "undefined") {
    return { ok: false, archives: DEFAULT_HISTORICAL_YEARS.map(enrichHistoricalYearAnalytics) };
  }

  const localList = getHistoricalSchoolYears();
  const seedByYear = new Map(DEFAULT_HISTORICAL_YEARS.map((y) => [y.academicYear, y]));

  try {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), 3500);
    const res = await fetch(`${getArchiveApiUrl()}?action=archives_list&_t=${Date.now()}`, {
      method: "GET",
      signal: controller.signal,
    });
    clearTimeout(tid);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json = await res.json();
    if (!json || !json.ok) throw new Error("Invalid archive list response");

    const serverSummaries = Array.isArray(json.archives) ? json.archives : [];
    const serverByYear = new Map();
    serverSummaries.forEach((s) => {
      const yId = s?.yearId || s?.academicYear;
      if (yId) serverByYear.set(yId, s);
    });

    // Upload any local full payloads missing from server (or local live snapshots newer than server)
    const uploadPromises = [];
    localList.forEach((loc) => {
      const yId = loc?.yearId || loc?.academicYear;
      if (!yId) return;
      const fullObj =
        (!loc._isSummaryOnly ? loc : null) ||
        archivePayloadCache.get(yId) ||
        (!loc.isLiveSnapshot && !loc.isImportedBackup ? seedByYear.get(yId) : null);

      const srv = serverByYear.get(yId);
      const localSnapMs = loc.snapshotAt ? Date.parse(loc.snapshotAt) : 0;
      const srvSnapMs = srv?.snapshotAt ? Date.parse(srv.snapshotAt) : 0;
      const shouldPush =
        Boolean(fullObj) &&
        (!srv ||
          (loc.isLiveSnapshot && localSnapMs > srvSnapMs) ||
          ((srv.archiveSchemaVersion || 1) < ARCHIVE_SCHEMA_VERSION && !srv.isLiveSnapshot && !srv.isImportedBackup));

      if (shouldPush && fullObj) {
        const enriched = enrichHistoricalYearAnalytics(fullObj);
        serverByYear.set(yId, buildArchiveSummaryCard(enriched));
        uploadPromises.push(saveArchivePayloadToServer(enriched));
      }
    });

    if (uploadPromises.length > 0) {
      await Promise.all(uploadPromises);
    }

    const mergedSummaries = sortYearsDescending(
      Array.from(serverByYear.values()).map((item) =>
        item._isSummaryOnly ? item : buildArchiveSummaryCard(item)
      )
    );

    try {
      window.localStorage.setItem(HISTORICAL_STORAGE_KEY, JSON.stringify(mergedSummaries));
    } catch {}

    return { ok: true, engine: json.engine || "mysql", archives: mergedSummaries };
  } catch {
    return { ok: false, offline: true, archives: sortYearsDescending(localList) };
  }
}

/**
 * Loads historical school years from localStorage and upgrades old v1 seed references to v3 DNHS archives.
 */
export function getHistoricalSchoolYears() {
  if (typeof window === "undefined") return DEFAULT_HISTORICAL_YEARS.map(enrichHistoricalYearAnalytics);
  try {
    const raw = window.localStorage.getItem(HISTORICAL_STORAGE_KEY);
    if (!raw) {
      const seeds = DEFAULT_HISTORICAL_YEARS.map(enrichHistoricalYearAnalytics);
      seeds.forEach((s) => archivePayloadCache.set(s.yearId, s));
      window.localStorage.setItem(HISTORICAL_STORAGE_KEY, JSON.stringify(seeds));
      return seeds;
    }

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      const seeds = DEFAULT_HISTORICAL_YEARS.map(enrichHistoricalYearAnalytics);
      window.localStorage.setItem(HISTORICAL_STORAGE_KEY, JSON.stringify(seeds));
      return seeds;
    }

    // If the user intentionally cleared all archives (empty array []), keep []
    if (parsed.length === 0) return [];

    const seedByYear = new Map(DEFAULT_HISTORICAL_YEARS.map((y) => [y.academicYear, y]));
    let migrated = false;

    const validList = parsed
      .filter((y) => y && validateAcademicYearLabel(y.academicYear || y.yearId).valid)
      .map((y) => {
        if (y._isSummaryOnly) return y;
        const isUserRecord = Boolean(y.isLiveSnapshot || y.isImportedBackup);
        const yearKey = y.academicYear || y.yearId;
        if (!isUserRecord && (y.archiveSchemaVersion || 1) < ARCHIVE_SCHEMA_VERSION && seedByYear.has(yearKey)) {
          migrated = true;
          return seedByYear.get(yearKey);
        }
        const enriched = enrichHistoricalYearAnalytics(y);
        archivePayloadCache.set(yearKey, enriched);
        return enriched;
      });

    if (migrated || validList.length !== parsed.length) {
      saveHistoricalSchoolYears(validList);
    }

    return sortYearsDescending(validList);
  } catch (e) {
    return DEFAULT_HISTORICAL_YEARS.map(enrichHistoricalYearAnalytics);
  }
}

export function saveHistoricalSchoolYears(yearsList) {
  if (typeof window === "undefined") return;
  const sorted = sortYearsDescending(Array.isArray(yearsList) ? yearsList : []);
  sorted.forEach((item) => {
    if (item && !item._isSummaryOnly) {
      const yId = item.yearId || item.academicYear;
      if (yId) archivePayloadCache.set(yId, item);
    }
  });

  const compactAll = sorted.map((item) => buildArchiveSummaryCard(item));

  try {
    const serialized = JSON.stringify(sorted);
    if (serialized.length <= LOCAL_ARCHIVE_SOFT_LIMIT_BYTES) {
      window.localStorage.setItem(HISTORICAL_STORAGE_KEY, serialized);
      return;
    }
    window.localStorage.setItem(HISTORICAL_STORAGE_KEY, JSON.stringify(compactAll));
  } catch (e) {
    try {
      window.localStorage.setItem(HISTORICAL_STORAGE_KEY, JSON.stringify(compactAll));
    } catch (e2) {
      console.error("Failed to save historical school years:", e2);
    }
  }
}

export function deleteHistoricalSchoolYear(yearId) {
  if (typeof window === "undefined") return { success: false, updatedArchives: [] };
  try {
    archivePayloadCache.delete(yearId);
    const updated = getHistoricalSchoolYears().filter(
      (y) => y.yearId !== yearId && y.academicYear !== yearId
    );
    saveHistoricalSchoolYears(updated);
    deleteArchiveFromServer(yearId);
    return { success: true, updatedArchives: updated };
  } catch (err) {
    return { success: false, error: err.message, updatedArchives: getHistoricalSchoolYears() };
  }
}

function safeReadLocalJson(key, fallback) {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed === null || parsed === undefined ? fallback : parsed;
  } catch {
    return fallback;
  }
}

/**
 * Builds a complete, lossless snapshot of the currently active school year across all modules.
 */
export function buildLiveSchoolYearSnapshot({
  academicYear = "2026-2027",
  offeredLevels = "both",
  schoolName = "Diadi National High School",
  profileOverride = null,
  configsOverride = null,
} = {}) {
  const curCheck = validateAcademicYearLabel(academicYear);
  const safeYear = curCheck.valid ? curCheck.normalized : "2026-2027";

  const rawProfile = profileOverride || safeReadLocalJson("turotugma_school_profile", {});
  const effLevels = rawProfile?.offeredLevels || offeredLevels || "both";
  const effSchoolName = rawProfile?.schoolName || schoolName || "Diadi National High School";
  const includeJhs = effLevels !== "shs_only";
  const includeShs = effLevels !== "jhs_only";

  const rawSections = safeReadLocalJson("turotugma_sections_created", {}) || {};
  const rawThemes = safeReadLocalJson("turotugma_naming_schemes", null);
  const rawAdvisers = safeReadLocalJson("turotugma_section_advisers", {}) || {};
  const rawSubjects = safeReadLocalJson("turotugma_subjects", []);
  const rawFaculty = safeReadLocalJson("turotugma_faculty", []);
  const rawConfigs = configsOverride || safeReadLocalJson("turotugma_schedule_configurations", {}) || {};
  const rawUnavailable = safeReadLocalJson("turotugma_schedule_unavailable_periods", {}) || {};
  const rawPublished = safeReadLocalJson(PUBLISHED_STORAGE_KEY, {}) || {};
  const rawDrafts = safeReadLocalJson("turotugma_schedule_drafts", []);
  const rawPinchAssignments = safeReadLocalJson("turotugma_pinch_hit_assignments", {}) || {};
  const rawPinchAbsences = safeReadLocalJson("turotugma_pinch_hit_absences", []);
  const rawPinchCancelled = safeReadLocalJson("turotugma_pinch_hit_cancelled", []);

  const safeFaculty = Array.isArray(rawFaculty) ? rawFaculty : [];
  const safeSubjects = Array.isArray(rawSubjects) ? rawSubjects : [];
  const safeDrafts = Array.isArray(rawDrafts) ? rawDrafts : [];

  const jhsPublished = includeJhs && rawPublished?.jhs ? rawPublished.jhs : null;
  const shsPublished = includeShs && (rawPublished?.["shs-first"] || rawPublished?.shs)
    ? (rawPublished["shs-first"] || rawPublished.shs)
    : null;

  const stripGradePrefix = (txt) =>
    String(txt || "").replace(/^Grade\s*\d+\s*[-–—]\s*/i, "").trim().toLowerCase();

  const buildLevelSections = (lvlKey, grades, publishedSched) => {
    const flatRawSections = [];
    grades.forEach((g) => {
      const secs = Array.isArray(rawSections?.[lvlKey]?.[g]?.sections) ? rawSections[lvlKey][g].sections : [];
      secs.forEach((s, idx) => {
        flatRawSections.push({
          ...s,
          id: s?.id || `${lvlKey}-${g}-${idx}`,
          name: s?.name || `Grade ${g} - Section ${idx + 1}`,
        });
      });
    });
    const { bySectionKey: hgpBySectionKey } = extractHgpAdvisersFromPublishedSchedule(
      publishedSched,
      safeFaculty,
      flatRawSections
    );

    const list = [];
    const themesByGrade = {};
    grades.forEach((g) => {
      const gObj = rawSections?.[lvlKey]?.[g];
      const secs = Array.isArray(gObj?.sections) ? gObj.sections : [];
      const themeName = gObj?.theme || (secs.length > 0 ? inferThemeFromSectionNames(secs, safeYear) : "Unassigned");
      if (secs.length > 0) {
        themesByGrade[g] = {
          grade: g,
          theme: themeName,
          count: secs.length,
          sampleNames: secs.map((s) => String(s?.name || "").replace(/^Grade\s*\d+\s*[-–—]\s*/i, "")).slice(0, 5),
        };
      }
      secs.forEach((s, idx) => {
        const secId = s?.id || `${lvlKey}-${g}-${idx}`;
        const targetFull = String(s?.name || "").trim().toLowerCase();
        const targetShort = stripGradePrefix(s?.name);
        const adviserObj = safeFaculty.find((f) => {
          const cand = String(
            f?.advisorySection ||
              f?.autoAdvisorySection ||
              (f?.advisoryClass && f.advisoryClass !== "None" ? f.advisoryClass : "") ||
              ""
          ).trim();
          if (!cand) return false;
          const candLower = cand.toLowerCase();
          const candShort = stripGradePrefix(cand);
          return candLower === targetFull || (targetShort && candShort === targetShort);
        });
        const hgpAdv =
          hgpBySectionKey.get(String(secId)) ||
          hgpBySectionKey.get(`${lvlKey}-${g}-${idx}`) ||
          hgpBySectionKey.get(targetFull) ||
          (targetShort ? hgpBySectionKey.get(targetShort) : "");
        const mappedAdviser =
          rawAdvisers?.[s?.name] ||
          rawAdvisers?.[secId] ||
          rawAdvisers?.[`${lvlKey}-${g}-${idx}`];
        list.push({
          id: secId,
          grade: g,
          name: s?.name || `Grade ${g} - Section ${idx + 1}`,
          classification: s?.classification || "Regular",
          track: s?.track || "Academic",
          cluster: s?.cluster || "",
          theme: themeName,
          adviser: adviserObj?.name || hgpAdv || mappedAdviser || s?.adviser || "—",
        });
      });
    });
    return { list, themesByGrade };
  };

  const jhsSecData = includeJhs ? buildLevelSections("jhs", [7, 8, 9, 10], jhsPublished) : { list: [], themesByGrade: {} };
  const shsSecData = includeShs ? buildLevelSections("shs", [11, 12], shsPublished) : { list: [], themesByGrade: {} };

  const adviserSectionByTeacher = new Map();
  [...jhsSecData.list, ...shsSecData.list].forEach((sec) => {
    if (sec?.adviser && sec.adviser !== "—") {
      adviserSectionByTeacher.set(String(sec.adviser).trim().toLowerCase(), sec.name);
    }
  });

  const normalizeFaculty = (f) => {
    const ancs = Array.isArray(f.ancillaryAssignments)
      ? f.ancillaryAssignments
      : Array.isArray(f.ancillaries)
        ? f.ancillaries
        : [];
    const expertise = Array.isArray(f.subjectExpertise) && f.subjectExpertise.length > 0
      ? f.subjectExpertise
      : Array.from(new Set([f.major || f.specialization || f.department, f.minor].filter(Boolean)));
    const resolvedAdvisory = String(
      f.advisorySection ||
        f.autoAdvisorySection ||
        (f.advisoryClass && f.advisoryClass !== "None" ? f.advisoryClass : "") ||
        adviserSectionByTeacher.get(String(f.name || "").trim().toLowerCase()) ||
        ""
    ).trim();
    const isClassAdviser = Boolean(
      f.isClassAdviser ||
        resolvedAdvisory ||
        ancs.some((r) => String(r || "").trim().toLowerCase() === "class adviser")
    );
    const resolvedDesignation = f.designation || f.position || "Teacher I";
    return {
      ...f,
      employeeId: f.employeeId || f.id || "",
      designation: resolvedDesignation,
      position: f.position || resolvedDesignation,
      isClassAdviser,
      advisorySection: resolvedAdvisory,
      advisoryClass: resolvedAdvisory || "None",
      major: f.major || f.specialization || f.department || "General",
      subjectExpertise: expertise,
      ancillaries: ancs,
      ancillaryAssignments: ancs,
      gradeLevelAssignments: Array.isArray(f.gradeLevelAssignments) ? f.gradeLevelAssignments : [],
      maxWeeklyHours: f.maxWeeklyHours || 24,
    };
  };

  const jhsFaculty = includeJhs
    ? safeFaculty
        .filter((f) => {
          const grades = Array.isArray(f?.gradeLevelAssignments) ? f.gradeLevelAssignments.join(" ") : "";
          return f?.schoolLevel === "jhs" || (!f?.schoolLevel && !/11|12/.test(grades)) || /[789]|10/.test(grades);
        })
        .map(normalizeFaculty)
    : [];

  const shsFaculty = includeShs
    ? safeFaculty
        .filter((f) => {
          const grades = Array.isArray(f?.gradeLevelAssignments) ? f.gradeLevelAssignments.join(" ") : "";
          return f?.schoolLevel === "shs" || /11|12/.test(grades);
        })
        .map(normalizeFaculty)
    : [];

  const jhsSubjects = includeJhs ? safeSubjects.filter((s) => s?.schoolLevel !== "shs") : [];
  const shsSubjects = includeShs ? safeSubjects.filter((s) => s?.schoolLevel === "shs") : [];

  const buildLevelConfig = (lvlKey) => {
    const src = rawConfigs?.[lvlKey] || {};
    const reg = src?.sessions?.regular || {};
    const shrt = src?.sessions?.shortened || {};
    let clonedRaw = null;
    try {
      clonedRaw = src && Object.keys(src).length > 0 ? JSON.parse(JSON.stringify(src)) : null;
    } catch {
      clonedRaw = src && Object.keys(src).length > 0 ? { ...src } : null;
    }
    const configSummary = {
      schoolStartTime: src.schoolStartTime || "07:30",
      schoolEndTime: src.schoolEndTime || "16:50",
      periodCalculationMode: src.periodCalculationMode || "manual",
      periodDuration: Number(reg.duration) || 60,
      periodsPerDay: Number(reg.manualPeriodCount) || 8,
      shortenedDuration: Number(shrt.duration) || 45,
      shortenedPeriodsPerDay: Number(shrt.manualPeriodCount) || 6,
      dayAssignments: src.dayAssignments || {
        Monday: "regular",
        Tuesday: "regular",
        Wednesday: "regular",
        Thursday: "regular",
        Friday: "shortened",
        Saturday: "off",
        Sunday: "off",
      },
      breaks: reg.breaks || {
        morning: { enabled: true, duration: 20, afterPeriod: 2 },
        lunch: { enabled: true, duration: 60, afterPeriod: 4 },
        afternoon: { enabled: true, duration: 10, afterPeriod: 6 },
      },
      shortenedBreaks: shrt.breaks || {
        morning: { enabled: true, duration: 15, afterPeriod: 2 },
        lunch: { enabled: true, duration: 50, afterPeriod: 4 },
        afternoon: { enabled: false, duration: 10, afterPeriod: 6 },
      },
      constraints: src.constraints || {},
      rawConfig: clonedRaw,
    };
    configSummary.scheds = buildScheduleTimelineFromConfig({ ...src, ...configSummary }, "regular");
    configSummary.shortenedScheds = buildScheduleTimelineFromConfig({ ...src, ...configSummary }, "shortened");
    return configSummary;
  };

  const publishedSchedulesCount = (jhsPublished ? 1 : 0) + (shsPublished ? 1 : 0);
  const nowIso = new Date().toISOString();

  return enrichHistoricalYearAnalytics({
    archiveSchemaVersion: ARCHIVE_SCHEMA_VERSION,
    yearId: safeYear,
    academicYear: safeYear,
    label: `S.Y. ${safeYear.replace("-", "–")}`,
    status: "Archived",
    isLiveSnapshot: true,
    snapshotAt: nowIso,
    description: `Captured sections, naming themes, subjects, faculty workloads, bell configs, signatories, and timetables for ${effSchoolName}.`,
    dateRange: `Saved ${new Date(nowIso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`,
    publishedSchedulesCount,
    draftSchedulesCount: safeDrafts.length,
    namingSchemes: rawThemes && typeof rawThemes === "object" && Object.keys(rawThemes).length > 0
      ? rawThemes
      : DNHS_SEED_NAMING_SCHEMES,
    sectionAdvisers: rawAdvisers,
    unavailablePeriods: rawUnavailable,
    schoolProfile: {
      schoolName: effSchoolName,
      schoolId: rawProfile?.schoolId || "",
      region: rawProfile?.region || "",
      division: rawProfile?.division || "",
      district: rawProfile?.district || "",
      address: rawProfile?.address || "",
      offeredLevels: effLevels,
      activeTerm: rawProfile?.activeTerm || "Term 1",
      shiftMode: rawProfile?.shiftMode || "single_day",
      morningShiftStartTime: rawProfile?.morningShiftStartTime || "06:00",
      morningShiftEndTime: rawProfile?.morningShiftEndTime || "12:00",
      afternoonShiftStartTime: rawProfile?.afternoonShiftStartTime || "12:00",
      afternoonShiftEndTime: rawProfile?.afternoonShiftEndTime || "18:00",
      schoolHeadName: rawProfile?.schoolHeadName || "",
      schoolHeadTitle: rawProfile?.schoolHeadTitle || "",
      signatoryMode: rawProfile?.signatoryMode || "level_specific",
      signatoriesByLevel: rawProfile?.signatoriesByLevel || null,
      signatories: rawProfile?.signatories || null,
    },
    pinchHitArchive: {
      assignments: rawPinchAssignments,
      absences: Array.isArray(rawPinchAbsences) ? rawPinchAbsences : [],
      cancelled: Array.isArray(rawPinchCancelled) ? rawPinchCancelled : [],
    },
    jhs: {
      sectionCount: jhsSecData.list.length,
      facultyCount: jhsFaculty.length,
      sections: jhsSecData.list,
      sectionThemesByGrade: jhsSecData.themesByGrade,
      faculty: jhsFaculty,
      subjects: jhsSubjects,
      config: buildLevelConfig("jhs"),
      publishedSchedule: jhsPublished,
    },
    shs: {
      sectionCount: shsSecData.list.length,
      facultyCount: shsFaculty.length,
      sections: shsSecData.list,
      sectionThemesByGrade: shsSecData.themesByGrade,
      faculty: shsFaculty,
      subjects: shsSubjects,
      config: buildLevelConfig("shs"),
      publishedSchedule: shsPublished,
    },
  });
}

function appendRolloverAuditEntry(entry) {
  if (typeof window === "undefined") return;
  try {
    const rawAudit = window.localStorage.getItem(ROLLOVER_AUDIT_KEY);
    const auditList = rawAudit ? JSON.parse(rawAudit) : [];
    const safeList = Array.isArray(auditList) ? auditList : [];
    safeList.unshift({
      timestamp: new Date().toISOString(),
      ...entry,
    });
    window.localStorage.setItem(ROLLOVER_AUDIT_KEY, JSON.stringify(safeList.slice(0, 35)));
  } catch (e) {}
}

/**
 * Records a non-destructive snapshot of the active school year into Historical Archives.
 */
export function snapshotCurrentSchoolYear({
  academicYear = "2026-2027",
  offeredLevels = "both",
  schoolName = "Diadi National High School",
  profileOverride = null,
  configsOverride = null,
} = {}) {
  if (typeof window === "undefined") return { success: false };
  try {
    const entry = buildLiveSchoolYearSnapshot({
      academicYear,
      offeredLevels,
      schoolName,
      profileOverride,
      configsOverride,
    });
    const existing = getHistoricalSchoolYears().filter(
      (y) => y.yearId !== entry.academicYear && y.academicYear !== entry.academicYear
    );
    const updatedArchives = sortYearsDescending([entry, ...existing]);
    saveHistoricalSchoolYears(updatedArchives);
    saveArchivePayloadToServer(entry);

    const lvlLabel = offeredLevels === "jhs_only" ? "JHS" : offeredLevels === "shs_only" ? "SHS" : "Both";
    appendRolloverAuditEntry({
      sourceYear: entry.academicYear,
      targetYear: entry.academicYear,
      level: lvlLabel,
      importedSections: entry.totalSections,
      importedThemes: entry.totalThemes,
      importedSubjects: entry.totalSubjects,
      importedFaculty: entry.totalFaculty,
      importedAncillaries: entry.totalAncillaries,
      configurationsUpdated: true,
      importedSchedules: entry.publishedSchedulesCount,
      action: `Saved snapshot of active S.Y. ${entry.academicYear} to Historical Archives`,
    });

    return { success: true, archivedEntry: entry, updatedArchives };
  } catch (err) {
    console.error("Failed to snapshot current school year:", err);
    return { success: false, error: err.message };
  }
}

export function reuseSectionsFromYear(historicalYearObj, targetLevel = "both") {
  if (typeof window === "undefined" || !historicalYearObj) return { success: false, count: 0 };
  try {
    const rawExisting = safeReadLocalJson("turotugma_sections_created", { jhs: {}, shs: {} }) || {};
    const existingObj = {
      ...rawExisting,
      jhs: rawExisting.jhs && typeof rawExisting.jhs === "object" ? rawExisting.jhs : {},
      shs: rawExisting.shs && typeof rawExisting.shs === "object" ? rawExisting.shs : {},
    };
    const mergedAdvisers = {
      ...(historicalYearObj.sectionAdvisers && typeof historicalYearObj.sectionAdvisers === "object"
        ? historicalYearObj.sectionAdvisers
        : {}),
    };
    let count = 0;

    if (targetLevel === "both" || targetLevel === "jhs") {
      const jhsSections = historicalYearObj.jhs?.sections || [];
      const jhsThemes = historicalYearObj.jhs?.sectionThemesByGrade || {};
      const jhsGrouped = {};
      [7, 8, 9, 10].forEach((g) => {
        const gradeSecs = jhsSections.filter((s) => Number(s.grade) === g);
        const themeName = jhsThemes[g]?.theme || gradeSecs[0]?.theme || ("Historical S.Y. " + historicalYearObj.academicYear);
        jhsGrouped[g] = {
          count: gradeSecs.length,
          totalSections: gradeSecs.length,
          theme: themeName,
          sections: gradeSecs.map((s, idx) => {
            const secId = s.id || `jhs-${g}-${idx}`;
            const adv = s.adviser && s.adviser !== "—" ? s.adviser : "";
            if (adv) {
              mergedAdvisers[secId] = adv;
              if (s.name) mergedAdvisers[s.name] = adv;
            }
            return {
              id: secId,
              name: s.name,
              classification: s.classification || "Regular",
              adviser: adv || undefined,
            };
          }),
        };
        count += gradeSecs.length;
      });
      existingObj.jhs = jhsGrouped;
    }

    if (targetLevel === "both" || targetLevel === "shs") {
      const shsSections = historicalYearObj.shs?.sections || [];
      const shsThemes = historicalYearObj.shs?.sectionThemesByGrade || {};
      const shsGrouped = {};
      [11, 12].forEach((g) => {
        const gradeSecs = shsSections.filter((s) => Number(s.grade) === g);
        const themeName = shsThemes[g]?.theme || gradeSecs[0]?.theme || ("Historical S.Y. " + historicalYearObj.academicYear);
        shsGrouped[g] = {
          count: gradeSecs.length,
          totalSections: gradeSecs.length,
          theme: themeName,
          sections: gradeSecs.map((s, idx) => {
            const secId = s.id || `shs-${g}-${idx}`;
            const adv = s.adviser && s.adviser !== "—" ? s.adviser : "";
            if (adv) {
              mergedAdvisers[secId] = adv;
              if (s.name) mergedAdvisers[s.name] = adv;
            }
            return {
              id: secId,
              name: s.name,
              track: s.track || "Academic",
              cluster: s.cluster || "STEM (Science, Tech, Eng, Math)",
              adviser: adv || undefined,
            };
          }),
        };
        count += gradeSecs.length;
      });
      existingObj.shs = shsGrouped;
    }

    existingObj.createdAt = new Date().toISOString();
    existingObj.importedFromYear = historicalYearObj.academicYear;

    window.localStorage.setItem("turotugma_sections_created", JSON.stringify(existingObj));
    window.localStorage.setItem("turotugma_section_advisers", JSON.stringify(mergedAdvisers));
    window.dispatchEvent(new Event("turotugma:sections-updated"));
    return { success: true, count };
  } catch (err) {
    console.error("Error reusing sections:", err);
    return { success: false, count: 0, error: err.message };
  }
}

export function reuseSubjectsFromYear(historicalYearObj, targetLevel = "both") {
  if (typeof window === "undefined" || !historicalYearObj) return { success: false, count: 0 };
  try {
    const enriched = enrichHistoricalYearAnalytics(historicalYearObj);
    const currentSubjects = safeReadLocalJson("turotugma_subjects", []);
    const jhsSubjs = enriched.jhs?.subjects || DEFAULT_ARCHIVE_SUBJECTS_JHS;
    const shsSubjs = enriched.shs?.subjects || DEFAULT_ARCHIVE_SUBJECTS_SHS;

    let nextSubjects = [];
    if (targetLevel === "both") {
      nextSubjects = [...jhsSubjs, ...shsSubjs];
    } else if (targetLevel === "jhs") {
      const keptShs = Array.isArray(currentSubjects) ? currentSubjects.filter((s) => s?.schoolLevel === "shs") : [];
      nextSubjects = [...jhsSubjs, ...keptShs];
    } else {
      const keptJhs = Array.isArray(currentSubjects) ? currentSubjects.filter((s) => s?.schoolLevel !== "shs") : [];
      nextSubjects = [...keptJhs, ...shsSubjs];
    }

    window.localStorage.setItem("turotugma_subjects", JSON.stringify(nextSubjects));
    window.dispatchEvent(new CustomEvent("turotugma_subjects_updated", { detail: nextSubjects }));
    window.dispatchEvent(new Event("turotugma:subjects-updated"));
    return { success: true, count: nextSubjects.length };
  } catch (err) {
    console.error("Error reusing subjects:", err);
    return { success: false, count: 0, error: err.message };
  }
}

export function reuseNamingThemesFromYear(historicalYearObj) {
  if (typeof window === "undefined" || !historicalYearObj) return { success: false, count: 0 };
  try {
    if (historicalYearObj.namingSchemes && typeof historicalYearObj.namingSchemes === "object") {
      window.localStorage.setItem("turotugma_naming_schemes", JSON.stringify(historicalYearObj.namingSchemes));
      window.dispatchEvent(new Event("turotugma:sections-updated"));
      return { success: true, count: Object.keys(historicalYearObj.namingSchemes).length };
    }
    return { success: true, count: Object.keys(DNHS_SEED_NAMING_SCHEMES).length };
  } catch (err) {
    return { success: false, count: 0, error: err.message };
  }
}

export function reuseFacultyFromYear(historicalYearObj, targetLevel = "both", includeAncillaries = true) {
  if (typeof window === "undefined" || !historicalYearObj) return { success: false, count: 0 };
  try {
    let importedFaculty = [];
    if (targetLevel === "both") {
      importedFaculty = [
        ...(historicalYearObj.jhs?.faculty || []),
        ...(historicalYearObj.shs?.faculty || []),
      ];
    } else if (targetLevel === "jhs") {
      importedFaculty = historicalYearObj.jhs?.faculty || [];
    } else if (targetLevel === "shs") {
      importedFaculty = historicalYearObj.shs?.faculty || [];
    }

    const nextFaculty = importedFaculty.map((f, idx) => {
      const resolvedAdvisory = includeAncillaries
        ? String(f.advisorySection || f.autoAdvisorySection || (f.advisoryClass && f.advisoryClass !== "None" ? f.advisoryClass : "") || "").trim()
        : "";
      const rawAnc = Array.isArray(f.ancillaries) ? f.ancillaries : (Array.isArray(f.ancillaryAssignments) ? f.ancillaryAssignments : []);
      const ancList = includeAncillaries
        ? (rawAnc.length > 0 ? rawAnc : (resolvedAdvisory ? ["Class Adviser"] : []))
        : [];
      const isAdviser = includeAncillaries
        ? Boolean(resolvedAdvisory || f.isClassAdviser || ancList.some((r) => String(r || "").trim().toLowerCase() === "class adviser"))
        : false;
      const resolvedDesig = f.designation || f.position || "Teacher I";
      return {
        ...f,
        id: f.id || `teacher-import-${idx + 1}`,
        designation: resolvedDesig,
        position: f.position || resolvedDesig,
        advisorySection: resolvedAdvisory,
        advisoryClass: resolvedAdvisory || "None",
        isClassAdviser: isAdviser,
        ancillaries: ancList,
        ancillaryAssignments: ancList,
        updatedAt: new Date().toISOString(),
        importedFromYear: historicalYearObj.academicYear,
      };
    });

    window.localStorage.setItem("turotugma_faculty", JSON.stringify(nextFaculty));
    if (historicalYearObj.unavailablePeriods && typeof historicalYearObj.unavailablePeriods === "object") {
      window.localStorage.setItem("turotugma_schedule_unavailable_periods", JSON.stringify(historicalYearObj.unavailablePeriods));
    }
    window.dispatchEvent(new Event("turotugma_faculty_updated"));
    window.dispatchEvent(new Event("turotugma:faculty-updated"));
    return { success: true, count: nextFaculty.length };
  } catch (err) {
    console.error("Error reusing faculty:", err);
    return { success: false, count: 0, error: err.message };
  }
}

export function reuseConfigurationsFromYear(historicalYearObj, targetLevel = "both") {
  if (typeof window === "undefined" || !historicalYearObj) return { success: false };
  try {
    const existingConfig = safeReadLocalJson("turotugma_schedule_configurations", {}) || {};

    const restoreLevelCfg = (lvlKey) => {
      const src = historicalYearObj?.[lvlKey]?.config;
      if (!src) return;
      if (src.rawConfig && typeof src.rawConfig === "object") {
        let cloned = src.rawConfig;
        try {
          cloned = JSON.parse(JSON.stringify(src.rawConfig));
        } catch {}
        existingConfig[lvlKey] = {
          ...(existingConfig[lvlKey] || {}),
          ...cloned,
        };
        return;
      }
      existingConfig[lvlKey] = {
        ...(existingConfig[lvlKey] || {}),
        schoolStartTime: src.schoolStartTime || "07:30",
        schoolEndTime: src.schoolEndTime || "16:50",
        periodCalculationMode: src.periodCalculationMode || "manual",
        dayAssignments: src.dayAssignments || {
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
            duration: src.periodDuration || 60,
            manualPeriodCount: src.periodsPerDay || 8,
            breaks: src.breaks || {
              morning: { enabled: true, duration: 20, afterPeriod: 2 },
              lunch: { enabled: true, duration: 60, afterPeriod: 4 },
              afternoon: { enabled: true, duration: 10, afterPeriod: 6 },
            },
          },
          shortened: {
            duration: src.shortenedDuration || 45,
            manualPeriodCount: src.shortenedPeriodsPerDay || 6,
            breaks: src.shortenedBreaks || src.breaks || {
              morning: { enabled: true, duration: 15, afterPeriod: 2 },
              lunch: { enabled: true, duration: 50, afterPeriod: 4 },
              afternoon: { enabled: false, duration: 10, afterPeriod: 6 },
            },
          },
        },
        constraints: src.constraints || existingConfig?.[lvlKey]?.constraints,
      };
    };

    if (targetLevel === "both" || targetLevel === "jhs") restoreLevelCfg("jhs");
    if (targetLevel === "both" || targetLevel === "shs") restoreLevelCfg("shs");

    if (historicalYearObj.schoolProfile?.shiftMode) {
      const sp = historicalYearObj.schoolProfile;
      const curProfile = safeReadLocalJson("turotugma_school_profile", {}) || {};
      window.localStorage.setItem(
        "turotugma_school_profile",
        JSON.stringify({
          ...curProfile,
          shiftMode: sp.shiftMode,
          morningShiftStartTime: sp.morningShiftStartTime || curProfile.morningShiftStartTime,
          morningShiftEndTime: sp.morningShiftEndTime || curProfile.morningShiftEndTime,
          afternoonShiftStartTime: sp.afternoonShiftStartTime || curProfile.afternoonShiftStartTime,
          afternoonShiftEndTime: sp.afternoonShiftEndTime || curProfile.afternoonShiftEndTime,
        })
      );
      window.dispatchEvent(new Event("turotugma:profile-updated"));
    }

    window.localStorage.setItem("turotugma_schedule_configurations", JSON.stringify(existingConfig));
    window.dispatchEvent(new Event("turotugma_config_updated"));
    window.dispatchEvent(new Event("turotugma:config-updated"));
    return { success: true };
  } catch (err) {
    console.error("Error reusing configurations:", err);
    return { success: false, error: err.message };
  }
}

export function reusePublishedSchedulesFromYear(historicalYearObj, targetLevel = "both") {
  if (typeof window === "undefined" || !historicalYearObj) return { success: false, count: 0 };
  try {
    const publishedSchedules = safeReadLocalJson(PUBLISHED_STORAGE_KEY, {}) || {};
    let count = 0;

    if ((targetLevel === "both" || targetLevel === "jhs") && historicalYearObj.jhs?.publishedSchedule) {
      publishedSchedules.jhs = {
        ...historicalYearObj.jhs.publishedSchedule,
        importedAt: new Date().toISOString(),
        importedFromYear: historicalYearObj.academicYear,
      };
      count++;
    }

    if ((targetLevel === "both" || targetLevel === "shs") && historicalYearObj.shs?.publishedSchedule) {
      publishedSchedules["shs-first"] = {
        ...historicalYearObj.shs.publishedSchedule,
        importedAt: new Date().toISOString(),
        importedFromYear: historicalYearObj.academicYear,
      };
      publishedSchedules.shs = publishedSchedules["shs-first"];
      count++;
    }

    window.localStorage.setItem(PUBLISHED_STORAGE_KEY, JSON.stringify(publishedSchedules));
    window.dispatchEvent(new CustomEvent("turotugma:schedule-updated", { detail: { type: "published", level: targetLevel } }));
    return { success: true, count };
  } catch (err) {
    console.error("Error reusing published schedules:", err);
    return { success: false, count: 0, error: err.message };
  }
}

export function reuseProfileSignatoriesFromYear(historicalYearObj) {
  if (typeof window === "undefined" || !historicalYearObj?.schoolProfile) return { success: false };
  try {
    const current = safeReadLocalJson("turotugma_school_profile", {}) || {};
    const sp = historicalYearObj.schoolProfile;
    const merged = {
      ...current,
      schoolHeadName: sp.schoolHeadName || current.schoolHeadName,
      schoolHeadTitle: sp.schoolHeadTitle || current.schoolHeadTitle,
      signatoryMode: sp.signatoryMode || current.signatoryMode,
      signatoriesByLevel: sp.signatoriesByLevel || current.signatoriesByLevel,
      signatories: sp.signatories || current.signatories,
    };
    window.localStorage.setItem("turotugma_school_profile", JSON.stringify(merged));
    window.dispatchEvent(new Event("turotugma:profile-updated"));
    return { success: true };
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export function executeFullRolloverFromYear(historicalYearObj, currentAcademicYear = "2026-2027", targetLevel = "both") {
  if (!historicalYearObj) return { success: false, count: 0 };
  const safeTarget = targetLevel === "jhs" || targetLevel === "shs" ? targetLevel : "both";
  const secRes = reuseSectionsFromYear(historicalYearObj, safeTarget);
  const subRes = reuseSubjectsFromYear(historicalYearObj, safeTarget);
  const thmRes = reuseNamingThemesFromYear(historicalYearObj);
  const facRes = reuseFacultyFromYear(historicalYearObj, safeTarget, true);
  const cfgRes = reuseConfigurationsFromYear(historicalYearObj, safeTarget);
  const schedRes = reusePublishedSchedulesFromYear(historicalYearObj, safeTarget);

  appendRolloverAuditEntry({
    sourceYear: historicalYearObj.academicYear,
    targetYear: currentAcademicYear,
    level: safeTarget,
    importedSections: secRes.count || 0,
    importedSubjects: subRes.count || 0,
    importedThemes: thmRes.count || 0,
    importedFaculty: facRes.count || 0,
    configurationsUpdated: cfgRes.success,
    importedSchedules: schedRes.count || 0,
    publishedSchedulesUpdated: schedRes.count || 0,
    action: `Full data rollover from S.Y. ${historicalYearObj.academicYear} (${safeTarget.toUpperCase()})`,
  });

  return {
    success: secRes.success && facRes.success && cfgRes.success,
    importedSections: secRes.count,
    importedSubjects: subRes.count,
    importedThemes: thmRes.count,
    importedFaculty: facRes.count,
    importedSchedules: schedRes.count,
  };
}

/**
 * Snapshots the current active school year into Historical Archives and initializes the next school year.
 */
export function archiveCurrentSchoolYearAndStartNew({
  currentYearLabel = "2026-2027",
  nextYearLabel = "2027-2028",
  mode = "recommended",
  offeredLevels = "both",
  schoolName = "Diadi National High School",
  keepOptions = {
    sections: true,
    themes: true,
    subjects: true,
    faculty: true,
    ancillaries: true,
    configs: true,
    schedules: false,
  },
}) {
  if (typeof window === "undefined") return { success: false };

  const curCheck = validateAcademicYearLabel(currentYearLabel);
  const safeCurrentYear = curCheck.valid ? curCheck.normalized : "2026-2027";
  const nextCheck = validateAcademicYearLabel(nextYearLabel, {
    isRolloverTarget: true,
    currentYear: safeCurrentYear,
  });
  if (!nextCheck.valid) {
    return { success: false, error: nextCheck.error };
  }
  currentYearLabel = safeCurrentYear;
  nextYearLabel = nextCheck.normalized;

  try {
    const rawFaculty = safeReadLocalJson("turotugma_faculty", []);
    const archivedEntry = buildLiveSchoolYearSnapshot({
      academicYear: currentYearLabel,
      offeredLevels,
      schoolName,
    });

    const existingArchives = getHistoricalSchoolYears().filter(
      (y) => y.yearId !== currentYearLabel && y.academicYear !== currentYearLabel
    );
    const updatedArchives = sortYearsDescending([archivedEntry, ...existingArchives]);
    saveHistoricalSchoolYears(updatedArchives);
    saveArchivePayloadToServer(archivedEntry);

    const effectiveKeep =
      mode === "scratch"
        ? { sections: false, themes: false, subjects: false, faculty: false, ancillaries: false, configs: true, schedules: false }
        : mode === "recommended"
          ? { sections: true, themes: true, subjects: true, faculty: true, ancillaries: true, configs: true, schedules: false }
          : keepOptions;

    if (!effectiveKeep.sections) {
      window.localStorage.setItem("turotugma_sections_created", JSON.stringify({}));
      window.localStorage.setItem("turotugma_section_advisers", JSON.stringify({}));
      window.dispatchEvent(new Event("turotugma:sections-updated"));
    }
    if (!effectiveKeep.themes) {
      window.localStorage.setItem("turotugma_naming_schemes", JSON.stringify({}));
    }
    if (!effectiveKeep.subjects) {
      window.localStorage.setItem("turotugma_subjects", JSON.stringify([]));
      window.dispatchEvent(new CustomEvent("turotugma_subjects_updated", { detail: [] }));
      window.dispatchEvent(new Event("turotugma:subjects-updated"));
    }
    if (!effectiveKeep.faculty) {
      window.localStorage.setItem("turotugma_faculty", JSON.stringify([]));
      window.localStorage.setItem("turotugma_schedule_unavailable_periods", JSON.stringify({}));
      window.dispatchEvent(new Event("turotugma_faculty_updated"));
      window.dispatchEvent(new Event("turotugma:faculty-updated"));
    } else if (!effectiveKeep.ancillaries && Array.isArray(rawFaculty)) {
      const strippedFaculty = rawFaculty.map((f) => ({
        ...f,
        isClassAdviser: false,
        advisorySection: "",
        advisoryClass: "None",
        ancillaries: [],
        ancillaryAssignments: [],
      }));
      window.localStorage.setItem("turotugma_faculty", JSON.stringify(strippedFaculty));
      window.dispatchEvent(new Event("turotugma_faculty_updated"));
      window.dispatchEvent(new Event("turotugma:faculty-updated"));
    }
    if (!effectiveKeep.schedules) {
      window.localStorage.setItem(PUBLISHED_STORAGE_KEY, JSON.stringify({}));
      window.localStorage.setItem("turotugma_schedule_drafts", JSON.stringify([]));
      window.dispatchEvent(new Event("turotugma:schedule-updated"));
    }

    // Clear daily Pinch-Hit logs for the new year (safely stored in archivedEntry.pinchHitArchive)
    window.localStorage.setItem("turotugma_pinch_hit_assignments", JSON.stringify({}));
    window.localStorage.setItem("turotugma_pinch_hit_absences", JSON.stringify([]));
    window.localStorage.setItem("turotugma_pinch_hit_cancelled", JSON.stringify([]));

    const modeLabel =
      mode === "scratch"
        ? "Started from Scratch (Blank Slate)"
        : mode === "recommended"
          ? "Recommended Rollover (Kept Setup, Cleared Schedules)"
          : "Selective Custom Rollover";
    const auditLevelLabel = offeredLevels === "jhs_only" ? "JHS" : offeredLevels === "shs_only" ? "SHS" : "Both";

    appendRolloverAuditEntry({
      sourceYear: currentYearLabel,
      targetYear: nextYearLabel,
      level: auditLevelLabel,
      importedSections: effectiveKeep.sections ? archivedEntry.totalSections : 0,
      importedSubjects: effectiveKeep.subjects ? archivedEntry.totalSubjects : 0,
      importedThemes: effectiveKeep.themes ? archivedEntry.totalThemes : 0,
      importedFaculty: effectiveKeep.faculty ? archivedEntry.totalFaculty : 0,
      importedAncillaries: effectiveKeep.ancillaries ? archivedEntry.totalAncillaries : 0,
      configurationsUpdated: Boolean(effectiveKeep.configs),
      importedSchedules: effectiveKeep.schedules ? archivedEntry.publishedSchedulesCount : 0,
      action: `Archived S.Y. ${currentYearLabel} & Initialized S.Y. ${nextYearLabel} — ${modeLabel}`,
    });

    return {
      success: true,
      archivedEntry,
      updatedArchives,
      modeLabel,
    };
  } catch (err) {
    console.error("Failed to archive and start new school year:", err);
    return { success: false, error: err.message };
  }
}

/**
 * Exports the entire system state (active school year + all historical archives + profile & configs).
 */
export function createFullSystemBackupPayload() {
  if (typeof window === "undefined") return null;
  const data = {};
  BACKUP_STORAGE_KEYS.forEach((key) => {
    const raw = window.localStorage.getItem(key);
    if (raw === null) {
      data[key] = null;
      return;
    }
    try {
      data[key] = JSON.parse(raw);
    } catch {
      data[key] = raw;
    }
  });

  const profile = data.turotugma_school_profile || {};
  const snapshot = buildLiveSchoolYearSnapshot({
    academicYear: profile.academicYear || "2026-2027",
    offeredLevels: profile.offeredLevels || "both",
    schoolName: profile.schoolName || "Diadi National High School",
  });
  const archives = Array.isArray(data.turotugma_school_year_archives) ? data.turotugma_school_year_archives : [];

  return {
    format: "turotugma_backup_v2",
    backupType: "full_system",
    exportedAt: new Date().toISOString(),
    appVersion: "2.0",
    summary: {
      schoolName: snapshot.schoolProfile?.schoolName || "Diadi National High School",
      academicYear: snapshot.academicYear,
      activeSectionsCount: snapshot.totalSections,
      activeFacultyCount: snapshot.totalFaculty,
      activeSubjectsCount: snapshot.totalSubjects,
      publishedSchedulesCount: snapshot.publishedSchedulesCount,
      archivedYearsCount: archives.length,
    },
    data,
  };
}

export async function createFullSystemBackupPayloadAsync() {
  const base = createFullSystemBackupPayload();
  if (!base) return null;

  const localArchives = Array.isArray(base.data?.turotugma_school_year_archives)
    ? base.data.turotugma_school_year_archives
    : [];
  const fullByYear = new Map();

  try {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), 5000);
    const res = await fetch(`${getArchiveApiUrl()}?action=archives_export_all&_t=${Date.now()}`, {
      method: "GET",
      signal: controller.signal,
    });
    clearTimeout(tid);
    if (res.ok) {
      const json = await res.json();
      if (json?.ok && Array.isArray(json.archives)) {
        json.archives.forEach((a) => {
          const yId = a?.yearId || a?.academicYear;
          if (yId && !a._isSummaryOnly) {
            fullByYear.set(yId, enrichHistoricalYearAnalytics(a));
          }
        });
      }
    }
  } catch {}

  const seedByYear = new Map(DEFAULT_HISTORICAL_YEARS.map((y) => [y.academicYear, y]));
  const merged = localArchives.map((item) => {
    const yId = item?.yearId || item?.academicYear;
    if (yId && fullByYear.has(yId)) return fullByYear.get(yId);
    if (item && !item._isSummaryOnly) return item;
    if (yId && archivePayloadCache.has(yId)) return archivePayloadCache.get(yId);
    if (yId && !item?.isLiveSnapshot && !item?.isImportedBackup && seedByYear.has(yId)) {
      return seedByYear.get(yId);
    }
    return item;
  });

  // Also include any server-only archives not present in local list
  fullByYear.forEach((srvItem, yId) => {
    if (!merged.some((m) => (m?.yearId || m?.academicYear) === yId)) {
      merged.push(srvItem);
    }
  });

  const sortedMerged = sortYearsDescending(merged);
  base.data.turotugma_school_year_archives = sortedMerged;
  base.summary.archivedYearsCount = sortedMerged.length;
  return base;
}

/**
 * Validates and previews an uploaded JSON backup or single school year archive file.
 */
export function parseBackupJsonText(rawText) {
  try {
    const parsed = JSON.parse(String(rawText || ""));
    if (!parsed || typeof parsed !== "object") {
      return { valid: false, error: "File does not contain a valid JSON object." };
    }

    if (parsed.format === "turotugma_backup_v2" && parsed.data && typeof parsed.data === "object") {
      const presentKeys = BACKUP_STORAGE_KEYS.filter((k) => k in parsed.data && parsed.data[k] !== null);
      if (presentKeys.length === 0) {
        return { valid: false, error: "Backup file contains no recognized TuroTugma records." };
      }

      const d = parsed.data;
      const profile = d.turotugma_school_profile || {};
      const secs = d.turotugma_sections_created || {};
      let secCount = 0;
      ["jhs", "shs"].forEach((lvl) => {
        if (secs[lvl]) {
          Object.values(secs[lvl]).forEach((g) => {
            if (Array.isArray(g?.sections)) secCount += g.sections.length;
          });
        }
      });
      const facCount = Array.isArray(d.turotugma_faculty) ? d.turotugma_faculty.length : 0;
      const subCount = Array.isArray(d.turotugma_subjects) ? d.turotugma_subjects.length : 0;
      const pubMap = d.turotugma_published_schedules || {};
      const pubCount = Object.values(pubMap).filter(Boolean).length;
      const archCount = Array.isArray(d.turotugma_school_year_archives) ? d.turotugma_school_year_archives.length : 0;

      return {
        valid: true,
        backupType: "full_system",
        payload: parsed,
        preview: {
          title: `Full System Backup (S.Y. ${parsed.summary?.academicYear || profile.academicYear || "Active"})`,
          exportedAt: parsed.exportedAt || null,
          academicYear: parsed.summary?.academicYear || profile.academicYear || "2026-2027",
          schoolName: parsed.summary?.schoolName || profile.schoolName || "Diadi National High School",
          sectionsCount: parsed.summary?.activeSectionsCount ?? secCount,
          facultyCount: parsed.summary?.activeFacultyCount ?? facCount,
          subjectsCount: parsed.summary?.activeSubjectsCount ?? subCount,
          schedulesCount: parsed.summary?.publishedSchedulesCount ?? pubCount,
          archivesCount: parsed.summary?.archivedYearsCount ?? archCount,
          keysCount: presentKeys.length,
        },
      };
    }

    if ((parsed.academicYear || parsed.yearId) && (parsed.jhs || parsed.shs)) {
      const enriched = enrichHistoricalYearAnalytics(parsed);
      return {
        valid: true,
        backupType: "single_archive",
        payload: enriched,
        preview: {
          title: `Single School Year Archive (${enriched.label || enriched.academicYear})`,
          exportedAt: enriched.snapshotAt || null,
          academicYear: enriched.academicYear || enriched.yearId,
          schoolName: enriched.schoolProfile?.schoolName || "Diadi National High School",
          sectionsCount: enriched.totalSections || 0,
          facultyCount: enriched.totalFaculty || 0,
          subjectsCount: enriched.totalSubjects || 0,
          schedulesCount:
            (enriched.jhs?.publishedSchedule ? 1 : 0) + (enriched.shs?.publishedSchedule ? 1 : 0),
          archivesCount: 1,
          keysCount: 1,
        },
      };
    }

    return {
      valid: false,
      error: "Unrecognized JSON format. Please upload a TuroTugma Full Backup (.json) or Single School Year Archive (.json).",
    };
  } catch (err) {
    return { valid: false, error: `Invalid JSON file: ${err.message}` };
  }
}

/**
 * Restores a validated backup payload (either full system or single archived year) into localStorage
 * and fires live refresh/XAMPP sync events across the dashboard.
 */
export function restoreBackupPayload(parsedResult) {
  if (typeof window === "undefined" || !parsedResult?.valid) {
    return { success: false, error: "Invalid backup payload." };
  }

  try {
    if (parsedResult.backupType === "full_system") {
      const data = parsedResult.payload?.data || {};
      const restoredArchives = Array.isArray(data.turotugma_school_year_archives)
        ? data.turotugma_school_year_archives
        : null;

      BACKUP_STORAGE_KEYS.forEach((key) => {
        if (!(key in data)) return;
        if (key === HISTORICAL_STORAGE_KEY && Array.isArray(restoredArchives)) {
          return;
        }
        const val = data[key];
        if (val === null || val === undefined) {
          window.localStorage.setItem(
            key,
            key.endsWith("subjects") ||
              key.endsWith("faculty") ||
              key.endsWith("drafts") ||
              key.endsWith("absences") ||
              key.endsWith("cancelled") ||
              key.endsWith("log") ||
              key.endsWith("audit")
              ? "[]"
              : "{}"
          );
        } else {
          window.localStorage.setItem(key, typeof val === "string" ? val : JSON.stringify(val));
        }
      });

      if (Array.isArray(restoredArchives)) {
        const enrichedRestored = restoredArchives.map((item) =>
          item && !item._isSummaryOnly ? enrichHistoricalYearAnalytics(item) : item
        );
        saveHistoricalSchoolYears(enrichedRestored);
        enrichedRestored.forEach((item) => {
          if (item && !item._isSummaryOnly) {
            saveArchivePayloadToServer(item);
          }
        });
      }

      appendRolloverAuditEntry({
        sourceYear: parsedResult.preview?.academicYear || "Backup",
        targetYear: parsedResult.preview?.academicYear || "Active",
        level: "Both",
        importedSections: parsedResult.preview?.sectionsCount || 0,
        importedSubjects: parsedResult.preview?.subjectsCount || 0,
        importedFaculty: parsedResult.preview?.facultyCount || 0,
        configurationsUpdated: true,
        importedSchedules: parsedResult.preview?.schedulesCount || 0,
        action: `Restored Full System Backup (${parsedResult.preview?.keysCount || 0} datasets)`,
      });

      const syncedSubjects = safeReadLocalJson("turotugma_subjects", []);
      window.dispatchEvent(new Event("turotugma:profile-updated"));
      window.dispatchEvent(new Event("turotugma:config-updated"));
      window.dispatchEvent(new Event("turotugma_config_updated"));
      window.dispatchEvent(new Event("turotugma:sections-updated"));
      window.dispatchEvent(new CustomEvent("turotugma_subjects_updated", { detail: syncedSubjects }));
      window.dispatchEvent(new Event("turotugma:subjects-updated"));
      window.dispatchEvent(new Event("turotugma_faculty_updated"));
      window.dispatchEvent(new Event("turotugma:faculty-updated"));
      window.dispatchEvent(new Event("turotugma:schedule-updated"));

      return {
        success: true,
        backupType: "full_system",
        updatedArchives: getHistoricalSchoolYears(),
      };
    }

    if (parsedResult.backupType === "single_archive") {
      const imported = enrichHistoricalYearAnalytics({
        ...parsedResult.payload,
        archiveSchemaVersion: ARCHIVE_SCHEMA_VERSION,
        isImportedBackup: true,
        status: "Imported Backup",
      });
      const yId = imported.academicYear || imported.yearId;
      const existing = getHistoricalSchoolYears().filter(
        (y) => y.yearId !== yId && y.academicYear !== yId
      );
      const updatedArchives = sortYearsDescending([imported, ...existing]);
      saveHistoricalSchoolYears(updatedArchives);
      saveArchivePayloadToServer(imported);

      appendRolloverAuditEntry({
        sourceYear: yId,
        targetYear: "Archives",
        level: "Both",
        importedSections: imported.totalSections || 0,
        importedSubjects: imported.totalSubjects || 0,
        importedFaculty: imported.totalFaculty || 0,
        configurationsUpdated: Boolean(imported.jhs?.config || imported.shs?.config),
        importedSchedules:
          (imported.jhs?.publishedSchedule ? 1 : 0) + (imported.shs?.publishedSchedule ? 1 : 0),
        action: `Imported archive snapshot for S.Y. ${yId} into Historical Archives`,
      });

      return {
        success: true,
        backupType: "single_archive",
        importedYear: imported,
        updatedArchives,
      };
    }

    return { success: false, error: "Unsupported backup type." };
  } catch (err) {
    console.error("Error restoring backup:", err);
    return { success: false, error: err.message };
  }
}
