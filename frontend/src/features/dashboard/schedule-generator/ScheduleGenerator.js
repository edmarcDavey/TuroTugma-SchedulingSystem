/**
 * @file features/dashboard/schedule-generator/ScheduleGenerator.js
 * @module dashboard/schedule-generator/ScheduleGenerator
 * @description Master Schedule Generator UI coordinator, inline grid editor, and publishing workflow.
 */

import {
  Fragment,
  memo,
  useEffect,
  useMemo,
  useRef,
  useState } from "react";
import TimeTables from "../timetables/TimeTables";
import "../../../styles/schedule-generator.css";
import SubjectDistributionChecklist,
  { computeSubjectDistributionMetrics } from "../SubjectDistributionChecklist";
import {
  extractBellInfoFromLevelConfig,
  auditSubjectsCatalogAgainstBell,
  syncSubjectsArrayToBell,
  } from "../../../utils/bellScheduleMath";
import { computeUnifiedTeacherLoads } from "../../../utils/teacherWorkloadEngine";
import {
  SECTIONS_STORAGE_KEY,
  SUBJECTS_STORAGE_KEY,
  FACULTY_STORAGE_KEY,
  DRAFTS_STORAGE_KEY,
  PUBLISHED_STORAGE_KEY,
  CONFIG_STORAGE_KEY,
  SCHEDULE_PERIODS_KEY,
  DAYS,
  SCHEDULE_OPTIONS,
  DEFAULT_CONFIG,
  EMPTY_TEACHER_RESTRICTION_FORM,
  EMPTY_SUBJECT_RESTRICTION_FORM,
  formatDayGroupLabel,
  renderScheduleSectionBadge,
  } from "./constants";
import {
  getSubjectsForSection,
  calculateMaxGeneratorPeriodsForSections,
  sortSubjectsByTypeAndName,
  extractDaysFromLevelConfig,
  buildSlots,
  buildBreakSummary,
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
  buildJhsPeriodTimingMap,
  getAllPlacementRules,
  findPlacementRuleForSubject,
  getExactLockedSlotsForSubject,
  isSubjectRestrictedForSlot,
  computeDynamicLastPlacementPlan,
  getTeacherDropdownOptionState,
  getTeacherStreamQualificationTier,
  isSubjectMultiTeacher,
  getSubjectBreakoutStreams,
  selectBreakoutTeachersForSlot,
  doesTeacherMatchSubject,
  buildTeacherBusyMap,
  persistFacultyLoadPercent,
  persistFacultyUnavailablePeriods,
  buildEffectiveTeacherRestrictions,
  upsertDraft,
  getDraftsForScheduleType,
  loadScheduleConfig,
  parseBoundedNumber,
  parseGrade,
  normalizeDays,
  normalizeStringArray,
  compareRecentFirst,
  sanitizeText,
  createCellKey,
  splitCellKey,
  formatSectionDisplayName,
  formatConflictSectionName,
  formatPeriodOrdinalLabel,
  loadJson,
  saveJson,
  formatDateTime,
  getScheduleTypeLabel,
  doesTeacherMatchStream,
  isHomeroomOrAdvisorySubject,
  } from "./scheduleHelpers";
import {
  getSectionsForSchedule,
  normalizeSubjectsList,
  extractTeacherAncillaryTasks,
  normalizeFacultyList,
  generateSchedule,
  evaluateSchedule,
} from "./solverEngine";
import {
  ConfirmationModal,
  GenerationSummaryOverlay,
  Field,
  stickyHeaderCellStyle,
  headerCellStyle,
  gridCellStyle,
  selectStyle,
  ActionButtonLabel,
  GenerateIcon,
  SaveIcon,
  DraftsIcon,
  WarningIcon,
  PublishIcon,
  ExportPdfIcon,
  RefreshIcon,
  RestrictionIcon,
  CheckCircleIcon,
  TeachersCardIcon,
  SectionsCardIcon,
  secondaryActionStyle,
  smallActionStyle,
  cellEditorSelectStyle,
  smallDangerStyle,
  ScheduleDrawerPanel,
  DraftTimetablePreviewModal,
} from "./uiParts";

export {
  getAllPlacementRules,
  findPlacementRuleForSubject,
  getExactLockedSlotsForSubject,
  doesTeacherMatchStream,
  getTeacherStreamQualificationTier,
  isHomeroomOrAdvisorySubject,
  isSubjectMultiTeacher,
  getSubjectBreakoutStreams,
  selectBreakoutTeachersForSlot,
  ScheduleGenerator as ScheduleMaker,
};

