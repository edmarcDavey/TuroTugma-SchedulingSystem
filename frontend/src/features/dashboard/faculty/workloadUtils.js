/**
 * @file features/dashboard/faculty/workloadUtils.js
 * @module dashboard/faculty/workloadUtils
 * @description DepEd DO 005 / RA 4670 contact-hour calculator, form validators, and XLSX/CSV importer.
 */

import { readStoredBellInfo, getSlotMinutesForDay } from "../../../utils/bellScheduleMath";
import {
  collectUniqueCellTeacherIds,
  getTeacherAncillaryCreditHours,
  getTeacherStatutoryLimits,
  isTeacherClassAdviserProfile,
  isTeacherMajorAncillary,
} from "../../../utils/teacherWorkloadEngine";

export function getAllSectionsMap() {
  const map = new Map();
  if (typeof window === "undefined") return map;
  try {
    const raw = localStorage.getItem("turotugma_sections_created");
    if (!raw) return map;
    const parsed = JSON.parse(raw);
    for (const level of ["jhs", "shs"]) {
      if (parsed && parsed[level] && typeof parsed[level] === "object") {
        for (const gradeKey of Object.keys(parsed[level])) {
          const gradeObj = parsed[level][gradeKey];
          const gradeNum = parseInt(String(gradeKey).replace(/\D/g, ""), 10);
          const sections = Array.isArray(gradeObj?.sections) ? gradeObj.sections : (Array.isArray(gradeObj) ? gradeObj : []);
          sections.forEach((sec, index) => {
            if (sec) {
              const secName = typeof sec === "string" ? sec : (sec.name || "");
              const sectionEntry = {
                ...(typeof sec === "object" ? sec : {}),
                id: sec.id || `${level}-${gradeNum}-${index}`,
                name: secName,
                grade: sec.grade || gradeNum || gradeKey,
                level: sec.level || level,
              };

              // Map under all possible lookup formats from drafts and algorithms
              map.set(`${level}-${gradeNum}-${index}`, sectionEntry);
              map.set(`sec-${gradeNum}-${index}`, sectionEntry);
              map.set(`${gradeNum}-${index}`, sectionEntry);
              if (sec.id) map.set(sec.id, sectionEntry);
              if (secName) {
                map.set(secName, sectionEntry);
                map.set(secName.toLowerCase(), sectionEntry);
              }
            }
          });
        }
      }
    }
  } catch (e) {
    console.error("Error reading sections map:", e);
  }
  return map;
}

// Utility to get all subjects as a Map(subjectId => subject)
export function getAllSubjectsMap() {
  const map = new Map();
  if (typeof window === "undefined") return map;
  try {
    const raw = localStorage.getItem("turotugma_subjects");
    if (!raw) return map;
    const list = JSON.parse(raw);
    if (Array.isArray(list)) {
      list.forEach((sub) => {
        if (sub && sub.id) {
          map.set(sub.id, sub);
        }
      });
    }
  } catch (e) {
    console.error("Error reading subjects map:", e);
  }
  return map;
}

// Utility to get active schedule assignments from localStorage (published or drafts)
export function getActiveScheduleAssignments() {
  if (typeof window === "undefined") {
    return [];
  }

  const allAssignments = [];

  const processSchedule = (sched) => {
    if (!sched || !sched.assignments || typeof sched.assignments !== "object") return;
    Object.entries(sched.assignments).forEach(([cellKey, asgn]) => {
      if (!asgn) return;
      const rawKey = String(cellKey || "");
      const parts = rawKey.includes("|") ? rawKey.split("|") : rawKey.split("_");
      allAssignments.push({
        ...asgn,
        cellKey,
        sectionId: asgn.sectionId || parts[0] || "",
        slotId: asgn.slotId || parts.slice(1).join("_") || "",
        scheduleType: sched.scheduleType || "",
      });
    });
  };

  const latestByLevel = {};

  // 1. Inspect Published Schedules
  try {
    const publishedRaw = localStorage.getItem("turotugma_published_schedules");
    if (publishedRaw) {
      const publishedMap = JSON.parse(publishedRaw);
      if (publishedMap && typeof publishedMap === "object") {
        Object.entries(publishedMap).forEach(([key, sched]) => {
          if (!sched) return;
          const level = sched.scheduleType || key || "default";
          const updated = new Date(sched.updatedAt || sched.publishedAt || 0).getTime();
          if (!latestByLevel[level] || updated > latestByLevel[level].updated) {
            latestByLevel[level] = { sched, updated };
          }
        });
      }
    }
  } catch (e) {
    console.error("Error reading published schedules:", e);
  }

  // 2. Inspect Draft Schedules (if draft is newer than published, draft reflects latest generated schedule)
  try {
    const draftRaw = localStorage.getItem("turotugma_schedule_drafts");
    if (draftRaw) {
      const draftArr = JSON.parse(draftRaw);
      if (Array.isArray(draftArr) && draftArr.length > 0) {
        draftArr.forEach((draftItem) => {
          const sched = draftItem?.schedule || draftItem;
          const level = sched?.scheduleType || draftItem?.scheduleType || "default";
          const updated = new Date(draftItem?.updatedAt || sched?.updatedAt || 0).getTime();
          if (!latestByLevel[level] || updated >= latestByLevel[level].updated) {
            latestByLevel[level] = { sched, updated };
          }
        });
      }
    }
  } catch (e) {
    console.error("Error reading schedule drafts:", e);
  }

  Object.values(latestByLevel).forEach(({ sched }) => {
    processSchedule(sched);
  });

  return allAssignments;
}

export function getScheduleConfigPeriodMinutes() {
  try {
    const raw = typeof window !== "undefined" ? window.localStorage.getItem("turotugma_schedule_configurations") : null;
    if (raw) {
      const cfg = JSON.parse(raw);
      const regMin = Number(cfg?.jhs?.sessions?.regular?.duration || cfg?.jhs?.periodMinutes?.regular);
      if (regMin > 0) return regMin;
    }
  } catch (e) { }
  return 60; // Diadi NHS standard is 60 mins per period
}

// Calculate teacher loads aligned with DepEd DO 005, s. 2024 & RA 4670 (Magna Carta)
// Actual classroom contact hours only (30.0 contact hours/week standard). Advisory, ARAL, remediation, prep counted separately.

// ============================================================================
// DEPED DO 005, s. 2024 & RA 4670 DAY-AWARE WORKLOAD ENGINE
// ============================================================================
/**
 * Calculates true weekly contact hours across Regular/Shortened days, absorbing the
 * first HGP period and applying +5.0h Class Adviser credit per DepEd DO 005.
 */
export function calculateTeacherLoads(facultyList) {
  if (!Array.isArray(facultyList)) {
    return [];
  }

  const assignments = getActiveScheduleAssignments();
  const jhsBellInfo = readStoredBellInfo("jhs");
  const shsBellInfo = readStoredBellInfo("shs");
  const sectionsMap = getAllSectionsMap();
  const subjectsMap = getAllSubjectsMap();

  const facultyById = new Map(facultyList.map((f) => [f.id, f]));

  // Count assigned periods and true day-aware minutes per teacher
  const teacherPeriodCounts = {};
  const teacherMinutesCounts = {};
  const teacherSectionsMap = {};
  const teacherSubjectsMap = {};
  const teacherDistinctPrepsMap = {};
  const adviserHGPCount = {};
  const teacherAbsorbedHGPMap = {};
  const teacherAdvisorySectionMap = {};

  assignments.forEach((asgn) => {
    const slotDay =
      asgn.day ||
      String(asgn.slotId || "")
        .split("-")[0]
        .trim();
    const isShsAssign =
      String(asgn.scheduleType || "").toLowerCase().startsWith("shs") ||
      String(asgn.sectionId || "").toLowerCase().startsWith("shs");
    const slotMins = getSlotMinutesForDay(slotDay, isShsAssign ? shsBellInfo : jhsBellInfo);

    const processTeacherAssignment = (tid) => {
      if (!tid) return;

      const sub = asgn.subjectId ? subjectsMap.get(asgn.subjectId) : null;
      const subCode = String(sub?.subjectCode || sub?.code || "").toUpperCase();
      const subName = String(sub?.subjectName || sub?.name || asgn.subjectId || "").toLowerCase();
      const isHGP =
        subCode === "HGP" ||
        subCode === "HRG" ||
        subCode === "ADV" ||
        subName.includes("homeroom") ||
        subName.includes("guidance program") ||
        subName.includes("advisory");

      // DepEd DO 005, s. 2024: Any teacher assigned to a section's HGP (Homeroom Guidance Program) period
      // is automatically that section's Class Adviser. Their 1 period/wk advisory HGP is covered under
      // their 5.0h advising credit and absorbed so it does not count as classroom contact overload.
      let isAdvisoryHGPAbsorbed = false;
      if (isHGP) {
        const count = adviserHGPCount[tid] || 0;
        if (count === 0) {
          isAdvisoryHGPAbsorbed = true;
          adviserHGPCount[tid] = 1;
          teacherAbsorbedHGPMap[tid] = true;
          if (asgn.sectionId) {
            const advSec = sectionsMap.get(asgn.sectionId);
            const advSecName = advSec?.name || asgn.sectionId;
            const advGrade = advSec?.grade ? String(advSec.grade).replace(/^Grade\s*/i, "").replace(/^G/i, "").trim() : "";
            teacherAdvisorySectionMap[tid] = advGrade && !advSecName.toLowerCase().includes(`grade ${advGrade}`)
              ? `Grade ${advGrade} - ${advSecName}`
              : advSecName;
          }
        }
      }

      if (!isAdvisoryHGPAbsorbed) {
        teacherPeriodCounts[tid] = (teacherPeriodCounts[tid] || 0) + 1;
        teacherMinutesCounts[tid] = (teacherMinutesCounts[tid] || 0) + slotMins;
      }

      if (!teacherSectionsMap[tid]) teacherSectionsMap[tid] = new Map();
      if (asgn.sectionId) {
        const sec = sectionsMap.get(asgn.sectionId);
        const secName = sec?.name || asgn.sectionId;
        const rawGrade = sec?.grade ? String(sec.grade).replace(/^Grade\s*/i, "").replace(/^G/i, "").trim() : "";
        const gradeText = rawGrade ? `Grade ${rawGrade}` : "";
        const label = gradeText && !secName.toLowerCase().includes(gradeText.toLowerCase())
          ? `${gradeText} - ${secName}`
          : secName;
        teacherSectionsMap[tid].set(asgn.sectionId, {
          id: asgn.sectionId,
          name: secName,
          grade: sec?.grade || "",
          label,
        });
      }

      if (!teacherSubjectsMap[tid]) teacherSubjectsMap[tid] = new Map();
      if (asgn.subjectId) {
        const displayName = sub?.subjectName || sub?.name || sub?.subjectCode || asgn.subjectId;
        teacherSubjectsMap[tid].set(asgn.subjectId, {
          id: asgn.subjectId,
          name: displayName,
          code: sub?.subjectCode || sub?.code || displayName,
        });
      }

      // Track distinct grade-level preparations (excluding advisory HGP)
      if (!isHGP && asgn.subjectId) {
        const sec = asgn.sectionId ? sectionsMap.get(asgn.sectionId) : null;
        const rawGrade = sec?.grade || sub?.gradeLevel || "";
        const gradeMatch = String(rawGrade).match(/\b(7|8|9|10|11|12)\b/);
        const gradeNum = gradeMatch ? gradeMatch[1] : "";
        const matchedFaculty = facultyById.get(tid);
        const primarySubj = Array.isArray(matchedFaculty?.subjectExpertise) && matchedFaculty.subjectExpertise.length > 0
          ? String(matchedFaculty.subjectExpertise[0]).split("—").pop().trim()
          : String(sub?.subjectName || sub?.name || sub?.subjectCode || asgn.subjectId).trim();
        const prepLabel = gradeNum ? `Grade ${gradeNum} (${primarySubj})` : primarySubj;
        if (!teacherDistinctPrepsMap[tid]) teacherDistinctPrepsMap[tid] = new Set();
        teacherDistinctPrepsMap[tid].add(prepLabel);
      }
    };

    collectUniqueCellTeacherIds(asgn).forEach((tid) => processTeacherAssignment(tid));
  });

  // Helper to check if a teacher is a Class Adviser (from HGP assignment or profile)
  const checkIsClassAdviser = (f) => isTeacherClassAdviserProfile(f, Boolean(teacherAbsorbedHGPMap[f.id]));

  // Find the highest assigned teaching load across the roster so the highest load always equals 100% of the progress bar regardless of status
  let highestAssignedHours = 0;
  facultyList.forEach((f) => {
    const pCount = teacherPeriodCounts[f.id] || 0;
    const minsCount = teacherMinutesCounts[f.id] || 0;
    const classroomHrs = Math.round((minsCount / 60) * 10) / 10;
    const isAdv = checkIsClassAdviser(f);
    const hasAny = pCount > 0 || Boolean(teacherAbsorbedHGPMap[f.id]);
    const limits = getTeacherStatutoryLimits(f);
    const creditAdded = limits.isPartTime
      ? 0
      : getTeacherAncillaryCreditHours(f, {
          isClassAdviser: isAdv,
          isMajorAncillary: isTeacherMajorAncillary(f),
          hasAnyAssignment: hasAny,
        });
    const hrs = Math.round((classroomHrs + creditAdded) * 10) / 10;
    if (hrs > highestAssignedHours) {
      highestAssignedHours = hrs;
    }
  });
  const progressBarCeilingHours = highestAssignedHours > 0 ? highestAssignedHours : 30;

  return facultyList.map((faculty) => {
    const periodCount = teacherPeriodCounts[faculty.id] || 0;
    const totalMinutes = teacherMinutesCounts[faculty.id] || 0;
    const classroomContactHours = Math.round((totalMinutes / 60) * 10) / 10;

    const hasAdvisoryHGP = Boolean(teacherAbsorbedHGPMap[faculty.id]);
    const isClassAdviser = checkIsClassAdviser(faculty);
    const isMajorAncillary = isTeacherMajorAncillary(faculty);
    const hasAnyAssignment = periodCount > 0 || hasAdvisoryHGP;
    const limits = getTeacherStatutoryLimits(faculty);

    const ancillaryCreditHours = getTeacherAncillaryCreditHours(faculty, {
      isClassAdviser,
      isMajorAncillary,
      hasAnyAssignment: true,
    });
    const advisoryCreditAdded = limits.isPartTime
      ? 0
      : getTeacherAncillaryCreditHours(faculty, {
          isClassAdviser,
          isMajorAncillary,
          hasAnyAssignment,
        });
    const totalHours = Math.round((classroomContactHours + advisoryCreditAdded) * 10) / 10;
    const dailyHours = Math.round((totalHours / 5) * 10) / 10;
    const autoAdvisorySection = teacherAdvisorySectionMap[faculty.id] || faculty.advisorySection || "";

    const rawAppt = faculty.appointmentStatus || faculty.employmentStatus || "Permanent";
    let appointmentStatus = "Permanent";
    const lowAppt = String(rawAppt).toLowerCase();
    if (lowAppt.includes("prov") || lowAppt.includes("prob")) {
      appointmentStatus = "Provisional";
    } else if (lowAppt.includes("cont")) {
      appointmentStatus = "Contractual";
    } else if (lowAppt.includes("sub")) {
      appointmentStatus = "Substitute";
    } else if (lowAppt.includes("part")) {
      appointmentStatus = "Permanent";
    }

    const workingArrangement = limits.isPartTime ? "Part-Time" : "Full-Time";
    const isPartTime = limits.isPartTime;

    const maxTeachingContactHours = limits.maxTeachingContactHours;
    const minBalancedHours = limits.minBalancedHours;

    const percent = Math.round((totalHours / maxTeachingContactHours) * 100);
    const progressBarPercent =
      totalHours > 0
        ? Math.max(4, Math.min(100, Math.round((totalHours / progressBarCeilingHours) * 100)))
        : 0;

    let status = "Unassigned";
    if (totalHours === 0 && periodCount === 0) {
      status = "Unassigned";
    } else if (totalHours < minBalancedHours) {
      status = "Underload";
    } else if (totalHours <= maxTeachingContactHours) {
      status = "Balanced";
    } else {
      status = "Overload";
    }

    const statutoryTier =
      !hasAnyAssignment && totalHours === 0
        ? "Unassigned"
        : totalHours >= maxTeachingContactHours
        ? "Full load"
        : "Part load";

    const extractSectionGradeNum = (sec) => {
      if (sec?.grade) {
        const m = String(sec.grade).match(/\d+/);
        if (m) return parseInt(m[0], 10);
      }
      const m2 = String(sec?.label || sec?.name || sec?.id || "").match(/\b(7|8|9|10|11|12)\b/);
      return m2 ? parseInt(m2[1], 10) : 99;
    };

    const assignedSectionsList = (teacherSectionsMap[faculty.id] ? Array.from(teacherSectionsMap[faculty.id].values()) : [])
      .slice()
      .sort((a, b) => {
        const gA = extractSectionGradeNum(a);
        const gB = extractSectionGradeNum(b);
        if (gA !== gB) return gA - gB;
        return String(a.name || a.label || "").localeCompare(String(b.name || b.label || ""));
      });
    const assignedSubjectsList = teacherSubjectsMap[faculty.id] ? Array.from(teacherSubjectsMap[faculty.id].values()) : [];

    const prepsSet = teacherDistinctPrepsMap[faculty.id] || new Set();
    const extractPrepGradeNum = (p) => {
      const m = String(p).match(/Grade\s*(\d+)/i);
      return m ? parseInt(m[1], 10) : 99;
    };
    const distinctPrepsList = Array.from(prepsSet).sort((a, b) => {
      const gA = extractPrepGradeNum(a);
      const gB = extractPrepGradeNum(b);
      if (gA !== gB) return gA - gB;
      return String(a).localeCompare(String(b));
    });
    const distinctPrepsCount = distinctPrepsList.length;
    const distinctPrepsSummary = distinctPrepsList.join(", ") || "None";

    return {
      ...faculty,
      isClassAdviser,
      autoAdvisorySection,
      appointmentStatus,
      workingArrangement,
      isPartTime,
      distinctPrepsCount,
      distinctPrepsList,
      distinctPrepsSummary,
      hasAdvisoryHGP,
      ancillaryCreditHours,
      advisoryCreditAdded,
      classroomContactHours,
      maxTeachingContactHours,
      minBalancedHours,
      assignedPeriods: periodCount,
      assignedLoadMinutes: totalMinutes,
      assignedLoadHours: totalHours,
      dailyContactHours: dailyHours,
      assignedLoadPercent: percent,
      progressBarPercent,
      progressBarCeilingHours,
      assignedLoadStatus: status, // "Unassigned" | "Underload" | "Balanced" | "Overload"
      statutoryTier, // Informational DepEd statutory tier ("Full load" vs "Part load")
      assignedSections: assignedSectionsList,
      assignedSectionsSummary: assignedSectionsList.map((s) => s.label).join(", ") || "",
      assignedSubjects: assignedSubjectsList,
      assignedSubjectsSummary: assignedSubjectsList.map((s) => s.code || s.name).join(", ") || "",
    };
  });
}