export default function ScheduleGenerator({ readOnly = false, hideControls = false, generatorMode = true }) {
  const isGeneratorMode = generatorMode;
  // Track which suggestion to show for each conflict (default or alternative)
  const [conflictSuggestionMode, setConflictSuggestionMode] = useState({});
  // State declarations
  const [scheduleType, setScheduleType] = useState("jhs");
  const [configPanel, setConfigPanel] = useState("jhs");
  const [jhsSessionType, setJhsSessionType] = useState("regular");
  const [shsSessionType, setShsSessionType] = useState("regular");
  const [drafts, setDrafts] = useState(() => loadJson(DRAFTS_STORAGE_KEY, []));
  const [publishedSchedules, setPublishedSchedules] = useState(() => loadJson(PUBLISHED_STORAGE_KEY, {}));
  const [schedule, setSchedule] = useState(null);
  const [activeDrawerTab, setActiveDrawerTab] = useState(null); // null | "drafts" | "conflicts" | "restrictions"
  const showDraftsPanel = activeDrawerTab === "drafts";
  const showConflictsPanel = activeDrawerTab === "conflicts";
  const showRestrictionsModal = activeDrawerTab === "restrictions";
  const setShowDraftsPanel = (val) => setActiveDrawerTab((prev) => ((typeof val === "function" ? val(prev === "drafts") : val) ? "drafts" : null));
  const setShowConflictsPanel = (val) => setActiveDrawerTab((prev) => ((typeof val === "function" ? val(prev === "conflicts") : val) ? "conflicts" : null));
  const setShowRestrictionsModal = (val) => setActiveDrawerTab((prev) => ((typeof val === "function" ? val(prev === "restrictions") : val) ? "restrictions" : null));
  const [previewDraftModal, setPreviewDraftModal] = useState(null);
  const [gridSessionFilter, setGridSessionFilter] = useState("all");
  const [gridGradeFilter, setGridGradeFilter] = useState("all");
  const [gridSectionTypeFilter, setGridSectionTypeFilter] = useState("all");
  const [gridTrackFilter, setGridTrackFilter] = useState("all");
  const [cellEditorDrafts, setCellEditorDrafts] = useState({});
  const [hoveredCellKey, setHoveredCellKey] = useState("");
  const [activeCellKey, setActiveCellKey] = useState("");
  const [cellConflictTooltip, setCellConflictTooltip] = useState({ visible: false, messages: [], x: 0, y: 0 });

  useEffect(() => {
    if (!activeCellKey) return;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setActiveCellKey("");
      }
    };
    const handlePointerDown = (event) => {
      if (!event.target?.closest?.(".sg-grid-cell")) {
        setActiveCellKey("");
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handlePointerDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handlePointerDown);
    };
  }, [activeCellKey]);
  const [teacherRestrictionForm, setTeacherRestrictionForm] = useState(EMPTY_TEACHER_RESTRICTION_FORM);
  const [showTeacherRestrictionEditor, setShowTeacherRestrictionEditor] = useState(false);
  const [subjectRestrictionForm, setSubjectRestrictionForm] = useState(EMPTY_SUBJECT_RESTRICTION_FORM);
  const [showSubjectRestrictionEditor, setShowSubjectRestrictionEditor] = useState(false);
  const [notice, setNotice] = useState({ text: "", type: "success" });
  const [isAutoFixing, setIsAutoFixing] = useState(false);
  const [clearGridModal, setClearGridModal] = useState({ open: false, message: '', onConfirm: null, onCancel: null });
  const [generationSummary, setGenerationSummary] = useState(null);

  function handleClearGrid() {
    if (!schedule) return;
    const activeConfigSnapshot = JSON.parse(JSON.stringify(activeConfig));
    setSchedule((current) =>
      current
        ? {
          ...current,
          config: activeConfigSnapshot,
          assignments: {},
          conflicts: [],
          conflictDetails: [],
          teacherLoadPercent: {},
          updatedAt: new Date().toISOString(),
          status: "unsaved",
        }
        : current
    );
    setCellEditorDrafts({});
    setHoveredCellKey("");
    showNotice("Grid cleared and updated to latest scheduling configurations.", "success");
  }

  const [dataRefreshToken, setDataRefreshToken] = useState(0);
  const [configSaveStatus, setConfigSaveStatus] = useState("saved");
  const configSaveTimerRef = useRef(null);
  const lastAutoLoadedTypeRef = useRef(null);
  const pendingLoadDraftIdRef = useRef(null);

  useEffect(() => {
    const handleSync = () => {
      setDataRefreshToken((prev) => prev + 1);
    };
    window.addEventListener("storage", handleSync);
    window.addEventListener("turotugma:config-updated", handleSync);
    window.addEventListener("turotugma_config_updated", handleSync);
    window.addEventListener("turotugma_subjects_updated", handleSync);
    window.addEventListener("turotugma:faculty-updated", handleSync);
    window.addEventListener("turotugma_faculty_updated", handleSync);
    window.addEventListener("turotugma_sections_updated", handleSync);
    window.addEventListener("turotugma_schedule_configurations_updated", handleSync);
    return () => {
      window.removeEventListener("storage", handleSync);
      window.removeEventListener("turotugma:config-updated", handleSync);
      window.removeEventListener("turotugma_config_updated", handleSync);
      window.removeEventListener("turotugma_subjects_updated", handleSync);
      window.removeEventListener("turotugma:faculty-updated", handleSync);
      window.removeEventListener("turotugma_faculty_updated", handleSync);
      window.removeEventListener("turotugma_sections_updated", handleSync);
      window.removeEventListener("turotugma_schedule_configurations_updated", handleSync);
    };
  }, []);

  const activeConfig = useMemo(() => loadScheduleConfig(), [dataRefreshToken]);
  const config = useMemo(() => {
    if (schedule && schedule.config) {
      return {
        ...schedule.config,
        constraints: {
          ...(schedule.config.constraints || {}),
          ...(activeConfig.constraints || {}),
        },
      };
    }
    return activeConfig;
  }, [schedule, activeConfig]);

  const setConfig = (updater) => {
    const currentConfig = loadScheduleConfig();
    const nextConfig = typeof updater === "function" ? updater(currentConfig) : updater;
    saveJson(CONFIG_STORAGE_KEY, nextConfig);
    if (typeof window !== "undefined") {
      window.dispatchEvent(new Event("turotugma_schedule_configurations_updated"));
    }
    setSchedule((prev) =>
      prev
        ? {
            ...prev,
            config: {
              ...(prev.config || {}),
              constraints: nextConfig?.constraints || {},
            },
          }
        : prev
    );
    setDataRefreshToken((prev) => prev + 1);
  };
  const sectionsRaw = useMemo(() => loadJson(SECTIONS_STORAGE_KEY, null), [dataRefreshToken]);
  const subjectsRaw = useMemo(() => loadJson(SUBJECTS_STORAGE_KEY, []), [dataRefreshToken]);
  const facultyRaw = useMemo(() => loadJson(FACULTY_STORAGE_KEY, []), [dataRefreshToken]);
  const schoolProfileRaw = useMemo(() => loadJson("turotugma_school_profile", {}), [dataRefreshToken]);

  const offeredLevels = schoolProfileRaw?.offeredLevels || "both";

  const filteredScheduleOptions = useMemo(() => {
    if (offeredLevels === "jhs_only") {
      return SCHEDULE_OPTIONS.filter((opt) => opt.value === "jhs");
    }
    if (offeredLevels === "shs_only") {
      return SCHEDULE_OPTIONS.filter((opt) => opt.value.startsWith("shs"));
    }
    return SCHEDULE_OPTIONS;
  }, [offeredLevels]);

  useEffect(() => {
    if (offeredLevels === "shs_only" && scheduleType === "jhs") {
      setScheduleType("shs-first");
    } else if (offeredLevels === "jhs_only" && scheduleType !== "jhs") {
      setScheduleType("jhs");
    }
  }, [offeredLevels, scheduleType]);

  const sections = useMemo(() => getSectionsForSchedule(scheduleType, sectionsRaw), [scheduleType, sectionsRaw]);
  const subjects = useMemo(() => normalizeSubjectsList(subjectsRaw), [subjectsRaw]);
  const faculty = useMemo(() => normalizeFacultyList(facultyRaw), [facultyRaw]);
  const slots = useMemo(
    () => buildSlots(scheduleType, config, { deriveJhsPeriods: isGeneratorMode, subjects }),
    [config, isGeneratorMode, scheduleType, subjects]
  );
  const breakSummary = useMemo(() => buildBreakSummary(scheduleType, config), [scheduleType, config]);
  const isJhsSchedule = scheduleType === "jhs";
  const levelConfig = isJhsSchedule ? config.jhs : config.shs;

  const { regularDays, shortenedDays, daySequence } = useMemo(() => {
    return extractDaysFromLevelConfig(levelConfig);
  }, [levelConfig]);

  const baseDaysSequence = useMemo(() => (daySequence.length ? daySequence : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"]), [daySequence]);

  const generatorDays = useMemo(() => {
    if (gridSessionFilter === "regular") {
      return regularDays.filter((d) => baseDaysSequence.includes(d));
    }
    if (gridSessionFilter === "shortened") {
      return shortenedDays.filter((d) => baseDaysSequence.includes(d));
    }
    return baseDaysSequence;
  }, [baseDaysSequence, gridSessionFilter, regularDays, shortenedDays]);

  const activeRegularDays = useMemo(
    () => regularDays.filter((d) => baseDaysSequence.includes(d)),
    [regularDays, baseDaysSequence]
  );
  const activeShortenedDays = useMemo(
    () => shortenedDays.filter((d) => baseDaysSequence.includes(d)),
    [shortenedDays, baseDaysSequence]
  );

  const hasDualSessions = useMemo(() => {
    if (gridSessionFilter !== "all") return false;
    return activeRegularDays.length > 0 && activeShortenedDays.length > 0;
  }, [gridSessionFilter, activeRegularDays, activeShortenedDays]);
  const regularDaysLabel = useMemo(() => formatDayGroupLabel(activeRegularDays), [activeRegularDays]);
  const shortenedDaysLabel = useMemo(() => formatDayGroupLabel(activeShortenedDays), [activeShortenedDays]);

  const regularPeriodMinutes = useMemo(() => {
    return (
      Number(levelConfig?.sessions?.regular?.duration) ||
      Number(levelConfig?.periodMinutes?.regular) ||
      (scheduleType === "jhs" ? 60 : 50)
    );
  }, [levelConfig, scheduleType]);

  const shortenedPeriodMinutes = useMemo(() => {
    return (
      Number(levelConfig?.sessions?.shortened?.duration) ||
      Number(levelConfig?.periodMinutes?.shortened) ||
      45
    );
  }, [levelConfig]);

  const scheduleBellAudit = useMemo(() => {
    const lvlKey = isJhsSchedule ? "jhs" : "shs";
    const bellInfo = extractBellInfoFromLevelConfig(levelConfig, lvlKey);
    return auditSubjectsCatalogAgainstBell(subjects, bellInfo, lvlKey);
  }, [levelConfig, isJhsSchedule, subjects]);

  const handleQuickSyncSubjectsToBell = () => {
    if (typeof window === "undefined") return;
    try {
      const lvlKey = isJhsSchedule ? "jhs" : "shs";
      const bellInfo = extractBellInfoFromLevelConfig(levelConfig, lvlKey);
      const { updatedSubjects, updatedCount, bumpedCount, optimizedCount } = syncSubjectsArrayToBell(
        subjects,
        bellInfo,
        lvlKey,
        "both"
      );
      saveJson(SUBJECTS_STORAGE_KEY, updatedSubjects);
      window.dispatchEvent(new CustomEvent("turotugma_subjects_updated", { detail: updatedSubjects }));
      window.dispatchEvent(new Event("turotugma:subjects-updated"));
      setDataRefreshToken((c) => c + 1);
      const parts = [];
      if (bumpedCount > 0) parts.push(`bumped ${bumpedCount} shortfall(s)`);
      if (optimizedCount > 0) parts.push(`optimized ${optimizedCount} over-allocated`);
      showNotice(
        `Synced ${updatedCount} ${lvlKey.toUpperCase()} subject(s) to ${bellInfo.bellSummaryLabel}${parts.length ? ` (${parts.join(", ")})` : ""}.`,
        "success"
      );
    } catch (err) {
      showNotice("Could not sync subjects to bell configuration.", "error");
    }
  };

  const regularTimingMap = useMemo(() => {
    const totalMaxRequiredPeriods = calculateMaxGeneratorPeriodsForSections(sections, subjects, scheduleType);
    const activeDaysCount = daySequence.length || 5;
    const sectionMaxPeriods = (isGeneratorMode && activeDaysCount > 0 && totalMaxRequiredPeriods > 0)
      ? Math.ceil(totalMaxRequiredPeriods / activeDaysCount)
      : 0;

    return buildJhsPeriodTimingMap(levelConfig, "regular", {
      deriveJhsPeriods: isGeneratorMode,
      periodMinutes: regularPeriodMinutes,
      sectionMaxPeriods,
      subjects,
      scheduleType,
    });
  }, [levelConfig, isGeneratorMode, daySequence.length, sections, subjects, scheduleType, regularPeriodMinutes]);

  const shortenedTimingMap = useMemo(() => {
    const totalMaxRequiredPeriods = calculateMaxGeneratorPeriodsForSections(sections, subjects, scheduleType);
    const activeDaysCount = daySequence.length || 5;
    const sectionMaxPeriods = (isGeneratorMode && activeDaysCount > 0 && totalMaxRequiredPeriods > 0)
      ? Math.ceil(totalMaxRequiredPeriods / activeDaysCount)
      : 0;

    return buildJhsPeriodTimingMap(levelConfig, "shortened", {
      deriveJhsPeriods: isGeneratorMode,
      periodMinutes: shortenedPeriodMinutes,
      sectionMaxPeriods,
      subjects,
      scheduleType,
    });
  }, [levelConfig, isGeneratorMode, daySequence.length, sections, subjects, scheduleType, shortenedPeriodMinutes]);

  const generatorPeriods = useMemo(() => {
    let maxPeriods = Math.max(regularTimingMap.size || 0, shortenedTimingMap.size || 0, 1);
    if (gridSessionFilter === "regular" && regularTimingMap.size > 0) {
      maxPeriods = regularTimingMap.size;
    } else if (gridSessionFilter === "shortened" && shortenedTimingMap.size > 0) {
      maxPeriods = shortenedTimingMap.size;
    }
    maxPeriods = Math.min(maxPeriods, 10);

    const periodsList = [];
    for (let p = 1; p <= maxPeriods; p++) {
      const reg = regularTimingMap.get(p);
      const short = shortenedTimingMap.get(p);

      let start = reg?.start || short?.start || "";
      let end = reg?.end || short?.end || "";

      if (gridSessionFilter === "shortened") {
        start = short?.start || reg?.start || "";
        end = short?.end || reg?.end || "";
      } else if (gridSessionFilter === "regular") {
        start = reg?.start || short?.start || "";
        end = reg?.end || short?.end || "";
      }

      periodsList.push({
        period: p,
        regularStart: reg?.start || "",
        regularEnd: reg?.end || "",
        shortenedStart: short?.start || "",
        shortenedEnd: short?.end || "",
        start,
        end,
      });
    }
    return periodsList;
  }, [regularTimingMap, shortenedTimingMap, gridSessionFilter]);

  const sessionDaysLookup = useMemo(() => {
    const levelConfig = isJhsSchedule ? config.jhs : config.shs;
    const { regularDays, shortenedDays, daySequence } = extractDaysFromLevelConfig(levelConfig);
    const active = daySequence.length ? daySequence : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
    if (gridSessionFilter === "regular") return new Set(regularDays.filter((d) => active.includes(d)));
    if (gridSessionFilter === "shortened") return new Set(shortenedDays.filter((d) => active.includes(d)));
    return new Set(active);
  }, [config.jhs, config.shs, gridSessionFilter, isJhsSchedule]);

  const visibleSlots = useMemo(() => {
    if (!sessionDaysLookup || sessionDaysLookup.size === 0) {
      return slots;
    }

    return slots.filter((slot) => sessionDaysLookup.has(slot.day));
  }, [slots, sessionDaysLookup]);
  const gridGradeOptions = useMemo(
    () => Array.from(new Set(sections.map((section) => String(section.grade)).filter(Boolean))).sort((left, right) => Number(left) - Number(right)),
    [sections]
  );
  const jhsSectionTypeOptions = useMemo(
    () => Array.from(new Set(sections.map((section) => sanitizeText(section.classification) || "Regular").filter(Boolean))).sort((left, right) => left.localeCompare(right)),
    [sections]
  );
  const shsTrackOptions = useMemo(
    () => Array.from(new Set(sections.map((section) => sanitizeText(section.track).toUpperCase()).filter(Boolean))).sort((left, right) => left.localeCompare(right)),
    [sections]
  );
  const visibleSections = useMemo(() => {
    return sections.filter((section) => {
      const sectionGrade = Number(section.grade);
      const isShsSection = section.level === "shs" || sectionGrade >= 11;
      const isJhsSection = section.level === "jhs" || (sectionGrade >= 7 && sectionGrade <= 10) || (!section.level && !sectionGrade);

      if (isJhsSchedule && isShsSection) {
        return false;
      }
      if (!isJhsSchedule && isJhsSection && !isShsSection) {
        return false;
      }

      if (gridGradeFilter !== "all" && String(section.grade) !== gridGradeFilter) {
        return false;
      }

      if (isJhsSchedule) {
        if (gridSectionTypeFilter !== "all") {
          const sectionType = sanitizeText(section.classification) || "Regular";
          if (sectionType !== gridSectionTypeFilter) {
            return false;
          }
        }

        return true;
      }

      if (gridTrackFilter !== "all") {
        const sectionTrack = sanitizeText(section.track).toUpperCase();
        if (sectionTrack !== gridTrackFilter) {
          return false;
        }
      }

      return true;
    });
  }, [sections, gridGradeFilter, isJhsSchedule, gridSectionTypeFilter, gridTrackFilter]);
  const allSlotOptions = useMemo(() => {
    const labels = [
      ...buildSlots("jhs", config, { deriveJhsPeriods: isGeneratorMode, subjects }),
      ...buildSlots("shs-term1", config, { deriveJhsPeriods: isGeneratorMode }),
      ...buildSlots("shs-first", config, { deriveJhsPeriods: isGeneratorMode }),
    ];

    const deduped = new Map();
    labels.forEach((slot) => {
      if (!deduped.has(slot.label)) {
        deduped.set(slot.label, slot);
      }
    });

    return Array.from(deduped.values());
  }, [config, isGeneratorMode, subjects]);
  const allPeriodLabels = useMemo(() => allSlotOptions.map((slot) => slot.label), [allSlotOptions]);
  const slotsById = useMemo(() => {
    const map = new Map();
    slots.forEach((slot) => {
      map.set(slot.id, slot);
    });
    return map;
  }, [slots]);

  const sectionsById = useMemo(() => {
    const map = new Map();
    sections.forEach((section) => {
      map.set(section.id, section);
    });
    return map;
  }, [sections]);

  const subjectsById = useMemo(() => {
    const map = new Map();
    subjects.forEach((subject) => {
      map.set(subject.id, subject);
    });
    return map;
  }, [subjects]);

  const facultyById = useMemo(() => {
    const map = new Map();
    faculty.forEach((teacher) => {
      map.set(teacher.id, teacher);
    });
    return map;
  }, [faculty]);

  const teacherRestrictionOptions = useMemo(
    () =>
      faculty
        .filter((teacher) => teacher.active !== false)
        .map((teacher) => ({
          id: teacher.id,
          name: teacher.name,
          label: teacher.name,
          ancillaryAssignments: extractTeacherAncillaryTasks(teacher),
        })),
    [faculty]
  );
  const effectiveTeacherRestrictions = useMemo(
    () => buildEffectiveTeacherRestrictions(config.constraints.teacherRestrictions, faculty),
    [config.constraints.teacherRestrictions, faculty]
  );
  const subjectRestrictionsForDisplay = useMemo(
    () =>
      [...(config.constraints.subjectRestrictions || [])]
        .filter((entry) => {
          const id = sanitizeText(entry?.subjectId);
          return id && subjectsById.has(id);
        })
        .map((entry) => {
          const liveSub = subjectsById.get(sanitizeText(entry.subjectId));
          return {
            ...entry,
            subjectName: liveSub?.subjectName || entry.subjectName || entry.subjectId,
            subjectCode: liveSub?.subjectCode || entry.subjectCode || "",
            gradeLevel: liveSub?.gradeLevel || entry.gradeLevel || "",
          };
        })
        .sort((left, right) => compareRecentFirst(left?.updatedAt, right?.updatedAt)),
    [config.constraints.subjectRestrictions, subjectsById]
  );
  const ancillaryTaskOptions = useMemo(() => {
    const tasks = teacherRestrictionOptions
      .flatMap((teacher) => teacher.ancillaryAssignments || [])
      .map((item) => sanitizeText(item))
      .filter(Boolean);

    return Array.from(new Set(tasks)).sort((left, right) => left.localeCompare(right));
  }, [teacherRestrictionOptions]);
  const restrictionPeriodOptions = useMemo(() => {
    const highestPeriod = allSlotOptions.reduce((maxPeriod, slot) => {
      const period = Number.parseInt(String(slot?.period ?? ""), 10);
      if (!Number.isFinite(period)) {
        return maxPeriod;
      }

      return Math.max(maxPeriod, period);
    }, 0);

    const isAutomated = (config?.jhs?.periodStructureMode || config?.jhs?.periodCalculationMode || "automated") === "automated";
    const manualDefault = Number(config?.jhs?.sessions?.regular?.manualPeriodCount || config?.jhs?.periods?.regular || 8);
    const totalPeriods = highestPeriod > 0 ? highestPeriod : (isAutomated ? 8 : Math.max(1, Math.min(10, manualDefault)));

    return Array.from({ length: totalPeriods }, (_, index) => formatPeriodOrdinalLabel({ period: index + 1 }));
  }, [allSlotOptions, config]);
  const subjectRestrictionOptions = useMemo(
    () =>
      sortSubjectsByTypeAndName(subjects).map((subject) => ({
        id: subject.id,
        name: subject.subjectName,
        subjectName: subject.subjectName,
        code: subject.subjectCode,
        subjectCode: subject.subjectCode,
        gradeLevel: subject.gradeLevel,
        label: subject.subjectName,
      })),
    [subjects]
  );

  const activeTeachers = useMemo(() => faculty.filter((teacher) => teacher.active !== false), [faculty]);
  const activeTeachersForSchedule = useMemo(() => {
    const relevantGrades = scheduleType === "jhs" ? [7, 8, 9, 10] : [11, 12];

    return activeTeachers.filter((teacher) =>
      teacher.gradeLevelAssignments.some((gradeLabel) => {
        const grade = parseGrade(gradeLabel);
        return grade !== null && relevantGrades.includes(grade);
      })
    );
  }, [activeTeachers, scheduleType]);

  const draftsForCurrentSchedule = useMemo(
    () => getDraftsForScheduleType(drafts, scheduleType),
    [drafts, scheduleType]
  );

  const scheduleStatusLabel = useMemo(() => {
    if (schedule) {
      if (schedule.status === "published") return "Published";
      if (schedule.status === "draft") return "Draft Saved";
      if (schedule.status === "unsaved") return "Draft (Unsaved)";
      // fallback for legacy or missing status
      if (publishedSchedules?.[scheduleType] && publishedSchedules[scheduleType].id === schedule.id) return "Published";
      if (draftsForCurrentSchedule.some((d) => d.id === schedule.id)) return "Draft Saved";
      return "Draft (Unsaved)";
    }
    return "Not Generated";
  }, [schedule, publishedSchedules, scheduleType, draftsForCurrentSchedule]);

  const hasAssignments = useMemo(() => {
    return Boolean(schedule?.assignments && Object.keys(schedule.assignments).length > 0);
  }, [schedule?.assignments]);

  const effectiveAssignmentsForDisplay = useMemo(() => {
    if (!schedule) return {};
    const merged = { ...(schedule.assignments || {}) };
    Object.entries(cellEditorDrafts || {}).forEach(([cellKey, draft]) => {
      if (!draft || (!draft.subjectId && !draft.teacherId)) {
        delete merged[cellKey];
      } else if (draft.subjectId && draft.teacherId) {
        const prevCell = merged[cellKey] || {};
        merged[cellKey] = {
          ...prevCell,
          subjectId: draft.subjectId,
          teacherId: draft.teacherId,
          coTeacherIds: draft.coTeacherIds !== undefined ? draft.coTeacherIds : prevCell.coTeacherIds,
          breakoutAssignments:
            draft.breakoutAssignments !== undefined ? draft.breakoutAssignments : prevCell.breakoutAssignments,
          breakoutNote: draft.breakoutNote !== undefined ? draft.breakoutNote : prevCell.breakoutNote,
          source: "draft",
          updatedAt: new Date().toISOString(),
        };
      }
    });
    return merged;
  }, [schedule, cellEditorDrafts]);

  const siblingSchedulesForCurrentLevel = useMemo(() => {
    if (offeredLevels !== "both") return [];
    const byType = new Map();
    const recordIfSibling = (sched, updatedAt) => {
      if (!sched || !sched.assignments || !sched.scheduleType || sched.scheduleType === scheduleType) return;
      const isShsCurrent = String(scheduleType).startsWith("shs");
      const isShsCandidate = String(sched.scheduleType).startsWith("shs");
      // Pair JHS with SHS schedules (avoid colliding SHS term1 against SHS first unless different level)
      if (isShsCurrent === isShsCandidate) return;
      const ts = new Date(updatedAt || sched.updatedAt || sched.publishedAt || 0).getTime();
      const prev = byType.get(sched.scheduleType);
      if (!prev || ts > prev.ts) {
        byType.set(sched.scheduleType, { sched, ts });
      }
    };

    Object.values(publishedSchedules || {}).forEach((sched) => {
      recordIfSibling(sched, sched?.updatedAt || sched?.publishedAt);
    });
    (Array.isArray(drafts) ? drafts : []).forEach((d) => {
      const sched = d?.schedule || d;
      recordIfSibling(sched, d?.updatedAt || sched?.updatedAt);
    });
    return Array.from(byType.values()).map((entry) => entry.sched);
  }, [offeredLevels, publishedSchedules, drafts, scheduleType]);

  const evaluationForDisplay = useMemo(() => {
    if (!schedule || !hasAssignments) {
      return { conflicts: [], conflictDetails: [], teacherLoadPercent: {} };
    }

    return evaluateSchedule({
      assignments: effectiveAssignmentsForDisplay,
      sections,
      slots,
      subjects,
      teachers: activeTeachers,
      scheduleType,
      config,
      siblingSchedules: siblingSchedulesForCurrentLevel,
    });
  }, [schedule, hasAssignments, effectiveAssignmentsForDisplay, sections, slots, subjects, activeTeachers, scheduleType, config, siblingSchedulesForCurrentLevel]);

  const conflictDetailsForDisplay = useMemo(() => {
    if (!schedule || !hasAssignments) {
      return [];
    }
    return evaluationForDisplay.conflictDetails || [];
  }, [schedule, hasAssignments, evaluationForDisplay]);

  const conflictsForDisplay = useMemo(() => {
    if (!schedule || !hasAssignments) {
      return [];
    }
    return evaluationForDisplay.conflicts || [];
  }, [schedule, hasAssignments, evaluationForDisplay]);

  const conflictCount = conflictsForDisplay.length;
  const hasPublishBlockingConflicts = conflictCount > 0;

  const conflictMessagesByCell = useMemo(() => {
    const map = new Map();

    conflictDetailsForDisplay.forEach((entry) => {
      const message = sanitizeText(entry?.message);
      const cellKeys = Array.isArray(entry?.cellKeys) ? entry.cellKeys : [];

      if (!message || cellKeys.length === 0) {
        return;
      }

      cellKeys.forEach((cellKey) => {
        const normalizedCellKey = sanitizeText(cellKey);
        if (!normalizedCellKey) {
          return;
        }

        const existing = map.get(normalizedCellKey) || [];
        if (!existing.includes(message)) {
          map.set(normalizedCellKey, [...existing, message]);
        }
      });
    });

    return map;
  }, [conflictDetailsForDisplay]);

  const subjectChecklistMetrics = useMemo(() => {
    if (!schedule) {
      return { totalRequired: 0, totalAssigned: 0, percentage: 100, incompleteCount: 0, isComplete: true };
    }
    return computeSubjectDistributionMetrics({
      sections,
      subjects,
      scheduleType,
      assignments: effectiveAssignmentsForDisplay,
      subjectsById,
      slots,
      facultyById,
      conflictMessagesByCell,
    });
  }, [schedule, sections, subjects, scheduleType, effectiveAssignmentsForDisplay, subjectsById, slots, facultyById, conflictMessagesByCell]);

  const assignmentValidationSummary = useMemo(() => {
    const assignedKeys = Object.keys(schedule?.assignments || {});
    const invalidAssignedSaved = assignedKeys.filter((cellKey) => (conflictMessagesByCell.get(cellKey) || []).length > 0).length;
    const pendingInvalidCellKeys = Object.entries(cellEditorDrafts || {}).reduce((accumulator, [cellKey, draft]) => {
      const assignment = schedule?.assignments?.[cellKey];
      if (assignment) {
        return accumulator;
      }

      const draftSubjId = sanitizeText(draft?.subjectId);
      if (!draftSubjId) {
        return accumulator;
      }

      const draftSubj = subjectsById.get(draftSubjId);
      if (draftSubj && isSubjectMultiTeacher(draftSubj)) {
        const reqCount = getSubjectBreakoutStreams(draftSubj, config).length;
        const assignedValid = Array.isArray(draft?.breakoutAssignments)
          ? new Set(draft.breakoutAssignments.map((b) => sanitizeText(b?.teacherId)).filter(Boolean)).size
          : sanitizeText(draft?.teacherId)
          ? 1
          : 0;
        if (assignedValid < reqCount) {
          accumulator.add(cellKey);
        }
      } else if (!sanitizeText(draft?.teacherId)) {
        accumulator.add(cellKey);
      }

      return accumulator;
    }, new Set());

    const unassignedConflictCellKeys = Array.from(conflictMessagesByCell.keys()).filter((cellKey) => {
      const assignment = schedule?.assignments?.[cellKey];
      return !assignment && !pendingInvalidCellKeys.has(cellKey);
    });

    const pendingInvalid = pendingInvalidCellKeys.size;
    const invalidAssigned = invalidAssignedSaved + pendingInvalid + unassignedConflictCellKeys.length;
    const totalAssigned = assignedKeys.length + pendingInvalid + unassignedConflictCellKeys.length;
    const validAssigned = Math.max(0, totalAssigned - invalidAssigned);
    const totalRequired = sections.reduce(
      (sectionCount, section) =>
        sectionCount +
        slots.reduce(
          (slotCount, slot) => slotCount + (isSlotValidForSection(section, slot, scheduleType, config) ? 1 : 0),
          0
        ),
      0
    );

    return {
      totalAssigned,
      validAssigned,
      invalidAssigned,
      totalRequired,
    };
  }, [schedule?.assignments, conflictMessagesByCell, cellEditorDrafts, subjectsById, sections, slots, scheduleType, config]);

  const teacherBusyBySlot = useMemo(
    () => buildTeacherBusyMap(schedule?.assignments || {}, sectionsById, slotsById),
    [schedule?.assignments, sectionsById, slotsById]
  );

  const capacityIssues = useMemo(() => {
    if (!sections || !slots || !subjects) return [];
    const issues = [];
    for (const sec of sections) {
      const secSlots = slots.filter((s) => isSlotValidForSection(sec, s, scheduleType, config));
      const secSubjs = getSubjectsForSection(sec, subjects, scheduleType);
      const totalReq = secSubjs.reduce(
        (sum, sub) => sum + parseBoundedNumber(sub?.classesPerWeek, 1, 12, 4),
        0
      );
      if (totalReq > secSlots.length) {
        issues.push({
          section: sec,
          sectionName: formatConflictSectionName(sec),
          totalRequired: totalReq,
          availableSlots: secSlots.length,
          deficit: totalReq - secSlots.length,
        });
      }
    }
    return issues;
  }, [sections, slots, subjects, scheduleType, config]);

  const handleQuickIncreasePeriods = () => {
    const currentConfig = loadScheduleConfig();
    const nextConfig = JSON.parse(JSON.stringify(currentConfig || DEFAULT_CONFIG));
    const targetLevel = scheduleType === "jhs" ? "jhs" : "shs";
    if (!nextConfig[targetLevel]) nextConfig[targetLevel] = {};
    if (!nextConfig[targetLevel].sessions) nextConfig[targetLevel].sessions = {};
    if (!nextConfig[targetLevel].sessions.regular) nextConfig[targetLevel].sessions.regular = {};
    if (!nextConfig[targetLevel].sessions.shortened) nextConfig[targetLevel].sessions.shortened = {};

    const maxDemanded = (capacityIssues || []).reduce((max, i) => Math.max(max, i.totalRequired), 45);
    const regularDaysCount = (nextConfig[targetLevel]?.regularDays || ["Monday", "Tuesday", "Wednesday", "Thursday"]).length || 4;
    const shortenedDaysCount = (nextConfig[targetLevel]?.shortenedDays || ["Friday"]).length || 1;
    const totalDaysCount = regularDaysCount + shortenedDaysCount || 5;
    const targetPeriodPerDay = Math.max(9, Math.ceil(maxDemanded / totalDaysCount));

    nextConfig[targetLevel].sessions.regular.manualPeriodCount = targetPeriodPerDay;
    nextConfig[targetLevel].sessions.shortened.manualPeriodCount = targetPeriodPerDay;
    nextConfig[targetLevel].periods = {
      regular: targetPeriodPerDay,
      special: targetPeriodPerDay,
      shortened: targetPeriodPerDay,
      default: targetPeriodPerDay,
    };
    nextConfig[targetLevel].manualPeriodCount = targetPeriodPerDay;
    nextConfig[targetLevel].periodStructureMode = "configured";
    nextConfig[targetLevel].periodCalculationMode = "manual";

    saveJson(CONFIG_STORAGE_KEY, nextConfig);
    saveJson("turotugma_schedule_configurations", nextConfig);
    window.dispatchEvent(new Event("turotugma_schedule_configurations_updated"));
    setDataRefreshToken((prev) => prev + 1);

    const updatedSlots = buildSlots(scheduleType, nextConfig, { deriveJhsPeriods: isGeneratorMode, subjects });

    const autoSchedule = generateSchedule({
      scheduleType,
      sections,
      slots: updatedSlots,
      subjects,
      activeTeachers,
      config: nextConfig,
    });

    autoSchedule.config = nextConfig;
    autoSchedule.status = "unsaved";
    setSchedule(autoSchedule);
    setCellEditorDrafts({});
    setHoveredCellKey("");

    const remainingConflicts = autoSchedule.conflicts.length;
    if (remainingConflicts > 0) {
      showNotice(`Expanded to ${targetPeriodPerDay} periods/day (${targetPeriodPerDay * totalDaysCount} slots). Remaining conflicts: ${remainingConflicts}.`, "info");
    } else {
      showNotice(`Timetable capacity successfully expanded to ${targetPeriodPerDay} periods/day (${targetPeriodPerDay * totalDaysCount} slots)! All subjects scheduled with 0 conflicts.`, "success");
    }
  };

  const handleSaveSpaSettings = (newSpaSettings) => {
    const currentConfig = loadScheduleConfig();
    const nextConfig = {
      ...currentConfig,
      spaSettings: newSpaSettings,
    };
    saveJson(CONFIG_STORAGE_KEY, nextConfig);
    saveJson("turotugma_schedule_configurations", nextConfig);
    window.dispatchEvent(new Event("turotugma_schedule_configurations_updated"));
    setDataRefreshToken((prev) => prev + 1);
    showNotice(`SPA configuration saved: ${newSpaSettings.specializations?.length || 3} specializations active.`, "success");
  };

  useEffect(() => {
    if (pendingLoadDraftIdRef.current) {
      pendingLoadDraftIdRef.current = null;
      lastAutoLoadedTypeRef.current = scheduleType;
      return;
    }

    if (lastAutoLoadedTypeRef.current === scheduleType) {
      return;
    }
    lastAutoLoadedTypeRef.current = scheduleType;

    // Auto-select the most recent schedule (draft or published) only on mount / explicit scheduleType switch
    const draftsForType = getDraftsForScheduleType(drafts, scheduleType);
    const publishedForType = publishedSchedules?.[scheduleType] || null;
    let mostRecent = null;
    if (draftsForType.length > 0 && publishedForType) {
      const draftDate = new Date(draftsForType[0].schedule?.updatedAt || draftsForType[0].updatedAt || 0).getTime();
      const publishedDate = new Date(publishedForType.updatedAt || publishedForType.publishedAt || 0).getTime();
      if (draftDate >= publishedDate) {
        const draftObj = draftsForType[0];
        const isPub = draftObj.status === "published" || draftObj.schedule?.status === "published" || publishedForType.id === draftObj.id;
        mostRecent = {
          ...draftObj.schedule,
          id: draftObj.id,
          status: isPub ? "published" : "draft",
          config: draftObj.schedule?.config || draftObj.config || JSON.parse(JSON.stringify(activeConfig)),
        };
      } else {
        mostRecent = {
          ...publishedForType,
          status: "published",
          config: publishedForType.config || JSON.parse(JSON.stringify(activeConfig)),
        };
      }
    } else if (draftsForType.length > 0) {
      const draftObj = draftsForType[0];
      const isPub = draftObj.status === "published" || draftObj.schedule?.status === "published";
      mostRecent = {
        ...draftObj.schedule,
        id: draftObj.id,
        status: isPub ? "published" : "draft",
        config: draftObj.schedule?.config || draftObj.config || JSON.parse(JSON.stringify(activeConfig)),
      };
    } else if (publishedForType) {
      mostRecent = {
        ...publishedForType,
        status: "published",
        config: publishedForType.config || JSON.parse(JSON.stringify(activeConfig)),
      };
    }
    setSchedule(mostRecent);
    setCellEditorDrafts({});
    setHoveredCellKey("");
    setShowDraftsPanel(false);
    setGridSessionFilter("all");
    setGridGradeFilter("all");
    setGridSectionTypeFilter("all");
    setGridTrackFilter("all");
  }, [scheduleType]);

  useEffect(() => {
    setConfigSaveStatus("saved");
    // Master configuration is managed centrally via School Profile & Settings

    const allLabels = [
      ...buildSlots("jhs", config, { deriveJhsPeriods: isGeneratorMode }),
      ...buildSlots("shs-term1", config, { deriveJhsPeriods: isGeneratorMode }),
      ...buildSlots("shs-first", config, { deriveJhsPeriods: isGeneratorMode }),
    ].map((slot) => slot.label);

    const dedupedLabels = Array.from(new Set(allLabels));
    saveJson(SCHEDULE_PERIODS_KEY, dedupedLabels);

    if (configSaveTimerRef.current) {
      window.clearTimeout(configSaveTimerRef.current);
    }

    configSaveTimerRef.current = window.setTimeout(() => {
      setConfigSaveStatus("saved");
    }, 1000);

    return () => {
      if (configSaveTimerRef.current) {
        window.clearTimeout(configSaveTimerRef.current);
      }
    };
  }, [config]);

  const clearNotice = () => {
    window.clearTimeout(window.__turotugmaScheduleNoticeTimer);
    setNotice({ text: "", type: "success" });
  };

  const showNotice = (text, type = "success") => {
    setNotice({ text, type });
    window.clearTimeout(window.__turotugmaScheduleNoticeTimer);
    const durationMs = type === "error" || type === "info" ? 6000 : 4500;
    window.__turotugmaScheduleNoticeTimer = window.setTimeout(() => {
      setNotice({ text: "", type: "success" });
    }, durationMs);
  };

  const handleSessionDayToggle = (level, sessionType, day) => {
    setConfig((prev) => {
      const current = level === "jhs" ? prev.jhs : prev.shs;
      const activeKey = sessionType === "regular" ? "regularDays" : "shortenedDays";
      const otherKey = sessionType === "regular" ? "shortenedDays" : "regularDays";
      const hasDay = current[activeKey].includes(day);

      const nextActiveDays = hasDay ? current[activeKey].filter((item) => item !== day) : [...current[activeKey], day];
      const sanitizedActiveDays = DAYS.filter((item) => nextActiveDays.includes(item));
      const baseOtherDays = normalizeDays(current[otherKey]);
      const nextOtherDays = hasDay
        ? baseOtherDays
        : baseOtherDays.filter((item) => item !== day);

      const nextLevelConfig = {
        ...current,
        [activeKey]: sanitizedActiveDays,
        [otherKey]: nextOtherDays,
      };

      if (level === "jhs") {
        return { ...prev, jhs: nextLevelConfig };
      }

      return { ...prev, shs: nextLevelConfig };
    });
  };

  const addTeacherRestriction = () => {
    const now = new Date().toISOString();
    const periodLabels = normalizeStringArray(teacherRestrictionForm.periodLabels);
    if (periodLabels.length === 0) {
      showNotice("Select at least one restricted period.", "error");
      return;
    }

    const targetType = sanitizeText(teacherRestrictionForm.targetType);
    let targetTeachers = [];

    if (targetType === "specific-teacher") {
      const selectedTeacher = teacherRestrictionOptions.find((item) => item.id === teacherRestrictionForm.teacherId);

      if (!selectedTeacher) {
        showNotice("Select a teacher first.", "error");
        return;
      }

      targetTeachers = [selectedTeacher];
    } else if (targetType === "all-with-ancillary") {
      targetTeachers = teacherRestrictionOptions.filter((item) => (item.ancillaryAssignments || []).length > 0);
      if (targetTeachers.length === 0) {
        showNotice("No active teachers with ancillary tasks found.", "error");
        return;
      }
    } else if (targetType === "ancillary-task") {
      const selectedTask = sanitizeText(teacherRestrictionForm.ancillaryTask).toLowerCase();
      if (!selectedTask) {
        showNotice("Choose an ancillary task first.", "error");
        return;
      }

      targetTeachers = teacherRestrictionOptions.filter((item) =>
        (item.ancillaryAssignments || []).some((task) => {
          const cleanTask = sanitizeText(task).toLowerCase();
          return cleanTask === selectedTask || cleanTask.includes(selectedTask) || selectedTask.includes(cleanTask);
        })
      );

      if (targetTeachers.length === 0) {
        showNotice(`No active teachers found with ancillary task "${teacherRestrictionForm.ancillaryTask}".`, "error");
        return;
      }
    } else {
      showNotice("Select who to restrict.", "error");
      return;
    }

    setConfig((prev) => {
      const existing = Array.isArray(prev.constraints.teacherRestrictions) ? prev.constraints.teacherRestrictions : [];
      const targetIds = new Set(targetTeachers.map((teacher) => teacher.id));
      const others = existing.filter((item) => !targetIds.has(item.teacherId));
      const nextEntries = targetTeachers.map((teacher) => ({
        teacherId: teacher.id,
        teacherName: teacher.name || "Teacher",
        periodLabels,
        updatedAt: now,
      }));

      return {
        ...prev,
        constraints: {
          ...prev.constraints,
          teacherRestrictions: [...nextEntries, ...others],
        },
      };
    });

    persistFacultyUnavailablePeriods(
      targetTeachers.reduce((accumulator, teacher) => {
        accumulator[teacher.id] = periodLabels;
        return accumulator;
      }, {})
    );
    setDataRefreshToken((current) => current + 1);

    setTeacherRestrictionForm(EMPTY_TEACHER_RESTRICTION_FORM);
    setShowTeacherRestrictionEditor(false);
    showNotice(`Saved restriction for ${targetTeachers.length} teacher(s).`, "success");
  };

  const removeTeacherRestriction = (teacherId) => {
    const normalizedTeacherId = sanitizeText(teacherId);
    if (!normalizedTeacherId) {
      showNotice("Teacher restriction could not be removed.", "error");
      return;
    }

    setConfig((prev) => ({
      ...prev,
      constraints: {
        ...prev.constraints,
        teacherRestrictions: (prev.constraints.teacherRestrictions || []).filter(
          (item) => sanitizeText(item.teacherId) !== normalizedTeacherId
        ),
      },
    }));

    persistFacultyUnavailablePeriods({ [normalizedTeacherId]: [] });
    setDataRefreshToken((current) => current + 1);

    showNotice("Teacher restriction removed.", "success");
  };

  const addSubjectRestriction = () => {
    const now = new Date().toISOString();
    const periodLabels = normalizeStringArray(subjectRestrictionForm.periodLabels);
    if (periodLabels.length === 0) {
      showNotice("Select at least one restricted period.", "error");
      return;
    }

    const query = sanitizeText(subjectRestrictionForm.subjectQuery).toLowerCase();
    const selectedSubject =
      subjectRestrictionOptions.find((item) => item.id === subjectRestrictionForm.subjectId) ||
      subjectRestrictionOptions.find(
        (item) => item.label.toLowerCase() === query || sanitizeText(item.name).toLowerCase() === query
      );

    if (!selectedSubject) {
      showNotice("Select or enter a valid subject.", "error");
      return;
    }

    const reason = sanitizeText(subjectRestrictionForm.reason);

    setConfig((prev) => {
      const existing = Array.isArray(prev.constraints.subjectRestrictions) ? prev.constraints.subjectRestrictions : [];
      const nextEntry = {
        subjectId: selectedSubject.id,
        subjectName: selectedSubject.name || "Subject",
        subjectCode: selectedSubject.code || "",
        periodLabels,
        reason,
        updatedAt: now,
      };

      const others = existing.filter((item) => item.subjectId !== nextEntry.subjectId);

      return {
        ...prev,
        constraints: {
          ...prev.constraints,
          subjectRestrictions: [nextEntry, ...others],
        },
      };
    });

    setSubjectRestrictionForm(EMPTY_SUBJECT_RESTRICTION_FORM);
    setShowSubjectRestrictionEditor(false);
    showNotice("Subject restriction added.", "success");
  };

  const removeSubjectRestriction = (subjectId) => {
    setConfig((prev) => ({
      ...prev,
      constraints: {
        ...prev.constraints,
        subjectRestrictions: (prev.constraints.subjectRestrictions || []).filter((item) => item.subjectId !== subjectId),
      },
    }));

    showNotice("Subject restriction removed.", "success");
  };

  const handleGenerateSchedule = ({ showSummaryModal = true } = {}) => {
    if (sections.length === 0) {
      showNotice("No sections configured for this schedule type. Add sections first.", "error");
      return;
    }
    if (subjects.length === 0) {
      showNotice("No subjects found in the curriculum catalog. Configure subjects first.", "error");
      return;
    }
    if (activeTeachers.length === 0) {
      showNotice("No active faculty members found. Add teachers first.", "error");
      return;
    }

    const activeConfigSnapshot = JSON.parse(JSON.stringify(activeConfig));
    const builtSlots = buildSlots(scheduleType, activeConfig, { deriveJhsPeriods: isGeneratorMode, subjects });
    const startTime = typeof performance !== "undefined" ? performance.now() : Date.now();
    const autoSchedule = generateSchedule({
      scheduleType,
      sections,
      slots: builtSlots,
      subjects,
      activeTeachers,
      config: activeConfig,
      siblingSchedules: siblingSchedulesForCurrentLevel,
    });
    const endTime = typeof performance !== "undefined" ? performance.now() : Date.now();
    const elapsedMs = Math.max(0.1, Math.round((endTime - startTime) * 10) / 10);
    const elapsedSeconds = (elapsedMs / 1000).toFixed(3);

    // Mark as draft and embed current active configuration snapshot + benchmark telemetry
    autoSchedule.config = activeConfigSnapshot;
    autoSchedule.status = "draft";
    autoSchedule.generationTimeMs = elapsedMs;
    autoSchedule.generationTimeSec = elapsedSeconds;
    setSchedule(autoSchedule);
    setCellEditorDrafts({});
    setHoveredCellKey("");

    // Automatically persist to drafts so Faculty Management & other tabs immediately reflect balanced loads
    try {
      const now = new Date().toISOString();
      const draftObj = {
        id: `draft-${scheduleType}-latest`,
        scheduleType,
        name: `${getScheduleTypeLabel(scheduleType)} Draft — ${formatDateTime(now)}`,
        updatedAt: now,
        schedule: {
          ...autoSchedule,
          sections,
          slots: builtSlots,
          subjects,
          teachers: activeTeachers,
          config: activeConfigSnapshot,
          status: "draft",
          updatedAt: now,
        },
        config: activeConfigSnapshot,
      };
      const currentDrafts = loadJson(DRAFTS_STORAGE_KEY, []);
      const filteredDrafts = Array.isArray(currentDrafts)
        ? currentDrafts.filter((d) => d.id !== `draft-${scheduleType}-latest` && d.id !== autoSchedule.id)
        : [];
      const nextDrafts = [draftObj, ...filteredDrafts].slice(0, 10);
      setDrafts(nextDrafts);
      saveJson(DRAFTS_STORAGE_KEY, nextDrafts);

      // Keep generated schedule as a working draft (only explicit user publishing updates the published store)
      persistFacultyLoadPercent(autoSchedule?.teacherLoadPercent || {});
      window.dispatchEvent(new CustomEvent("turotugma:schedule-updated", { detail: { type: "draft", scheduleType, id: draftObj.id } }));
    } catch (e) {
      console.warn("Could not auto-save generated draft:", e);
    }

    const unresolved = autoSchedule.conflicts.length;
    if (unresolved > 0) {
      showNotice(`Generated in ${elapsedMs} ms (${elapsedSeconds}s) with ${unresolved} unresolved conflict(s).`, "error");
    } else {
      showNotice(`Schedule generated in ${elapsedMs} ms (${elapsedSeconds}s) with 0 conflicts.`, "success");
    }

    if (!showSummaryModal) {
      return;
    }

    // Build Generation Quick Summary Overlay Data
    const assignedEntries = Object.entries(autoSchedule.assignments || {});
    const totalAssignedPeriods = assignedEntries.length;
    const teacherPeriodCounts = {};

    // Calculate Same-Period Horizontal Continuity percentage across multi-day section-subject pairs
    const slotPeriodMap = new Map(builtSlots.map((s) => [s.id, Number(s.period || 0)]));
    const sectionSubjPeriods = new Map();
    assignedEntries.forEach(([cellKey, asgn]) => {
      if (!asgn?.subjectId) return;
      const [secId, slotId] = splitCellKey(cellKey);
      const pNum = slotPeriodMap.get(slotId) || extractPeriodNumberFromSlotOrLabel(slotId);
      if (!secId || !pNum) return;
      const key = `${secId}::${asgn.subjectId}`;
      const list = sectionSubjPeriods.get(key) || [];
      list.push(pNum);
      sectionSubjPeriods.set(key, list);
    });
    let totalMultiDayInstances = 0;
    let horizontallyAlignedInstances = 0;
    sectionSubjPeriods.forEach((pList) => {
      if (pList.length <= 1) return;
      const freq = new Map();
      let maxFreq = 0;
      pList.forEach((p) => {
        const c = (freq.get(p) || 0) + 1;
        freq.set(p, c);
        if (c > maxFreq) maxFreq = c;
      });
      totalMultiDayInstances += pList.length;
      horizontallyAlignedInstances += maxFreq;
    });
    const horizontalContinuityPercent =
      totalMultiDayInstances > 0 ? Math.round((horizontallyAlignedInstances / totalMultiDayInstances) * 100) : 100;

    const levelKey = scheduleType === "jhs" ? "jhs" : "shs";
    const levelConfig = activeConfig?.[levelKey] || (scheduleType === "jhs" ? activeConfig?.jhs : activeConfig?.shs) || {};
    const summaryBellInfo = extractBellInfoFromLevelConfig(levelConfig, levelKey);

    // Populate period counts for downstream summary metrics and unify DO 005 load status calculation
    assignedEntries.forEach(([, asgn]) => {
      if (asgn?.teacherId) {
        teacherPeriodCounts[asgn.teacherId] = (teacherPeriodCounts[asgn.teacherId] || 0) + 1;
      }
      if (Array.isArray(asgn?.coTeacherIds)) {
        asgn.coTeacherIds.forEach((coTid) => {
          if (coTid) teacherPeriodCounts[coTid] = (teacherPeriodCounts[coTid] || 0) + 1;
        });
      }
    });

    const summaryAssignments = [
      ...assignedEntries.map(([cellKey, asgn]) => {
        const [secId, slotId] = splitCellKey(cellKey);
        const slot = builtSlots.find((s) => s.id === slotId);
        return {
          ...(asgn || {}),
          cellKey,
          sectionId: asgn?.sectionId || secId,
          slotId: asgn?.slotId || slotId,
          day: slot?.day || asgn?.day || String(slotId || "").split(/[-_]/)[0],
          scheduleType,
        };
      }),
      ...siblingSchedulesForCurrentLevel.flatMap((sib) => {
        const sibSlotsById = new Map((Array.isArray(sib?.slots) ? sib.slots : []).map((s) => [s.id, s]));
        return Object.entries(sib?.assignments || {}).map(([cellKey, asgn]) => {
          const [secId, slotId] = splitCellKey(cellKey);
          const slot = sibSlotsById.get(slotId) || builtSlots.find((s) => s.id === slotId);
          return {
            ...(asgn || {}),
            cellKey,
            sectionId: asgn?.sectionId || secId,
            slotId: asgn?.slotId || slotId,
            day: slot?.day || asgn?.day || String(slotId || "").split(/[-_]/)[0],
            scheduleType: sib?.scheduleType || (levelKey === "jhs" ? "shs" : "jhs"),
          };
        });
      }),
    ];

    const otherLevelKey = levelKey === "jhs" ? "shs" : "jhs";
    const otherBellInfo = extractBellInfoFromLevelConfig(activeConfig?.[otherLevelKey] || {}, otherLevelKey);
    const { rows: summaryLoadRows } = computeUnifiedTeacherLoads({
      facultyList: activeTeachers,
      assignments: summaryAssignments,
      subjectsMap: subjectsById,
      jhsBellInfo: levelKey === "jhs" ? summaryBellInfo : otherBellInfo,
      shsBellInfo: levelKey === "shs" ? summaryBellInfo : otherBellInfo,
      defaultBellInfo: summaryBellInfo,
    });

    const effectiveConstraints = {
      ...(activeConfig?.constraints || {}),
      ...(levelConfig?.constraints || {}),
    };
    let balancedCount = 0;
    let underloadCount = 0;
    let overloadCount = 0;
    let unassignedCount = 0;

    summaryLoadRows.forEach((row) => {
      if (row.status === "Unassigned") unassignedCount += 1;
      else if (row.status === "Overload") overloadCount += 1;
      else if (row.status === "Balanced") balancedCount += 1;
      else underloadCount += 1;
    });

    setGenerationSummary({
      scheduleType,
      scheduleTypeLabel: getScheduleTypeLabel(scheduleType),
      sectionsCount: sections.length,
      totalPeriodsAssigned: totalAssignedPeriods,
      conflictsCount: unresolved,
      balancedTeachers: balancedCount,
      underloadTeachers: underloadCount,
      overloadTeachers: overloadCount,
      unassignedTeachers: unassignedCount,
      totalTeachers: activeTeachers.length,
      activeTeachersCount: activeTeachers.length - unassignedCount,
      elapsedMs,
      elapsedSeconds,
      horizontalContinuityPercent,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
    });
  };

  const handleAutoFixAllConflicts = () => {
    if (isAutoFixing) return;
    if (!schedule) {
      showNotice("Generate or load a schedule first.", "error");
      return;
    }

    setIsAutoFixing(true);
    window.setTimeout(() => {
      try {
        const normalizeSectionString = (value) => String(value || "").replace(/\s+/g, "").replace(/[-–—]/g, "").toLowerCase();

        const findSectionByLabel = (label) => {
          let sectionObj = sections.find((sec) => normalizeSectionString(formatConflictSectionName(sec)) === normalizeSectionString(label));
          if (!sectionObj) {
            sectionObj = sections.find((sec) => {
              const code = sec.code || "";
              const name = sec.name || "";
              const grade = sec.grade ? String(sec.grade) : "";
              return (
                normalizeSectionString(code) === normalizeSectionString(label) ||
                normalizeSectionString(name) === normalizeSectionString(label) ||
                normalizeSectionString(`${grade}${name}`) === normalizeSectionString(label) ||
                normalizeSectionString(`${grade}-${name}`) === normalizeSectionString(label)
              );
            });
          }
          return sectionObj;
        };

        let workingAssignments = { ...(effectiveAssignmentsForDisplay || schedule.assignments || {}) };
        let workingDrafts = { ...(cellEditorDrafts || {}) };
        let fixedCount = 0;
        let pass = 0;
        const maxPasses = 60;

        const getEvaluation = (assignments) =>
          evaluateSchedule({
            assignments,
            sections,
            slots,
            subjects,
            teachers: activeTeachers,
            scheduleType,
            config,
            siblingSchedules: siblingSchedulesForCurrentLevel,
          });

        const beforeCount = (getEvaluation(workingAssignments).conflicts || []).length;

        while (pass < maxPasses) {
          pass += 1;

          const evaluation = getEvaluation(workingAssignments);
          const conflictDetails = Array.isArray(evaluation.conflictDetails) ? evaluation.conflictDetails : [];
          if (conflictDetails.length === 0) {
            break;
          }

          let appliedThisPass = false;

      for (const detail of conflictDetails) {
        const message = detail?.message || "";
        const cellKeys = Array.isArray(detail?.cellKeys) ? detail.cellKeys : [];

        // -------------------------------------------------------------
        // Strategy 0.1: Invalid assignment reference in cell
        // -------------------------------------------------------------
        if (message.includes("Invalid assignment reference in")) {
          const keysToClean = cellKeys.length > 0 ? cellKeys : Object.keys(workingAssignments).filter((ck) => message.includes(ck));
          keysToClean.forEach((ck) => {
            delete workingDrafts[ck];
            delete workingAssignments[ck];
          });
          fixedCount += 1;
          appliedThisPass = true;
          break;
        }

        // -------------------------------------------------------------
        // Strategy 0.2: Period not valid for section settings
        // -------------------------------------------------------------
        if (message.includes("period not valid for section settings")) {
          let resolved = false;
          for (const cellKey of cellKeys) {
            const [sectionId, slotId] = splitCellKey(cellKey);
            const sectionObj = sectionsById.get(sectionId);
            const currentAssignment = workingDrafts[cellKey] || workingAssignments[cellKey];
            const subjectObj = currentAssignment?.subjectId ? subjectsById.get(currentAssignment.subjectId) : null;
            const currentTeacher = currentAssignment?.teacherId ? facultyById.get(currentAssignment.teacherId) : null;

            if (sectionObj && subjectObj) {
              const validSlots = slots.filter((s) => isSlotValidForSection(sectionObj, s, scheduleType, config));
              const busyMap = buildTeacherBusyMap(workingAssignments, sectionsById, slotsById);
              const openValidSlots = validSlots.filter((s) => !workingAssignments[createCellKey(sectionObj.id, s.id)]);

              let targetSlot = null;
              let targetTeacher = null;

              for (const openSlot of openValidSlots) {
                if (
                  isSubjectRestrictedForSlot(subjectObj, openSlot, config?.constraints, config, scheduleType, {
                    section: sectionObj,
                    assignments: workingAssignments,
                    slotsById,
                    subjectsById,
                    excludeCellKey: cellKey,
                  })
                ) {
                  continue;
                }
                if (currentTeacher && isTeacherEligible({ teacher: currentTeacher, subject: subjectObj, section: sectionObj, slot: openSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionId })) {
                  targetSlot = openSlot;
                  targetTeacher = currentTeacher;
                  break;
                }
              }

              if (!targetSlot) {
                for (const openSlot of openValidSlots) {
                  if (
                    isSubjectRestrictedForSlot(subjectObj, openSlot, config?.constraints, config, scheduleType, {
                      section: sectionObj,
                      assignments: workingAssignments,
                      slotsById,
                      subjectsById,
                      excludeCellKey: cellKey,
                    })
                  ) {
                    continue;
                  }
                  const candTeacher = activeTeachers.find((t) => isTeacherEligible({ teacher: t, subject: subjectObj, section: sectionObj, slot: openSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionId }));
                  if (candTeacher) {
                    targetSlot = openSlot;
                    targetTeacher = candTeacher;
                    break;
                  }
                }
              }

              if (targetSlot && targetTeacher) {
                const targetKey = createCellKey(sectionObj.id, targetSlot.id);
                delete workingDrafts[cellKey];
                delete workingAssignments[cellKey];
                workingDrafts[targetKey] = { subjectId: subjectObj.id, teacherId: targetTeacher.id };
                workingAssignments[targetKey] = { subjectId: subjectObj.id, teacherId: targetTeacher.id, source: "auto-fix", updatedAt: new Date().toISOString() };
                resolved = true;
              } else {
                delete workingDrafts[cellKey];
                delete workingAssignments[cellKey];
                resolved = true;
              }
            } else {
              delete workingDrafts[cellKey];
              delete workingAssignments[cellKey];
              resolved = true;
            }
            if (resolved) break;
          }
          if (resolved) {
            fixedCount += 1;
            appliedThisPass = true;
            break;
          }
        }

        // -------------------------------------------------------------
        // Strategy 0: Under-scheduled subject (Missing recurring daily periods)
        // -------------------------------------------------------------
        if (message.includes("required recurring daily period")) {
          const match = message.match(/^(.*?):\s*(.*?)\s+has\s+(\d+)\s+of\s+(\d+)\s+required recurring daily period/i);
          let targetSection = null;
          let targetSubject = null;
          let assignedCount = 0;
          let requiredCount = 0;

          if (match) {
            const secLabel = match[1].trim();
            const subLabel = match[2].trim();
            assignedCount = parseInt(match[3], 10) || 0;
            requiredCount = parseInt(match[4], 10) || 0;

            targetSection = findSectionByLabel(secLabel);
            if (targetSection) {
              const eligibleSubjs = getSubjectsForSection(targetSection, subjects, scheduleType);
              targetSubject = eligibleSubjs.find(
                (s) =>
                  (s.subjectName || "").trim().toLowerCase() === subLabel.toLowerCase() ||
                  (s.subjectCode || "").trim().toLowerCase() === subLabel.toLowerCase() ||
                  (s.name || "").trim().toLowerCase() === subLabel.toLowerCase() ||
                  (s.code || "").trim().toLowerCase() === subLabel.toLowerCase() ||
                  s.id === subLabel
              );
            }
          }

          if (targetSection && targetSubject && assignedCount < requiredCount) {
            const sectionObj = targetSection;
            const subjectObj = targetSubject;
            const sectionId = sectionObj.id;

            // Get all cell keys for this section
            const sectionCellKeys = Object.keys(workingAssignments).filter(
              (ck) => splitCellKey(ck)[0] === sectionId
            );

            // Find which teacher is already assigned to this subject in this section if any
            let sectionSubjectTeacherId = null;
            sectionCellKeys.forEach((ck) => {
              const assign = workingDrafts[ck] || workingAssignments[ck];
              if (assign && assign.subjectId === subjectObj.id) {
                if (assign.teacherId) sectionSubjectTeacherId = assign.teacherId;
              }
            });

            const levelConfig = scheduleType === "jhs" ? config?.jhs : config?.shs;
            const activeDaysList = extractDaysFromLevelConfig(levelConfig)?.daySequence || [];
            const totalDaysCount = activeDaysList.length || 5;
            const isDouble = Boolean(subjectObj.isDoublePeriod);
            const maxPerDay = isDouble ? 2 : (requiredCount > totalDaysCount ? Math.ceil(requiredCount / totalDaysCount) : 1);

            // Get valid slots for this section
            const validSlots = slots.filter((slot) => isSlotValidForSection(sectionObj, slot, scheduleType, config));

            // Find empty slots for this section
            const emptySlots = validSlots.filter((slot) => {
              const ck = createCellKey(sectionId, slot.id);
              return !workingAssignments[ck];
            });

            // Filter for empty slots on days that haven't reached maxPerDay for this subject
            const candidateSlots = emptySlots.filter((slot) => {
              const day = slot.day || "Monday";
              const currentDayCount = sectionCellKeys.filter((ck) => {
                const [, sId] = splitCellKey(ck);
                const s = slotsById.get(sId);
                if (s?.day !== day) return false;
                const a = workingDrafts[ck] || workingAssignments[ck];
                return a?.subjectId === subjectObj.id;
              }).length;
              if (currentDayCount >= maxPerDay) return false;
              if (
                isSubjectRestrictedForSlot(subjectObj, slot, config?.constraints, config, scheduleType, {
                  section: sectionObj,
                  assignments: workingAssignments,
                  slotsById,
                  subjectsById,
                })
              ) {
                return false;
              }
              return true;
            });

            let placed = false;
            const busyMap = buildTeacherBusyMap(workingAssignments, sectionsById, slotsById);

            // 1. Direct Placement into an empty slot
            for (const slot of candidateSlots) {
              if (isSubjectMultiTeacher(subjectObj)) {
                const breakoutTeam = selectBreakoutTeachersForSlot({
                  subject: subjectObj,
                  section: sectionObj,
                  slot,
                  config,
                  activeTeachers,
                  teacherBusyBySlot: busyMap,
                  constraints: config?.constraints,
                  enforceMaxLoadCap: false,
                });
                if (breakoutTeam && breakoutTeam.allAssigned) {
                  const newCellKey = createCellKey(sectionId, slot.id);
                  const newPayload = {
                    subjectId: subjectObj.id,
                    teacherId: breakoutTeam.primaryTeacher.id,
                    coTeacherIds: breakoutTeam.coTeacherIds,
                    breakoutAssignments: breakoutTeam.breakoutAssignments,
                    breakoutNote: breakoutTeam.breakoutNote,
                    source: "auto-fix",
                    updatedAt: new Date().toISOString(),
                  };
                  workingDrafts[newCellKey] = {
                    subjectId: subjectObj.id,
                    teacherId: breakoutTeam.primaryTeacher.id,
                    coTeacherIds: breakoutTeam.coTeacherIds,
                    breakoutAssignments: breakoutTeam.breakoutAssignments,
                    breakoutNote: breakoutTeam.breakoutNote,
                  };
                  workingAssignments[newCellKey] = newPayload;
                  fixedCount += 1;
                  appliedThisPass = true;
                  placed = true;
                  break;
                }
                continue;
              }

              let candidateTeacher = null;
              if (sectionSubjectTeacherId) {
                const t = facultyById.get(sectionSubjectTeacherId);
                if (t && isTeacherEligible({ teacher: t, subject: subjectObj, section: sectionObj, slot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionId })) {
                  candidateTeacher = t;
                }
              }

              if (!candidateTeacher) {
                candidateTeacher = activeTeachers.find((t) =>
                  isTeacherEligible({ teacher: t, subject: subjectObj, section: sectionObj, slot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionId })
                );
              }

              if (candidateTeacher) {
                const newCellKey = createCellKey(sectionId, slot.id);
                workingDrafts[newCellKey] = { subjectId: subjectObj.id, teacherId: candidateTeacher.id };
                workingAssignments[newCellKey] = {
                  subjectId: subjectObj.id,
                  teacherId: candidateTeacher.id,
                  source: "auto-fix",
                  updatedAt: new Date().toISOString(),
                };
                fixedCount += 1;
                appliedThisPass = true;
                placed = true;
                break;
              }
            }

            // 2. Intra-Section Relocation: Dynamic "last" placement or moving another flexible subject to an empty slot
            const allPlacementRulesForAutoFix = getAllPlacementRules(config, scheduleType);
            if (!placed && isDynamicLastPeriodSubject(subjectObj, allPlacementRulesForAutoFix)) {
              const effectiveAutoSubj = (() => {
                const pR = findPlacementRuleForSubject(subjectObj, allPlacementRulesForAutoFix);
                return pR ? { ...subjectObj, ...pR } : subjectObj;
              })();
              const baseDaysList = activeDaysList.length > 0 ? activeDaysList : ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
              const prefDay = effectiveAutoSubj.preferredDay && effectiveAutoSubj.preferredDay !== "any" ? effectiveAutoSubj.preferredDay : null;
              const candDays = (prefDay ? baseDaysList.filter((d) => d === prefDay) : baseDaysList.slice()).filter((d) => {
                const dayCount = sectionCellKeys.filter((ck) => {
                  const [, sId] = splitCellKey(ck);
                  return slotsById.get(sId)?.day === d && (workingDrafts[ck] || workingAssignments[ck])?.subjectId === subjectObj.id;
                }).length;
                return dayCount < maxPerDay;
              });
              const lastPlan = computeDynamicLastPlacementPlan({
                section: sectionObj,
                targetSubject: effectiveAutoSubj,
                candidateDays: candDays,
                assignments: workingAssignments,
                drafts: workingDrafts,
                validSectionSlots: validSlots,
                slotsById,
                subjectsById,
                sectionsById,
                facultyById,
                activeTeachers,
                config,
                scheduleType,
                preferTeacherId: sectionSubjectTeacherId,
              });
              if (lastPlan?.nextAssignments) {
                workingAssignments = lastPlan.nextAssignments;
                workingDrafts = lastPlan.nextDrafts;
                fixedCount += 1;
                appliedThisPass = true;
                placed = true;
              }
            }

            if (!placed && emptySlots.length > 0) {
              for (const occupiedKey of sectionCellKeys) {
                const [, occSlotId] = splitCellKey(occupiedKey);
                const occSlot = slotsById.get(occSlotId);
                if (!occSlot) continue;
                const occAssign = workingDrafts[occupiedKey] || workingAssignments[occupiedKey];
                if (!occAssign || occAssign.subjectId === subjectObj.id) continue;

                const occSubject = subjectsById.get(occAssign.subjectId);
                if (!occSubject) continue;

                if (isPlacementLockedSubject(occSubject, allPlacementRulesForAutoFix)) {
                  continue;
                }

                if (
                  isSubjectRestrictedForSlot(subjectObj, occSlot, config?.constraints, config, scheduleType, {
                    section: sectionObj,
                    assignments: workingAssignments,
                    slotsById,
                    subjectsById,
                    excludeCellKey: occupiedKey,
                  })
                ) {
                  continue;
                }

                const occDay = occSlot.day || "Monday";
                const currentDayCount = sectionCellKeys.filter((ck) => {
                  if (ck === occupiedKey) return false;
                  const [, sId] = splitCellKey(ck);
                  const s = slotsById.get(sId);
                  if (s?.day !== occDay) return false;
                  const a = workingDrafts[ck] || workingAssignments[ck];
                  return a?.subjectId === subjectObj.id;
                }).length;
                if (currentDayCount >= maxPerDay) continue;

                for (const emptySlot of emptySlots) {
                  if (emptySlot.id === occSlot.id) continue;
                  if (
                    isSubjectRestrictedForSlot(occSubject, emptySlot, config?.constraints, config, scheduleType, {
                      section: sectionObj,
                      assignments: workingAssignments,
                      slotsById,
                      subjectsById,
                      excludeCellKey: occupiedKey,
                    })
                  ) {
                    continue;
                  }

                  const emptyDay = emptySlot.day || "Monday";
                  const emptyDayMax = getSectionDayMaxPeriod(sectionObj, emptyDay, scheduleType, config, emptySlot);
                  const emptyDayInfo = getDynamicLastPeriodInfo({
                    sectionId,
                    day: emptyDay,
                    assignments: workingAssignments,
                    slotsById,
                    subjectsById,
                    placementRules: allPlacementRulesForAutoFix,
                    excludeCellKey: occupiedKey,
                    dayMaxPeriod: emptyDayMax,
                  });
                  if (emptyDayInfo.otherLastPeriods.length > 0 && Number(emptySlot.period || 0) >= Math.min(...emptyDayInfo.otherLastPeriods)) {
                    continue;
                  }

                  const occClassesPerWeek = parseBoundedNumber(occSubject?.classesPerWeek, 1, 12, 4);
                  const occMaxPerDay = occSubject.isDoublePeriod ? 2 : (occClassesPerWeek > totalDaysCount ? Math.ceil(occClassesPerWeek / totalDaysCount) : 1);
                  const occCountOnEmptyDay = sectionCellKeys.filter((ck) => {
                    if (ck === occupiedKey) return false;
                    const [, sId] = splitCellKey(ck);
                    const s = slotsById.get(sId);
                    if (s?.day !== emptyDay) return false;
                    const a = workingDrafts[ck] || workingAssignments[ck];
                    return a?.subjectId === occSubject.id;
                  }).length;
                  if (occCountOnEmptyDay >= occMaxPerDay) continue;

                  let occTeacher = facultyById.get(occAssign.teacherId);
                  if (!occTeacher || !isTeacherEligible({ teacher: occTeacher, subject: occSubject, section: sectionObj, slot: emptySlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionId })) {
                    occTeacher = activeTeachers.find((t) => isTeacherEligible({ teacher: t, subject: occSubject, section: sectionObj, slot: emptySlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionId }));
                  }
                  if (!occTeacher) continue;

                  const tempAssignments = { ...workingAssignments };
                  delete tempAssignments[occupiedKey];
                  const tempBusyMap = buildTeacherBusyMap(tempAssignments, sectionsById, slotsById);

                  let targetTeacher = null;
                  if (sectionSubjectTeacherId) {
                    const t = facultyById.get(sectionSubjectTeacherId);
                    if (t && isTeacherEligible({ teacher: t, subject: subjectObj, section: sectionObj, slot: occSlot, constraints: config?.constraints, teacherBusyBySlot: tempBusyMap, excludedSectionId: sectionId })) {
                      targetTeacher = t;
                    }
                  }
                  if (!targetTeacher) {
                    targetTeacher = activeTeachers.find((t) => isTeacherEligible({ teacher: t, subject: subjectObj, section: sectionObj, slot: occSlot, constraints: config?.constraints, teacherBusyBySlot: tempBusyMap, excludedSectionId: sectionId }));
                  }
                  if (!targetTeacher) continue;

                  const emptyCellKey = createCellKey(sectionId, emptySlot.id);
                  workingDrafts[emptyCellKey] = { subjectId: occSubject.id, teacherId: occTeacher.id };
                  workingAssignments[emptyCellKey] = { subjectId: occSubject.id, teacherId: occTeacher.id, source: "auto-fix", updatedAt: new Date().toISOString() };

                  workingDrafts[occupiedKey] = { subjectId: subjectObj.id, teacherId: targetTeacher.id };
                  workingAssignments[occupiedKey] = { subjectId: subjectObj.id, teacherId: targetTeacher.id, source: "auto-fix", updatedAt: new Date().toISOString() };

                  fixedCount += 1;
                  appliedThisPass = true;
                  placed = true;
                  break;
                }

                if (placed) break;
              }
            }

            // 3. Excess-quota subject replacement
            if (!placed) {
              const subjectCounts = new Map();
              sectionCellKeys.forEach((ck) => {
                const a = workingDrafts[ck] || workingAssignments[ck];
                if (a?.subjectId) {
                  subjectCounts.set(a.subjectId, (subjectCounts.get(a.subjectId) || 0) + 1);
                }
              });

              for (const [sId, count] of subjectCounts.entries()) {
                const otherSub = subjectsById.get(sId);
                const otherRequired = parseBoundedNumber(otherSub?.classesPerWeek, 1, 12, 4);
                if (count > otherRequired) {
                  const replaceableKeys = sectionCellKeys.filter((ck) => {
                    const a = workingDrafts[ck] || workingAssignments[ck];
                    return a?.subjectId === sId;
                  });

                  for (const repKey of replaceableKeys) {
                    const [, rSlotId] = splitCellKey(repKey);
                    const rSlot = slotsById.get(rSlotId);
                    if (!rSlot) continue;
                    if (
                      isSubjectRestrictedForSlot(subjectObj, rSlot, config?.constraints, config, scheduleType, {
                        section: sectionObj,
                        assignments: workingAssignments,
                        slotsById,
                        subjectsById,
                        excludeCellKey: repKey,
                      })
                    ) {
                      continue;
                    }

                    const rDay = rSlot.day || "Monday";
                    const dayCount = sectionCellKeys.filter((ck) => {
                      if (ck === repKey) return false;
                      const [, s] = splitCellKey(ck);
                      const sl = slotsById.get(s);
                      if (sl?.day !== rDay) return false;
                      const a = workingDrafts[ck] || workingAssignments[ck];
                      return a?.subjectId === subjectObj.id;
                    }).length;
                    if (dayCount >= maxPerDay) continue;

                    const tempBusyMap = buildTeacherBusyMap(workingAssignments, sectionsById, slotsById);
                    let repTeacher = null;
                    if (sectionSubjectTeacherId) {
                      const t = facultyById.get(sectionSubjectTeacherId);
                      if (t && isTeacherEligible({ teacher: t, subject: subjectObj, section: sectionObj, slot: rSlot, constraints: config?.constraints, teacherBusyBySlot: tempBusyMap, excludedSectionId: sectionId })) {
                        repTeacher = t;
                      }
                    }
                    if (!repTeacher) {
                      repTeacher = activeTeachers.find((t) => isTeacherEligible({ teacher: t, subject: subjectObj, section: sectionObj, slot: rSlot, constraints: config?.constraints, teacherBusyBySlot: tempBusyMap, excludedSectionId: sectionId }));
                    }

                    if (repTeacher) {
                      workingDrafts[repKey] = { subjectId: subjectObj.id, teacherId: repTeacher.id };
                      workingAssignments[repKey] = { subjectId: subjectObj.id, teacherId: repTeacher.id, source: "auto-fix", updatedAt: new Date().toISOString() };
                      fixedCount += 1;
                      appliedThisPass = true;
                      placed = true;
                      break;
                    }
                  }
                  if (placed) break;
                }
              }
            }

            if (appliedThisPass) {
              break;
            }
          }
        }

        if (cellKeys.length === 0) continue;

        // -------------------------------------------------------------
        // Strategy 0.3: Multi-Teacher / Joined Subject Incomplete Assignment
        // -------------------------------------------------------------
        if (message.includes("requires") && message.includes("teachers")) {
          let resolvedMulti = false;
          for (const cellKey of cellKeys) {
            const [sectionId, slotId] = splitCellKey(cellKey);
            const sectionObj = sectionsById.get(sectionId);
            const slot = slotsById.get(slotId);
            const currentAsgn = workingDrafts[cellKey] || workingAssignments[cellKey];
            const subjectObj = currentAsgn?.subjectId ? subjectsById.get(currentAsgn.subjectId) : null;
            if (!sectionObj || !slot || !subjectObj || !isSubjectMultiTeacher(subjectObj)) continue;

            const tempAssignments = { ...workingAssignments };
            delete tempAssignments[cellKey];
            const busyMap = buildTeacherBusyMap(tempAssignments, sectionsById, slotsById);

            const breakoutTeam = selectBreakoutTeachersForSlot({
              subject: subjectObj,
              section: sectionObj,
              slot,
              config,
              activeTeachers,
              teacherBusyBySlot: busyMap,
              constraints: config?.constraints,
              preferredBreakouts: currentAsgn?.breakoutAssignments || null,
              enforceMaxLoadCap: false,
            });

            if (breakoutTeam && breakoutTeam.allAssigned) {
              workingDrafts[cellKey] = {
                subjectId: subjectObj.id,
                teacherId: breakoutTeam.primaryTeacher.id,
                coTeacherIds: breakoutTeam.coTeacherIds,
                breakoutAssignments: breakoutTeam.breakoutAssignments,
                breakoutNote: breakoutTeam.breakoutNote,
              };
              workingAssignments[cellKey] = {
                subjectId: subjectObj.id,
                teacherId: breakoutTeam.primaryTeacher.id,
                coTeacherIds: breakoutTeam.coTeacherIds,
                breakoutAssignments: breakoutTeam.breakoutAssignments,
                breakoutNote: breakoutTeam.breakoutNote,
                source: "auto-fix",
                updatedAt: new Date().toISOString(),
              };
              resolvedMulti = true;
              break;
            }
          }

          if (resolvedMulti) {
            fixedCount += 1;
            appliedThisPass = true;
            break;
          }
        }

        // -------------------------------------------------------------
        // Strategy 0.5: Subject Not Eligible for Section
        // -------------------------------------------------------------
        if (message.includes("is not eligible for this section")) {
          let resolved = false;
          for (const cellKey of cellKeys) {
            const [sectionId, slotId] = splitCellKey(cellKey);
            const sectionObj = sectionsById.get(sectionId);
            const slot = slotsById.get(slotId);
            if (!sectionObj || !slot) continue;

            const sectionCellKeys = Object.keys(workingAssignments).filter(
              (ck) => splitCellKey(ck)[0] === sectionObj.id && ck !== cellKey
            );
            const eligibleSubjs = getSubjectsForSection(sectionObj, subjects, scheduleType);
            const subjectCounts = new Map();
            sectionCellKeys.forEach((ck) => {
              const a = workingDrafts[ck] || workingAssignments[ck];
              if (a?.subjectId) subjectCounts.set(a.subjectId, (subjectCounts.get(a.subjectId) || 0) + 1);
            });

            // 1. Try replacing with an under-scheduled eligible subject
            const underQuotaSubjs = eligibleSubjs.filter((s) => {
              const count = subjectCounts.get(s.id) || 0;
              const req = parseBoundedNumber(s.classesPerWeek, 1, 12, 4);
              return count < req;
            });

            const busyMap = buildTeacherBusyMap(workingAssignments, sectionsById, slotsById);

            for (const repSubj of underQuotaSubjs) {
              const teacher = activeTeachers.find((t) =>
                isTeacherEligible({
                  teacher: t,
                  subject: repSubj,
                  section: sectionObj,
                  slot,
                  constraints: config?.constraints,
                  teacherBusyBySlot: busyMap,
                  excludedSectionId: sectionObj.id,
                })
              );

              if (teacher) {
                const testAssignments = {
                  ...workingAssignments,
                  [cellKey]: { subjectId: repSubj.id, teacherId: teacher.id, source: "auto-fix", updatedAt: new Date().toISOString() },
                };
                const testEval = getEvaluation(testAssignments);
                if (testEval.conflicts.length < evaluation.conflicts.length) {
                  workingDrafts[cellKey] = { subjectId: repSubj.id, teacherId: teacher.id };
                  workingAssignments[cellKey] = testAssignments[cellKey];
                  resolved = true;
                  break;
                }
              }
            }

            // 2. Fallback: If no replacement works without conflict, unassign/clear the ineligible cell
            if (!resolved) {
              const testAssignments = { ...workingAssignments };
              delete testAssignments[cellKey];
              const testEval = getEvaluation(testAssignments);
              if (testEval.conflicts.length < evaluation.conflicts.length) {
                delete workingDrafts[cellKey];
                delete workingAssignments[cellKey];
                resolved = true;
                break;
              }
            }

            if (resolved) break;
          }

          if (resolved) {
            fixedCount += 1;
            appliedThisPass = true;
            break;
          }
        }

        // -------------------------------------------------------------
        // Strategy 1: Same-Day Duplicate Subject or Weekly Quota Exceeded
        // -------------------------------------------------------------
        if (
          (message.includes("scheduled") && message.includes("times on")) ||
          message.includes("exceeding required") ||
          message.includes("duplicated in multiple")
        ) {
          let resolvedConflict = false;
          const [firstSectionId] = splitCellKey(cellKeys[0]);
          const sectionObj = sectionsById.get(firstSectionId);

          if (sectionObj && cellKeys.length > 0) {
            const firstAsgn = workingDrafts[cellKeys[0]] || workingAssignments[cellKeys[0]];
            const problemSubjectId = firstAsgn?.subjectId;
            const problemSubject = problemSubjectId ? subjectsById.get(problemSubjectId) : null;

            // Target the last assigned cell of this subject
            const targetKey = cellKeys[cellKeys.length - 1];
            const [, targetSlotId] = splitCellKey(targetKey);
            const targetSlot = slotsById.get(targetSlotId);

            const sectionCellKeys = Object.keys(workingAssignments).filter(
              (ck) => splitCellKey(ck)[0] === sectionObj.id && ck !== targetKey
            );

            // Step 1: If an eligible subject is missing/under-scheduled, replace the excess/duplicate cell with it
            const offeredSubjects = getSubjectsForSection(sectionObj, subjects, scheduleType);
            const subjectCounts = new Map();
            sectionCellKeys.forEach((ck) => {
              const sId = (workingDrafts[ck] || workingAssignments[ck])?.subjectId;
              if (sId) subjectCounts.set(sId, (subjectCounts.get(sId) || 0) + 1);
            });

            const underQuotaSubjects = offeredSubjects.filter((sb) => {
              const count = subjectCounts.get(sb.id) || 0;
              const req = parseBoundedNumber(sb.classesPerWeek, 1, 12, 4);
              return count < req;
            });

            const busyMap = buildTeacherBusyMap(workingAssignments, sectionsById, slotsById);

            for (const repSubject of underQuotaSubjects) {
              if (
                targetSlot &&
                isSubjectRestrictedForSlot(repSubject, targetSlot, config?.constraints, config, scheduleType, {
                  section: sectionObj,
                  assignments: workingAssignments,
                  slotsById,
                  subjectsById,
                  excludeCellKey: targetKey,
                })
              ) {
                continue;
              }

              const repTeacher = activeTeachers.find((t) =>
                isTeacherEligible({
                  teacher: t,
                  subject: repSubject,
                  section: sectionObj,
                  slot: targetSlot,
                  constraints: config?.constraints,
                  teacherBusyBySlot: busyMap,
                  excludedSectionId: sectionObj.id,
                })
              );

              if (repTeacher) {
                const testAssignments = {
                  ...workingAssignments,
                  [targetKey]: { subjectId: repSubject.id, teacherId: repTeacher.id, source: "auto-fix", updatedAt: new Date().toISOString() },
                };
                const testEval = getEvaluation(testAssignments);
                if (testEval.conflicts.length < evaluation.conflicts.length) {
                  workingDrafts[targetKey] = { subjectId: repSubject.id, teacherId: repTeacher.id };
                  workingAssignments[targetKey] = testAssignments[targetKey];
                  resolvedConflict = true;
                  break;
                }
              }
            }

            // Step 2: Unassign the excess cell if weekly quota is exceeded or duplicate
            if (!resolvedConflict) {
              const testAssignments = { ...workingAssignments };
              delete testAssignments[targetKey];
              const testEval = getEvaluation(testAssignments);
              if (testEval.conflicts.length < evaluation.conflicts.length) {
                delete workingDrafts[targetKey];
                delete workingAssignments[targetKey];
                resolvedConflict = true;
              }
            }

            // Step 3: If it's a daily duplicate session and total weekly count is within quota, move to an open slot on another day
            if (!resolvedConflict && message.includes("times on") && targetSlot && problemSubject) {
              const validSlots = slots.filter((s) => isSlotValidForSection(sectionObj, s, scheduleType, config));
              const otherDayEmptySlots = validSlots.filter((s) => {
                if (s.day === targetSlot.day) return false;
                const ck = createCellKey(sectionObj.id, s.id);
                if (workingAssignments[ck]) return false;
                const hasSubOnDay = sectionCellKeys.some((k) => {
                  const [, sId] = splitCellKey(k);
                  return slotsById.get(sId)?.day === s.day && (workingDrafts[k] || workingAssignments[k])?.subjectId === problemSubjectId;
                });
                return !hasSubOnDay;
              });

              for (const emptySlot of otherDayEmptySlots) {
                const teacher = activeTeachers.find((t) =>
                  isTeacherEligible({
                    teacher: t,
                    subject: problemSubject,
                    section: sectionObj,
                    slot: emptySlot,
                    constraints: config?.constraints,
                    teacherBusyBySlot: busyMap,
                    excludedSectionId: sectionObj.id,
                  })
                );

                if (teacher) {
                  const newKey = createCellKey(sectionObj.id, emptySlot.id);
                  const testAssignments = { ...workingAssignments };
                  delete testAssignments[targetKey];
                  testAssignments[newKey] = { subjectId: problemSubject.id, teacherId: teacher.id, source: "auto-fix", updatedAt: new Date().toISOString() };
                  const testEval = getEvaluation(testAssignments);
                  if (testEval.conflicts.length < evaluation.conflicts.length) {
                    delete workingDrafts[targetKey];
                    delete workingAssignments[targetKey];
                    workingDrafts[newKey] = { subjectId: problemSubject.id, teacherId: teacher.id };
                    workingAssignments[newKey] = testAssignments[newKey];
                    resolvedConflict = true;
                    break;
                  }
                }
              }
            }
          }

          if (resolvedConflict) {
            fixedCount += 1;
            appliedThisPass = true;
            break;
          }
        }

        // -------------------------------------------------------------
        // Strategy 2: Teacher Double-Booking / Multiple-Booking
        // -------------------------------------------------------------
        if (message.includes("booked at") || message.includes("double-booked") || message.includes("multiple-booked")) {
          let changed = false;

          // Check all conflicting cells (from last to first) to give each section a chance to resolve
          for (let i = cellKeys.length - 1; i >= 0; i--) {
            const cellKey = cellKeys[i];
            const [sectionId, slotId] = splitCellKey(cellKey);
            const sectionObj = sectionsById.get(sectionId);
            const slot = slotsById.get(slotId);
            const currentAssignment = workingDrafts[cellKey] || workingAssignments[cellKey];
            const subjectObj = currentAssignment?.subjectId ? subjectsById.get(currentAssignment.subjectId) : null;

            if (sectionObj && slot && subjectObj) {
              const busyMap = buildTeacherBusyMap(workingAssignments, sectionsById, slotsById);

              // Step 1: Try finding an available certified substitute teacher
              const replacementTeacher = activeTeachers.find(
                (teacher) =>
                  teacher.id !== currentAssignment?.teacherId &&
                  isTeacherEligible({
                    teacher,
                    subject: subjectObj,
                    section: sectionObj,
                    slot,
                    constraints: config?.constraints,
                    teacherBusyBySlot: busyMap,
                    excludedSectionId: sectionObj.id,
                  })
              );

              if (replacementTeacher) {
                workingDrafts[cellKey] = { subjectId: subjectObj.id, teacherId: replacementTeacher.id };
                workingAssignments[cellKey] = {
                  subjectId: subjectObj.id,
                  teacherId: replacementTeacher.id,
                  source: "auto-fix",
                  updatedAt: new Date().toISOString(),
                };
                changed = true;
                break;
              }

              // Step 2: Fallback: Move to an open slot in the section where current teacher is free
              if (!changed && currentAssignment?.teacherId) {
                const currentTeacher = facultyById.get(currentAssignment.teacherId);
                const sectionSlots = slots.filter((s) => isSlotValidForSection(sectionObj, s, scheduleType, config));
                const openSlots = sectionSlots.filter((s) => {
                  const ck = createCellKey(sectionObj.id, s.id);
                  return !workingAssignments[ck] && !busyMap.get(currentAssignment.teacherId)?.has(s.id);
                });

                for (const targetSlot of openSlots) {
                  if (
                    isSubjectRestrictedForSlot(subjectObj, targetSlot, config?.constraints, config, scheduleType, {
                      section: sectionObj,
                      assignments: workingAssignments,
                      slotsById,
                      subjectsById,
                      excludeCellKey: cellKey,
                    })
                  ) {
                    continue;
                  }
                  if (!currentTeacher || !isTeacherEligible({ teacher: currentTeacher, subject: subjectObj, section: sectionObj, slot: targetSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionObj.id })) continue;

                  const targetCellKey = createCellKey(sectionObj.id, targetSlot.id);
                  const testAssignments = { ...workingAssignments };
                  delete testAssignments[cellKey];
                  testAssignments[targetCellKey] = { subjectId: subjectObj.id, teacherId: currentTeacher.id, source: "auto-fix", updatedAt: new Date().toISOString() };

                  const testEval = getEvaluation(testAssignments);
                  if (testEval.conflicts.length < evaluation.conflicts.length) {
                    delete workingDrafts[cellKey];
                    delete workingAssignments[cellKey];
                    workingDrafts[targetCellKey] = { subjectId: subjectObj.id, teacherId: currentTeacher.id };
                    workingAssignments[targetCellKey] = testAssignments[targetCellKey];
                    changed = true;
                    break;
                  }
                }
              }

              // Step 3: Fallback: Intra-section swap with another class in section where both teachers are free
              if (!changed && currentAssignment?.teacherId) {
                const currentTeacher = facultyById.get(currentAssignment.teacherId);
                const sectionCells = Object.keys(workingAssignments).filter(
                  (ck) => splitCellKey(ck)[0] === sectionObj.id && ck !== cellKey
                );

                for (const otherCk of sectionCells) {
                  const [, otherSlotId] = splitCellKey(otherCk);
                  const otherSlot = slotsById.get(otherSlotId);
                  const otherAsgn = workingDrafts[otherCk] || workingAssignments[otherCk];
                  if (!otherSlot || !otherAsgn || !otherAsgn.teacherId || !otherAsgn.subjectId) continue;
                  if (otherAsgn.subjectId === subjectObj.id) continue;

                  const otherSubj = subjectsById.get(otherAsgn.subjectId);
                  const otherTeacher = facultyById.get(otherAsgn.teacherId);
                  if (!otherSubj || !otherTeacher || !currentTeacher) continue;

                  const curTeacherFreeAtOther = isTeacherEligible({ teacher: currentTeacher, subject: subjectObj, section: sectionObj, slot: otherSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionObj.id });
                  const otherTeacherFreeAtCur = isTeacherEligible({ teacher: otherTeacher, subject: otherSubj, section: sectionObj, slot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionObj.id });

                  if (curTeacherFreeAtOther && otherTeacherFreeAtCur) {
                    const testAssignments = {
                      ...workingAssignments,
                      [cellKey]: { subjectId: otherSubj.id, teacherId: otherTeacher.id, source: "auto-fix", updatedAt: new Date().toISOString() },
                      [otherCk]: { subjectId: subjectObj.id, teacherId: currentTeacher.id, source: "auto-fix", updatedAt: new Date().toISOString() },
                    };

                    const testEval = getEvaluation(testAssignments);
                    if (testEval.conflicts.length < evaluation.conflicts.length) {
                      workingDrafts[cellKey] = { subjectId: otherSubj.id, teacherId: otherTeacher.id };
                      workingAssignments[cellKey] = testAssignments[cellKey];
                      workingDrafts[otherCk] = { subjectId: subjectObj.id, teacherId: currentTeacher.id };
                      workingAssignments[otherCk] = testAssignments[otherCk];
                      changed = true;
                      break;
                    }
                  }
                }
              }

              if (changed) break;
            }
          }

          // Step 4: Fallback deadlock resolution: unassign the clash if all moves/swaps failed
          if (!changed && cellKeys.length > 0) {
            const fallbackKey = cellKeys[cellKeys.length - 1];
            delete workingDrafts[fallbackKey];
            delete workingAssignments[fallbackKey];
            changed = true;
          }

          if (changed) {
            fixedCount += 1;
            appliedThisPass = true;
            break;
          }
        }

        // -------------------------------------------------------------
        // Strategy 3: Subject & Teacher Restrictions, Unavailable, Expertise, Grade Mismatch
        // -------------------------------------------------------------
        if (
          message.includes("restricted") ||
          message.includes("unavailable") ||
          message.includes("expertise") ||
          message.includes("match Grade")
        ) {
          let changed = false;

          for (const cellKey of cellKeys) {
            const [sectionId, slotId] = splitCellKey(cellKey);
            const sectionObj = sectionsById.get(sectionId);
            const slot = slotsById.get(slotId);
            const currentAssignment = workingDrafts[cellKey] || workingAssignments[cellKey];
            const subjectObj = currentAssignment?.subjectId ? subjectsById.get(currentAssignment.subjectId) : null;
            const currentTeacher = currentAssignment?.teacherId ? facultyById.get(currentAssignment.teacherId) : null;

            if (sectionObj && slot && subjectObj) {
              const busyMap = buildTeacherBusyMap(workingAssignments, sectionsById, slotsById);
              const allPlacementRules3 = getAllPlacementRules(config, scheduleType);

              // 3A. If SUBJECT itself is restricted at this period:
              const isSubjectRestricted = isSubjectRestrictedForSlot(subjectObj, slot, config?.constraints, config, scheduleType, {
                section: sectionObj,
                assignments: workingAssignments,
                slotsById,
                subjectsById,
                excludeCellKey: cellKey,
              });
              if (isSubjectRestricted) {
                // Move subject to open slot where it is not restricted
                const validSlots = slots.filter((s) => isSlotValidForSection(sectionObj, s, scheduleType, config));
                const openSlots = validSlots.filter((s) => {
                  const ck = createCellKey(sectionObj.id, s.id);
                  if (workingAssignments[ck]) return false;
                  if (isSubjectRestrictedForSlot(subjectObj, s, config?.constraints, config, scheduleType, {
                    section: sectionObj,
                    assignments: workingAssignments,
                    slotsById,
                    subjectsById,
                    excludeCellKey: cellKey,
                  })) return false;
                  if (!isDynamicLastPeriodSubject(subjectObj, allPlacementRules3)) {
                    const targetLastInfo = getDynamicLastPeriodInfo({
                      sectionId: sectionObj.id,
                      day: s.day,
                      assignments: workingAssignments,
                      slotsById,
                      subjectsById,
                      placementRules: allPlacementRules3,
                      excludeCellKey: cellKey,
                      dayMaxPeriod: getSectionDayMaxPeriod(sectionObj, s.day, scheduleType, config, s),
                    });
                    if (targetLastInfo.otherLastPeriods.length > 0 && Number(s.period || 0) >= Math.min(...targetLastInfo.otherLastPeriods)) {
                      return false;
                    }
                  }
                  return currentTeacher ? !busyMap.get(currentTeacher.id)?.has(s.id) : true;
                });

                for (const openSlot of openSlots) {
                  let t = currentTeacher && isTeacherEligible({ teacher: currentTeacher, subject: subjectObj, section: sectionObj, slot: openSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionId }) ? currentTeacher : null;
                  if (!t) {
                    t = activeTeachers.find((tch) => isTeacherEligible({ teacher: tch, subject: subjectObj, section: sectionObj, slot: openSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionId }));
                  }
                  if (t) {
                    const newKey = createCellKey(sectionObj.id, openSlot.id);
                    delete workingDrafts[cellKey];
                    delete workingAssignments[cellKey];
                    workingDrafts[newKey] = { subjectId: subjectObj.id, teacherId: t.id };
                    workingAssignments[newKey] = { subjectId: subjectObj.id, teacherId: t.id, source: "auto-fix", updatedAt: new Date().toISOString() };
                    changed = true;
                    break;
                  }
                }

                if (!changed && isDynamicLastPeriodSubject(subjectObj, allPlacementRules3)) {
                  const pRule3 = findPlacementRuleForSubject(subjectObj, allPlacementRules3);
                  const effSubj3 = pRule3 ? { ...subjectObj, ...pRule3 } : subjectObj;
                  const candidateDays =
                    effSubj3.preferredDay && effSubj3.preferredDay !== "any"
                      ? [effSubj3.preferredDay]
                      : Array.from(new Set(validSlots.map((s) => s.day).filter(Boolean)));
                  const dynamicPlan = computeDynamicLastPlacementPlan({
                    section: sectionObj,
                    targetSubject: subjectObj,
                    candidateDays,
                    assignments: workingAssignments,
                    drafts: workingDrafts,
                    validSectionSlots: validSlots,
                    slotsById,
                    subjectsById,
                    sectionsById,
                    facultyById,
                    activeTeachers,
                    config,
                    scheduleType,
                    preferTeacherId: currentTeacher?.id || null,
                    excludeCellKey: cellKey,
                  });
                  if (dynamicPlan) {
                    Object.keys(workingAssignments).forEach((k) => delete workingAssignments[k]);
                    Object.assign(workingAssignments, dynamicPlan.nextAssignments);
                    Object.keys(workingDrafts).forEach((k) => delete workingDrafts[k]);
                    Object.assign(workingDrafts, dynamicPlan.nextDrafts);
                    changed = true;
                  }
                }

                // If no open slot, try intra-section swap
                if (!changed && !isDynamicLastPeriodSubject(subjectObj, allPlacementRules3)) {
                  const sectionCells = Object.keys(workingAssignments).filter((ck) => splitCellKey(ck)[0] === sectionObj.id && ck !== cellKey);
                  for (const otherCk of sectionCells) {
                    const [, oSlotId] = splitCellKey(otherCk);
                    const otherSlot = slotsById.get(oSlotId);
                    const otherAsgn = workingDrafts[otherCk] || workingAssignments[otherCk];
                    const otherSubj = otherAsgn?.subjectId ? subjectsById.get(otherAsgn.subjectId) : null;
                    const otherTeacher = otherAsgn?.teacherId ? facultyById.get(otherAsgn.teacherId) : null;
                    if (!otherSlot || !otherSubj || !otherTeacher) continue;
                    if (isPlacementLockedSubject(otherSubj, allPlacementRules3)) continue;
                    if (isSubjectRestrictedForSlot(subjectObj, otherSlot, config?.constraints, config, scheduleType, {
                      section: sectionObj,
                      assignments: workingAssignments,
                      slotsById,
                      subjectsById,
                      excludeCellKey: otherCk,
                    })) continue;
                    if (isSubjectRestrictedForSlot(otherSubj, slot, config?.constraints, config, scheduleType, {
                      section: sectionObj,
                      assignments: workingAssignments,
                      slotsById,
                      subjectsById,
                      excludeCellKey: cellKey,
                    })) continue;
                    if (otherSlot.day !== slot.day) {
                      const slotLastInfo = getDynamicLastPeriodInfo({
                        sectionId: sectionObj.id,
                        day: slot.day,
                        assignments: workingAssignments,
                        slotsById,
                        subjectsById,
                        placementRules: allPlacementRules3,
                        excludeCellKey: cellKey,
                        dayMaxPeriod: getSectionDayMaxPeriod(sectionObj, slot.day, scheduleType, config, slot),
                      });
                      const otherLastInfo = getDynamicLastPeriodInfo({
                        sectionId: sectionObj.id,
                        day: otherSlot.day,
                        assignments: workingAssignments,
                        slotsById,
                        subjectsById,
                        placementRules: allPlacementRules3,
                        excludeCellKey: otherCk,
                        dayMaxPeriod: getSectionDayMaxPeriod(sectionObj, otherSlot.day, scheduleType, config, otherSlot),
                      });
                      if (slotLastInfo.otherLastPeriods.length > 0 && Number(slot.period || 0) >= Math.min(...slotLastInfo.otherLastPeriods)) continue;
                      if (otherLastInfo.otherLastPeriods.length > 0 && Number(otherSlot.period || 0) >= Math.min(...otherLastInfo.otherLastPeriods)) continue;
                    }

                    let curOk = currentTeacher && isTeacherEligible({ teacher: currentTeacher, subject: subjectObj, section: sectionObj, slot: otherSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionId });
                    let othOk = isTeacherEligible({ teacher: otherTeacher, subject: otherSubj, section: sectionObj, slot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionId });

                    if (curOk && othOk) {
                      workingDrafts[cellKey] = { subjectId: otherSubj.id, teacherId: otherTeacher.id };
                      workingAssignments[cellKey] = { subjectId: otherSubj.id, teacherId: otherTeacher.id, source: "auto-fix", updatedAt: new Date().toISOString() };
                      workingDrafts[otherCk] = { subjectId: subjectObj.id, teacherId: currentTeacher.id };
                      workingAssignments[otherCk] = { subjectId: subjectObj.id, teacherId: currentTeacher.id, source: "auto-fix", updatedAt: new Date().toISOString() };
                      changed = true;
                      break;
                    }
                  }
                }

                if (!changed) {
                  delete workingDrafts[cellKey];
                  delete workingAssignments[cellKey];
                  changed = true;
                }
              } else {
                // 3B. TEACHER is restricted/unavailable/mismatch:
                // Step 1: Find certified substitute teacher at this slot
                const replacementTeacher = activeTeachers.find(
                  (teacher) =>
                    teacher.id !== currentAssignment?.teacherId &&
                    isTeacherEligible({
                      teacher,
                      subject: subjectObj,
                      section: sectionObj,
                      slot,
                      constraints: config?.constraints,
                      teacherBusyBySlot: busyMap,
                      excludedSectionId: sectionObj.id,
                    })
                );

                if (replacementTeacher) {
                  workingDrafts[cellKey] = { subjectId: subjectObj.id, teacherId: replacementTeacher.id };
                  workingAssignments[cellKey] = {
                    subjectId: subjectObj.id,
                    teacherId: replacementTeacher.id,
                    source: "auto-fix",
                    updatedAt: new Date().toISOString(),
                  };
                  changed = true;
                }

                // Step 2: Move class to open slot where current teacher is free and unrestricted
                if (!changed && currentTeacher) {
                  const validSlots = slots.filter((s) => isSlotValidForSection(sectionObj, s, scheduleType, config));
                  const openSlots = validSlots.filter((s) => {
                    const ck = createCellKey(sectionObj.id, s.id);
                    if (workingAssignments[ck]) return false;
                    if (isSubjectRestrictedForSlot(subjectObj, s, config?.constraints, config, scheduleType, {
                      section: sectionObj,
                      assignments: workingAssignments,
                      slotsById,
                      subjectsById,
                      excludeCellKey: cellKey,
                    })) return false;
                    if (!isDynamicLastPeriodSubject(subjectObj, allPlacementRules3)) {
                      const targetLastInfo = getDynamicLastPeriodInfo({
                        sectionId: sectionObj.id,
                        day: s.day,
                        assignments: workingAssignments,
                        slotsById,
                        subjectsById,
                        placementRules: allPlacementRules3,
                        excludeCellKey: cellKey,
                        dayMaxPeriod: getSectionDayMaxPeriod(sectionObj, s.day, scheduleType, config, s),
                      });
                      if (targetLastInfo.otherLastPeriods.length > 0 && Number(s.period || 0) >= Math.min(...targetLastInfo.otherLastPeriods)) {
                        return false;
                      }
                    }
                    if (matchesRestrictedPeriod(s, getTeacherRestrictedPeriods(currentTeacher.id, config?.constraints))) return false;
                    if (matchesUnavailablePeriod(s, currentTeacher.unavailablePeriods)) return false;
                    return !busyMap.get(currentTeacher.id)?.has(s.id);
                  });

                  if (openSlots.length > 0) {
                    const openSlot = openSlots[0];
                    const targetKey = createCellKey(sectionObj.id, openSlot.id);
                    delete workingDrafts[cellKey];
                    delete workingAssignments[cellKey];
                    workingDrafts[targetKey] = { subjectId: subjectObj.id, teacherId: currentTeacher.id };
                    workingAssignments[targetKey] = { subjectId: subjectObj.id, teacherId: currentTeacher.id, source: "auto-fix", updatedAt: new Date().toISOString() };
                    changed = true;
                  }
                }

                // Step 3: Fallback deadlock resolution
                if (!changed) {
                  delete workingDrafts[cellKey];
                  delete workingAssignments[cellKey];
                  changed = true;
                }
              }
            }
            if (changed) break;
          }

          if (changed) {
            fixedCount += 1;
            appliedThisPass = true;
            break;
          }
        }

        // -------------------------------------------------------------
        // Strategy 3B: Reserved Locked-Slot Ownership Conflict
        // -------------------------------------------------------------
        if (message.includes("which is reserved for")) {
          let changed = false;
          const allRules3B = getAllPlacementRules(config, scheduleType);
          for (const cellKey of cellKeys) {
            const [sectionId, slotId] = splitCellKey(cellKey);
            const sectionObj = sectionsById.get(sectionId);
            const slotObj = slotsById.get(slotId);
            const occAsgn = workingDrafts[cellKey] || workingAssignments[cellKey];
            const occSubj = occAsgn?.subjectId ? subjectsById.get(occAsgn.subjectId) : null;
            const occTeacher = occAsgn?.teacherId ? facultyById.get(occAsgn.teacherId) : null;
            if (!sectionObj || !slotObj || !occSubj) continue;

            const validSlots = slots.filter((s) => isSlotValidForSection(sectionObj, s, scheduleType, config));
            const secEligible = getSubjectsForSection(sectionObj, subjects, scheduleType);
            const lockedSubj =
              secEligible.find((es) =>
                getExactLockedSlotsForSubject(es, validSlots, allRules3B).some((ls) => ls.id === slotObj.id)
              ) || null;
            const reservedSlotIds = new Set();
            secEligible.forEach((es) => {
              getExactLockedSlotsForSubject(es, validSlots, allRules3B).forEach((ls) => {
                if (ls?.id) reservedSlotIds.add(ls.id);
              });
            });
            const busyMap = buildTeacherBusyMap(workingAssignments, sectionsById, slotsById);

            // Try swapping with misplaced locked subject first
            if (lockedSubj) {
              const otherEntry = Object.entries(workingAssignments).find(
                ([ck, a]) => ck.startsWith(`${sectionObj.id}|`) && ck !== cellKey && a?.subjectId === lockedSubj.id
              );
              if (otherEntry) {
                const [otherKey, otherAsgn] = otherEntry;
                const [, otherSlotId] = splitCellKey(otherKey);
                const otherSlot = slotsById.get(otherSlotId);
                const otherTeacher = otherAsgn?.teacherId ? facultyById.get(otherAsgn.teacherId) : null;
                if (otherSlot) {
                  const occFits =
                    !isSubjectRestrictedForSlot(occSubj, otherSlot, config?.constraints, config, scheduleType, {
                      section: sectionObj,
                      assignments: workingAssignments,
                      slotsById,
                      subjectsById,
                      excludeCellKey: cellKey,
                    }) &&
                    (!occTeacher ||
                      isTeacherEligible({
                        teacher: occTeacher,
                        subject: occSubj,
                        section: sectionObj,
                        slot: otherSlot,
                        constraints: config?.constraints,
                        teacherBusyBySlot: busyMap,
                        excludedSectionId: sectionObj.id,
                      }));
                  const lockFits =
                    !otherTeacher ||
                    isTeacherEligible({
                      teacher: otherTeacher,
                      subject: lockedSubj,
                      section: sectionObj,
                      slot: slotObj,
                      constraints: config?.constraints,
                      teacherBusyBySlot: busyMap,
                      excludedSectionId: sectionObj.id,
                    });
                  if (occFits && lockFits) {
                    workingAssignments[cellKey] = { ...otherAsgn, source: "auto-fix", updatedAt: new Date().toISOString() };
                    workingAssignments[otherKey] = { ...occAsgn, source: "auto-fix", updatedAt: new Date().toISOString() };
                    workingDrafts[cellKey] = { subjectId: otherAsgn.subjectId, teacherId: otherAsgn.teacherId };
                    workingDrafts[otherKey] = { subjectId: occAsgn.subjectId, teacherId: occAsgn.teacherId };
                    changed = true;
                  }
                }
              }
            }

            // Try relocating Subject B to an open non-reserved slot
            if (!changed) {
              const openReloc = validSlots.find((openSlot) => {
                const openKey = createCellKey(sectionObj.id, openSlot.id);
                if (workingAssignments[openKey] || reservedSlotIds.has(openSlot.id)) return false;
                if (isSubjectRestrictedForSlot(occSubj, openSlot, config?.constraints, config, scheduleType, {
                  section: sectionObj,
                  assignments: workingAssignments,
                  slotsById,
                  subjectsById,
                  excludeCellKey: cellKey,
                })) return false;
                return (
                  !occTeacher ||
                  isTeacherEligible({
                    teacher: occTeacher,
                    subject: occSubj,
                    section: sectionObj,
                    slot: openSlot,
                    constraints: config?.constraints,
                    teacherBusyBySlot: busyMap,
                    excludedSectionId: sectionObj.id,
                  })
                );
              });
              if (openReloc) {
                const openKey = createCellKey(sectionObj.id, openReloc.id);
                delete workingDrafts[cellKey];
                delete workingAssignments[cellKey];
                workingAssignments[openKey] = { ...occAsgn, source: "auto-fix", updatedAt: new Date().toISOString() };
                workingDrafts[openKey] = { subjectId: occAsgn.subjectId, teacherId: occAsgn.teacherId };
                changed = true;
              }
            }

            if (!changed) {
              delete workingDrafts[cellKey];
              delete workingAssignments[cellKey];
              changed = true;
            }
            if (changed) break;
          }
          if (changed) {
            fixedCount += 1;
            appliedThisPass = true;
            break;
          }
        }

        // -------------------------------------------------------------
        // Strategy 3C: Preferred Placement Lock (locked to day or period)
        // -------------------------------------------------------------
        if (message.includes("locked to")) {
          let changed = false;
          for (const cellKey of cellKeys) {
            const [sectionId, slotId] = splitCellKey(cellKey);
            const sectionObj = sectionsById.get(sectionId);
            const currentAssignment = workingDrafts[cellKey] || workingAssignments[cellKey];
            const subjectObj = currentAssignment?.subjectId ? subjectsById.get(currentAssignment.subjectId) : null;
            const currentTeacher = currentAssignment?.teacherId ? facultyById.get(currentAssignment.teacherId) : null;

            if (sectionObj && subjectObj) {
              const allPlacementRules = getAllPlacementRules(config, scheduleType);
              const pRule = findPlacementRuleForSubject(subjectObj, allPlacementRules);
              const effectiveSubj = pRule ? { ...subjectObj, ...pRule } : (subjectObj || {});
              const validSlots = slots.filter((s) => isSlotValidForSection(sectionObj, s, scheduleType, config));
              const busyMap = buildTeacherBusyMap(workingAssignments, sectionsById, slotsById);

              const candidateSlots = validSlots.filter((s) => {
                if (effectiveSubj.preferredDay && effectiveSubj.preferredDay !== "any" && s.day !== effectiveSubj.preferredDay) return false;
                if (isSubjectRestrictedForSlot(subjectObj, s, config?.constraints, config, scheduleType, {
                  section: sectionObj,
                  assignments: workingAssignments,
                  slotsById,
                  subjectsById,
                  excludeCellKey: cellKey,
                })) return false;
                if (!isDynamicLastPeriodSubject(subjectObj, allPlacementRules)) {
                  const targetLastInfo = getDynamicLastPeriodInfo({
                    sectionId: sectionObj.id,
                    day: s.day,
                    assignments: workingAssignments,
                    slotsById,
                    subjectsById,
                    placementRules: allPlacementRules,
                    excludeCellKey: cellKey,
                    dayMaxPeriod: getSectionDayMaxPeriod(sectionObj, s.day, scheduleType, config, s),
                  });
                  if (targetLastInfo.otherLastPeriods.length > 0 && Number(s.period || 0) >= Math.min(...targetLastInfo.otherLastPeriods)) {
                    return false;
                  }
                }
                return true;
              });

              const openMatching = candidateSlots.filter((s) => !workingAssignments[createCellKey(sectionObj.id, s.id)]);
              for (const openSlot of openMatching) {
                let t = currentTeacher && isTeacherEligible({ teacher: currentTeacher, subject: subjectObj, section: sectionObj, slot: openSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionId }) ? currentTeacher : null;
                if (!t) {
                  t = activeTeachers.find((tch) => isTeacherEligible({ teacher: tch, subject: subjectObj, section: sectionObj, slot: openSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionId }));
                }
                if (t) {
                  const targetKey = createCellKey(sectionObj.id, openSlot.id);
                  delete workingDrafts[cellKey];
                  delete workingAssignments[cellKey];
                  workingDrafts[targetKey] = { subjectId: subjectObj.id, teacherId: t.id };
                  workingAssignments[targetKey] = { subjectId: subjectObj.id, teacherId: t.id, source: "auto-fix", updatedAt: new Date().toISOString() };
                  changed = true;
                  break;
                }
              }

              if (!changed) {
                const secEligible3C = getSubjectsForSection(sectionObj, subjects, scheduleType);
                const reserved3C = new Set();
                secEligible3C.forEach((es) => {
                  getExactLockedSlotsForSubject(es, validSlots, allPlacementRules).forEach((ls) => {
                    if (ls?.id) reserved3C.add(ls.id);
                  });
                });
                const curSlot3C = slotsById.get(slotId);
                const occMatching3C = candidateSlots.filter((s) => Boolean(workingAssignments[createCellKey(sectionObj.id, s.id)]));

                for (const occSlot of occMatching3C) {
                  const occKey = createCellKey(sectionObj.id, occSlot.id);
                  const occAsgn = workingAssignments[occKey];
                  const occSubj = occAsgn?.subjectId ? subjectsById.get(occAsgn.subjectId) : null;
                  if (!occAsgn || !occSubj || occSubj.id === subjectObj.id || isPlacementLockedSubject(occSubj, allPlacementRules)) continue;
                  const occTeacher = occAsgn.teacherId ? facultyById.get(occAsgn.teacherId) : null;

                  const targetTeacher3C =
                    currentTeacher && isTeacherEligible({ teacher: currentTeacher, subject: subjectObj, section: sectionObj, slot: occSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionId })
                      ? currentTeacher
                      : activeTeachers.find((tch) => isTeacherEligible({ teacher: tch, subject: subjectObj, section: sectionObj, slot: occSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionId }));
                  if (!targetTeacher3C) continue;

                  // 1. Swap if occupant fits in current cell
                  const occFitsCur =
                    curSlot3C &&
                    !isSubjectRestrictedForSlot(occSubj, curSlot3C, config?.constraints, config, scheduleType, {
                      section: sectionObj,
                      assignments: workingAssignments,
                      slotsById,
                      subjectsById,
                      excludeCellKey: occKey,
                    }) &&
                    (!occTeacher ||
                      isTeacherEligible({
                        teacher: occTeacher,
                        subject: occSubj,
                        section: sectionObj,
                        slot: curSlot3C,
                        constraints: config?.constraints,
                        teacherBusyBySlot: busyMap,
                        excludedSectionId: sectionId,
                      }));
                  if (occFitsCur) {
                    workingAssignments[occKey] = { subjectId: subjectObj.id, teacherId: targetTeacher3C.id, source: "auto-fix", updatedAt: new Date().toISOString() };
                    workingAssignments[cellKey] = { ...occAsgn, source: "auto-fix", updatedAt: new Date().toISOString() };
                    workingDrafts[occKey] = { subjectId: subjectObj.id, teacherId: targetTeacher3C.id };
                    workingDrafts[cellKey] = { subjectId: occAsgn.subjectId, teacherId: occAsgn.teacherId };
                    changed = true;
                    break;
                  }

                  // 2. Relocate occupant to an open non-reserved slot and place Subject A in occSlot
                  const relocSlot3C = validSlots.find((rs) => {
                    const rKey = createCellKey(sectionObj.id, rs.id);
                    if (workingAssignments[rKey] || reserved3C.has(rs.id)) return false;
                    if (isSubjectRestrictedForSlot(occSubj, rs, config?.constraints, config, scheduleType, {
                      section: sectionObj,
                      assignments: workingAssignments,
                      slotsById,
                      subjectsById,
                      excludeCellKey: occKey,
                    })) return false;
                    return !occTeacher || isTeacherEligible({ teacher: occTeacher, subject: occSubj, section: sectionObj, slot: rs, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionId });
                  });
                  if (relocSlot3C) {
                    const rKey = createCellKey(sectionObj.id, relocSlot3C.id);
                    delete workingDrafts[cellKey];
                    delete workingAssignments[cellKey];
                    workingAssignments[rKey] = { ...occAsgn, source: "auto-fix", updatedAt: new Date().toISOString() };
                    workingDrafts[rKey] = { subjectId: occAsgn.subjectId, teacherId: occAsgn.teacherId };
                    workingAssignments[occKey] = { subjectId: subjectObj.id, teacherId: targetTeacher3C.id, source: "auto-fix", updatedAt: new Date().toISOString() };
                    workingDrafts[occKey] = { subjectId: subjectObj.id, teacherId: targetTeacher3C.id };
                    changed = true;
                    break;
                  }
                }
              }

              if (!changed && isDynamicLastPeriodSubject(subjectObj, allPlacementRules)) {
                const candidateDays =
                  effectiveSubj.preferredDay && effectiveSubj.preferredDay !== "any"
                    ? [effectiveSubj.preferredDay]
                    : Array.from(new Set(validSlots.map((s) => s.day).filter(Boolean)));
                const dynamicPlan = computeDynamicLastPlacementPlan({
                  section: sectionObj,
                  targetSubject: subjectObj,
                  candidateDays,
                  assignments: workingAssignments,
                  drafts: workingDrafts,
                  validSectionSlots: validSlots,
                  slotsById,
                  subjectsById,
                  sectionsById,
                  facultyById,
                  activeTeachers,
                  config,
                  scheduleType,
                  preferTeacherId: currentTeacher?.id || null,
                  excludeCellKey: cellKey,
                });
                if (dynamicPlan) {
                  Object.keys(workingAssignments).forEach((k) => delete workingAssignments[k]);
                  Object.assign(workingAssignments, dynamicPlan.nextAssignments);
                  Object.keys(workingDrafts).forEach((k) => delete workingDrafts[k]);
                  Object.assign(workingDrafts, dynamicPlan.nextDrafts);
                  changed = true;
                }
              }

              if (!changed) {
                delete workingDrafts[cellKey];
                delete workingAssignments[cellKey];
                changed = true;
              }
            }
            if (changed) break;
          }

          if (changed) {
            fixedCount += 1;
            appliedThisPass = true;
            break;
          }
        }

        // -------------------------------------------------------------
        // Strategy 3D: Double Period Block
        // -------------------------------------------------------------
        if (message.includes("requires a Double Period block")) {
          if (cellKeys.length > 0) {
            const targetKey = cellKeys[cellKeys.length - 1];
            delete workingDrafts[targetKey];
            delete workingAssignments[targetKey];
            fixedCount += 1;
            appliedThisPass = true;
            break;
          }
        }

        // -------------------------------------------------------------
        // Strategy 4: Specialized Subject Limit Exceeded
        // -------------------------------------------------------------
        if (message.includes("specialized subject assigned")) {
          let changed = false;
          const [firstSectionId] = splitCellKey(cellKeys[0]);
          const sectionObj = sectionsById.get(firstSectionId);

          if (sectionObj && cellKeys.length > 1) {
            const offeredSubjects = getSubjectsForSection(sectionObj, subjects, scheduleType);
            const offeredIds = new Set(offeredSubjects.map((s) => s.id));
            const sectionCellKeys = Object.keys(workingAssignments).filter(
              (ck) => splitCellKey(ck)[0] === sectionObj.id
            );

            // Prefer replacing cells whose subject is NOT in offeredSubjects, or the last specialized subject
            const targetCells = cellKeys.filter((ck) => {
              const a = workingDrafts[ck] || workingAssignments[ck];
              return a?.subjectId && !offeredIds.has(a.subjectId);
            });
            const cellsToFix = targetCells.length > 0 ? targetCells : cellKeys.slice(1);

            for (const cellKey of cellsToFix) {
              const [, slotId] = splitCellKey(cellKey);
              const slot = slotsById.get(slotId);
              if (!slot) continue;

              const subjectCounts = new Map();
              sectionCellKeys.forEach((ck) => {
                if (ck === cellKey) return;
                const a = workingDrafts[ck] || workingAssignments[ck];
                if (a?.subjectId) {
                  subjectCounts.set(a.subjectId, (subjectCounts.get(a.subjectId) || 0) + 1);
                }
              });

              // Only replace with an UNDER-QUOTA eligible subject that is not already on this day
              const underQuotaSubjects = offeredSubjects.filter((s) => {
                const count = subjectCounts.get(s.id) || 0;
                const req = parseBoundedNumber(s.classesPerWeek, 1, 12, 4);
                if (count >= req) return false;
                const hasSameDay = sectionCellKeys.some((ck) => {
                  if (ck === cellKey) return false;
                  const [, sId] = splitCellKey(ck);
                  const sl = slotsById.get(sId);
                  const a = workingDrafts[ck] || workingAssignments[ck];
                  return sl?.day === slot.day && a?.subjectId === s.id;
                });
                return !hasSameDay;
              });

              const allPlacementRules4 = getAllPlacementRules(config, scheduleType);
              const slotLastInfo4 = getDynamicLastPeriodInfo({
                sectionId: sectionObj.id,
                day: slot.day,
                assignments: workingAssignments,
                slotsById,
                subjectsById,
                placementRules: allPlacementRules4,
                excludeCellKey: cellKey,
                dayMaxPeriod: getSectionDayMaxPeriod(sectionObj, slot.day, scheduleType, config, slot),
              });
              const busyMap = buildTeacherBusyMap(workingAssignments, sectionsById, slotsById);
              for (const replacementSubject of underQuotaSubjects) {
                if (isSubjectRestrictedForSlot(replacementSubject, slot, config?.constraints, config, scheduleType, {
                  section: sectionObj,
                  assignments: workingAssignments,
                  slotsById,
                  subjectsById,
                  excludeCellKey: cellKey,
                })) continue;
                if (
                  !isDynamicLastPeriodSubject(replacementSubject, allPlacementRules4) &&
                  slotLastInfo4.otherLastPeriods.length > 0 &&
                  Number(slot.period || 0) >= Math.min(...slotLastInfo4.otherLastPeriods)
                ) {
                  continue;
                }
                const replacementTeacher = activeTeachers.find((teacher) =>
                  isTeacherEligible({
                    teacher,
                    subject: replacementSubject,
                    section: sectionObj,
                    slot,
                    constraints: config?.constraints,
                    teacherBusyBySlot: busyMap,
                    excludedSectionId: sectionObj.id,
                  })
                );

                if (replacementTeacher) {
                  workingDrafts[cellKey] = { subjectId: replacementSubject.id, teacherId: replacementTeacher.id };
                  workingAssignments[cellKey] = {
                    subjectId: replacementSubject.id,
                    teacherId: replacementTeacher.id,
                    source: "auto-fix",
                    updatedAt: new Date().toISOString(),
                  };
                  changed = true;
                  break;
                }
              }

              // If no under-quota replacement subject is needed, unassign the excess/ineligible specialized cell
              if (!changed && !offeredIds.has((workingDrafts[cellKey] || workingAssignments[cellKey])?.subjectId)) {
                delete workingDrafts[cellKey];
                delete workingAssignments[cellKey];
                changed = true;
              }
              if (changed) break;
            }
          }
          if (changed) {
            fixedCount += 1;
            appliedThisPass = true;
            break;
          }
        }

        // -------------------------------------------------------------
        // Strategy 5: Generic Intra-Section Conflict-Minimizing Swap
        // -------------------------------------------------------------
        for (const cellKey of cellKeys) {
          const [sectionId, slotId] = splitCellKey(cellKey);
          const sectionObj = sectionsById.get(sectionId);
          const slot = slotsById.get(slotId);
          const currentAssignment = workingDrafts[cellKey] || workingAssignments[cellKey];

          if (sectionObj && slot && currentAssignment) {
            const otherCellKeys = Object.keys(workingAssignments).filter(
              (ck) => splitCellKey(ck)[0] === sectionObj.id && ck !== cellKey
            );

            let swapDone = false;
            for (const otherKey of otherCellKeys) {
              const [, otherSlotId] = splitCellKey(otherKey);
              const otherSlot = slotsById.get(otherSlotId);
              const otherAssignment = workingDrafts[otherKey] || workingAssignments[otherKey];

              if (!otherSlot || !otherAssignment) continue;

              const subjectA = subjectsById.get(currentAssignment.subjectId);
              const subjectB = subjectsById.get(otherAssignment.subjectId);
              if (!subjectA || !subjectB) continue;

              const busyMap = buildTeacherBusyMap(workingAssignments, sectionsById, slotsById);
              let teacherA = facultyById.get(currentAssignment.teacherId);
              if (!teacherA || !isTeacherEligible({ teacher: teacherA, subject: subjectA, section: sectionObj, slot: otherSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionObj.id })) {
                teacherA = activeTeachers.find((t) => isTeacherEligible({ teacher: t, subject: subjectA, section: sectionObj, slot: otherSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionObj.id }));
              }

              let teacherB = facultyById.get(otherAssignment.teacherId);
              if (!teacherB || !isTeacherEligible({ teacher: teacherB, subject: subjectB, section: sectionObj, slot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionObj.id })) {
                teacherB = activeTeachers.find((t) => isTeacherEligible({ teacher: t, subject: subjectB, section: sectionObj, slot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionObj.id }));
              }

              if (teacherA && teacherB) {
                const testAssignments = {
                  ...workingAssignments,
                  [cellKey]: { subjectId: subjectB.id, teacherId: teacherB.id, source: "auto-fix", updatedAt: new Date().toISOString() },
                  [otherKey]: { subjectId: subjectA.id, teacherId: teacherA.id, source: "auto-fix", updatedAt: new Date().toISOString() },
                };

                const testEval = getEvaluation(testAssignments);
                if (testEval.conflicts.length < evaluation.conflicts.length) {
                  workingDrafts[cellKey] = { subjectId: subjectB.id, teacherId: teacherB.id };
                  workingAssignments[cellKey] = testAssignments[cellKey];
                  workingDrafts[otherKey] = { subjectId: subjectA.id, teacherId: teacherA.id };
                  workingAssignments[otherKey] = testAssignments[otherKey];
                  swapDone = true;
                  break;
                }
              }
            }

            if (swapDone) {
              fixedCount += 1;
              appliedThisPass = true;
              break;
            }
          }
        }

        if (appliedThisPass) break;

        // -------------------------------------------------------------
        // Strategy 6: Duplicate Subject Daily Session Resolution (max 1 per day)
        // -------------------------------------------------------------
        for (const cellKey of cellKeys) {
          const [sectionId, slotId] = splitCellKey(cellKey);
          const sectionObj = sectionsById.get(sectionId);
          const slot = slotsById.get(slotId);
          const currentAssignment = workingDrafts[cellKey] || workingAssignments[cellKey];
          if (!sectionObj || !slot || !currentAssignment) continue;

          const subject = subjectsById.get(currentAssignment.subjectId);
          if (!subject) continue;

          const sectionSlots = slots.filter((s) => isSlotValidForSection(sectionObj, s, scheduleType, config));
          const sameDayCells = sectionSlots
            .filter((s) => s.day === slot.day)
            .map((s) => createCellKey(sectionObj.id, s.id));

          const sameDaySubjectCount = sameDayCells.filter((ck) => {
            const asgn = workingAssignments[ck];
            return asgn && asgn.subjectId === subject.id;
          }).length;

          if (sameDaySubjectCount <= 1) continue; // Not a duplicate session on this day

          const otherDaySlots = sectionSlots.filter((s) => s.day !== slot.day);
          let fixApplied = false;

          for (const targetSlot of otherDaySlots) {
            const targetCellKey = createCellKey(sectionObj.id, targetSlot.id);
            const targetAssignment = workingAssignments[targetCellKey];

            const targetDayCells = sectionSlots.filter((s) => s.day === targetSlot.day).map((s) => createCellKey(sectionObj.id, s.id));
            const subjectOnTargetDay = targetDayCells.some((ck) => workingAssignments[ck]?.subjectId === subject.id);
            if (subjectOnTargetDay) continue;

            const busyMap = buildTeacherBusyMap(workingAssignments, sectionsById, slotsById);

            if (!targetAssignment) {
              let teacher = facultyById.get(currentAssignment.teacherId);
              if (!teacher || !isTeacherEligible({ teacher, subject, section: sectionObj, slot: targetSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionObj.id })) {
                teacher = activeTeachers.find((t) => isTeacherEligible({ teacher: t, subject, section: sectionObj, slot: targetSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionObj.id }));
              }

              if (teacher) {
                const testAssignments = { ...workingAssignments };
                delete testAssignments[cellKey];
                testAssignments[targetCellKey] = { subjectId: subject.id, teacherId: teacher.id, source: "auto-fix", updatedAt: new Date().toISOString() };

                const testEval = getEvaluation(testAssignments);
                if (testEval.conflicts.length < evaluation.conflicts.length) {
                  delete workingDrafts[cellKey];
                  delete workingAssignments[cellKey];
                  workingDrafts[targetCellKey] = { subjectId: subject.id, teacherId: teacher.id };
                  workingAssignments[targetCellKey] = testAssignments[targetCellKey];
                  fixApplied = true;
                  break;
                }
              }
            } else {
              const targetSubject = subjectsById.get(targetAssignment.subjectId);
              if (!targetSubject) continue;

              const subjectBOnCurrentDay = sameDayCells.some((ck) => ck !== cellKey && workingAssignments[ck]?.subjectId === targetSubject.id);
              if (subjectBOnCurrentDay) continue;

              let teacherA = facultyById.get(currentAssignment.teacherId);
              if (!teacherA || !isTeacherEligible({ teacher: teacherA, subject, section: sectionObj, slot: targetSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionObj.id })) {
                teacherA = activeTeachers.find((t) => isTeacherEligible({ teacher: t, subject, section: sectionObj, slot: targetSlot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionObj.id }));
              }

              let teacherB = facultyById.get(targetAssignment.teacherId);
              if (!teacherB || !isTeacherEligible({ teacher: teacherB, subject: targetSubject, section: sectionObj, slot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionObj.id })) {
                teacherB = activeTeachers.find((t) => isTeacherEligible({ teacher: t, subject: targetSubject, section: sectionObj, slot, constraints: config?.constraints, teacherBusyBySlot: busyMap, excludedSectionId: sectionObj.id }));
              }

              if (teacherA && teacherB) {
                const testAssignments = {
                  ...workingAssignments,
                  [cellKey]: { subjectId: targetSubject.id, teacherId: teacherB.id, source: "auto-fix", updatedAt: new Date().toISOString() },
                  [targetCellKey]: { subjectId: subject.id, teacherId: teacherA.id, source: "auto-fix", updatedAt: new Date().toISOString() },
                };

                const testEval = getEvaluation(testAssignments);
                if (testEval.conflicts.length < evaluation.conflicts.length) {
                  workingDrafts[cellKey] = { subjectId: targetSubject.id, teacherId: teacherB.id };
                  workingAssignments[cellKey] = testAssignments[cellKey];
                  workingDrafts[targetCellKey] = { subjectId: subject.id, teacherId: teacherA.id };
                  workingAssignments[targetCellKey] = testAssignments[targetCellKey];
                  fixApplied = true;
                  break;
                }
              }
            }
          }

          if (fixApplied) {
            fixedCount += 1;
            appliedThisPass = true;
            break;
          }
        }

        if (appliedThisPass) break;
      }
    }

    const finalEvaluation = evaluateSchedule({
      assignments: workingAssignments,
      sections,
      slots,
      subjects,
      teachers: activeTeachers,
      scheduleType,
      config,
    });

    setCellEditorDrafts(workingDrafts);
    const nowIso = new Date().toISOString();
    const updatedScheduleObj = {
      ...schedule,
      assignments: workingAssignments,
      conflicts: finalEvaluation.conflicts,
      conflictDetails: finalEvaluation.conflictDetails,
      teacherLoadPercent: finalEvaluation.teacherLoadPercent,
      updatedAt: nowIso,
    };
    setSchedule(updatedScheduleObj);
    persistFacultyLoadPercent(finalEvaluation.teacherLoadPercent);

    // Persist auto-fixed schedule ONLY if currently loaded schedule matches an existing saved draft by exact ID
    try {
      const currentDrafts = loadJson(DRAFTS_STORAGE_KEY, []);
      if (schedule.id && Array.isArray(currentDrafts) && currentDrafts.length > 0) {
        let matched = false;
        const nextDrafts = currentDrafts.map((d) => {
          if (d.id === schedule.id) {
            matched = true;
            return {
              ...d,
              updatedAt: nowIso,
              schedule: {
                ...(d.schedule || {}),
                ...updatedScheduleObj,
              },
            };
          }
          return d;
        });
        if (matched) {
          setDrafts(nextDrafts);
          saveJson(DRAFTS_STORAGE_KEY, nextDrafts);
        }
      }
    } catch (e) {
      console.warn("Could not persist auto-fixed schedule to drafts:", e);
    }

    if (finalEvaluation.conflicts.length > 0) {
      const underScheduledConflicts = finalEvaluation.conflicts.filter((c) =>
        c.includes("required recurring daily period")
      );

      let capacityIssue = null;
      for (const sec of sections) {
        const secSlots = slots.filter((s) => isSlotValidForSection(sec, s, scheduleType, config));
        const secSubjs = getSubjectsForSection(sec, subjects, scheduleType);
        const totalReq = secSubjs.reduce(
          (sum, sub) => sum + parseBoundedNumber(sub?.classesPerWeek, 1, 12, 4),
          0
        );
        if (totalReq > secSlots.length) {
          const deficit = totalReq - secSlots.length;
          const secName = formatConflictSectionName(sec);
          capacityIssue = { secName, totalReq, slotCount: secSlots.length, deficit };
          break;
        }
      }

      if (underScheduledConflicts.length > 0 && capacityIssue) {
        if (fixedCount > 0) {
          showNotice(`Auto-fix resolved ${fixedCount} conflict(s) (${beforeCount} -> ${finalEvaluation.conflicts.length}). Note: ${capacityIssue.secName} requires ${capacityIssue.totalReq} weekly periods, but timetable physically only has ${capacityIssue.slotCount} slots (${capacityIssue.deficit} slot shortage).`, "info");
        } else {
          showNotice(`Timetable capacity shortage: ${capacityIssue.secName} requires ${capacityIssue.totalReq} weekly periods, but timetable physically only has ${capacityIssue.slotCount} slots (${capacityIssue.deficit} slot shortage). Please adjust periods in School Profile.`, "info");
        }
        setActiveDrawerTab("conflicts");
        return;
      }

      if (fixedCount > 0) {
        showNotice(`Auto-fix applied ${fixedCount} fix(es) (${beforeCount} -> ${finalEvaluation.conflicts.length} conflicts remaining).`, "success");
        return;
      }

      showNotice(
        `No automatic fixes available for the remaining ${finalEvaluation.conflicts.length} conflict(s). Review individual suggestions or adjust period restrictions.`,
        "info"
      );
      return;
    }

    if (fixedCount > 0) {
      showNotice(`All conflicts resolved (${beforeCount} -> 0 conflicts; ${fixedCount} fix${fixedCount > 1 ? "es" : ""} applied).`, "success");
    } else {
      showNotice("No conflicts detected. All section and teacher assignments are valid.", "success");
    }
      } finally {
        setIsAutoFixing(false);
      }
    }, 20);
  };

  const handleAutoDistributeFromChecklist = () => {
    if (isAutoFixing) return;
    if (sections.length === 0) {
      showNotice("No sections found for this schedule type.", "error");
      return;
    }

    const existingAssignments = {};
    Object.entries(effectiveAssignmentsForDisplay || {}).forEach(([cellKey, asgn]) => {
      if (!asgn || !asgn.subjectId) return;
      const hasTeacher =
        Boolean(asgn.teacherId) ||
        (Array.isArray(asgn.coTeacherIds) && asgn.coTeacherIds.some(Boolean)) ||
        (Array.isArray(asgn.breakoutAssignments) && asgn.breakoutAssignments.some((b) => b?.teacherId));
      if (hasTeacher) {
        existingAssignments[cellKey] = { ...asgn };
      }
    });

    const lockedCount = Object.keys(existingAssignments).length;
    if (lockedCount === 0) {
      handleGenerateSchedule({ showSummaryModal: false });
      return;
    }

    setIsAutoFixing(true);
    window.setTimeout(() => {
      try {
        const activeConfigSnapshot = JSON.parse(JSON.stringify(activeConfig));
        const builtSlots = buildSlots(scheduleType, activeConfig, { deriveJhsPeriods: isGeneratorMode, subjects });
        const startTime = typeof performance !== "undefined" ? performance.now() : Date.now();
        const autoSchedule = generateSchedule({
          scheduleType,
          sections,
          slots: builtSlots,
          subjects,
          activeTeachers,
          config: activeConfig,
          lockedAssignments: existingAssignments,
        });
        const endTime = typeof performance !== "undefined" ? performance.now() : Date.now();
        const elapsedMs = Math.max(0.1, Math.round((endTime - startTime) * 10) / 10);
        const elapsedSeconds = (elapsedMs / 1000).toFixed(3);

        const existingDraft = drafts.find((d) => d.id === schedule?.id);
        const isEditingPublished =
          Boolean(existingDraft && (existingDraft.status === "published" || publishedSchedules?.[scheduleType]?.id === existingDraft.id)) ||
          Boolean(schedule?.status === "published");
        const targetDraftId = !isEditingPublished && schedule?.id ? schedule.id : `draft-${scheduleType}-latest`;

        const updatedSchedule = {
          ...autoSchedule,
          id: targetDraftId,
          config: activeConfigSnapshot,
          status: "draft",
          generationTimeMs: elapsedMs,
          generationTimeSec: elapsedSeconds,
        };

        setSchedule(updatedSchedule);
        setCellEditorDrafts({});
        setHoveredCellKey("");

        try {
          const now = new Date().toISOString();
          const draftObj = {
            id: targetDraftId,
            scheduleType,
            name:
              existingDraft && !isEditingPublished && existingDraft.name
                ? existingDraft.name
                : `${getScheduleTypeLabel(scheduleType)} Draft — ${formatDateTime(now)}`,
            status: "draft",
            updatedAt: now,
            schedule: {
              ...updatedSchedule,
              sections,
              slots: builtSlots,
              subjects,
              teachers: activeTeachers,
              config: activeConfigSnapshot,
              status: "draft",
              updatedAt: now,
            },
            config: activeConfigSnapshot,
          };
          const currentDrafts = loadJson(DRAFTS_STORAGE_KEY, []);
          const nextDrafts = upsertDraft(Array.isArray(currentDrafts) ? currentDrafts : [], draftObj);
          setDrafts(nextDrafts);
          saveJson(DRAFTS_STORAGE_KEY, nextDrafts);
          persistFacultyLoadPercent(updatedSchedule?.teacherLoadPercent || {});
          window.dispatchEvent(
            new CustomEvent("turotugma:schedule-updated", { detail: { type: "draft", scheduleType, id: draftObj.id } })
          );
        } catch (e) {
          console.warn("Could not auto-save auto-distributed draft:", e);
        }

        const totalNow = Object.keys(updatedSchedule.assignments || {}).length;
        const newlyAddedCount = Math.max(0, totalNow - lockedCount);
        const unresolved = (updatedSchedule.conflicts || []).length;

        if (newlyAddedCount === 0 && unresolved === 0) {
          showNotice(
            "All section-subject periods are already assigned with 0 conflicts. Existing assignments were preserved.",
            "success"
          );
        } else if (unresolved > 0) {
          showNotice(
            `Auto-distributed ${newlyAddedCount} unassigned period(s) in ${elapsedMs} ms while preserving ${lockedCount} existing assignment(s) (${unresolved} unresolved conflict(s)).`,
            "error"
          );
        } else {
          showNotice(
            `Auto-distributed ${newlyAddedCount} unassigned period(s) in ${elapsedMs} ms while preserving ${lockedCount} existing assignment(s) with 0 conflicts.`,
            "success"
          );
        }
      } finally {
        setIsAutoFixing(false);
      }
    }, 10);
  };

  const handleSaveDraft = () => {
    try {
      const now = new Date().toISOString();
      const existing = drafts.find((draft) => draft.id === schedule?.id);
      const isEditingPublished =
        Boolean(existing && (existing.status === "published" || publishedSchedules?.[scheduleType]?.id === existing.id)) ||
        Boolean(schedule?.status === "published");
      const configSnapshot = JSON.parse(JSON.stringify(schedule?.config || config || activeConfig));

      // Merge any manual cell draft edits into assignments (accurately deleting cleared cells)
      const mergedAssignments = { ...(schedule?.assignments || {}) };
      Object.entries(cellEditorDrafts || {}).forEach(([cellKey, draft]) => {
        if (!draft || !draft.subjectId || !draft.teacherId) {
          delete mergedAssignments[cellKey];
        } else {
          const prevCell = mergedAssignments[cellKey] || {};
          mergedAssignments[cellKey] = {
            ...prevCell,
            subjectId: draft.subjectId,
            teacherId: draft.teacherId,
            coTeacherIds: draft.coTeacherIds !== undefined ? draft.coTeacherIds : prevCell.coTeacherIds,
            breakoutAssignments: draft.breakoutAssignments !== undefined ? draft.breakoutAssignments : prevCell.breakoutAssignments,
            breakoutNote: draft.breakoutNote !== undefined ? draft.breakoutNote : prevCell.breakoutNote,
            source: "manual",
            updatedAt: now,
          };
        }
      });

      const draftEvaluation = evaluateSchedule({
        assignments: mergedAssignments,
        sections,
        slots,
        subjects,
        teachers: activeTeachers,
        scheduleType,
        config,
      });

      const targetDraftId = isEditingPublished
        ? `draft-${Date.now()}`
        : (existing?.id || schedule?.id || `draft-${Date.now()}`);

      const draftSchedule = {
        ...(schedule || {}),
        id: targetDraftId,
        scheduleType,
        assignments: mergedAssignments,
        sections: sections,
        slots: slots,
        subjects: subjects,
        teachers: activeTeachers,
        config: configSnapshot,
        status: "draft",
        conflicts: draftEvaluation.conflicts || [],
        conflictDetails: draftEvaluation.conflictDetails || [],
        teacherLoadPercent: draftEvaluation.teacherLoadPercent || {},
        updatedAt: now,
      };

      const nextDraft = {
        id: draftSchedule.id,
        scheduleType,
        name: `${getScheduleTypeLabel(scheduleType)} — ${formatDateTime(now)}`,
        status: "draft",
        updatedAt: now,
        schedule: draftSchedule,
        config: configSnapshot,
      };

      const nextDrafts = upsertDraft(drafts, nextDraft);
      setDrafts(nextDrafts);
      saveJson(DRAFTS_STORAGE_KEY, nextDrafts);
      if (typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("turotugma:schedule-updated", { detail: { type: "draft", id: nextDraft.id } }));
      }

      setSchedule(draftSchedule);
      setCellEditorDrafts({});
      const freshCount = (draftEvaluation.conflicts || []).length;
      showNotice(`Draft saved successfully (${freshCount} conflict${freshCount === 1 ? "" : "s"}).`, "success");
    } catch (err) {
      console.error("Error saving draft:", err);
      showNotice("Could not save draft. Storage quota might be full.", "error");
    }
  };

  const [confirmModal, setConfirmModal] = useState({ open: false, message: '', onConfirm: null, title: '', confirmLabel: '', confirmColor: '#2563eb' });
  const [compactGrid, setCompactGrid] = useState(false);

  const handlePublish = () => {
    if (readOnly) return;

    const mergedAssignments = { ...(schedule?.assignments || {}) };
    Object.entries(cellEditorDrafts || {}).forEach(([cellKey, draft]) => {
      if (!draft || !draft.subjectId || !draft.teacherId) {
        delete mergedAssignments[cellKey];
      } else {
        const prevCell = mergedAssignments[cellKey] || {};
        mergedAssignments[cellKey] = {
          ...prevCell,
          subjectId: draft.subjectId,
          teacherId: draft.teacherId,
          coTeacherIds: draft.coTeacherIds !== undefined ? draft.coTeacherIds : prevCell.coTeacherIds,
          breakoutAssignments: draft.breakoutAssignments !== undefined ? draft.breakoutAssignments : prevCell.breakoutAssignments,
          breakoutNote: draft.breakoutNote !== undefined ? draft.breakoutNote : prevCell.breakoutNote,
          source: "manual",
          updatedAt: new Date().toISOString(),
        };
      }
    });

    const totalAssignedCells = Object.keys(mergedAssignments).length;
    if (!schedule && totalAssignedCells === 0) {
      showNotice("Cannot publish an empty schedule. Please assign at least one subject/teacher.", "error");
      return;
    }

    const publishEvaluation = evaluateSchedule({
      assignments: mergedAssignments,
      sections,
      slots,
      subjects,
      teachers: activeTeachers,
      scheduleType,
      config,
    });

    const totalConflicts = (publishEvaluation.conflicts?.length || 0);
    const invalidCells = assignmentValidationSummary?.invalidAssigned || 0;

    // Evaluate Subject Distribution coverage across all sections (including cell conflicts)
    const publishConflictMap = new Map();
    (publishEvaluation.conflictDetails || []).forEach((entry) => {
      const msg = sanitizeText(entry?.message);
      const cellKeys = Array.isArray(entry?.cellKeys) ? entry.cellKeys : [];
      if (!msg || cellKeys.length === 0) return;
      cellKeys.forEach((ck) => {
        const existing = publishConflictMap.get(ck) || [];
        if (!existing.includes(msg)) publishConflictMap.set(ck, [...existing, msg]);
      });
    });

    const distMetrics = computeSubjectDistributionMetrics({
      sections,
      subjects,
      scheduleType,
      assignments: mergedAssignments,
      subjectsById,
      slots,
      facultyById,
      conflictMessagesByCell: publishConflictMap,
    });

    const isDist100 = distMetrics.isComplete || distMetrics.percentage >= 100;
    const isNoConflict = totalConflicts === 0 && invalidCells === 0;
    const scheduleLabel = scheduleType === "shs" ? "Senior High School" : "Junior High School";

    if (isNoConflict && isDist100) {
      // 0 conflicts and 100% distribution: prompt explicit confirmation before proceeding
      setConfirmModal({
        open: true,
        title: "Confirm Official Schedule Publication",
        confirmLabel: "Publish Official Schedule",
        confirmColor: "#2563eb",
        message: `All curriculum subjects are 100% distributed across all sections with 0 scheduling conflicts. Proceed to publish the official ${scheduleLabel} timetable for school-wide viewing?`,
        onConfirm: () => {
          setConfirmModal({ open: false, message: '', onConfirm: null });
          setSchedule((current) =>
            current
              ? {
                ...current,
                assignments: mergedAssignments,
                conflicts: publishEvaluation.conflicts,
                conflictDetails: publishEvaluation.conflictDetails,
                teacherLoadPercent: publishEvaluation.teacherLoadPercent,
                updatedAt: new Date().toISOString(),
              }
              : current
          );
          doPublish();
        },
        onCancel: () => setConfirmModal({ open: false, message: '', onConfirm: null }),
      });
      return;
    }

    // Warnings exist (conflicts > 0 or distribution < 100%)
    let warningMsg = '';
    if (totalConflicts > 0 && !isDist100) {
      warningMsg = `There are ${totalConflicts} conflict(s) detected and subject distribution is at ${distMetrics.percentage}% (${distMetrics.incompleteCount} subject(s) not fully distributed). Do you want to publish anyway?`;
    } else if (totalConflicts > 0) {
      warningMsg = `There are ${totalConflicts} conflict(s) detected. Do you want to publish anyway?`;
    } else if (invalidCells > 0) {
      warningMsg = `There are ${invalidCells} invalid cell assignment(s). Do you want to publish anyway?`;
    } else if (!isDist100) {
      warningMsg = `Subject distribution is currently at ${distMetrics.percentage}% (${distMetrics.incompleteCount} subject(s) not fully distributed across all sections). Do you want to publish anyway?`;
    }

    setConfirmModal({
      open: true,
      title: "Publish Warning",
      confirmLabel: "Publish Anyway",
      confirmColor: "#b53f4e",
      message: warningMsg,
      onConfirm: () => {
        setConfirmModal({ open: false, message: '', onConfirm: null });
        setSchedule((current) =>
          current
            ? {
              ...current,
              assignments: mergedAssignments,
              conflicts: publishEvaluation.conflicts,
              conflictDetails: publishEvaluation.conflictDetails,
              teacherLoadPercent: publishEvaluation.teacherLoadPercent,
              updatedAt: new Date().toISOString(),
            }
            : current
        );
        doPublish();
      },
      onCancel: () => setConfirmModal({ open: false, message: '', onConfirm: null }),
    });
  };

  function doPublish() {
    const now = new Date().toISOString();
    // Merge any manual cell draft edits into assignments (accurately deleting cleared cells)
    const mergedAssignments = { ...(schedule?.assignments || {}) };
    Object.entries(cellEditorDrafts || {}).forEach(([cellKey, draft]) => {
      if (!draft || !draft.subjectId || !draft.teacherId) {
        delete mergedAssignments[cellKey];
      } else {
        const prevCell = mergedAssignments[cellKey] || {};
        mergedAssignments[cellKey] = {
          ...prevCell,
          subjectId: draft.subjectId,
          teacherId: draft.teacherId,
          coTeacherIds: draft.coTeacherIds !== undefined ? draft.coTeacherIds : prevCell.coTeacherIds,
          breakoutAssignments: draft.breakoutAssignments !== undefined ? draft.breakoutAssignments : prevCell.breakoutAssignments,
          breakoutNote: draft.breakoutNote !== undefined ? draft.breakoutNote : prevCell.breakoutNote,
          source: "manual",
          updatedAt: now,
        };
      }
    });

    const publishEvaluation = schedule
      ? evaluateSchedule({
        assignments: mergedAssignments,
        sections,
        slots,
        subjects,
        teachers: activeTeachers,
        scheduleType,
        config,
      })
      : { conflicts: [], conflictDetails: [], teacherLoadPercent: {} };

    const configSnapshot = JSON.parse(JSON.stringify(schedule?.config || config || activeConfig));
    const publishedSchedule = {
      ...(schedule || {}),
      id: schedule?.id || `published-${scheduleType}-${Date.now()}`,
      scheduleType,
      assignments: mergedAssignments,
      sections: sections,
      slots: slots,
      subjects: subjects,
      teachers: activeTeachers,
      config: configSnapshot,
      status: "published",
      publishedAt: now,
      conflicts: publishEvaluation.conflicts,
      conflictDetails: publishEvaluation.conflictDetails,
      teacherLoadPercent: publishEvaluation.teacherLoadPercent,
      updatedAt: now,
    };

    const nextPublished = {
      ...publishedSchedules,
      [scheduleType]: publishedSchedule,
    };

    setPublishedSchedules(nextPublished);
    saveJson(PUBLISHED_STORAGE_KEY, nextPublished);

    // Also save published schedule in Drafts marked "published", demoting any prior published entry of this level
    try {
      const currentDrafts = loadJson(DRAFTS_STORAGE_KEY, []);
      const demotedDrafts = (Array.isArray(currentDrafts) ? currentDrafts : []).map((d) => {
        if ((d.scheduleType || d.schedule?.scheduleType) === scheduleType && (d.status === "published" || d.schedule?.status === "published")) {
          return {
            ...d,
            status: "draft",
            schedule: d.schedule ? { ...d.schedule, status: "draft" } : d.schedule,
          };
        }
        return d;
      });
      const existingMatchingDraft = demotedDrafts.find((d) => d.id === publishedSchedule.id);
      const publishedDraftEntry = {
        id: publishedSchedule.id,
        scheduleType,
        name: existingMatchingDraft?.name || `${getScheduleTypeLabel(scheduleType)} — ${formatDateTime(now)}`,
        status: "published",
        publishedAt: now,
        updatedAt: now,
        schedule: publishedSchedule,
        config: configSnapshot,
      };
      const nextDrafts = upsertDraft(demotedDrafts, publishedDraftEntry);
      setDrafts(nextDrafts);
      saveJson(DRAFTS_STORAGE_KEY, nextDrafts);
    } catch (e) {
      console.warn("Could not save published schedule into drafts list:", e);
    }

    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent("turotugma:schedule-updated", { detail: { type: "published", scheduleType, id: publishedSchedule.id } }));
    }

    setSchedule(publishedSchedule);
    setCellEditorDrafts({});
    persistFacultyLoadPercent(publishEvaluation?.teacherLoadPercent || schedule?.teacherLoadPercent || {});
    setDataRefreshToken((current) => current + 1);

    showNotice("Schedule published and saved in Drafts as Published.", "success");
  }

  const handleLoadDraft = (draftId) => {
    const selectedDraft = drafts.find((draft) => draft.id === draftId) || draftsForCurrentSchedule.find((draft) => draft.id === draftId);
    if (!selectedDraft) {
      showNotice("Draft not found.", "error");
      return;
    }

    const targetType = selectedDraft.scheduleType || selectedDraft.schedule?.scheduleType || scheduleType;
    if (targetType !== scheduleType) {
      pendingLoadDraftIdRef.current = selectedDraft.id;
      setScheduleType(targetType);
    }

    const isPublishedDraft =
      selectedDraft.status === "published" ||
      selectedDraft.schedule?.status === "published" ||
      publishedSchedules?.[targetType]?.id === selectedDraft.id;

    const loadedConfig = selectedDraft.config || selectedDraft.schedule?.config || activeConfig;
    setSchedule({
      ...selectedDraft.schedule,
      id: selectedDraft.id,
      config: loadedConfig,
      status: isPublishedDraft ? "published" : "draft",
    });
    setShowDraftsPanel(false);
    setPreviewDraftModal(null);
    setCellEditorDrafts({});
    setHoveredCellKey("");
    showNotice(`Loaded "${selectedDraft.name}".`, "success");
  };

  const handleDeleteDraft = (draftId, skipModal = false) => {
    const targetDraft = drafts.find((d) => d.id === draftId);
    const targetType = targetDraft?.scheduleType || targetDraft?.schedule?.scheduleType || scheduleType;
    const isPublishedDraft = Boolean(
      targetDraft?.status === "published" ||
      targetDraft?.schedule?.status === "published" ||
      publishedSchedules?.[targetType]?.id === draftId
    );
    if (isPublishedDraft) {
      showNotice("The currently published schedule cannot be deleted. Publish another schedule first.", "error");
      return;
    }

    const draftName = targetDraft?.name || "this draft";
    const executeDelete = () => {
      const nextDrafts = drafts.filter((draft) => draft.id !== draftId);
      setDrafts(nextDrafts);
      saveJson(DRAFTS_STORAGE_KEY, nextDrafts);

      if (schedule?.id === draftId) {
        setSchedule(null);
        setCellEditorDrafts({});
        setHoveredCellKey("");
      }

      showNotice(`Deleted draft "${draftName}".`, "success");
    };

    if (skipModal) {
      executeDelete();
      return;
    }

    setConfirmModal({
      open: true,
      title: "Delete Draft",
      message: `Are you sure you want to delete "${draftName}"? This action cannot be undone.`,
      confirmLabel: "Delete Draft",
      confirmColor: "#dc2626",
      onConfirm: () => {
        setConfirmModal({ open: false, message: '', onConfirm: null });
        executeDelete();
      },
      onCancel: () => setConfirmModal({ open: false, message: '', onConfirm: null }),
    });
  };

  const handleExportCurrentSchedule = () => {
    if (!schedule) {
      showNotice("Please generate or load a schedule first before exporting.", "warning");
      return;
    }

    const now = new Date().toISOString();
    const configSnapshot = JSON.parse(JSON.stringify(schedule?.config || config || activeConfig));
    const mergedAssignments = { ...(schedule?.assignments || {}) };
    Object.entries(cellEditorDrafts || {}).forEach(([cellKey, draft]) => {
      if (!draft || !draft.subjectId || !draft.teacherId) {
        delete mergedAssignments[cellKey];
      } else {
        const existingCell = schedule?.assignments?.[cellKey] || {};
        mergedAssignments[cellKey] = {
          ...existingCell,
          subjectId: draft.subjectId,
          teacherId: draft.teacherId,
          coTeacherIds: draft.coTeacherIds ?? existingCell.coTeacherIds,
          breakoutAssignments: draft.breakoutAssignments ?? existingCell.breakoutAssignments,
          breakoutNote: draft.breakoutNote ?? existingCell.breakoutNote,
          source: "manual",
          updatedAt: now,
        };
      }
    });

    const exportDraftData = {
      id: schedule.id || `working-${scheduleType || "jhs"}`,
      scheduleType,
      name: schedule.name || `Working Schedule — ${(scheduleType || "jhs").toUpperCase()}`,
      updatedAt: now,
      schedule: {
        ...schedule,
        assignments: mergedAssignments,
        sections: sections,
        slots: slots,
        subjects: subjects,
        teachers: activeTeachers,
        config: configSnapshot,
        updatedAt: now,
        status: schedule.status || "draft",
      },
      config: configSnapshot,
    };

    setPreviewDraftModal(exportDraftData);
  };

  const getCellDraft = (sectionId, slotId) => {
    const cellKey = createCellKey(sectionId, slotId);
    const draft = cellEditorDrafts[cellKey];
    const assignment = schedule?.assignments?.[cellKey];

    return {
      cellKey,
      subjectId: draft?.subjectId ?? assignment?.subjectId ?? "",
      teacherId: draft?.teacherId ?? assignment?.teacherId ?? "",
      breakoutAssignments: draft?.breakoutAssignments ?? assignment?.breakoutAssignments ?? null,
      coTeacherIds: draft?.coTeacherIds ?? assignment?.coTeacherIds ?? null,
    };
  };

  const applyCellAssignment = ({
    section,
    slot,
    subjectId,
    teacherId,
    coTeacherIds,
    breakoutAssignments,
    breakoutNote,
  }) => {
    const now = new Date().toISOString();
    const baseSchedule = schedule || {
      id: `draft-${Date.now()}`,
      scheduleType,
      createdAt: now,
      updatedAt: now,
      assignments: {},
      conflicts: [],
      conflictDetails: [],
      teacherLoadPercent: {},
      status: "draft",
    };

    if (!isSlotValidForSection(section, slot, scheduleType, config)) {
      showNotice("Selected period is not allowed for this section.", "error");
      return;
    }

    const eligibleSubjects = getSubjectsForSection(section, subjects, scheduleType);
    const selectedSubject = eligibleSubjects.find((item) => item.id === subjectId);
    if (!selectedSubject) {
      showNotice("Selected subject is not eligible for this section.", "error");
      return;
    }

    const resolvedTeacherId =
      teacherId ||
      (Array.isArray(breakoutAssignments)
        ? breakoutAssignments.find((b) => b.teacherId)?.teacherId
        : null);
    const teacher = facultyById.get(resolvedTeacherId);
    if (!teacher) {
      showNotice("Selected teacher not found.", "error");
      return;
    }

    const derivedCoTeacherIds = Array.isArray(coTeacherIds) && coTeacherIds.length > 0
      ? coTeacherIds
      : Array.isArray(breakoutAssignments) && breakoutAssignments.length > 0
        ? breakoutAssignments.map((b) => b.teacherId).filter((id) => id && id !== teacher.id)
        : undefined;

    const derivedBreakoutNote = breakoutNote || (
      Array.isArray(breakoutAssignments) && breakoutAssignments.length > 0
        ? breakoutAssignments
            .map((b) => `${String(b.stream || "Stream").toUpperCase()} – ${b.teacherName || facultyById.get(b.teacherId)?.name || "Unassigned"}`)
            .join("; ")
        : undefined
    );

    const cellKey = createCellKey(section.id, slot.id);
    const nextAssignments = {
      ...(baseSchedule.assignments || {}),
      [cellKey]: {
        subjectId: selectedSubject.id,
        teacherId: teacher.id,
        coTeacherIds: derivedCoTeacherIds && derivedCoTeacherIds.length > 0 ? derivedCoTeacherIds : undefined,
        breakoutAssignments: Array.isArray(breakoutAssignments) && breakoutAssignments.length > 0 ? breakoutAssignments : undefined,
        breakoutNote: derivedBreakoutNote || undefined,
        source: "manual",
        updatedAt: now,
      },
    };

    const evaluation = evaluateSchedule({
      assignments: nextAssignments,
      sections,
      slots,
      subjects,
      teachers: activeTeachers,
      scheduleType,
      config,
    });

    setSchedule({
      ...baseSchedule,
      assignments: nextAssignments,
      conflicts: evaluation.conflicts,
      conflictDetails: evaluation.conflictDetails,
      teacherLoadPercent: evaluation.teacherLoadPercent,
      updatedAt: now,
    });

    persistFacultyLoadPercent(evaluation.teacherLoadPercent);

    setCellEditorDrafts((prev) => ({
      ...prev,
      [cellKey]: {
        subjectId: selectedSubject.id,
        teacherId: teacher.id,
        coTeacherIds: derivedCoTeacherIds && derivedCoTeacherIds.length > 0 ? derivedCoTeacherIds : undefined,
        breakoutAssignments: Array.isArray(breakoutAssignments) && breakoutAssignments.length > 0 ? breakoutAssignments : undefined,
        breakoutNote: derivedBreakoutNote || undefined,
      },
    }));

    showNotice("Assignment saved.", "success");
  };

  const removeAssignmentFromCell = (section, slot, showMessage = true, nextDraft = null) => {
    if (!schedule) {
      return;
    }

    const cellKey = createCellKey(section.id, slot.id);
    if (!schedule.assignments?.[cellKey]) {
      if (showMessage) {
        showNotice("No assignment found in selected cell.", "error");
      }
      return;
    }

    const nextAssignments = { ...schedule.assignments };
    delete nextAssignments[cellKey];

    const evaluation = evaluateSchedule({
      assignments: nextAssignments,
      sections,
      slots,
      subjects,
      teachers: activeTeachers,
      scheduleType,
      config,
    });

    setSchedule((current) => ({
      ...current,
      assignments: nextAssignments,
      conflicts: evaluation.conflicts,
      conflictDetails: evaluation.conflictDetails,
      teacherLoadPercent: evaluation.teacherLoadPercent,
      updatedAt: new Date().toISOString(),
    }));

    setCellEditorDrafts((prev) => ({
      ...prev,
      [cellKey]: nextDraft || { subjectId: "", teacherId: "" },
    }));

    if (showMessage) {
      showNotice("Assignment removed.", "success");
    }
  };

  const handleCellSubjectChange = (section, slot, subjectId) => {
    if (subjectId) {
      const sectionSubjects = getSubjectsForSection(section, subjects, scheduleType);
      const selectedSubject = sectionSubjects.find((item) => item.id === subjectId);

      if (
        !selectedSubject ||
        isSubjectRestrictedForSlot(selectedSubject, slot, config.constraints, config, scheduleType, {
          section,
          assignments: schedule?.assignments || {},
          slotsById,
          subjectsById,
          excludeCellKey: createCellKey(section.id, slot.id),
          mode: "manual-allow-after",
        })
      ) {
        showNotice("Selected subject is restricted for this period.", "error");
        return;
      }
    }

    const { cellKey, teacherId: currentTeacherId } = getCellDraft(section.id, slot.id);
    setActiveCellKey(cellKey);

    const hasExistingAssignment = !!schedule?.assignments?.[cellKey];
    const existingAssignment = schedule?.assignments?.[cellKey];

    const subjObj = subjectsById.get(subjectId);

    // If subject is multi-teacher breakout, initialize streams directly without any modal
    if (subjectId && subjObj && isSubjectMultiTeacher(subjObj)) {
      const streams = getSubjectBreakoutStreams(subjObj, config);
      const prevBreakouts = existingAssignment?.breakoutAssignments || [];
      const assignedIds = new Set();

      const initialBreakouts = streams.map((s, idx) => {
        let tId = "";
        const prevTId = prevBreakouts[idx]?.teacherId;
        if (prevTId && !assignedIds.has(prevTId)) {
          tId = prevTId;
          assignedIds.add(tId);
        } else if (s.defaultTeacherId && !assignedIds.has(s.defaultTeacherId)) {
          tId = s.defaultTeacherId;
          assignedIds.add(tId);
        }
        const tObj = activeTeachers.find((t) => t.id === tId);
        return {
          stream: s.name,
          teacherId: tId,
          teacherName: tObj?.name || "",
        };
      });

      const primaryTeacherId = initialBreakouts.find((b) => b.teacherId)?.teacherId || "";

      setCellEditorDrafts((prev) => ({
        ...prev,
        [cellKey]: {
          subjectId,
          teacherId: primaryTeacherId,
          breakoutAssignments: initialBreakouts,
        },
      }));

      if (primaryTeacherId) {
        applyCellAssignment({
          section,
          slot,
          subjectId,
          teacherId: primaryTeacherId,
          breakoutAssignments: initialBreakouts,
        });
      } else if (hasExistingAssignment) {
        removeAssignmentFromCell(section, slot, false, {
          subjectId,
          teacherId: "",
          breakoutAssignments: initialBreakouts,
        });
      }
      return;
    }

    // Try to auto-retain teacher if candidate teacher is eligible for the new subject
    let nextTeacherId = "";
    if (subjectId && (existingAssignment?.teacherId || currentTeacherId)) {
      const candidateTeacherId = existingAssignment?.teacherId || currentTeacherId;
      const candidateTeacher = activeTeachers.find((t) => t.id === candidateTeacherId);
      const newSubjectObj = subjectsById.get(subjectId);
      if (candidateTeacher && newSubjectObj) {
        const eligible = isTeacherEligible({
          teacher: candidateTeacher,
          subject: newSubjectObj,
          section,
          slot,
          constraints: config.constraints,
          teacherBusyBySlot,
          excludedSectionId: section.id,
          ignoreDoubleBooking: true,
        });
        if (eligible) {
          nextTeacherId = candidateTeacherId;
        }
      }
    }

    // If no candidate retained, check if subject has a designated teacher from Subject Settings
    if (subjectId && subjObj?.defaultTeacherId && !nextTeacherId) {
      const designated = activeTeachers.find((t) => t.id === subjObj.defaultTeacherId);
      if (designated) {
        const eligible = isTeacherEligible({
          teacher: designated,
          subject: subjObj,
          section,
          slot,
          constraints: config.constraints,
          teacherBusyBySlot,
          excludedSectionId: section.id,
          ignoreDoubleBooking: true,
        });
        if (eligible) {
          nextTeacherId = designated.id;
        }
      }
    }

    if (subjectId && nextTeacherId) {
      setCellEditorDrafts((prev) => ({
        ...prev,
        [cellKey]: { subjectId, teacherId: nextTeacherId },
      }));
      applyCellAssignment({ section, slot, subjectId, teacherId: nextTeacherId });
      return;
    }

    setCellEditorDrafts((prev) => ({
      ...prev,
      [cellKey]: { subjectId, teacherId: "" },
    }));

    if (hasExistingAssignment) {
      removeAssignmentFromCell(section, slot, false, { subjectId, teacherId: "" });
      return;
    }

    if (!subjectId) {
      removeAssignmentFromCell(section, slot, false);
    }
  };

  const handleCellStreamTeacherChange = (section, slot, streamIndex, streamName, newTeacherId) => {
    const { cellKey, subjectId } = getCellDraft(section.id, slot.id);
    setActiveCellKey(cellKey);

    const currentSubject = subjectsById.get(subjectId);
    if (!currentSubject) {
      showNotice("Select subject first.", "error");
      return;
    }

    const streams = getSubjectBreakoutStreams(currentSubject, config);
    const currentAssignment = schedule?.assignments?.[cellKey];
    const draftBreakouts = cellEditorDrafts[cellKey]?.breakoutAssignments;
    const existingBreakouts = draftBreakouts || currentAssignment?.breakoutAssignments || [];

    const updatedBreakouts = streams.map((s, idx) => {
      const prevEntry = existingBreakouts[idx];
      if (idx === streamIndex) {
        const tObj = activeTeachers.find((t) => t.id === newTeacherId);
        return {
          stream: streamName || s.name,
          teacherId: newTeacherId,
          teacherName: tObj?.name || "",
        };
      }
      return {
        stream: s.name,
        teacherId: prevEntry?.teacherId || s.defaultTeacherId || "",
        teacherName: prevEntry?.teacherName || activeTeachers.find((t) => t.id === (prevEntry?.teacherId || s.defaultTeacherId))?.name || "",
      };
    });

    const primaryTeacherId = updatedBreakouts.find((b) => b.teacherId)?.teacherId || "";

    setCellEditorDrafts((prev) => ({
      ...prev,
      [cellKey]: {
        subjectId,
        teacherId: primaryTeacherId,
        breakoutAssignments: updatedBreakouts,
      },
    }));

    if (primaryTeacherId) {
      applyCellAssignment({
        section,
        slot,
        subjectId,
        teacherId: primaryTeacherId,
        breakoutAssignments: updatedBreakouts,
      });
    } else {
      removeAssignmentFromCell(section, slot, false, {
        subjectId,
        teacherId: "",
        breakoutAssignments: updatedBreakouts,
      });
    }
  };

  const handleCellTeacherChange = (section, slot, teacherId) => {
    const { cellKey, subjectId } = getCellDraft(section.id, slot.id);
    setActiveCellKey(cellKey);

    if (!subjectId) {
      showNotice("Select subject first.", "error");
      return;
    }

    if (!teacherId) {
      removeAssignmentFromCell(section, slot, false, { subjectId, teacherId: "" });
      return;
    }

    const selectedSubject = getSubjectsForSection(section, subjects, scheduleType).find((item) => item.id === subjectId);
    const selectedTeacher = activeTeachers.find((item) => item.id === teacherId);

    if (!selectedSubject || !selectedTeacher) {
      showNotice("Selected teacher is not valid for this assignment.", "error");
      return;
    }

    const eligible = isTeacherEligible({
      teacher: selectedTeacher,
      subject: selectedSubject,
      section,
      slot,
      constraints: config.constraints,
      teacherBusyBySlot,
      excludedSectionId: section.id,
      ignoreDoubleBooking: true,
    });

    if (!eligible) {
      showNotice("Selected teacher is restricted for this period.", "error");
      return;
    }

    setCellEditorDrafts((prev) => ({
      ...prev,
      [cellKey]: { subjectId, teacherId },
    }));

    applyCellAssignment({ section, slot, subjectId, teacherId });
  };

  const teacherLiveLoadMap = useMemo(() => {
    const levelKey = scheduleType === "jhs" ? "jhs" : "shs";
    const levelCfg = activeConfig?.[levelKey] || {};
    const jhsBell = extractBellInfoFromLevelConfig(activeConfig?.jhs || levelCfg, "jhs");
    const shsBell = extractBellInfoFromLevelConfig(activeConfig?.shs || levelCfg, "shs");
    const combinedRows = [];

    const effectiveAsgn = effectiveAssignmentsForDisplay || schedule?.assignments || {};
    Object.entries(effectiveAsgn).forEach(([ck, asgn]) => {
      if (!asgn) return;
      const [secId, sId] = splitCellKey(ck);
      const sObj = slotsById.get(sId);
      combinedRows.push({
        ...asgn,
        cellKey: ck,
        sectionId: asgn.sectionId || secId,
        slotId: asgn.slotId || sId,
        day: sObj?.day || asgn.day || String(sId || "").split(/[-_]/)[0],
        scheduleType,
      });
    });

    siblingSchedulesForCurrentLevel.forEach((sib) => {
      const sibSlotsById = new Map((Array.isArray(sib?.slots) ? sib.slots : []).map((s) => [s.id, s]));
      Object.entries(sib?.assignments || {}).forEach(([ck, asgn]) => {
        if (!asgn) return;
        const [secId, sId] = splitCellKey(ck);
        const sObj = sibSlotsById.get(sId) || slotsById.get(sId);
        combinedRows.push({
          ...asgn,
          cellKey: ck,
          sectionId: asgn.sectionId || secId,
          slotId: asgn.slotId || sId,
          day: sObj?.day || asgn.day || String(sId || "").split(/[-_]/)[0],
          scheduleType: sib.scheduleType || (levelKey === "jhs" ? "shs" : "jhs"),
        });
      });
    });

    return computeUnifiedTeacherLoads({
      facultyList: activeTeachers,
      assignments: combinedRows,
      subjectsMap: subjectsById,
      jhsBellInfo: jhsBell,
      shsBellInfo: shsBell,
      defaultBellInfo: levelKey === "jhs" ? jhsBell : shsBell,
    }).byId;
  }, [activeTeachers, effectiveAssignmentsForDisplay, schedule, scheduleType, activeConfig, subjectsById, slotsById, siblingSchedulesForCurrentLevel]);

  const formatTeacherLoadBadge = (teacherId) => {
    const row = teacherLiveLoadMap.get(String(teacherId));
    if (!row) return "";
    const base = `${row.totalHours}h/${row.maxTeachingContactHours}h`;
    if (row.totalHours > row.maxTeachingContactHours + 0.05) return `${base} OVERLOAD`;
    if (row.totalHours >= row.maxTeachingContactHours - 2) return `${base} Near Limit`;
    return base;
  };

  // Memoize the full grid table and compute dropdown options lazily ONLY for the active edited cell
  const scheduleGridTable = useMemo(() => {
    if (visibleSections.length === 0 || generatorPeriods.length === 0 || generatorDays.length === 0) {
      return null;
    }

    return (
      <table style={{ borderCollapse: "collapse", tableLayout: "auto", width: "100%", zoom: compactGrid ? 0.85 : 1, minWidth: (hasDualSessions ? 320 : 190) + generatorDays.length * 160 }}>
        <thead>
          <tr>
            <th
              colSpan={hasDualSessions ? 2 : 1}
              rowSpan={hasDualSessions ? 1 : 2}
              style={{
                ...stickyHeaderCellStyle(),
                left: 0,
                width: hasDualSessions ? 320 : 190,
                minWidth: hasDualSessions ? 320 : 190,
                textAlign: "center",
                verticalAlign: "middle",
                background: "#eff3ff",
              }}
            >
              Time
            </th>
            {generatorDays.map((day) => (
              <th key={day} rowSpan={2} style={{ ...headerCellStyle(), verticalAlign: "middle" }}>
                {day}
              </th>
            ))}
          </tr>
          {hasDualSessions ? (
            <tr>
              <th
                style={{
                  ...stickyHeaderCellStyle(),
                  left: 0,
                  width: 160,
                  minWidth: 160,
                  fontSize: 11,
                  fontWeight: 700,
                  color: "#2c3a74",
                  textAlign: "center",
                  background: "#eff3ff",
                  borderTop: "1px solid #d9e0f0",
                }}
              >
                {regularDaysLabel}
              </th>
              <th
                style={{
                  ...stickyHeaderCellStyle(),
                  left: 160,
                  width: 160,
                  minWidth: 160,
                  fontSize: 11,
                  fontWeight: 700,
                  color: "#2c3a74",
                  textAlign: "center",
                  background: "#eff3ff",
                  borderTop: "1px solid #d9e0f0",
                }}
              >
                {shortenedDaysLabel}
              </th>
            </tr>
          ) : null}
        </thead>
        <tbody>
          {visibleSections.map((section) => (
            <Fragment key={section.id}>
              <tr>
                <th
                  colSpan={(hasDualSessions ? 2 : 1) + generatorDays.length}
                  style={{
                    background: "#eef3ff",
                    color: "#24326d",
                    borderBottom: "1px solid #d9e0f0",
                    borderRight: "1px solid #d9e0f0",
                    textAlign: "left",
                    padding: "8px 12px",
                    fontSize: 12,
                    fontWeight: 800,
                    position: "sticky",
                    left: 0,
                    zIndex: 3,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span>{formatSectionDisplayName(section)}</span>
                    {renderScheduleSectionBadge(section)}
                  </div>
                </th>
              </tr>
              {generatorPeriods.map((periodEntry, index) => (
                <tr key={`${section.id}-P${periodEntry.period}`}>
                  {hasDualSessions ? (
                    <>
                      <td
                        style={{
                          ...stickyHeaderCellStyle(),
                          left: 0,
                          width: 160,
                          minWidth: 160,
                          background: index % 2 === 0 ? "#ffffff" : "#fbfcff",
                          padding: "8px 6px",
                          textAlign: "center",
                        }}
                      >
                        <div style={{ display: "grid", gap: 2 }}>
                          <span style={{ color: "#25326f", fontSize: 11, fontWeight: 700 }}>{`P${periodEntry.period}`}</span>
                          <span style={{ color: "#51608d", fontSize: 10, fontWeight: 600 }}>
                            {periodEntry.regularStart && periodEntry.regularEnd
                              ? `${periodEntry.regularStart} - ${periodEntry.regularEnd}`
                              : "—"}
                          </span>
                        </div>
                      </td>
                      <td
                        style={{
                          ...stickyHeaderCellStyle(),
                          left: 160,
                          width: 160,
                          minWidth: 160,
                          background: index % 2 === 0 ? "#ffffff" : "#fbfcff",
                          padding: "8px 6px",
                          textAlign: "center",
                        }}
                      >
                        <div style={{ display: "grid", gap: 2 }}>
                          <span style={{ color: "#25326f", fontSize: 11, fontWeight: 700 }}>{`P${periodEntry.period}`}</span>
                          <span style={{ color: "#51608d", fontSize: 10, fontWeight: 600 }}>
                            {periodEntry.shortenedStart && periodEntry.shortenedEnd
                              ? `${periodEntry.shortenedStart} - ${periodEntry.shortenedEnd}`
                              : "—"}
                          </span>
                        </div>
                      </td>
                    </>
                  ) : (
                    <td
                      style={{
                        ...stickyHeaderCellStyle(),
                        left: 0,
                        width: 190,
                        minWidth: 190,
                        background: index % 2 === 0 ? "#ffffff" : "#fbfcff",
                        padding: "8px 10px",
                      }}
                    >
                      <div style={{ display: "grid", gap: 2 }}>
                        <span style={{ color: "#25326f", fontSize: 11, fontWeight: 700 }}>{`P${periodEntry.period}`}</span>
                        <span style={{ color: "#6b7898", fontSize: 10 }}>{`${periodEntry.start} - ${periodEntry.end}`}</span>
                      </div>
                    </td>
                  )}

                  {generatorDays.map((day) => {
                    const slotId = `${day}-P${periodEntry.period}`;
                    const slot = slotsById.get(slotId) || {
                      id: slotId,
                      label: `${day} P${periodEntry.period}`,
                      day,
                      period: periodEntry.period,
                      start: periodEntry.start,
                      end: periodEntry.end,
                    };
                    const allowed = isSlotValidForSection(section, slot, scheduleType, config);
                    const cellKey = createCellKey(section.id, slot.id);
                    const assignment = schedule?.assignments?.[cellKey] || null;
                    const cellDraft = getCellDraft(section.id, slot.id);
                    const cellConflictMessages = conflictMessagesByCell.get(cellKey) || [];
                    const subject = assignment ? subjectsById.get(assignment.subjectId) : null;
                    const teacher = assignment ? facultyById.get(assignment.teacherId) : null;
                    const showEditor = allowed && !readOnly && activeCellKey === cellKey;
                    const draftSubject = !assignment && cellDraft.subjectId ? subjectsById.get(cellDraft.subjectId) : null;
                    const draftTeacher = !assignment && cellDraft.teacherId ? facultyById.get(cellDraft.teacherId) : null;
                    const activeCellSubject = subject || draftSubject || (cellDraft.subjectId ? subjectsById.get(cellDraft.subjectId) : null);
                    const isMultiTeacherCell = isSubjectMultiTeacher(activeCellSubject);
                    const configuredStreams = isMultiTeacherCell ? getSubjectBreakoutStreams(activeCellSubject, config) : [];
                    const requiredTeacherCount = isMultiTeacherCell ? Math.max(2, configuredStreams.length) : 1;

                    const resolvedStreamRows = isMultiTeacherCell
                      ? configuredStreams.map((stream, sIdx) => {
                          const draftEntry = Array.isArray(cellDraft.breakoutAssignments) ? cellDraft.breakoutAssignments[sIdx] : null;
                          const savedEntry = Array.isArray(assignment?.breakoutAssignments) ? assignment.breakoutAssignments[sIdx] : null;
                          const fallbackTeacherIds = [assignment?.teacherId, ...(Array.isArray(assignment?.coTeacherIds) ? assignment.coTeacherIds : [])].filter(Boolean);
                          const resolvedTId =
                            draftEntry?.teacherId ??
                            savedEntry?.teacherId ??
                            fallbackTeacherIds[sIdx] ??
                            "";
                          const resolvedTObj = resolvedTId ? facultyById.get(resolvedTId) : null;
                          const resolvedTName =
                            resolvedTObj?.name ||
                            draftEntry?.teacherName ||
                            savedEntry?.teacherName ||
                            "";
                          return {
                            streamName: draftEntry?.stream || savedEntry?.stream || stream.name || `Stream ${sIdx + 1}`,
                            teacherId: resolvedTId,
                            teacherName: resolvedTName,
                          };
                        })
                      : [];

                    const assignedDistinctIds = isMultiTeacherCell
                      ? new Set(resolvedStreamRows.map((r) => r.teacherId).filter((id) => id && facultyById.has(id)))
                      : new Set(
                          [cellDraft.teacherId || assignment?.teacherId].filter((id) => id && facultyById.has(id))
                        );

                    const isCellIncomplete = activeCellSubject
                      ? isMultiTeacherCell
                        ? assignedDistinctIds.size < requiredTeacherCount || resolvedStreamRows.some((r) => !r.teacherId)
                        : !(cellDraft.teacherId || assignment?.teacherId)
                      : false;

                    const incompleteMessage = isCellIncomplete
                      ? isMultiTeacherCell
                        ? `${activeCellSubject?.subjectName || "Subject"} requires ${requiredTeacherCount} distinct teachers (${assignedDistinctIds.size}/${requiredTeacherCount} assigned).`
                        : "Teacher is required for the selected subject."
                      : "";

                    const cellDisplayConflictMessages =
                      isCellIncomplete && !cellConflictMessages.some((msg) => msg.includes("requires") && msg.includes("teachers"))
                        ? [...cellConflictMessages, incompleteMessage]
                        : cellConflictMessages;
                    const hasCellConflict = isCellIncomplete || cellDisplayConflictMessages.length > 0;
                    const hasValidAssignment = Boolean(activeCellSubject) && !isCellIncomplete && !hasCellConflict;
                    const hasAnyCellContent = Boolean(assignment || draftSubject);

                    let subjectOptionsWithState = [];
                    let teacherOptions = [];
                    if (showEditor) {
                      const subjectOptions = getSubjectsForSection(section, subjects, scheduleType);
                      subjectOptionsWithState = subjectOptions.map((item) => ({
                        ...item,
                        restricted: isSubjectRestrictedForSlot(item, slot, config.constraints, config, scheduleType, {
                          section,
                          assignments: schedule?.assignments || {},
                          slotsById,
                          subjectsById,
                          excludeCellKey: cellKey,
                          mode: "manual-allow-after",
                        }),
                      }));
                      const selectedSubject = subjectOptions.find((item) => item.id === cellDraft.subjectId) || null;
                      teacherOptions = selectedSubject
                        ? activeTeachers
                            .map((candidate) => ({
                              candidate,
                              state: getTeacherDropdownOptionState({
                                teacher: candidate,
                                subject: selectedSubject,
                                section,
                                slot,
                                constraints: config.constraints,
                                teacherBusyBySlot,
                                excludedSectionId: section.id,
                              }),
                            }))
                            .filter((item) => item.state.include)
                            .map((item) => {
                              const loadBadge = formatTeacherLoadBadge(item.candidate.id);
                              const combinedNote = [item.state.statusNote, loadBadge].filter(Boolean).join(" • ");
                              return {
                                ...item.candidate,
                                restricted: item.state.restricted,
                                restrictedReason: item.state.restrictedReason,
                                statusNote: combinedNote,
                              };
                            })
                        : [];
                    }

                    return (
                      <td
                        key={`${section.id}-${slot.id}`}
                        className={allowed && !readOnly ? "sg-grid-cell" : undefined}
                        style={{
                          ...gridCellStyle(allowed, hasAnyCellContent, hasCellConflict, hasValidAssignment),
                          minHeight: 62,
                          verticalAlign: "middle",
                          padding: "8px 8px",
                          cursor: allowed && !readOnly ? "pointer" : "default",
                        }}
                        onClick={() => {
                          if (allowed && !readOnly) {
                            setActiveCellKey(cellKey);
                          }
                        }}
                        onMouseEnter={(event) => {
                          if (allowed && hasCellConflict) {
                            const rect = event.currentTarget.getBoundingClientRect();
                            setCellConflictTooltip({
                              visible: true,
                              messages: cellDisplayConflictMessages,
                              x: rect.left + rect.width / 2,
                              y: rect.top - 8,
                            });
                          }
                        }}
                        onMouseLeave={() => {
                          if (hasCellConflict) {
                            setCellConflictTooltip((current) => ({ ...current, visible: false }));
                          }
                        }}
                      >
                        {!allowed ? (
                          <span style={{ color: "#9aa5c2", fontSize: 11, fontWeight: 600 }}>N/A</span>
                        ) : showEditor ? (
                          <div style={{ display: "grid", gap: 4 }}>
                            <select
                              value={cellDraft.subjectId}
                              onChange={(event) => handleCellSubjectChange(section, slot, event.target.value)}
                              style={cellEditorSelectStyle()}
                              disabled={readOnly}
                            >
                              <option value="">Select subject</option>
                              {subjectOptionsWithState.map((option) => (
                                <option key={option.id} value={option.id} disabled={option.restricted}>
                                  {option.restricted ? `${option.subjectName} (Restricted)` : option.subjectName}
                                </option>
                              ))}
                            </select>

                            {isSubjectMultiTeacher(subject || draftSubject || subjectsById.get(cellDraft.subjectId)) ? (
                              <div style={{ display: "grid", gap: 3, marginTop: 2 }}>
                                {getSubjectBreakoutStreams(subject || draftSubject || subjectsById.get(cellDraft.subjectId), config).map((stream, idx) => {
                                  const assignedTeacherId =
                                    (cellDraft.breakoutAssignments && cellDraft.breakoutAssignments[idx]?.teacherId) ??
                                    (assignment?.breakoutAssignments && assignment.breakoutAssignments[idx]?.teacherId) ??
                                    stream.defaultTeacherId ??
                                    "";

                                  const otherStreamAssignedMap = new Map();
                                  const currentCellBreakouts = cellDraft.breakoutAssignments || assignment?.breakoutAssignments || [];
                                  currentCellBreakouts.forEach((b, bIdx) => {
                                    if (bIdx !== idx && b?.teacherId) {
                                      otherStreamAssignedMap.set(b.teacherId, b.stream || `Stream ${bIdx + 1}`);
                                    }
                                  });

                                  const streamSpecialists = [];
                                  const eligibleDepartmentFaculty = [];
                                  const otherFaculty = [];

                                  activeTeachers.forEach((t) => {
                                    const tier = getTeacherStreamQualificationTier(t, stream.name, stream.requiredMajor);
                                    const matchesSubj = doesTeacherMatchSubject(t, subject || draftSubject || subjectsById.get(cellDraft.subjectId));
                                    const busySec = teacherBusyBySlot.get(t.id)?.get(slot.id);
                                    const isBusyElsewhere = busySec && busySec !== section.id;
                                    const isRestricted = matchesUnavailablePeriod(slot, t.unavailablePeriods);
                                    const assignedOtherStream = otherStreamAssignedMap.get(t.id);

                                    let note = "";
                                    let isDisabled = false;

                                    if (assignedOtherStream) {
                                      note = `Assigned to ${assignedOtherStream}`;
                                      isDisabled = true;
                                    } else if (isBusyElsewhere) {
                                      note = "Busy";
                                      isDisabled = true;
                                    } else if (isRestricted) {
                                      note = "Restricted";
                                      isDisabled = true;
                                    }

                                    const candidateItem = {
                                      teacher: t,
                                      tier,
                                      note,
                                      isDisabled,
                                    };

                                    if (tier >= 2) {
                                      streamSpecialists.push(candidateItem);
                                    } else if (tier === 1 || matchesSubj) {
                                      eligibleDepartmentFaculty.push(candidateItem);
                                    } else {
                                      otherFaculty.push(candidateItem);
                                    }
                                  });

                                  return (
                                    <div key={idx} style={{ display: "grid", gap: 1 }}>
                                      <div
                                        style={{
                                          fontSize: 9,
                                          fontWeight: 700,
                                          color: "#4338ca",
                                          display: "flex",
                                          justifyContent: "space-between",
                                          alignItems: "center",
                                          lineHeight: 1.1,
                                        }}
                                      >
                                        <span
                                          style={{
                                            maxWidth: 130,
                                            overflow: "hidden",
                                            textOverflow: "ellipsis",
                                            whiteSpace: "nowrap",
                                          }}
                                          title={stream.name}
                                        >
                                          {stream.name || `Stream ${idx + 1}`}:
                                        </span>
                                        {stream.defaultTeacherId ? (
                                          <span style={{ fontSize: 8, color: "#6b7280", fontWeight: 500 }}>
                                            (Default)
                                          </span>
                                        ) : null}
                                      </div>
                                      <select
                                        value={assignedTeacherId}
                                        onChange={(event) =>
                                          handleCellStreamTeacherChange(section, slot, idx, stream.name, event.target.value)
                                        }
                                        style={{
                                          ...cellEditorSelectStyle(),
                                          fontSize: 10,
                                          padding: "2px 4px",
                                          height: 24,
                                        }}
                                        disabled={readOnly}
                                      >
                                        <option value="">Select teacher...</option>
                                        {streamSpecialists.length > 0 && (
                                          <optgroup label={`${stream.name} Specialists`}>
                                            {streamSpecialists.map(({ teacher: t, note, isDisabled }) => {
                                              const loadBadge = formatTeacherLoadBadge(t.id);
                                              return (
                                                <option key={t.id} value={t.id} disabled={isDisabled}>
                                                  {t.name} {t.major ? `(${t.major})` : t.specialization ? `(${t.specialization})` : ""} {loadBadge ? `[${loadBadge}]` : ""} {note ? `— ${note}` : ""}
                                                </option>
                                              );
                                            })}
                                          </optgroup>
                                        )}
                                        {eligibleDepartmentFaculty.length > 0 && (
                                          <optgroup label="Department / Program Faculty">
                                            {eligibleDepartmentFaculty.map(({ teacher: t, note, isDisabled }) => {
                                              const loadBadge = formatTeacherLoadBadge(t.id);
                                              return (
                                                <option key={t.id} value={t.id} disabled={isDisabled}>
                                                  {t.name} ({t.department || "Faculty"}) {loadBadge ? `[${loadBadge}]` : ""} {note ? `— ${note}` : ""}
                                                </option>
                                              );
                                            })}
                                          </optgroup>
                                        )}
                                        {otherFaculty.length > 0 && (
                                          <optgroup label="Other Available Faculty">
                                            {otherFaculty.map(({ teacher: t, note, isDisabled }) => {
                                              const loadBadge = formatTeacherLoadBadge(t.id);
                                              return (
                                                <option key={t.id} value={t.id} disabled={isDisabled}>
                                                  {t.name} ({t.department || "General"}) {loadBadge ? `[${loadBadge}]` : ""} {note ? `— ${note}` : ""}
                                                </option>
                                              );
                                            })}
                                          </optgroup>
                                        )}
                                      </select>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <select
                                value={cellDraft.teacherId}
                                onChange={(event) => handleCellTeacherChange(section, slot, event.target.value)}
                                style={cellEditorSelectStyle()}
                                disabled={!cellDraft.subjectId || readOnly}
                              >
                                <option value="">Select teacher</option>
                                {teacherOptions.map((option) => (
                                  <option key={option.id} value={option.id} disabled={option.restricted}>
                                    {option.restricted
                                      ? `${option.name} (${option.restrictedReason || "Restricted"})`
                                      : option.statusNote
                                        ? `${option.name} (${option.statusNote})`
                                        : option.name}
                                  </option>
                                ))}
                              </select>
                            )}
                          </div>
                        ) : (assignment || draftSubject) ? (
                          <div style={{ display: "grid", gap: 3 }}>
                            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 4 }}>
                              <span style={{ color: "#263475", fontSize: 11, fontWeight: 700 }}>
                                {activeCellSubject?.subjectName || "Subject"}
                              </span>
                              {isMultiTeacherCell ? (
                                <span
                                  style={{
                                    fontSize: 9,
                                    fontWeight: 700,
                                    padding: "1px 5px",
                                    borderRadius: 4,
                                    background: isCellIncomplete ? "#fee2e2" : "#dcfce7",
                                    color: isCellIncomplete ? "#991b1b" : "#166534",
                                    border: isCellIncomplete ? "1px solid #fca5a5" : "1px solid #86efac",
                                    whiteSpace: "nowrap",
                                  }}
                                >
                                  {assignedDistinctIds.size}/{requiredTeacherCount} Teachers
                                </span>
                              ) : Array.isArray(assignment?.coTeacherIds) && assignment.coTeacherIds.length > 0 ? (
                                <span style={{ fontSize: 9, fontWeight: 700, padding: "1px 4px", borderRadius: 4, background: "#fef3c7", color: "#92400e", whiteSpace: "nowrap" }}>
                                  {assignment.coTeacherIds.length + 1} Teachers
                                </span>
                              ) : null}
                            </div>
                            {isMultiTeacherCell ? (
                              <div style={{ display: "grid", gap: 2 }}>
                                {resolvedStreamRows.map((row, bIdx) => {
                                  const hasStreamTeacher = Boolean(row.teacherId && row.teacherName);
                                  return (
                                    <span
                                      key={bIdx}
                                      style={{
                                        color: hasStreamTeacher ? "#3b4a74" : "#b91c1c",
                                        fontSize: 10,
                                        lineHeight: 1.25,
                                        fontWeight: hasStreamTeacher ? 500 : 700,
                                      }}
                                    >
                                      <b style={{ color: hasStreamTeacher ? "#1e293b" : "#991b1b" }}>{row.streamName}:</b>{" "}
                                      {hasStreamTeacher ? row.teacherName : "Unassigned"}
                                    </span>
                                  );
                                })}
                              </div>
                            ) : Array.isArray(assignment?.coTeacherIds) && assignment.coTeacherIds.length > 0 ? (
                              <span style={{ color: "#51608d", fontSize: 10, lineHeight: 1.2 }}>
                                {[teacher?.name || "Teacher", ...assignment.coTeacherIds.map((id) => facultyById.get(id)?.name || id)].join(", ")}
                              </span>
                            ) : (
                              <span
                                style={{
                                  color: (teacher?.name || draftTeacher?.name) ? "#51608d" : "#b91c1c",
                                  fontSize: 11,
                                  fontWeight: (teacher?.name || draftTeacher?.name) ? 500 : 700,
                                }}
                              >
                                {teacher?.name || draftTeacher?.name || "Unassigned"}
                              </span>
                            )}
                          </div>
                        ) : (
                          <span style={{ color: "#a0abc7", fontSize: 11 }}>—</span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </Fragment>
          ))}
        </tbody>
      </table>
    );
  }, [
    sections,
    visibleSections,
    generatorPeriods,
    generatorDays,
    hasDualSessions,
    regularDaysLabel,
    shortenedDaysLabel,
    compactGrid,
    slots,
    slotsById,
    schedule,
    cellEditorDrafts,
    conflictMessagesByCell,
    subjects,
    subjectsById,
    facultyById,
    activeTeachers,
    teacherBusyBySlot,
    activeCellKey,
    teacherLiveLoadMap,
    readOnly,
    scheduleType,
    config,
  ]);

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {!hideControls && (
        <div className={previewDraftModal ? "turotugma-no-print" : ""} style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 14, flexWrap: "wrap" }}>
          <div>
            <h1 style={{ margin: 0, color: "#1f2c6f", fontSize: 30 }}>{isGeneratorMode ? "Schedule Generator" : "Schedule Maker"}</h1>
            <p style={{ margin: "8px 0 0", color: "#5b6787", fontSize: 14, maxWidth: 920 }}>
              {isGeneratorMode
                ? "Generate conflict-aware timetables for JHS and SHS from subject workload, school time frame, and breaks."
                : "Generate conflict-aware timetables for JHS and SHS, configure period structures and breaks, assign directly in the grid, and manage draft or published schedules."}
            </p>
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 14,
              width: "100%",
              background: "#ffffff",
              border: "1px solid #e2e8f0",
              borderRadius: 14,
              padding: "16px 18px",
              boxShadow: "0 1px 3px rgba(15, 23, 42, 0.05)",
            }}
          >
            {/* Row 1: Schedule Scope & Summary (Left) + Primary Lifecycle Actions (Right) — Single Line */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 8,
                flexWrap: "nowrap",
                overflowX: "auto",
              }}
            >
              {/* Left: Schedule Scope Dropdown + Status & Roster Badges */}
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "nowrap", flexShrink: 0 }}>
                <span style={{ fontSize: 11, color: "#475569", fontWeight: 800, letterSpacing: "0.04em", textTransform: "uppercase", whiteSpace: "nowrap" }}>
                  Scope:
                </span>
                <select
                  value={scheduleType}
                  onChange={(event) => setScheduleType(event.target.value)}
                  style={{
                    ...selectStyle(false),
                    width: 215,
                    minWidth: 195,
                    fontWeight: 700,
                    fontSize: 12.5,
                    color: "#1e293b",
                    borderColor: "#cbd5e1",
                    padding: "0 10px",
                    height: 34,
                  }}
                  disabled={readOnly}
                >
                  {filteredScheduleOptions.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>

                {/* Live Status Pill */}
                <span
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 5,
                    fontSize: 11,
                    fontWeight: 700,
                    padding: "4px 9px",
                    borderRadius: 99,
                    whiteSpace: "nowrap",
                    background:
                      scheduleStatusLabel === "Published"
                        ? "#ecfdf5"
                        : scheduleStatusLabel === "Draft Saved"
                        ? "#eef2ff"
                        : scheduleStatusLabel === "Draft (Unsaved)"
                        ? "#fffbeb"
                        : "#f1f5f9",
                    color:
                      scheduleStatusLabel === "Published"
                        ? "#047857"
                        : scheduleStatusLabel === "Draft Saved"
                        ? "#3B4197"
                        : scheduleStatusLabel === "Draft (Unsaved)"
                        ? "#b45309"
                        : "#64748b",
                    border:
                      scheduleStatusLabel === "Published"
                        ? "1px solid #a7f3d0"
                        : scheduleStatusLabel === "Draft Saved"
                        ? "1px solid #c7d2fe"
                        : scheduleStatusLabel === "Draft (Unsaved)"
                        ? "1px solid #fde68a"
                        : "1px solid #e2e8f0",
                  }}
                >
                  <span
                    style={{
                      width: 6,
                      height: 6,
                      borderRadius: "50%",
                      background:
                        scheduleStatusLabel === "Published"
                          ? "#10b981"
                          : scheduleStatusLabel === "Draft Saved"
                          ? "#3B4197"
                          : scheduleStatusLabel === "Draft (Unsaved)"
                          ? "#f59e0b"
                          : "#94a3b8",
                    }}
                  />
                  {scheduleStatusLabel}
                </span>

                {/* Active Teachers & Sections Compact Pills */}
                <span
                  title={`${activeTeachersForSchedule.length} active teachers eligible for ${isJhsSchedule ? "JHS" : "SHS"} workloads`}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: 11,
                    fontWeight: 600,
                    padding: "4px 8px",
                    borderRadius: 99,
                    background: "#f8fafc",
                    color: "#475569",
                    border: "1px solid #e2e8f0",
                    whiteSpace: "nowrap",
                  }}
                >
                  <span style={{ color: "#3B4197", display: "inline-flex", alignItems: "center" }}>
                    <TeachersCardIcon />
                  </span>
                  <span>
                    <strong style={{ color: "#1e293b", fontWeight: 800 }}>{activeTeachersForSchedule.length}</strong> Teachers
                  </span>
                </span>

                <span
                  title={`${sections.length} total sections (${isJhsSchedule ? "Grades 7–10" : "SHS Tracks"})`}
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: 4,
                    fontSize: 11,
                    fontWeight: 600,
                    padding: "4px 8px",
                    borderRadius: 99,
                    background: "#f8fafc",
                    color: "#475569",
                    border: "1px solid #e2e8f0",
                    whiteSpace: "nowrap",
                  }}
                >
                  <span style={{ color: "#3B4197", display: "inline-flex", alignItems: "center" }}>
                    <SectionsCardIcon />
                  </span>
                  <span>
                    <strong style={{ color: "#1e293b", fontWeight: 800 }}>{sections.length}</strong> Sections
                  </span>
                </span>
              </div>

              {/* Right: Primary Lifecycle Actions — Always on the same single line */}
              {(() => {
                const missingGenPrereqs = [
                  sections.length === 0 ? "sections" : null,
                  subjects.length === 0 ? "subjects" : null,
                  activeTeachersForSchedule.length === 0 ? "faculty" : null,
                ].filter(Boolean);
                const cannotGenerate = readOnly || missingGenPrereqs.length > 0;
                return (
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "nowrap", flexShrink: 0 }}>
                <button
                  type="button"
                  onClick={() => handleGenerateSchedule()}
                  title={
                    missingGenPrereqs.length > 0
                      ? `Configure ${missingGenPrereqs.join(", ")} before generating a schedule`
                      : "Run automated schedule generator"
                  }
                  className="tt-btn-primary" style={{ height: 34,
                    padding: "0 13px",
                    background: "linear-gradient(135deg, #3B4197 0%, #2563eb 100%)",
                    boxShadow: cannotGenerate ? "none" : "0 2px 6px rgba(59, 65, 151, 0.25)",
                    fontWeight: 800,
                    fontSize: 12,
                    whiteSpace: "nowrap",
                    opacity: cannotGenerate ? 0.55 : 1,
                    cursor: cannotGenerate ? "not-allowed" : "pointer",
                  }}
                  disabled={cannotGenerate}
                >
                  <ActionButtonLabel icon={<GenerateIcon />}>
                    {schedule ? "Re-Generate" : "Generate"}
                  </ActionButtonLabel>
                </button>

                <button
                  type="button"
                  id="save-draft-btn"
                  onClick={handleSaveDraft}
                  className="tt-btn-secondary" style={{ height: 34,
                    padding: "0 11px",
                    border: "1px solid #cbd5e1",
                    background: "#ffffff",
                    color: "#1e293b",
                    fontSize: 12,
                    fontWeight: 700,
                    whiteSpace: "nowrap",
                  }}
                  disabled={readOnly}
                  title="Save timetable state as a draft"
                >
                  <ActionButtonLabel icon={<SaveIcon />}>Save Draft</ActionButtonLabel>
                </button>

                <button
                  type="button"
                  id="publish-schedule-btn"
                  onClick={handlePublish}
                  disabled={readOnly}
                  title={readOnly ? "Read-only mode" : "Publish schedule for school viewing"}
                  className="tt-btn-secondary" style={{ height: 34,
                    padding: "0 12px",
                    border: "1px solid #16a34a",
                    background: "#16a34a",
                    color: "#ffffff",
                    fontSize: 12,
                    fontWeight: 700,
                    opacity: readOnly ? 0.55 : 1,
                    cursor: readOnly ? "not-allowed" : "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  <ActionButtonLabel icon={<PublishIcon />}>Publish</ActionButtonLabel>
                </button>

                <button
                  type="button"
                  onClick={handleExportCurrentSchedule}
                  disabled={!schedule}
                  title={schedule ? "Preview timetable and export as landscape A4 PDF" : "Generate a schedule first to export as PDF"}
                  className="tt-btn-secondary" style={{ height: 34,
                    padding: "0 11px",
                    border: "1px solid #cbd5e1",
                    background: "#ffffff",
                    color: "#1e293b",
                    fontSize: 12,
                    fontWeight: 700,
                    opacity: !schedule ? 0.55 : 1,
                    cursor: !schedule ? "not-allowed" : "pointer",
                    whiteSpace: "nowrap",
                  }}
                >
                  <ActionButtonLabel icon={<ExportPdfIcon />}>Export PDF</ActionButtonLabel>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setDataRefreshToken((current) => current + 1);
                    showNotice("Data refreshed from storage.", "success");
                  }}
                  className="tt-btn-secondary" style={{ height: 34,
                    padding: "0 10px",
                    border: "1px solid #cbd5e1",
                    background: "#ffffff",
                    color: "#475569",
                    fontSize: 12,
                    fontWeight: 600,
                    whiteSpace: "nowrap",
                  }}
                  disabled={readOnly}
                  title="Reload teachers, sections and subjects from storage"
                >
                  <ActionButtonLabel icon={<RefreshIcon />}>Refresh</ActionButtonLabel>
                </button>
              </div>
                );
              })()}
            </div>

            {/* Row 2: Unified Segmented Inspector & Diagnostics Bar */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 10,
                flexWrap: "wrap",
                background: "#f8fafc",
                border: "1px solid #e2e8f0",
                borderRadius: 10,
                padding: "6px 10px",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                <span style={{ fontSize: 10.5, fontWeight: 800, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.05em", padding: "0 6px" }}>
                  Inspectors:
                </span>

                {/* Drafts Drawer Trigger */}
                <button
                  type="button"
                  onClick={() => setActiveDrawerTab((prev) => (prev === "drafts" ? null : "drafts"))}
                  disabled={readOnly}
                  className="tt-btn-secondary" style={{ height: 32,
                    padding: "0 12px",
                    borderRadius: 7,
                    background: activeDrawerTab === "drafts" ? "#3B4197" : "#ffffff",
                    border: activeDrawerTab === "drafts" ? "1px solid #3B4197" : "1px solid #cbd5e1",
                    color: activeDrawerTab === "drafts" ? "#ffffff" : "#334155",
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  <ActionButtonLabel icon={<DraftsIcon />}>
                    <span>Drafts</span>
                    <span
                      style={{
                        marginLeft: 4,
                        padding: "1px 6px",
                        borderRadius: 99,
                        fontSize: 10.5,
                        background: activeDrawerTab === "drafts" ? "rgba(255,255,255,0.22)" : "#f1f5f9",
                        color: activeDrawerTab === "drafts" ? "#ffffff" : "#334155",
                        fontWeight: 800,
                      }}
                    >
                      {draftsForCurrentSchedule.length}
                    </span>
                  </ActionButtonLabel>
                </button>

                {/* Conflicts Drawer Trigger */}
                <button
                  type="button"
                  onClick={() => setActiveDrawerTab((prev) => (prev === "conflicts" ? null : "conflicts"))}
                  disabled={readOnly}
                  className="tt-btn-secondary" style={{ height: 32,
                    padding: "0 12px",
                    borderRadius: 7,
                    background:
                      activeDrawerTab === "conflicts"
                        ? (conflictCount > 0 ? "#dc2626" : "#3B4197")
                        : "#ffffff",
                    border:
                      activeDrawerTab === "conflicts"
                        ? (conflictCount > 0 ? "1px solid #dc2626" : "1px solid #3B4197")
                        : (conflictCount > 0 ? "1px solid #fca5a5" : "1px solid #cbd5e1"),
                    color:
                      activeDrawerTab === "conflicts"
                        ? "#ffffff"
                        : (conflictCount > 0 ? "#dc2626" : "#334155"),
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                  title={conflictCount > 0 ? `${conflictCount} conflicts detected` : "No conflicts detected"}
                >
                  <ActionButtonLabel icon={conflictCount > 0 ? <WarningIcon /> : <CheckCircleIcon />}>
                    <span>Conflicts</span>
                    <span
                      style={{
                        marginLeft: 4,
                        padding: "1px 6px",
                        borderRadius: 99,
                        fontSize: 10.5,
                        background:
                          activeDrawerTab === "conflicts"
                            ? "rgba(255,255,255,0.22)"
                            : (conflictCount > 0 ? "#fee2e2" : "#dcfce7"),
                        color:
                          activeDrawerTab === "conflicts"
                            ? "#ffffff"
                            : (conflictCount > 0 ? "#991b1b" : "#166534"),
                        fontWeight: 800,
                      }}
                    >
                      {conflictCount}
                    </span>
                  </ActionButtonLabel>
                </button>

                {/* Period Restrictions Drawer Trigger */}
                <button
                  type="button"
                  onClick={() => setActiveDrawerTab((prev) => (prev === "restrictions" ? null : "restrictions"))}
                  disabled={readOnly}
                  className="tt-btn-secondary" style={{ height: 32,
                    padding: "0 12px",
                    borderRadius: 7,
                    background: activeDrawerTab === "restrictions" ? "#3B4197" : "#ffffff",
                    border: activeDrawerTab === "restrictions" ? "1px solid #3B4197" : "1px solid #cbd5e1",
                    color: activeDrawerTab === "restrictions" ? "#ffffff" : "#334155",
                    fontSize: 12,
                    fontWeight: 700,
                  }}
                >
                  <ActionButtonLabel icon={<RestrictionIcon />}>
                    <span>Restrictions</span>
                    <span
                      style={{
                        marginLeft: 4,
                        padding: "1px 6px",
                        borderRadius: 99,
                        fontSize: 10.5,
                        background: activeDrawerTab === "restrictions" ? "rgba(255,255,255,0.22)" : "#f1f5f9",
                        color: activeDrawerTab === "restrictions" ? "#ffffff" : "#334155",
                        fontWeight: 800,
                      }}
                    >
                      {effectiveTeacherRestrictions.length + subjectRestrictionsForDisplay.length}
                    </span>
                  </ActionButtonLabel>
                </button>

                {/* Subject Distribution Checklist Drawer Trigger */}
                {(() => {
                  const checklistIncompleteCount = subjectChecklistMetrics?.incompleteCount || 0;
                  const checklistNeedsAttention = Boolean(schedule) && checklistIncompleteCount > 0;
                  return (
                    <button
                      type="button"
                      onClick={() => setActiveDrawerTab((prev) => (prev === "checklist" ? null : "checklist"))}
                      disabled={readOnly}
                      className="tt-btn-secondary" style={{ height: 32,
                        padding: "0 12px",
                        borderRadius: 7,
                        background:
                          activeDrawerTab === "checklist"
                            ? (checklistNeedsAttention ? "#dc2626" : "#3B4197")
                            : "#ffffff",
                        border:
                          activeDrawerTab === "checklist"
                            ? (checklistNeedsAttention ? "1px solid #dc2626" : "1px solid #3B4197")
                            : (checklistNeedsAttention ? "1px solid #fca5a5" : "1px solid #cbd5e1"),
                        color:
                          activeDrawerTab === "checklist"
                            ? "#ffffff"
                            : (checklistNeedsAttention ? "#dc2626" : "#334155"),
                        fontSize: 12,
                        fontWeight: 700,
                      }}
                      title={
                        schedule
                          ? checklistNeedsAttention
                            ? `${checklistIncompleteCount} subject(s) incomplete (${subjectChecklistMetrics?.percentage ?? 0}% complete)`
                            : "All curriculum subjects are 100% distributed"
                          : "Open Subject Distribution & Teacher Coverage Checklist"
                      }
                    >
                      <ActionButtonLabel icon={checklistNeedsAttention ? <WarningIcon /> : <CheckCircleIcon />}>
                        <span>Subject Checklist</span>
                        <span
                          style={{
                            marginLeft: 4,
                            padding: "1px 6px",
                            borderRadius: 99,
                            fontSize: 10.5,
                            background:
                              activeDrawerTab === "checklist"
                                ? "rgba(255,255,255,0.22)"
                                : checklistNeedsAttention
                                ? "#fee2e2"
                                : schedule
                                ? "#dcfce7"
                                : "#f1f5f9",
                            color:
                              activeDrawerTab === "checklist"
                                ? "#ffffff"
                                : checklistNeedsAttention
                                ? "#991b1b"
                                : schedule
                                ? "#166534"
                                : "#475569",
                            fontWeight: 800,
                          }}
                        >
                          {checklistIncompleteCount}
                        </span>
                      </ActionButtonLabel>
                    </button>
                  );
                })()}
              </div>

              {/* Right side of Inspector Bar: Compact Live Assignment Validation Counter */}
              {schedule ? (
                <div style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 11.5, padding: "0 6px", whiteSpace: "nowrap" }}>
                  {schedule.generationTimeMs ? (
                    <>
                      <span
                        style={{
                          background: "#eef2ff",
                          color: "#3B4197",
                          border: "1px solid #c7d2fe",
                          borderRadius: 999,
                          padding: "2px 8px",
                          fontWeight: 700,
                          fontSize: 11,
                        }}
                        title="Exact solver execution time"
                      >
                        Solved in {schedule.generationTimeMs} ms ({schedule.generationTimeSec}s)
                      </span>
                      <span style={{ color: "#cbd5e1" }}>•</span>
                    </>
                  ) : null}
                  <span style={{ color: "#166534", fontWeight: 700 }}>
                    Valid: {assignmentValidationSummary.validAssigned}
                  </span>
                  <span style={{ color: "#cbd5e1" }}>•</span>
                  <span style={{ color: assignmentValidationSummary.invalidAssigned > 0 ? "#dc2626" : "#64748b", fontWeight: 700 }}>
                    Invalid: {assignmentValidationSummary.invalidAssigned}
                  </span>
                  <span style={{ color: "#cbd5e1" }}>•</span>
                  <span style={{ color: "#475569", fontWeight: 600 }}>
                    Slots: <strong>{assignmentValidationSummary.totalAssigned}</strong> / {assignmentValidationSummary.totalRequired}
                  </span>
                </div>
              ) : null}
            </div>

            <ConfirmationModal
              open={confirmModal.open}
              message={confirmModal.message}
              onConfirm={confirmModal.onConfirm}
              onCancel={confirmModal.onCancel}
              title={confirmModal.title || "Publish Confirmation"}
              confirmLabel={confirmModal.confirmLabel || "Publish Anyway"}
              confirmColor={confirmModal.confirmColor || "#2563eb"}
            />
          </div>
        </div>
      )}

      {/* Clear Grid Confirmation Modal (separate from publish) */}
      {clearGridModal && clearGridModal.open && (
        <ConfirmationModal
          open={clearGridModal.open}
          message={clearGridModal.message}
          onConfirm={clearGridModal.onConfirm}
          onCancel={clearGridModal.onCancel}
          title="Clear Grid Confirmation"
          confirmLabel="Yes, Clear Grid"
        />
      )}

      {/* Draft Timetable Preview Modal */}
      {previewDraftModal ? (
        <DraftTimetablePreviewModal
          open={!!previewDraftModal}
          draft={previewDraftModal}
          onClose={() => setPreviewDraftModal(null)}
          onLoad={(draftId) => {
            handleLoadDraft(draftId);
            setPreviewDraftModal(null);
          }}
        />
      ) : null}

      {/* Schedule Generation Summary Quick Feedback Overlay */}
      {generationSummary && (
        <GenerationSummaryOverlay
          summary={generationSummary}
          onClose={() => setGenerationSummary(null)}
          onPublish={handlePublish}
          canPublish={!readOnly}
        />
      )}

      {notice.text && !activeDrawerTab ? (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: "fixed",
            top: 24,
            right: 24,
            zIndex: 100000,
            background: notice.type === "error" ? "#dc2626" : notice.type === "info" ? "#2563eb" : notice.type === "warning" ? "#d97706" : "#16a34a",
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
          <span>{notice.type === "error" ? "!" : notice.type === "info" ? "i" : notice.type === "warning" ? "!" : "✓"}</span>
          <span>{notice.text}</span>
        </div>
      ) : null}

      {(scheduleBellAudit.shortfallSubjects.length > 0 ||
        scheduleBellAudit.overallocatedSubjects.length > 0 ||
        scheduleBellAudit.overflowingTracks.length > 0) && !readOnly && (
        <div
          style={{
            marginBottom: 12,
            background: scheduleBellAudit.overflowingTracks.length > 0
              ? "#fef2f2"
              : scheduleBellAudit.shortfallSubjects.length > 0
                ? "#fffbeb"
                : "#eef2ff",
            border: scheduleBellAudit.overflowingTracks.length > 0
              ? "1.5px solid #f87171"
              : scheduleBellAudit.shortfallSubjects.length > 0
                ? "1.5px solid #f59e0b"
                : "1.5px solid #818cf8",
            borderRadius: 12,
            padding: "10px 14px",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div style={{ fontSize: 12.5, color: "#1e293b", lineHeight: 1.45 }}>
            <strong style={{ color: "#1f2c6f" }}>
              Bell &amp; Curriculum Check ({scheduleBellAudit.bellInfo.bellSummaryLabel} • {scheduleBellAudit.weeklyBellCapacity} slots/wk):
            </strong>{" "}
            {scheduleBellAudit.shortfallSubjects.length > 0 && (
              <span>
                <strong>{scheduleBellAudit.shortfallSubjects.length}</strong> subject(s) under DepEd weekly minutes (e.g.{" "}
                {scheduleBellAudit.shortfallSubjects.slice(0, 3).map((s) => `${s.subjectCode} ${s.weeklyLabel}`).join(", ")}).{" "}
              </span>
            )}
            {scheduleBellAudit.overallocatedSubjects.length > 0 && (
              <span>
                <strong>{scheduleBellAudit.overallocatedSubjects.length}</strong> subject(s) can be optimized down (e.g.{" "}
                {scheduleBellAudit.overallocatedSubjects.slice(0, 3).map((s) => `${s.subjectCode} ${s.classes}×→${s.recommendedClasses}×`).join(", ")}).{" "}
              </span>
            )}
            {scheduleBellAudit.overflowingTracks.length > 0 && (
              <span style={{ color: "#991b1b", fontWeight: 700 }}>
                Weekly slots overflow for {scheduleBellAudit.overflowingTracks.map((t) => `${t.trackName} (${t.slots}/${t.capacity})`).join(", ")}.
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleQuickSyncSubjectsToBell}
            style={{
              border: "none",
              background: "#1f2c6f",
              color: "#ffffff",
              borderRadius: 8,
              padding: "7px 14px",
              fontSize: 12,
              fontWeight: 700,
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            Sync Subjects to Bell
          </button>
        </div>
      )}

      <div className={previewDraftModal ? "turotugma-no-print" : ""} style={{ display: "grid", gridTemplateColumns: "1fr", gap: 12 }}>
        <div style={{ background: "#ffffff", border: "1px solid #e3e7ef", borderRadius: 14, padding: 12, minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 10, flexWrap: "wrap" }}>
            <h2 style={{ margin: 0, color: "#1f2c6f", fontSize: 18 }}>Schedule Grid</h2>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button
                type="button"
                onClick={() => setCompactGrid((prev) => !prev)}
                className="tt-btn-secondary" style={{ padding: "6px 12px",
                  background: compactGrid ? "#eef2ff" : "#ffffff",
                  color: compactGrid ? "#3B4197" : "#475569",
                  border: compactGrid ? "1.5px solid #3B4197" : "1px solid #cbd5e1",
                  fontWeight: 700,
                  fontSize: 12,
                  cursor: "pointer",
                }}
                title="Toggle compact zoom for 1366x768 projector screens"
              >
                {compactGrid ? "Standard Grid Size" : "Compact Projector View"}
              </button>

              {/* Functional Clear Grid button */}
              <button
                id="btn-clear-grid"
                type="button"
                className="tt-btn-secondary" style={{ width: 120,
                  textAlign: "center",
                  background: "#f5f6fa",
                  color: "#b53f4e",
                  border: "1px solid #e3e7ef",
                  fontWeight: 700,
                  cursor: readOnly || !schedule ? "not-allowed" : "pointer",
                  opacity: readOnly || !schedule ? 0.7 : 1,
                }}
                disabled={readOnly || !schedule}
                title="Clear all assignments in the grid"
                onClick={() => {
                  if (!schedule) return;
                  const isDraftSaved = schedule.status === "draft" || draftsForCurrentSchedule.some((d) => d.id === schedule.id);
                  if (isDraftSaved) {
                    handleClearGrid();
                  } else {
                    setClearGridModal({
                      open: true,
                      message: "This schedule is not saved as a draft. Clearing the grid will remove all assignments and cannot be undone. Do you want to continue?",
                      onConfirm: () => {
                        setClearGridModal({ open: false, message: '', onConfirm: null, onCancel: null });
                        handleClearGrid();
                      },
                      onCancel: () => setClearGridModal({ open: false, message: '', onConfirm: null, onCancel: null }),
                    });
                  }
                }}
              >
                Clear Grid
              </button>
            </div>
          </div>

          <div
            style={{
              marginBottom: 10,
              display: "grid",
              gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
              gap: 8,
              alignItems: "end",
            }}
          >
            <Field label="Session Type">
              <select value={gridSessionFilter} onChange={(event) => setGridSessionFilter(event.target.value)} style={selectStyle(false)} disabled={readOnly}>
                <option value="all">All Sessions</option>
                <option value="regular">Regular Session</option>
                <option value="shortened">Shortened Session</option>
              </select>
            </Field>

            <Field label="Grade Level">
              <select value={gridGradeFilter} onChange={(event) => setGridGradeFilter(event.target.value)} style={selectStyle(false)} disabled={readOnly}>
                <option value="all">All Grades</option>
                {gridGradeOptions.map((grade) => (
                  <option key={grade} value={grade}>{`Grade ${grade}`}</option>
                ))}
              </select>
            </Field>

            {isJhsSchedule ? (
              <Field label="Section Type">
                <select value={gridSectionTypeFilter} onChange={(event) => setGridSectionTypeFilter(event.target.value)} style={selectStyle(false)} disabled={readOnly}>
                  <option value="all">All Section Types</option>
                  {jhsSectionTypeOptions.map((sectionType) => (
                    <option key={sectionType} value={sectionType}>{sectionType}</option>
                  ))}
                </select>
              </Field>
            ) : (
              <Field label="Strand/Track">
                <select value={gridTrackFilter} onChange={(event) => setGridTrackFilter(event.target.value)} style={selectStyle(false)} disabled={readOnly}>
                  <option value="all">All Strands/Tracks</option>
                  {shsTrackOptions.map((track) => (
                    <option key={track} value={track}>{track}</option>
                  ))}
                </select>
              </Field>
            )}
          </div>

          {sections.length === 0 ? (
            <p style={{ margin: "10px 0 0", color: "#7a86a7", fontSize: 13 }}>
              No sections available for this schedule type. Configure sections first.
            </p>
          ) : visibleSections.length === 0 ? (
            <p style={{ margin: "10px 0 0", color: "#7a86a7", fontSize: 13 }}>
              No sections match the selected filters.
            </p>
          ) : generatorPeriods.length === 0 ? (
            <p style={{ margin: "10px 0 0", color: "#7a86a7", fontSize: 13 }}>
              No periods available. Review scheduling configurations.
            </p>
          ) : generatorDays.length === 0 ? (
            <p style={{ margin: "10px 0 0", color: "#7a86a7", fontSize: 13 }}>
              No days configured for the selected session type. Review scheduling configurations.
            </p>
          ) : (
            <div style={{ overflowX: "auto", border: "1px solid #e5eaf4", borderRadius: 10 }}>
              {scheduleGridTable}
            </div>
          )}

          <div style={{ marginTop: 10, display: "grid", gap: 4 }}>
            <p style={{ margin: 0, color: "#5d698d", fontSize: 12, fontWeight: 700 }}>Break Settings (Current Schedule)</p>
            {breakSummary.length ? (
              breakSummary.map((entry) => (
                <p key={entry} style={{ margin: 0, color: "#5d698d", fontSize: 12 }}>
                  • {entry}
                </p>
              ))
            ) : (
              <p style={{ margin: 0, color: "#7a86a7", fontSize: 12 }}>No breaks enabled.</p>
            )}
          </div>
        </div>
      </div>

      {/* Conflicts and recommendations are managed in ScheduleDrawerPanel */}

      <ScheduleDrawerPanel
        activeDrawerTab={activeDrawerTab}
        setActiveDrawerTab={setActiveDrawerTab}
        draftsForCurrentSchedule={draftsForCurrentSchedule}
        publishedSchedules={publishedSchedules}
        setDrafts={setDrafts}
        handleLoadDraft={handleLoadDraft}
        handleDeleteDraft={handleDeleteDraft}
        setPreviewDraftModal={setPreviewDraftModal}
        formatDateTime={formatDateTime}
        smallActionStyle={smallActionStyle}
        smallDangerStyle={smallDangerStyle}
        schedule={schedule}
        conflictsForDisplay={conflictsForDisplay}
        conflictDetailsForDisplay={conflictDetailsForDisplay}
        conflictMessagesByCell={conflictMessagesByCell}
        subjectChecklistMetrics={subjectChecklistMetrics}
        isAutoFixing={isAutoFixing}
        sections={sections}
        slots={slots}
        subjects={subjects}
        activeTeachers={activeTeachers}
        facultyById={facultyById}
        subjectsById={subjectsById}
        slotsById={slotsById}
        sectionsById={sectionsById}
        config={config}
        scheduleType={scheduleType}
        cellEditorDrafts={cellEditorDrafts}
        setCellEditorDrafts={setCellEditorDrafts}
        setSchedule={setSchedule}
        showNotice={showNotice}
        clearNotice={clearNotice}
        handleAutoFixAllConflicts={handleAutoFixAllConflicts}
        handleAutoDistributeFromChecklist={handleAutoDistributeFromChecklist}
        secondaryActionStyle={secondaryActionStyle}
        effectiveTeacherRestrictions={effectiveTeacherRestrictions}
        showTeacherRestrictionEditor={showTeacherRestrictionEditor}
        setShowTeacherRestrictionEditor={setShowTeacherRestrictionEditor}
        teacherRestrictionForm={teacherRestrictionForm}
        setTeacherRestrictionForm={setTeacherRestrictionForm}
        ancillaryTaskOptions={ancillaryTaskOptions}
        teacherRestrictionOptions={teacherRestrictionOptions}
        restrictionPeriodOptions={restrictionPeriodOptions}
        addTeacherRestriction={addTeacherRestriction}
        removeTeacherRestriction={removeTeacherRestriction}
        subjectRestrictionsForDisplay={subjectRestrictionsForDisplay}
        showSubjectRestrictionEditor={showSubjectRestrictionEditor}
        setShowSubjectRestrictionEditor={setShowSubjectRestrictionEditor}
        subjectRestrictionForm={subjectRestrictionForm}
        setSubjectRestrictionForm={setSubjectRestrictionForm}
        subjectRestrictionOptions={subjectRestrictionOptions}
        addSubjectRestriction={addSubjectRestriction}
        removeSubjectRestriction={removeSubjectRestriction}
        EMPTY_TEACHER_RESTRICTION_FORM={EMPTY_TEACHER_RESTRICTION_FORM}
        EMPTY_SUBJECT_RESTRICTION_FORM={EMPTY_SUBJECT_RESTRICTION_FORM}
        notice={notice}
        capacityIssues={capacityIssues}
        handleQuickIncreasePeriods={handleQuickIncreasePeriods}
        handleSaveSpaSettings={handleSaveSpaSettings}
      />
    </div>
  );
}