export const FACULTY_STORAGE_KEY = "turotugma_faculty";
export const SUBJECTS_STORAGE_KEY = "turotugma_subjects";
export const SCHEDULE_PERIODS_KEY = "turotugma_schedule_unavailable_periods";

export const SEX_OPTIONS = ["Male", "Female", "Prefer not to say", "Other"];
export const APPOINTMENT_STATUS_OPTIONS = ["Permanent", "Provisional", "Contractual", "Substitute"];
export const WORKING_ARRANGEMENT_OPTIONS = ["Full-Time", "Part-Time"];
export const EMPLOYMENT_STATUS_OPTIONS = ["Permanent", "Provisional", "Contractual", "Substitute"];
export const DEPED_DESIGNATION_OPTIONS = [
  "Teacher I",
  "Teacher II",
  "Teacher III",
  "Master Teacher I",
  "Master Teacher II",
  "Master Teacher III",
  "Master Teacher IV",
  "Master Teacher V",
  "Head Teacher I",
  "Head Teacher II",
  "Head Teacher III",
  "Head Teacher IV",
  "Head Teacher V",
  "Head Teacher VI",
];
export const GRADE_LEVEL_OPTIONS = ["Grade 7", "Grade 8", "Grade 9", "Grade 10", "Grade 11", "Grade 12"];
export const FALLBACK_PERIOD_OPTIONS = Array.from({ length: 12 }, (_, index) => `P${index + 1}`);
export const DEGREE_SUGGESTIONS = ["BSEd", "BEEd", "BS Math", "BS English", "BS Biology", "BS Physics", "MAEd", "MEd", "PhD"];
export const MAJOR_SUGGESTIONS = ["Mathematics", "English", "Filipino", "Science", "Araling Panlipunan", "TLE", "ICT", "HUMSS", "ABM", "STEM"];
export const MINOR_SUGGESTIONS = ["Mathematics", "English", "Filipino", "Science", "Values Education", "MAPEH", "Computer", "None"];
export const ANCILLARY_POOL = [
  "Class Adviser",
  "Sports Development Office Adviser",
  "Campus Journalism Coach",
  "Science Club Moderator",
  "Language Coordinator",
  "DRRM Coordinator",
  "ICT Laboratory In-Charge",
  "SPA Program Coordinator",
  "Entrepreneurship Coordinator",
  "Guidance Support Staff",
  "Research Coordinator",
];

export const EMPTY_FORM = {
  name: "",
  sex: "",
  employeeId: "",
  position: "",
  appointmentStatus: "Permanent",
  workingArrangement: "Full-Time",
  employmentStatus: "Permanent",
  email: "",
  contact: "",
  degree: "",
  major: "",
  minor: "",
  isClassAdviser: false,
  advisorySection: "",
  ancillaryCreditHours: 0,
  ancillaryAssignments: [],
  ancillaryInput: "",
  unavailablePeriods: [],
  subjectExpertise: [],
  primaryExpertise: [],
  secondaryExpertise: [],
  gradeLevelAssignments: [],
};

export function getTeacherLoadState(loadPercent) {
  if (!loadPercent || loadPercent <= 0) {
    return { label: "Unassigned", tone: "neutral", fill: "#cbd5e1" };
  }

  if (loadPercent < 80) {
    return { label: "Underload", tone: "underload", fill: "#818cf8" };
  }

  if (loadPercent <= 100) {
    return { label: "Balanced", tone: "balanced", fill: "#3B4197" };
  }

  return { label: "Overload", tone: "danger", fill: "#ef4444" };
}

export function validateFacultyForm(formState, facultyMembers, editingId) {
  const errors = {};

  const name = String(formState.name || "").trim();
  if (!name) {
    errors.name = "Name is required.";
  }

  if (!formState.sex) {
    errors.sex = "Sex is required.";
  }

  const employeeId = String(formState.employeeId || "").trim();
  if (!employeeId) {
    errors.employeeId = "Employee ID is required.";
  } else {
    const duplicate = facultyMembers.some(
      (member) => member.id !== editingId && String(member.employeeId || "").trim().toLowerCase() === employeeId.toLowerCase()
    );
    if (duplicate) {
      errors.employeeId = "Employee ID must be unique.";
    }
  }

  const position = String(formState.position || "").trim();
  if (!position) {
    errors.position = "Position is required.";
  }

  if (!formState.employmentStatus && !formState.appointmentStatus) {
    errors.employmentStatus = "Employment Status is required.";
  }

  const email = String(formState.email || "").trim();
  if (!email) {
    errors.email = "Email is required.";
  } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/u.test(email)) {
    errors.email = "Enter a valid email address.";
  } else {
    const duplicateEmail = facultyMembers.some(
      (member) => member.id !== editingId && String(member.email || "").trim().toLowerCase() === email.toLowerCase()
    );
    if (duplicateEmail) {
      errors.email = "Email must be unique.";
    }
  }

  const rawContact = String(formState.contact || "").trim();
  const cleanedContact = rawContact.replace(/[\s\-()]/g, "");
  if (!rawContact) {
    errors.contact = "Contact is required.";
  } else if (!/^(\+639\d{9}|09\d{9}|9\d{9}|639\d{9})$/u.test(cleanedContact)) {
    errors.contact = "Contact must use 09XXXXXXXXX or +639XXXXXXXXX format.";
  }

  const primaryOrExpertise = (Array.isArray(formState.primaryExpertise) && formState.primaryExpertise.length)
    ? formState.primaryExpertise
    : (Array.isArray(formState.subjectExpertise) ? formState.subjectExpertise : []);

  if (primaryOrExpertise.length === 0) {
    errors.subjectExpertise = "Select at least one subject expertise.";
  }

  if (!Array.isArray(formState.gradeLevelAssignments) || formState.gradeLevelAssignments.length === 0) {
    errors.gradeLevelAssignments = "Select at least one grade level assignment.";
  }

  return errors;
}

export function normalizeFacultyRecord(formState, editingId) {
  const now = new Date().toISOString();
  const isClassAdviser = Boolean(
    formState.isClassAdviser ||
    (Array.isArray(formState.ancillaryAssignments) && formState.ancillaryAssignments.some((a) => String(a).toLowerCase().includes("adviser")))
  );
  const rawCredit = Number(formState.ancillaryCreditHours);
  const ancillaryCreditHours = Number.isFinite(rawCredit) && rawCredit > 0 ? rawCredit : (isClassAdviser ? 5 : 0);

  return {
    id: editingId || createFacultyId(),
    name: sanitizeText(formState.name),
    sex: formState.sex || "Male",
    employeeId: sanitizeText(formState.employeeId).toUpperCase(),
    position: normalizeDesignation(formState.position),
    appointmentStatus: formState.appointmentStatus || formState.employmentStatus || "Permanent",
    workingArrangement: formState.workingArrangement || "Full-Time",
    employmentStatus: formState.appointmentStatus || formState.employmentStatus || "Permanent",
    email: sanitizeText(formState.email).toLowerCase(),
    contact: sanitizeText(formState.contact),
    degree: sanitizeText(formState.degree),
    major: sanitizeText(formState.major),
    minor: sanitizeText(formState.minor),
    isClassAdviser,
    advisorySection: sanitizeText(formState.advisorySection),
    ancillaryCreditHours,
    ancillaryAssignments: normalizeArray(formState.ancillaryAssignments),
    unavailablePeriods: normalizeUnavailablePeriods(formState.unavailablePeriods),
    subjectExpertise: normalizeArray(formState.primaryExpertise?.length ? formState.primaryExpertise : formState.subjectExpertise),
    primaryExpertise: normalizeArray(formState.primaryExpertise?.length ? formState.primaryExpertise : formState.subjectExpertise),
    secondaryExpertise: normalizeArray(formState.secondaryExpertise),
    gradeLevelAssignments: normalizeArray(formState.gradeLevelAssignments),
    assignedLoadPercent: Number(formState.assignedLoadPercent) || 0,
    active: typeof formState.active === "boolean" ? formState.active : true,
    createdAt: formState.createdAt || now,
    updatedAt: now,
  };
}

export function normalizeArray(values) {
  if (!Array.isArray(values)) {
    return [];
  }

  const deduped = new Set(values.map((item) => sanitizeText(item)).filter(Boolean));
  return Array.from(deduped);
}

export function sanitizeText(value) {
  return String(value || "")
    .replace(/[\u0000-\u001F\u007F]/gu, "")
    .trim();
}

export function sanitizeInputValue(value) {
  return String(value || "").replace(/[\u0000-\u001F\u007F]/gu, "");
}

export function formatList(items) {
  if (!Array.isArray(items) || items.length === 0) {
    return "—";
  }

  return items.join(", ");
}

export function getSubjectFilterLabel(value) {
  const rawValue = sanitizeText(value);
  if (!rawValue) {
    return "";
  }

  const parts = rawValue.split("—");
  if (parts.length <= 1) {
    return rawValue;
  }

  return sanitizeText(parts.slice(1).join("—"));
}

export function createFacultyId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function stripAuditFields(member) {
  const { createdAt, updatedAt, ...rest } = member;
  return rest;
}

export const SPA_SPECIALIZATION_STREAMS = [
  "SPA Specialization (Media Arts)",
  "SPA Specialization (Dance Arts)",
  "SPA Specialization (Instrumental Music)",
  "SPA Specialization (Visual Arts)",
  "SPA Specialization (Vocal Music)",
  "SPA Specialization (Theater Arts)",
  "SPA Specialization (Creative Writing)",
];

export function getSubjectOptions() {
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

    const optionMap = new Map();
    let hasSpaSpec = false;

    parsed.forEach((subject) => {
      const code = sanitizeText(subject.subjectCode);
      const name = sanitizeText(subject.subjectName);
      if (!code && !name) {
        return;
      }

      const value = code ? `${code} — ${name}` : name;
      optionMap.set(value.toLowerCase(), value);

      if (code.toUpperCase() === "SPASPEC" || name.toLowerCase().includes("spa specialization")) {
        hasSpaSpec = true;
      }

      // Also include any configured breakout streams as selectable specializations
      if (Array.isArray(subject.breakoutStreams)) {
        subject.breakoutStreams.forEach((stream) => {
          const streamName = sanitizeText(typeof stream === "string" ? stream : stream?.name);
          if (streamName) {
            const label = code ? `${code} — ${name} (${streamName})` : `${name} (${streamName})`;
            optionMap.set(label.toLowerCase(), label);
          }
        });
      }
    });

    if (hasSpaSpec || parsed.some((s) => s && s.schoolLevel === "jhs")) {
      SPA_SPECIALIZATION_STREAMS.forEach((spaTitle) => {
        const label = `SPASPEC — ${spaTitle}`;
        optionMap.set(label.toLowerCase(), label);
      });
    }

    return Array.from(optionMap.values()).sort((left, right) => left.localeCompare(right));
  } catch {
    return [];
  }
}

export function getSectionOptions() {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem("turotugma_sections_created");
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    const sections = [];
    const seen = new Set();
    for (const level of ["jhs", "shs"]) {
      if (parsed && parsed[level] && typeof parsed[level] === "object") {
        for (const gradeKey of Object.keys(parsed[level])) {
          const gradeObj = parsed[level][gradeKey];
          const gradeNum = parseInt(String(gradeKey).replace(/\D/g, ""), 10);
          const secs = Array.isArray(gradeObj?.sections) ? gradeObj.sections : (Array.isArray(gradeObj) ? gradeObj : []);
          secs.forEach((sec, index) => {
            if (sec) {
              const secName = typeof sec === "string" ? sec : (sec.name || "");
              if (!secName || seen.has(secName.toLowerCase())) return;
              seen.add(secName.toLowerCase());
              const grade = sec.grade || gradeNum || gradeKey;
              const label = secName.toLowerCase().includes(`grade ${grade}`) || secName.startsWith(`${grade}-`)
                ? secName
                : `Grade ${grade} - ${secName}`;
              sections.push({ id: sec.id || `${level}-${gradeNum}-${index}`, name: secName, label });
            }
          });
        }
      }
    }
    return sections;
  } catch {
    return [];
  }
}

export function getUnavailablePeriodOptions() {
  if (typeof window === "undefined") {
    return FALLBACK_PERIOD_OPTIONS;
  }

  try {
    const raw = window.localStorage.getItem(SCHEDULE_PERIODS_KEY);
    if (!raw) {
      return FALLBACK_PERIOD_OPTIONS;
    }

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return FALLBACK_PERIOD_OPTIONS;
    }

    const normalized = normalizeUnavailablePeriods(parsed);
    return normalized.length ? normalized : FALLBACK_PERIOD_OPTIONS;
  } catch {
    return FALLBACK_PERIOD_OPTIONS;
  }
}

export function getInitialFaculty() {
  if (typeof window === "undefined") {
    return [];
  }

  try {
    const raw = window.localStorage.getItem(FACULTY_STORAGE_KEY);
    if (!raw) {
      return [];
    }

    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }

    return parsed.map((member) => ({
      ...member,
      ancillaryAssignments: normalizeArray(member.ancillaryAssignments),
      ancillaryCreditHours: Number(member.ancillaryCreditHours) || 0,
      advisorySection: sanitizeText(member.advisorySection),
      isClassAdviser: Boolean(member.isClassAdviser || (Array.isArray(member.ancillaryAssignments) && member.ancillaryAssignments.some((a) => String(a).toLowerCase().includes("adviser")))),
      unavailablePeriods: normalizeUnavailablePeriods(member.unavailablePeriods),
      subjectExpertise: normalizeArray(member.subjectExpertise || member.primaryExpertise),
      primaryExpertise: normalizeArray(member.primaryExpertise || member.subjectExpertise),
      secondaryExpertise: normalizeArray(member.secondaryExpertise),
      gradeLevelAssignments: resolveListToGradeLevels(normalizeArray(member.gradeLevelAssignments)),
      assignedLoadPercent: Number.isFinite(member.assignedLoadPercent) ? member.assignedLoadPercent : 0,
      active: typeof member.active === "boolean" ? member.active : true,
    }));
  } catch {
    return [];
  }
}

export function mapImportedFacultyRow(row, subjectOptions, unavailablePeriodOptions) {
  if (!row || typeof row !== "object") {
    return null;
  }

  const normalizedRow = Object.entries(row).reduce((accumulator, [key, value]) => {
    accumulator[normalizeHeaderKey(key)] = sanitizeText(value);
    return accumulator;
  }, {});

  const name = pickRowValue(normalizedRow, ["name", "teachername", "fullname", "facultyname"]);
  const sex = normalizeSexValue(pickRowValue(normalizedRow, ["sex", "gender"]));
  const employeeId = pickRowValue(normalizedRow, ["employeeid", "id", "teacherid", "empid", "depedid"]);
  const position = normalizeDesignation(pickRowValue(normalizedRow, ["position", "designation", "rank", "plantilla"]));
  const appointmentStatus = normalizeEmploymentStatus(pickRowValue(normalizedRow, ["appointmentcategory", "appointmentstatus", "employmentstatus", "status"]));
  const workingArrangement = normalizeWorkingArrangement(pickRowValue(normalizedRow, ["workingarrangement", "arrangement", "schedule"]));
  const employmentStatus = appointmentStatus;
  const email = pickRowValue(normalizedRow, ["email", "emailaddress", "depedemail"]);
  const rawContactVal = pickRowValue(normalizedRow, ["contact", "contactnumber", "phone", "mobile", "mobilenumber", "cellphone", "cpnumber", "contactno"]);
  const cleanedPhone = rawContactVal.replace(/[\s\-()]/g, "");
  const contact = /^9\d{9}$/.test(cleanedPhone)
    ? `0${cleanedPhone}`
    : /^639\d{9}$/.test(cleanedPhone)
      ? `+${cleanedPhone}`
      : rawContactVal;
  const degree = pickRowValue(normalizedRow, ["degree", "highestdegree", "education"]);
  const major = pickRowValue(normalizedRow, ["major", "specialization"]);
  const minor = pickRowValue(normalizedRow, ["minor"]);

  const ancillaryAssignments = splitListInput(pickRowValue(normalizedRow, ["ancillaryassignments", "ancillary", "ancillaryroles", "coordinatorships"]));
  const unavailablePeriods = resolveListToOptions(
    splitListInput(pickRowValue(normalizedRow, ["unavailableperiods", "unavailable"])),
    unavailablePeriodOptions,
    true
  );
  const rawExpertise = splitListInput(
    pickRowValue(normalizedRow, ["subjectexpertise", "expertise", "primaryexpertise", "subjects", "subject"]) || major
  );
  const subjectExpertise = (subjectOptions && subjectOptions.length > 0)
    ? resolveListToOptions(rawExpertise, subjectOptions, true)
    : rawExpertise;
  const gradeLevelAssignments = resolveListToGradeLevels(
    splitListInput(pickRowValue(normalizedRow, ["gradelevelassignments", "gradeassignments", "gradelevels", "gradelevel", "grades", "grade"]))
  );

  const isEmptyRow = [name, sex, employeeId, position, email, contact, degree, major].every((value) => !value);
  if (isEmptyRow) {
    return null;
  }

  const uniqueId = employeeId || `EMP-${Date.now()}-${Math.floor(Math.random() * 100000)}`;

  return {
    ...EMPTY_FORM,
    id: uniqueId,
    name,
    sex,
    employeeId: uniqueId,
    position,
    appointmentStatus: appointmentStatus || "Permanent",
    workingArrangement: workingArrangement || "Full-Time",
    employmentStatus: appointmentStatus || "Permanent",
    email,
    contact,
    degree,
    major,
    minor,
    ancillaryAssignments,
    ancillaryInput: "",
    unavailablePeriods: normalizeUnavailablePeriods(unavailablePeriods),
    subjectExpertise,
    gradeLevelAssignments,
    active: true,
  };
}

export function normalizeUnavailablePeriods(values) {
  const normalized = normalizeArray(values)
    .map((value) => toPeriodToken(value))
    .filter(Boolean)
    .map((token) => token.toUpperCase());

  const deduped = Array.from(new Set(normalized));
  return deduped.sort((left, right) => getPeriodNumber(left) - getPeriodNumber(right));
}

export function toPeriodToken(value) {
  const text = sanitizeText(value);
  if (!text) {
    return "";
  }

  const match = text.match(/p\s*(\d+)/iu);
  if (!match) {
    return "";
  }

  const periodNumber = Number.parseInt(match[1], 10);
  if (!Number.isFinite(periodNumber) || periodNumber <= 0) {
    return "";
  }

  return `P${periodNumber}`;
}

export function getPeriodNumber(periodLabel) {
  const match = String(periodLabel || "").toUpperCase().match(/^P(\d+)$/u);
  if (!match) {
    return Number.POSITIVE_INFINITY;
  }

  const parsed = Number.parseInt(match[1], 10);
  return Number.isFinite(parsed) ? parsed : Number.POSITIVE_INFINITY;
}

export function normalizeHeaderKey(value) {
  return String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/gu, "");
}

export function pickRowValue(row, keys) {
  for (const key of keys) {
    if (row[key]) {
      return row[key];
    }
  }

  return "";
}

export function splitListInput(value) {
  return String(value || "")
    .split(/[;,|]/u)
    .map((item) => sanitizeText(item))
    .filter(Boolean);
}

export function resolveListToOptions(values, options, allowUnknown) {
  const optionMap = new Map(options.map((option) => [option.toLowerCase(), option]));

  return normalizeArray(
    values
      .map((value) => {
        const cleanVal = value.toLowerCase().trim();
        const direct = optionMap.get(cleanVal);
        if (direct) {
          return direct;
        }

        // Exact match against either the Subject Name (after "—") or Subject Code (before "—")
        const exactNameOrCode = options.find((option) => {
          const parts = option.split("—").map((p) => p.trim().toLowerCase());
          return parts.some((p) => p === cleanVal);
        });
        if (exactNameOrCode) {
          return exactNameOrCode;
        }

        const fuzzy = options.find((option) => option.toLowerCase().includes(cleanVal));
        if (fuzzy) {
          return fuzzy;
        }

        return allowUnknown ? value : "";
      })
      .filter(Boolean)
  );
}

export function resolveListToGradeLevels(values) {
  const mapped = values.flatMap((value) => {
    const normalized = value.toLowerCase();

    if (normalized === "jhs" || normalized.includes("7-10") || normalized.includes("grade 7 to 10")) {
      return ["Grade 7", "Grade 8", "Grade 9", "Grade 10"];
    }

    if (normalized.includes("grade 7") || normalized === "7") {
      return ["Grade 7"];
    }

    if (normalized.includes("grade 8") || normalized === "8") {
      return ["Grade 8"];
    }

    if (normalized.includes("grade 9") || normalized === "9") {
      return ["Grade 9"];
    }

    if (normalized.includes("grade 10") || normalized === "10") {
      return ["Grade 10"];
    }

    if (normalized.includes("grade 11") || normalized === "11") {
      return ["Grade 11"];
    }

    if (normalized.includes("grade 12") || normalized === "12") {
      return ["Grade 12"];
    }

    const direct = GRADE_LEVEL_OPTIONS.find((option) => option.toLowerCase() === normalized);
    return direct ? [direct] : [];
  });

  return normalizeArray(mapped);
}

export function normalizeSexValue(value) {
  const normalized = sanitizeText(value).toLowerCase();
  if (!normalized) return "";
  if (normalized === "m" || normalized === "male") return "Male";
  if (normalized === "f" || normalized === "female") return "Female";
  const match = SEX_OPTIONS.find((option) => option.toLowerCase() === normalized);
  return match || "";
}

export function normalizeEmploymentStatus(value) {
  const normalized = sanitizeText(value).toLowerCase();
  if (normalized.includes("reg") || normalized.includes("perm")) return "Permanent";
  if (normalized.includes("prov") || normalized.includes("prob")) return "Provisional";
  if (normalized.includes("cont")) return "Contractual";
  if (normalized.includes("sub")) return "Substitute";
  const match = EMPLOYMENT_STATUS_OPTIONS.find((option) => option.toLowerCase() === normalized);
  return match || "Permanent";
}

export function normalizeWorkingArrangement(value) {
  const normalized = sanitizeText(value).toLowerCase();
  if (normalized.includes("part")) return "Part-Time";
  return "Full-Time";
}

export function normalizeDesignation(value) {
  const raw = sanitizeText(value);
  if (!raw) return "Teacher I";
  const normalized = raw.toLowerCase();

  const direct = DEPED_DESIGNATION_OPTIONS.find((option) => option.toLowerCase() === normalized);
  if (direct) {
    return direct;
  }

  const fuzzy = DEPED_DESIGNATION_OPTIONS.find((option) => option.toLowerCase().includes(normalized));
  return fuzzy || direct || raw || "Teacher I";
}

export function statusPillStyle(active) {
  return {
    color: active ? "#3B4197" : "#64748b",
    fontSize: 11,
    fontWeight: 700,
    whiteSpace: "nowrap",
    background: active ? "#eef2ff" : "#f1f5f9",
    borderRadius: 999,
    border: active ? "1px solid #c7d2fe" : "1px solid #cbd5e1",
    padding: "3px 8px",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
  };
}

export function loadStateBadgeStyle(tone) {
  // Monochromatic Blue palette, RED for Overload
  const palette = {
    neutral: { color: "#475569", background: "#f8fafc", border: "#cbd5e1" },     // Unassigned (slate)
    underload: { color: "#5663bd", background: "#f8faff", border: "#d0dcfd" },   // Underload (soft monochromatic blue)
    warning: { color: "#5663bd", background: "#f8faff", border: "#d0dcfd" },     // Underload alias
    part: { color: "#5663bd", background: "#f8faff", border: "#d0dcfd" },        // Underload alias
    balanced: { color: "#3B4197", background: "#eef2ff", border: "#c7d2fe" },    // Balanced (primary brand blue)
    good: { color: "#3B4197", background: "#eef2ff", border: "#c7d2fe" },        // Balanced alias
    full: { color: "#3B4197", background: "#eef2ff", border: "#c7d2fe" },        // Balanced alias
    danger: { color: "#b91c1c", background: "#fee2e2", border: "#fca5a5" },      // Overload (RED)
  };
  const selected = palette[tone] || palette.neutral;
  return {
    color: selected.color,
    fontSize: 11,
    fontWeight: 700,
    whiteSpace: "nowrap",
    background: selected.background,
    borderRadius: 999,
    border: `1px solid ${selected.border}`,
    padding: "3px 10px",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
  };
}

export function inputStyle(hasError = false) {
  return {
    width: "100%",
    height: 36,
    border: hasError ? "1px solid #b53f4e" : "1px solid #cfd7ef",
    borderRadius: 9,
    padding: "0 10px",
    fontSize: 13,
    color: "#1f2c6f",
    boxSizing: "border-box",
    background: "#ffffff",
  };
}

export function selectStyle(hasError = false) {
  return {
    ...inputStyle(hasError),
    appearance: "none",
  };
}

export function chipOverflowButtonStyle() {
  return {
    border: "1px dashed #c8d0ea",
    background: "#f7f9ff",
    color: "#3B4197",
    borderRadius: 999,
    padding: "5px 10px",
    fontSize: 12,
    fontWeight: 600,
    cursor: "pointer",
  };
}

export function chipStyle() {
  return {
    display: "inline-flex",
    alignItems: "center",
    gap: 6,
    border: "1px solid #cdd5ff",
    background: "#e9edff",
    color: "#3B4197",
    borderRadius: 999,
    padding: "4px 8px",
    fontSize: 12,
    fontWeight: 600,
  };
}

export function chipRemoveStyle() {
  return {
    border: "none",
    background: "transparent",
    color: "#3B4197",
    cursor: "pointer",
    fontWeight: 700,
    fontSize: 13,
    lineHeight: 1,
    padding: 0,
  };
}

export function primaryActionStyle() {
  return {
    border: "none",
    background: "#3B4197",
    color: "#ffffff",
    borderRadius: 10,
    padding: "10px 14px",
    fontSize: 13,
    fontWeight: 700,
    cursor: "pointer",
    whiteSpace: "nowrap",
  };
}

export function secondaryActionStyle() {
  return {
    border: "1px solid #cfd7ef",
    background: "#ffffff",
    color: "#2f3a73",
    borderRadius: 10,
    padding: "10px 14px",
    fontSize: 13,
    fontWeight: 700,
    cursor: "pointer",
    whiteSpace: "nowrap",
  };
}

export function dangerActionStyle() {
  return {
    border: "1px solid #e7c4cb",
    background: "#fff6f7",
    color: "#b53f4e",
    borderRadius: 10,
    padding: "10px 14px",
    fontSize: 13,
    fontWeight: 700,
    cursor: "pointer",
    whiteSpace: "nowrap",
  };
}

export function smallActionStyle() {
  return {
    border: "1px solid #d3daf0",
    background: "#ffffff",
    color: "#2f3a73",
    borderRadius: 8,
    padding: "6px 8px",
    fontSize: 12,
    fontWeight: 700,
    cursor: "pointer",
  };
}

export function smallDangerStyle() {
  return {
    ...smallActionStyle(),
    color: "#b53f4e",
    border: "1px solid #e7c4cb",
    background: "#fff6f7",
  };
}
