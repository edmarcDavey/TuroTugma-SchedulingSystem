/**
 * @file features/dashboard/subjects/SubjectsManagement.js
 * @module dashboard/subjects/SubjectsManagement
 * @description Curriculum Subjects catalog UI with bell-locked slot lengths and bidirectional sync.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import {
  readStoredBellInfo,
  getDepEdSubjectRule as getSharedDepEdSubjectRule,
  auditSubjectAgainstBell,
  auditSubjectsCatalogAgainstBell,
  syncSubjectsArrayToBell,
  computeBlendedWeeklyMinutes,
} from "../../../utils/bellScheduleMath";
import "../../../styles/dashboard-modules.css";
import {
  JHS_GRADES,
  SHS_GRADES,
  JHS_GRADE_BAND,
  JHS_PROGRAM_SCOPES,
  JHS_MULTI_SCOPES,
  parseScopeList,
  serializeScopeList,
  CONFIG_STORAGE_KEY,
  getBellInfoForLevel,
  getDepEdSubjectRule,
  getSubjectTargetWeeklyMinutes,
  findSubjectDependencies,
  SHS_CLUSTERS,
  JHS_SUBJECT_TYPES,
  SHS_SUBJECT_TYPES,
  SHS_SEMESTERS,
  SUBJECTS_STORAGE_KEY,
  FACULTY_STORAGE_KEY,
  getInitialFaculty,
  getStreamObj,
  formatSubjectPeriodSlot,
  EMPTY_FORM,
  createDefaultFormState,
  validateSubjectForm,
  validateSubjectFormAll,
  normalizeSubject,
  getSubjectTypesForLevel,
  normalizeSubjectTypeByLevel,
  normalizeDailyMinutes,
  normalizeClassesPerWeek,
  computeHoursPerWeekFromWorkload,
  createSubjectId,
  createContextKey,
  parseBooleanFlag,
  normalizePreferredDay,
  normalizePreferredSlot,
  normalizeImportedProgramScope,
  mapImportedRowToForm,
  normalizeHeaderKey,
  pickValue,
  normalizeSchoolLevel,
  normalizeSubjectType,
  normalizeSemester,
  normalizeShsGrade,
  normalizeJhsGrade,
  stripAuditFields,
  getGradeSortValue,
  getInitialSubjects,
  getOfferedLevels,
} from "./subjectHelpers";
import {
  ConfirmationModal,
  SubjectsLevelPanel,
  renderScopeBadge,
  SubjectRow,
  Field,
} from "./SubjectRowParts";

export default function SubjectsManagement() {
  const [offeredLevels, setOfferedLevels] = useState(() => getOfferedLevels());
  const [jhsBell, setJhsBell] = useState(() => getBellInfoForLevel("jhs"));
  const [shsBell, setShsBell] = useState(() => getBellInfoForLevel("shs"));
  const [subjects, setSubjects] = useState(() => getInitialSubjects());
  const [facultyMembers, setFacultyMembers] = useState(() => getInitialFaculty());
  const [formState, setFormState] = useState(() => {
    const levels = getOfferedLevels();
    const initialBell = getBellInfoForLevel(levels === "shs_only" ? "shs" : "jhs");
    return createDefaultFormState(levels, initialBell.duration);
  });
  const [editingId, setEditingId] = useState(null);
  const [activeDrawer, setActiveDrawer] = useState(null); // null | "form" | "import"

  useEffect(() => {
    const syncOfferedLevels = () => {
      const next = getOfferedLevels();
      setOfferedLevels(next);
      setFormState((prev) => {
        if (next === "jhs_only" && prev.schoolLevel !== "jhs") {
          return { ...prev, schoolLevel: "jhs", gradeLevel: JHS_GRADE_BAND, subjectType: "Core", programScope: "Universal", strand: "", semester: "" };
        }
        if (next === "shs_only" && prev.schoolLevel !== "shs") {
          return { ...prev, schoolLevel: "shs", gradeLevel: "11", subjectType: "Core", programScope: "Universal" };
        }
        return prev;
      });
    };
    const syncBellConfigs = () => {
      setJhsBell(getBellInfoForLevel("jhs"));
      setShsBell(getBellInfoForLevel("shs"));
    };
    const handleStorage = (e) => {
      if (!e.key || e.key === "turotugma_school_profile") syncOfferedLevels();
      if (!e.key || e.key === CONFIG_STORAGE_KEY) syncBellConfigs();
      if (!e.key || e.key === SUBJECTS_STORAGE_KEY) setSubjects(getInitialSubjects());
    };
    const handleSubjectsEvent = () => setSubjects(getInitialSubjects());
    window.addEventListener("storage", handleStorage);
    window.addEventListener("turotugma:profile-updated", syncOfferedLevels);
    window.addEventListener("turotugma:config-updated", syncBellConfigs);
    window.addEventListener("turotugma_schedule_configurations_updated", syncBellConfigs);
    window.addEventListener("turotugma_subjects_updated", handleSubjectsEvent);
    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("turotugma:profile-updated", syncOfferedLevels);
      window.removeEventListener("turotugma:config-updated", syncBellConfigs);
      window.removeEventListener("turotugma_schedule_configurations_updated", syncBellConfigs);
      window.removeEventListener("turotugma_subjects_updated", handleSubjectsEvent);
    };
  }, []);

  const availableMajors = useMemo(() => {
    const standardMajors = [
      "Arts / Fine Arts",
      "Dance",
      "Music",
      "Theater Arts",
      "Media Arts",
      "Economics",
      "History",
      "Araling Panlipunan",
      "Social Studies",
      "Mathematics",
      "Science",
      "Biology",
      "Chemistry",
      "Physics",
      "English",
      "Filipino",
      "Journalism",
      "TLE - Home Economics",
      "TLE - ICT Support & Programming",
      "TLE - Industrial Arts",
      "TLE - Agri-Fishery",
      "Values Education / ESP",
    ];
    const fromFaculty = new Set();
    facultyMembers.forEach((t) => {
      if (t.major && typeof t.major === "string" && t.major.trim()) {
        fromFaculty.add(t.major.trim());
      }
      if (t.specialization && typeof t.specialization === "string" && t.specialization.trim()) {
        fromFaculty.add(t.specialization.trim());
      }
    });
    const combined = [...standardMajors];
    fromFaculty.forEach((m) => {
      if (!combined.some((s) => s.toLowerCase() === m.toLowerCase())) {
        combined.push(m);
      }
    });
    return combined.sort((a, b) => a.localeCompare(b));
  }, [facultyMembers]);

  useEffect(() => {
    const handleFacultySync = () => {
      setFacultyMembers(getInitialFaculty());
    };
    window.addEventListener("storage", handleFacultySync);
    window.addEventListener("turotugma_faculty_updated", handleFacultySync);
    window.addEventListener("turotugma:faculty-updated", handleFacultySync);
    return () => {
      window.removeEventListener("storage", handleFacultySync);
      window.removeEventListener("turotugma_faculty_updated", handleFacultySync);
      window.removeEventListener("turotugma:faculty-updated", handleFacultySync);
    };
  }, []);
  const [notice, setNotice] = useState("");
  const [noticeType, setNoticeType] = useState("success");
  const [noticeVisible, setNoticeVisible] = useState(false);
  const [importFileName, setImportFileName] = useState("");
  const [importPreviewRows, setImportPreviewRows] = useState([]);
  const [importErrors, setImportErrors] = useState([]);
  const [isParsingImport, setIsParsingImport] = useState(false);
  const [confirmModal, setConfirmModal] = useState({ open: false, title: "", message: "", confirmLabel: "Confirm", onConfirm: null, onCancel: null });
  const noticeTimerRef = useRef(null);
  const clearNoticeTimerRef = useRef(null);
  const formCardRef = useRef(null);

  const activeBellForForm = formState.schoolLevel === "shs" ? shsBell : jhsBell;

  const showNotice = (message, type = "success") => {
    if (noticeTimerRef.current) {
      window.clearTimeout(noticeTimerRef.current);
    }
    if (clearNoticeTimerRef.current) {
      window.clearTimeout(clearNoticeTimerRef.current);
    }

    setNotice(message);
    setNoticeType(type);
    setNoticeVisible(true);

    noticeTimerRef.current = window.setTimeout(() => {
      setNoticeVisible(false);
      clearNoticeTimerRef.current = window.setTimeout(() => {
        setNotice("");
      }, 280);
    }, 2600);
  };

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
      if (clearNoticeTimerRef.current) window.clearTimeout(clearNoticeTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (!notice) {
      return undefined;
    }

    const handle = window.requestAnimationFrame(() => {
      setNoticeVisible(true);
    });

    return () => {
      window.cancelAnimationFrame(handle);
    };
  }, [notice]);

  const persistSubjects = (nextSubjects) => {
    try {
      if (typeof window !== "undefined") {
        window.localStorage.setItem(SUBJECTS_STORAGE_KEY, JSON.stringify(nextSubjects));
        window.dispatchEvent(new CustomEvent("turotugma_subjects_updated", { detail: nextSubjects }));
      }
      setSubjects(nextSubjects);
      return true;
    } catch (err) {
      showNotice("Failed to save subjects to browser storage: " + (err?.message || "storage error"), "error");
      return false;
    }
  };

  const resetFormToDefaults = () => {
    const targetLvl = offeredLevels === "shs_only" ? "shs" : "jhs";
    const bell = targetLvl === "shs" ? shsBell : jhsBell;
    setFormState(createDefaultFormState(offeredLevels, bell.duration));
  };

  const handleFormField = (field, value) => {
    setFormState((prev) => {
      const next = { ...prev, [field]: value };

      if (field === "schoolLevel") {
        if (value === "jhs") {
          next.gradeLevel = JHS_GRADE_BAND;
          next.subjectType = "Core";
          next.programScope = "Universal";
          next.strand = "";
          next.semester = "";
          if (!editingId) next.dailyMinutes = String(jhsBell.duration || 60);
        } else {
          next.gradeLevel = "11";
          next.subjectType = "Core";
          next.programScope = "Universal";
          if (!editingId) next.dailyMinutes = String(shsBell.duration || 50);
        }
      }

      if (field === "subjectType") {
        if (next.schoolLevel === "shs" && value === "Core") {
          next.strand = "";
        }
      }

      return next;
    });
  };

  const handleSaveSubject = () => {
    const syncedFormState = {
      ...formState,
      dailyMinutes: String(
        (activeBellForForm.regularDuration || 60) * (formState.isDoublePeriod ? 2 : 1)
      ),
    };
    const validationError = validateSubjectForm(syncedFormState, activeBellForForm.duration);
    if (validationError) {
      showNotice(validationError, "error");
      return;
    }

    const normalized = normalizeSubject(syncedFormState, editingId);
    const normalizedContextKey = createContextKey(normalized);

    if (editingId) {
      const current = subjects.find((subject) => subject.id === editingId);
      if (!current) {
        showNotice("Selected subject could not be found.", "error");
        return;
      }

      const duplicateEdit = subjects.some(
        (subject) => subject.id !== editingId && createContextKey(subject) === normalizedContextKey
      );
      if (duplicateEdit) {
        showNotice("Another subject with this same code, grade, and program scope already exists.", "error");
        return;
      }

      const unchanged = JSON.stringify(stripAuditFields(current)) === JSON.stringify(stripAuditFields(normalized));
      if (unchanged) {
        showNotice("No changes to save.", "error");
        return;
      }

      const nextSubjects = subjects.map((subject) =>
        subject.id === editingId ? { ...normalized, createdAt: subject.createdAt, updatedAt: new Date().toISOString() } : subject
      );

      if (persistSubjects(nextSubjects)) {
        setEditingId(null);
        setActiveDrawer(null);
        resetFormToDefaults();
        showNotice("Subject updated successfully.", "success");
      }
      return;
    }

    const duplicate = subjects.some((subject) => createContextKey(subject) === normalizedContextKey);

    if (duplicate) {
      showNotice("Duplicate subject code for this context is not allowed.", "error");
      return;
    }

    const nextSubjects = [...subjects, normalized];
    if (persistSubjects(nextSubjects)) {
      resetFormToDefaults();
      setActiveDrawer(null);
      showNotice("Subject added successfully.", "success");
    }
  };

  const handleEditSubject = (subject) => {
    setEditingId(subject.id);
    setActiveDrawer("form");
    const reqTeachers = subject.requiredTeachers != null ? Number(subject.requiredTeachers) : (subject.subjectCode === "SPASPEC" ? 3 : 1);
    const rawStreams = Array.isArray(subject.breakoutStreams)
      ? subject.breakoutStreams
      : typeof subject.breakoutStreams === "string" && subject.breakoutStreams
      ? subject.breakoutStreams.split(",").map((s) => s.trim()).filter(Boolean)
      : (subject.subjectCode === "SPASPEC" ? ["Media Arts", "Dance Arts", "Instrumental Music"] : []);
    const streams = Array.from({ length: reqTeachers }, (_, idx) => getStreamObj(rawStreams[idx], idx));

    setFormState({
      subjectName: subject.subjectName,
      subjectCode: subject.subjectCode,
      schoolLevel: subject.schoolLevel,
      gradeLevel: String(subject.gradeLevel),
      subjectType: normalizeSubjectTypeByLevel(subject.subjectType, subject.schoolLevel),
      dailyMinutes: subject.dailyMinutes != null ? String(subject.dailyMinutes) : "",
      classesPerWeek: subject.classesPerWeek != null ? String(subject.classesPerWeek) : "",
      programScope: subject.programScope || "Universal",
      strand: subject.strand || "",
      semester: subject.semester || "",
      curriculumVersion: subject.curriculumVersion || "strengthened_2026",
      totalHours: subject.totalHours != null ? String(subject.totalHours) : (subject.schoolLevel === "shs" ? "160" : ""),
      teachingMode: subject.teachingMode || (subject.subjectCode === "SPASPEC" ? "breakout" : "single"),
      requiredTeachers: String(reqTeachers),
      breakoutStreams: streams,
      preferredDay: subject.preferredDay || "any",
      preferredPeriodSlot: subject.preferredPeriodSlot || "any",
      isDoublePeriod: Boolean(subject.isDoublePeriod),
    });

    window.requestAnimationFrame(() => {
      formCardRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    });

    showNotice("Edit mode enabled.", "success");
  };

  const handleDeleteSubject = (subjectId) => {
    const targetSubject = subjects.find((s) => s.id === subjectId);
    const subjectName = targetSubject?.subjectName || "this subject";
    const deps = targetSubject ? findSubjectDependencies([targetSubject], facultyMembers) : { facultyNames: [], scheduleCount: 0 };
    const warnings = [];
    if (deps.facultyNames.length > 0) {
      warnings.push(`Assigned to faculty: ${deps.facultyNames.slice(0, 4).join(", ")}${deps.facultyNames.length > 4 ? ` (+${deps.facultyNames.length - 4} more)` : ""}`);
    }
    if (deps.scheduleCount > 0) {
      warnings.push(`Used in ${deps.scheduleCount} saved/published timetable cell(s)`);
    }

    setConfirmModal({
      open: true,
      title: "Delete Subject",
      message: `Are you sure you want to delete "${subjectName}"?`,
      warningText: warnings.length > 0 ? warnings.join(" • ") : "",
      confirmLabel: "Delete",
      onConfirm: () => {
        const nextSubjects = subjects.filter((subject) => subject.id !== subjectId);
        persistSubjects(nextSubjects);

        if (editingId === subjectId) {
          setEditingId(null);
          setActiveDrawer(null);
          resetFormToDefaults();
        }

        showNotice("Subject removed.", "success");
        setConfirmModal({ open: false });
      },
      onCancel: () => setConfirmModal({ open: false }),
    });
  };

  const handleCancelEdit = () => {
    setEditingId(null);
    setActiveDrawer(null);
    resetFormToDefaults();
    showNotice("Edit cancelled.", "success");
  };

  const handleImportFileChange = async (event) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    setIsParsingImport(true);
    setImportFileName(file.name);
    setImportPreviewRows([]);
    setImportErrors([]);

    try {
      const arrayBuffer = await file.arrayBuffer();
      const workbook = XLSX.read(arrayBuffer, { type: "array" });
      const firstSheetName = workbook.SheetNames[0];

      if (!firstSheetName) {
        showNotice("No worksheet found in selected file.", "error");
        return;
      }

      const worksheet = workbook.Sheets[firstSheetName];
      const rows = XLSX.utils.sheet_to_json(worksheet, { defval: "", raw: false });

      if (!rows.length) {
        showNotice("File is empty. Please provide at least one subject row.", "error");
        return;
      }

      const existingKeys = new Set(subjects.map((subject) => createContextKey(subject)));
      const importKeys = new Set();
      const nextPreviewRows = [];
      const nextErrors = [];

      const defaultImportLevel = offeredLevels === "shs_only" ? "shs" : "jhs";
      rows.forEach((row, index) => {
        const lineNumber = index + 2;
        const mapped = mapImportedRowToForm(row, defaultImportLevel, {
          jhs: jhsBell.duration || 60,
          shs: shsBell.duration || 50,
        });

        if (!mapped) {
          nextErrors.push(`Row ${lineNumber}: Could not map row fields to expected columns.`);
          return;
        }

        if (offeredLevels === "jhs_only" && mapped.schoolLevel !== "jhs") {
          nextErrors.push(`Row ${lineNumber}: School is configured as JHS Only; Senior High subject "${mapped.subjectCode}" skipped.`);
          return;
        }
        if (offeredLevels === "shs_only" && mapped.schoolLevel !== "shs") {
          nextErrors.push(`Row ${lineNumber}: School is configured as SHS Only; Junior High subject "${mapped.subjectCode}" skipped.`);
          return;
        }

        const rowBellInfo = mapped.schoolLevel === "shs" ? shsBell : jhsBell;
        mapped.dailyMinutes = String(
          (rowBellInfo.regularDuration || 60) * (mapped.isDoublePeriod ? 2 : 1)
        );
        const validationError = validateSubjectForm(mapped, rowBellInfo.duration);
        if (validationError) {
          nextErrors.push(`Row ${lineNumber}: ${validationError}`);
          return;
        }

        const key = createContextKey(mapped);
        if (existingKeys.has(key) || importKeys.has(key)) {
          nextErrors.push(`Row ${lineNumber}: Duplicate subject code/context detected.`);
          return;
        }

        importKeys.add(key);
        const blendedImport = computeBlendedWeeklyMinutes(mapped.classesPerWeek, rowBellInfo, {
          isDoublePeriod: Boolean(mapped.isDoublePeriod),
          preferredDay: mapped.preferredDay || "any",
        });
        nextPreviewRows.push({
          subjectName: mapped.subjectName.trim(),
          subjectCode: mapped.subjectCode.trim().toUpperCase(),
          schoolLevel: mapped.schoolLevel,
          gradeLevel: mapped.schoolLevel === "shs" ? Number.parseInt(mapped.gradeLevel, 10) : (mapped.gradeLevel || JHS_GRADE_BAND),
          subjectType: mapped.subjectType,
          dailyMinutes: Number(mapped.dailyMinutes),
          classesPerWeek: mapped.classesPerWeek,
          hoursPerWeek: Math.round(((blendedImport.minWeeklyMins || 0) / 60) * 100) / 100 || mapped.hoursPerWeek,
          targetWeeklyMinutes: getSubjectTargetWeeklyMinutes(mapped, rowBellInfo),
          programScope: mapped.programScope || "Universal",
          semester: mapped.semester,
          strand: mapped.strand,
          totalHours: mapped.totalHours || null,
          teachingMode: mapped.teachingMode || "single",
          requiredTeachers: mapped.requiredTeachers || 1,
          breakoutStreams: Array.isArray(mapped.breakoutStreams) ? mapped.breakoutStreams : [],
          preferredDay: mapped.preferredDay || "any",
          preferredPeriodSlot: mapped.preferredPeriodSlot || "any",
          isDoublePeriod: Boolean(mapped.isDoublePeriod),
        });
      });

      setImportPreviewRows(nextPreviewRows);
      setImportErrors(nextErrors);
    } catch {
      showNotice("Could not parse file. Ensure it is a valid Excel or CSV spreadsheet.", "error");
    } finally {
      setIsParsingImport(false);
      event.target.value = "";
    }
  };

  const handleImportValidRows = () => {
    if (!importPreviewRows.length) {
      showNotice("No valid rows available for import.", "error");
      return;
    }

    const now = new Date().toISOString();
    const preparedSubjects = importPreviewRows.map((row) => ({
      id: createSubjectId(),
      ...row,
      createdAt: now,
      updatedAt: now,
    }));

    const nextSubjects = [...subjects, ...preparedSubjects];
    if (persistSubjects(nextSubjects)) {
      setImportPreviewRows([]);
      setImportErrors([]);
      setImportFileName("");
      setActiveDrawer(null);
      showNotice(`Successfully imported ${preparedSubjects.length} subject(s).`, "success");
    }
  };

  const escapeCsvCell = (value) => {
    const str = String(value ?? "");
    if (str.includes(",") || str.includes("\"") || str.includes("\n") || str.includes("\r")) {
      return `"${str.replace(/"/g, "\"\"")}"`;
    }
    return str;
  };

  const handleDownloadCsvTemplate = () => {
    const activeJhsDur = jhsBell.duration || 60;
    const activeShsDur = shsBell.duration || 50;
    const jhsHeaders = "Subject Name,Subject Code,School Level,Subject Type,Daily Minutes,Classes per Week,Grade Level,Program Scope,Preferred Day,Preferred Slot,Double Period,Teaching Mode,Breakout Streams\n";
    const fullHeaders = "Subject Name,Subject Code,School Level,Subject Type,Daily Minutes,Classes per Week,Grade Level,Program Scope,Term / Semester,Strand / Cluster,Preferred Day,Preferred Slot,Double Period,Teaching Mode,Breakout Streams\n";
    const jhsRow = `Journalism Elective,JOURN,JHS,Specialized,${activeJhsDur},4,Grades 7-10,SPJ,any,any,false,single,\n`;
    const fullJhsRow = `Journalism Elective,JOURN,JHS,Specialized,${activeJhsDur},4,Grades 7-10,SPJ,,,any,any,false,single,\n`;
    const fullShsRow = `Sample Academic Elective,SAMPLE11,SHS,Applied,${activeShsDur},4,11,Universal,All 3 Terms,STEM,any,any,false,single,\n`;

    const csvBody = offeredLevels === "jhs_only"
      ? jhsHeaders + jhsRow
      : fullHeaders + (offeredLevels === "shs_only" ? fullShsRow : fullJhsRow + fullShsRow);

    const blob = new Blob(["\uFEFF" + csvBody], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", offeredLevels === "jhs_only" ? "dnhs_jhs_subjects_template.csv" : "dnhs_subjects_template.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showNotice("CSV import template downloaded.", "info");
  };

  const handleExportSubjectsCsv = () => {
    const exportList = subjects.filter((sub) => {
      if (offeredLevels === "jhs_only") return sub.schoolLevel === "jhs";
      if (offeredLevels === "shs_only") return sub.schoolLevel === "shs";
      return true;
    });

    if (exportList.length === 0) {
      showNotice("No subjects available to export.", "info");
      return;
    }

    const headers = offeredLevels === "jhs_only"
      ? ["Subject Name", "Subject Code", "School Level", "Subject Type", "Daily Minutes", "Classes per Week", "Grade Level", "Program Scope", "Preferred Day", "Preferred Slot", "Double Period", "Teaching Mode", "Breakout Streams"]
      : ["Subject Name", "Subject Code", "School Level", "Subject Type", "Daily Minutes", "Classes per Week", "Grade Level", "Program Scope", "Term / Semester", "Strand / Cluster", "Preferred Day", "Preferred Slot", "Double Period", "Teaching Mode", "Breakout Streams"];

    const csvRows = [headers.map(escapeCsvCell).join(",")];
    exportList.forEach((sub) => {
      const gradeLabel = sub.schoolLevel === "jhs" && String(sub.gradeLevel || "").includes("7-10")
        ? "Grades 7-10"
        : String(sub.gradeLevel || "");
      const streamList = Array.isArray(sub.breakoutStreams)
        ? sub.breakoutStreams.map((s) => (typeof s === "object" && s ? s.name : String(s || ""))).filter(Boolean).join("; ")
        : "";
      const rowCells = offeredLevels === "jhs_only"
        ? [
            sub.subjectName,
            sub.subjectCode,
            "JHS",
            sub.subjectType,
            sub.dailyMinutes,
            sub.classesPerWeek,
            gradeLabel,
            sub.programScope || "Universal",
            sub.preferredDay || "any",
            sub.preferredPeriodSlot || "any",
            Boolean(sub.isDoublePeriod),
            sub.teachingMode || "single",
            streamList,
          ]
        : [
            sub.subjectName,
            sub.subjectCode,
            String(sub.schoolLevel || "jhs").toUpperCase(),
            sub.subjectType,
            sub.dailyMinutes,
            sub.classesPerWeek,
            gradeLabel,
            sub.programScope || "Universal",
            sub.semester || "",
            sub.strand || "",
            sub.preferredDay || "any",
            sub.preferredPeriodSlot || "any",
            Boolean(sub.isDoublePeriod),
            sub.teachingMode || "single",
            streamList,
          ];
      csvRows.push(rowCells.map(escapeCsvCell).join(","));
    });

    const blob = new Blob(["\uFEFF" + csvRows.join("\n") + "\n"], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", offeredLevels === "jhs_only" ? "dnhs_jhs_subjects_export.csv" : "dnhs_subjects_export.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    showNotice(`Exported ${exportList.length} subject(s) to CSV.`, "success");
  };

  const handleSyncLevelToBell = (targetLevel = "jhs", mode = "both") => {
    const bellInfo = targetLevel === "shs" ? shsBell : jhsBell;
    const { updatedSubjects, updatedCount, bumpedCount, optimizedCount } = syncSubjectsArrayToBell(
      subjects,
      bellInfo,
      targetLevel,
      mode
    );
    if (persistSubjects(updatedSubjects)) {
      const details = [];
      if (bumpedCount > 0) details.push(`bumped ${bumpedCount} shortfall(s)`);
      if (optimizedCount > 0) details.push(`optimized ${optimizedCount} over-allocated`);
      const suffix = details.length > 0 ? ` (${details.join(", ")})` : "";
      showNotice(
        `Synced ${updatedCount} ${targetLevel.toUpperCase()} subject(s) to ${bellInfo.bellSummaryLabel}${suffix}.`,
        "success"
      );
    }
  };

  const handleClearAllSubjects = () => {
    const deps = findSubjectDependencies(subjects, facultyMembers);
    const warnings = [];
    if (deps.facultyNames.length > 0) {
      warnings.push(`${deps.facultyNames.length} faculty member(s) have assigned subjects in this catalog`);
    }
    if (deps.scheduleCount > 0) {
      warnings.push(`${deps.scheduleCount} saved/published timetable cell(s) reference these subjects`);
    }
    setConfirmModal({
      open: true,
      title: "Clear All Subjects",
      message: `Are you sure you want to permanently clear all ${subjects.length} subject(s)? This action cannot be undone.`,
      warningText: warnings.length > 0 ? warnings.join(" • ") : "",
      confirmLabel: "Clear All",
      onConfirm: () => {
        if (persistSubjects([])) {
          setEditingId(null);
          setActiveDrawer(null);
          resetFormToDefaults();
          showNotice("All subjects cleared.", "success");
        }
        setConfirmModal({ open: false });
      },
      onCancel: () => setConfirmModal({ open: false }),
    });
  };

  const jhsSubjects = subjects.filter((subject) => subject.schoolLevel === "jhs");
  const shsSubjects = subjects.filter((subject) => subject.schoolLevel === "shs");

  const jhsBellAudit = useMemo(
    () => auditSubjectsCatalogAgainstBell(subjects, jhsBell, "jhs"),
    [subjects, jhsBell]
  );
  const shsBellAudit = useMemo(
    () => auditSubjectsCatalogAgainstBell(subjects, shsBell, "shs"),
    [subjects, shsBell]
  );

  const activeFormPreview = useMemo(() => {
    const mult = formState.isDoublePeriod ? 2 : 1;
    const regMins = (activeBellForForm.regularDuration || 60) * mult;
    const shortMins = (activeBellForForm.shortenedDuration || 45) * mult;
    const classes = Math.max(1, Number(formState.classesPerWeek) || 1);
    const blended = computeBlendedWeeklyMinutes(classes, activeBellForForm, {
      isDoublePeriod: Boolean(formState.isDoublePeriod),
      preferredDay: formState.preferredDay || "any",
    });
    const rule = getDepEdSubjectRule(formState, activeBellForForm);
    return {
      regMins,
      shortMins,
      hasShortened: (activeBellForForm.shortenedDays || []).length > 0,
      weeklyLabel:
        blended.minWeeklyMins === blended.maxWeeklyMins
          ? `${blended.minWeeklyMins}m/wk`
          : `${blended.minWeeklyMins}–${blended.maxWeeklyMins}m/wk`,
      targetMins: rule.targetWeeklyMinutes,
      isShortfall: blended.minWeeklyMins < rule.targetWeeklyMinutes,
    };
  }, [formState, activeBellForForm]);

  return (
    <>
      <div style={{ marginBottom: 18, display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ margin: 0, color: "#1f2c6f", fontSize: 30 }}>Subjects</h1>
          <p style={{ margin: "8px 0 0", color: "#5b6787", fontSize: 14 }}>
            {offeredLevels === "jhs_only"
              ? "Manage Diadi NHS Junior High School core & special program subjects (SP-STEM, SPA, SPJ, Regular)."
              : offeredLevels === "shs_only"
              ? "Manage Diadi NHS Senior High School core, applied & specialized elective cluster subjects."
              : "Manage JHS core & special program subjects (SP-STEM, SPA, SPJ) and SHS tracks & elective clusters."}
          </p>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "nowrap" }}>
          <button
            type="button"
            onClick={() => {
              if (activeDrawer === "form") {
                setEditingId(null);
                resetFormToDefaults();
                setActiveDrawer(null);
              } else {
                setEditingId(null);
                resetFormToDefaults();
                setActiveDrawer("form");
              }
            }}
            className="tt-btn-primary" style={{ boxShadow: activeDrawer === "form" ? "0 0 0 3px rgba(59, 65, 151, 0.2)" : "none",
            }}
          >
            + Add Subject
          </button>
          <button
            type="button"
            onClick={() => setActiveDrawer((prev) => (prev === "import" ? null : "import"))}
            title="Import subjects from Excel/CSV or export your current catalog"
            className="tt-btn-secondary" style={{ background: activeDrawer === "import" ? "#eef2ff" : "#ffffff",
              color: "#3B4197",
              borderColor: activeDrawer === "import" ? "#6366f1" : "#cfd7ef",
            }}
          >
            Import / Export
          </button>
          <button
            type="button"
            onClick={handleClearAllSubjects}
            disabled={subjects.length === 0}
            className="tt-btn-danger" style={{ opacity: subjects.length === 0 ? 0.5 : 1,
              cursor: subjects.length === 0 ? "not-allowed" : "pointer",
            }}
          >
            Clear All
          </button>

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
                transition: "opacity 240ms ease, transform 240ms ease",
                opacity: noticeVisible ? 1 : 0,
                transform: noticeVisible ? "translateY(0)" : "translateY(-6px)",
                maxWidth: 400,
                display: "flex",
                alignItems: "center",
                gap: 8,
                pointerEvents: "none",
              }}
            >
              <span>{noticeType === "error" ? "!" : noticeType === "info" ? "i" : noticeType === "warning" ? "!" : "✓"}</span>
              <span>{notice}</span>
            </div>
          ) : null}
        </div>
      </div>

      {activeDrawer === "form" ? (
      <div
        ref={formCardRef}
        style={{
          background: "#ffffff",
          border: "1px solid #e3e7ef",
          borderRadius: 14,
          padding: 16,
          marginBottom: 16,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, gap: 12, flexWrap: "wrap" }}>
          <div>
            <h2 style={{ margin: 0, color: "#1f2c6f", fontSize: 18, fontWeight: 700 }}>
              {editingId ? "Edit Subject" : "Add Subject"}
            </h2>
            <p style={{ margin: "4px 0 0", color: "#5d698d", fontSize: 13 }}>
              Configure subject details, weekly workload, and faculty allocation.
            </p>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span
              style={{
                fontSize: 11.5,
                fontWeight: 700,
                color: "#3B4197",
                background: "#eef2ff",
                border: "1px solid #c7d2fe",
                borderRadius: 999,
                padding: "4px 10px",
              }}
            >
              {formState.schoolLevel === "shs" ? "Senior High School (SHS)" : "Junior High School (JHS)"} • Active Bell: {activeBellForForm.duration} min
            </span>
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                resetFormToDefaults();
                setActiveDrawer(null);
              }}
              className="tt-btn-sm"
            >
              Close
            </button>
          </div>
        </div>

        {/* Line 1: Subject Name, Code, (School Level if Both), Grade Level, Subject Type */}
        <div
          style={{
            display: "grid",
            gridTemplateColumns:
              offeredLevels === "both"
                ? "minmax(180px, 2fr) minmax(100px, 1fr) minmax(130px, 1.2fr) minmax(120px, 1.1fr) minmax(120px, 1.1fr)"
                : "minmax(200px, 2.2fr) minmax(110px, 1fr) minmax(140px, 1.2fr) minmax(130px, 1.1fr)",
            gap: 10,
            marginBottom: 10,
          }}
        >
          <Field label="Subject Name">
            <input
              type="text"
              placeholder={formState.schoolLevel === "jhs" ? "e.g., Mathematics" : "e.g., General Mathematics"}
              value={formState.subjectName}
              onChange={(event) => handleFormField("subjectName", event.target.value)}
              className="tt-input"
            />
          </Field>

          <Field label="Subject Code">
            <input
              type="text"
              placeholder={formState.schoolLevel === "jhs" ? "e.g., MATH" : "e.g., GENMATH"}
              value={formState.subjectCode}
              onChange={(event) => handleFormField("subjectCode", event.target.value)}
              className="tt-input"
            />
          </Field>

          {offeredLevels === "both" ? (
            <Field label="School Level">
              <select
                value={formState.schoolLevel}
                onChange={(event) => handleFormField("schoolLevel", event.target.value)}
                className="tt-select"
              >
                <option value="jhs">Junior High School</option>
                <option value="shs">Senior High School</option>
              </select>
            </Field>
          ) : null}

          {formState.schoolLevel === "shs" ? (
            <Field label="Grade Level (SHS)">
              <select value={formState.gradeLevel} onChange={(event) => handleFormField("gradeLevel", event.target.value)} className="tt-select">
                {SHS_GRADES.map((grade) => (
                  <option key={grade} value={String(grade)}>
                    Grade {grade}
                  </option>
                ))}
              </select>
            </Field>
          ) : (
            <Field label="Grade Level (JHS)">
              <select value={formState.gradeLevel || "7"} onChange={(event) => handleFormField("gradeLevel", event.target.value)} className="tt-select">
                <option value="7">Grade 7</option>
                <option value="8">Grade 8</option>
                <option value="9">Grade 9</option>
                <option value="10">Grade 10</option>
                <option value="7-10">Grades 7–10 (Shared)</option>
              </select>
            </Field>
          )}

          <Field label="Subject Type">
            <select value={formState.subjectType} onChange={(event) => handleFormField("subjectType", event.target.value)} className="tt-select">
              {getSubjectTypesForLevel(formState.schoolLevel).map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </Field>
        </div>

        {/* Line 2: Daily Duration, Classes per Week, Program Target Scope (JHS) / SHS Term & Cluster, Teaching Mode */}
        {formState.schoolLevel === "jhs" ? (
          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                formState.teachingMode === "breakout"
                  ? "minmax(110px, 0.9fr) minmax(115px, 0.95fr) minmax(240px, 2fr) minmax(150px, 1.3fr) minmax(110px, 0.9fr)"
                  : "minmax(115px, 0.95fr) minmax(120px, 1fr) minmax(260px, 2.2fr) minmax(160px, 1.3fr)",
              gap: 10,
              marginBottom: formState.teachingMode === "breakout" ? 10 : 14,
              alignItems: "start",
            }}
          >
            <Field label="Slot Length" hint="Synced to Bell Config">
              <div
                title="Slot duration is governed by School Profile → Scheduling Configurations so subjects never contradict your active Bell Schedule."
                style={{
                  width: "100%",
                  minHeight: 36,
                  border: "1px solid #cbd5e1",
                  borderRadius: 9,
                  padding: "6px 10px",
                  fontSize: 12,
                  fontWeight: 700,
                  color: "#1f2c6f",
                  background: "#f8fafc",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                  lineHeight: 1.25,
                }}
              >
                <span>
                  {activeFormPreview.regMins}m Reg
                  {activeFormPreview.hasShortened ? ` / ${activeFormPreview.shortMins}m Short` : ""}
                </span>
                <span style={{ fontSize: 10.5, fontWeight: 600, color: activeFormPreview.isShortfall ? "#b45309" : "#166534" }}>
                  Est. {activeFormPreview.weeklyLabel} (Target {activeFormPreview.targetMins}m)
                </span>
              </div>
            </Field>

            <Field label="Classes per Week">
              <input
                type="number"
                min={1}
                max={8}
                step="1"
                value={formState.classesPerWeek}
                onChange={(event) => handleFormField("classesPerWeek", event.target.value)}
                className="tt-input"
              />
            </Field>

            <div style={{ display: "grid", gap: 6 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
                <span style={{ margin: 0, color: "#475569", fontSize: 12, fontWeight: 600 }}>Program Target Scope (JHS)</span>
                <span style={{ fontSize: 11, color: "#94a3b8" }}>Multi-select</span>
              </div>
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: 5,
                  minHeight: 36,
                  boxSizing: "border-box",
                  alignItems: "center",
                  padding: "3px 6px",
                  border: "1px solid #cfd7ef",
                  borderRadius: 9,
                  background: "#ffffff",
                }}
              >
                {(() => {
                  const selected = parseScopeList(formState.programScope);
                  const isUniversal = selected.includes("Universal");
                  const toggleScope = (scopeVal) => {
                    if (scopeVal === "Universal") {
                      handleFormField("programScope", "Universal");
                      return;
                    }
                    const withoutUni = selected.filter((s) => s !== "Universal");
                    const exists = withoutUni.includes(scopeVal);
                    const next = exists ? withoutUni.filter((s) => s !== scopeVal) : [...withoutUni, scopeVal];
                    handleFormField("programScope", next.length === 0 ? "Universal" : serializeScopeList(next));
                  };
                  return (
                    <>
                      <button
                        type="button"
                        onClick={() => toggleScope("Universal")}
                        style={{
                          border: isUniversal ? "1.5px solid #3B4197" : "1px solid #cbd5e1",
                          background: isUniversal ? "#eef2ff" : "#f8fafc",
                          color: isUniversal ? "#3B4197" : "#475569",
                          fontWeight: isUniversal ? 700 : 600,
                          borderRadius: 999,
                          padding: "2px 8px",
                          lineHeight: "18px",
                          fontSize: 11,
                          whiteSpace: "nowrap",
                          cursor: "pointer",
                        }}
                      >
                        Universal
                      </button>
                      {JHS_MULTI_SCOPES.map((sc) => {
                        const active = !isUniversal && selected.includes(sc.value);
                        return (
                          <button
                            key={sc.value}
                            type="button"
                            onClick={() => toggleScope(sc.value)}
                            style={{
                              border: active ? "1.5px solid #3B4197" : "1px solid #cbd5e1",
                              background: active ? "#eef2ff" : "#ffffff",
                              color: active ? "#3B4197" : "#475569",
                              fontWeight: active ? 700 : 500,
                              borderRadius: 999,
                              padding: "2px 8px",
                              lineHeight: "18px",
                              fontSize: 11,
                              whiteSpace: "nowrap",
                              cursor: "pointer",
                            }}
                          >
                            {sc.label}
                          </button>
                        );
                      })}
                    </>
                  );
                })()}
              </div>
            </div>

            <Field label="Teaching Mode">
              <select
                value={formState.teachingMode || "single"}
                onChange={(event) => {
                  const val = event.target.value;
                  if (val === "breakout") {
                    const count = Number(formState.requiredTeachers) >= 2 ? Number(formState.requiredTeachers) : 2;
                    const curStreams = Array.isArray(formState.breakoutStreams)
                      ? formState.breakoutStreams
                      : typeof formState.breakoutStreams === "string" && formState.breakoutStreams
                      ? formState.breakoutStreams.split(",").map((s) => s.trim())
                      : [];
                    const nextStreams = Array.from({ length: count }, (_, idx) => getStreamObj(curStreams[idx], idx));
                    setFormState((prev) => ({
                      ...prev,
                      teachingMode: "breakout",
                      requiredTeachers: String(count),
                      breakoutStreams: nextStreams,
                    }));
                  } else {
                    setFormState((prev) => ({
                      ...prev,
                      teachingMode: "single",
                      requiredTeachers: "1",
                      breakoutStreams: [],
                    }));
                  }
                }}
                className="tt-select"
              >
                <option value="single">Single Teacher (Default)</option>
                <option value="breakout">Multi-Teacher Breakout</option>
              </select>
            </Field>

            {formState.teachingMode === "breakout" ? (
              <Field label="Number of Teachers">
                <select
                  value={formState.requiredTeachers || "2"}
                  onChange={(event) => {
                    const newCount = Math.max(2, Math.min(6, Number(event.target.value) || 2));
                    setFormState((prev) => {
                      const cur = Array.isArray(prev.breakoutStreams)
                        ? prev.breakoutStreams
                        : typeof prev.breakoutStreams === "string" && prev.breakoutStreams
                        ? prev.breakoutStreams.split(",").map((s) => s.trim())
                        : [];
                      const nextStreams = Array.from({ length: newCount }, (_, idx) => getStreamObj(cur[idx], idx));
                      return {
                        ...prev,
                        requiredTeachers: String(newCount),
                        breakoutStreams: nextStreams,
                      };
                    });
                  }}
                  className="tt-select"
                >
                  <option value="2">2 Teachers</option>
                  <option value="3">3 Teachers</option>
                  <option value="4">4 Teachers</option>
                  <option value="5">5 Teachers</option>
                  <option value="6">6 Teachers</option>
                </select>
              </Field>
            ) : null}
          </div>
        ) : (
          <div
            style={{
              display: "grid",
              gridTemplateColumns:
                formState.teachingMode === "breakout"
                  ? "minmax(80px, 0.8fr) minmax(80px, 0.8fr) minmax(130px, 1.2fr) minmax(90px, 0.9fr) minmax(150px, 1.5fr) minmax(130px, 1.1fr) minmax(100px, 0.9fr)"
                  : "minmax(90px, 0.9fr) minmax(90px, 0.9fr) minmax(140px, 1.3fr) minmax(100px, 1fr) minmax(160px, 1.6fr) minmax(140px, 1.2fr)",
              gap: 10,
              marginBottom: formState.teachingMode === "breakout" ? 10 : 14,
            }}
          >
            <Field label="Slot Length" hint="Synced to Bell Config">
              <div
                title="Slot duration is governed by School Profile → Scheduling Configurations so subjects never contradict your active Bell Schedule."
                style={{
                  width: "100%",
                  minHeight: 36,
                  border: "1px solid #cbd5e1",
                  borderRadius: 9,
                  padding: "6px 10px",
                  fontSize: 12,
                  fontWeight: 700,
                  color: "#1f2c6f",
                  background: "#f8fafc",
                  display: "flex",
                  flexDirection: "column",
                  justifyContent: "center",
                  lineHeight: 1.25,
                }}
              >
                <span>
                  {activeFormPreview.regMins}m Reg
                  {activeFormPreview.hasShortened ? ` / ${activeFormPreview.shortMins}m Short` : ""}
                </span>
                <span style={{ fontSize: 10.5, fontWeight: 600, color: activeFormPreview.isShortfall ? "#b45309" : "#166534" }}>
                  Est. {activeFormPreview.weeklyLabel} (Target {activeFormPreview.targetMins}m)
                </span>
              </div>
            </Field>

            <Field label="Classes per Week">
              <input
                type="number"
                min={1}
                max={8}
                step="1"
                value={formState.classesPerWeek}
                onChange={(event) => handleFormField("classesPerWeek", event.target.value)}
                className="tt-input"
              />
            </Field>

            <Field label="Delivery Period / Term (SHS)">
              <select
                value={formState.semester}
                onChange={(event) => {
                  const val = event.target.value;
                  let defaultHours = formState.totalHours;
                  if (val === "All 3 Terms") {
                    defaultHours = formState.subjectType === "Specialized" ? "320" : "160";
                  } else if (val === "Term 1" || val === "Term 2" || val === "Term 3") {
                    defaultHours = "80";
                  }
                  setFormState((prev) => ({ ...prev, semester: val, totalHours: defaultHours }));
                }}
                className="tt-select"
              >
                <option value="">Select Term / Semester</option>
                <optgroup label="Strengthened SHS (DO 017 Trimester)">
                  <option value="All 3 Terms">All 3 Terms (Core 160h / TechPro 320h)</option>
                  <option value="Term 1">Term 1 Only (Elective 80h/160h)</option>
                  <option value="Term 2">Term 2 Only (Elective 80h/160h)</option>
                  <option value="Term 3">Term 3 Only (Elective 80h/160h)</option>
                </optgroup>
                <optgroup label="Legacy SHS (2016 Semester)">
                  <option value="First Semester">First Semester (Legacy)</option>
                  <option value="Last Semester">Second / Last Semester (Legacy)</option>
                </optgroup>
              </select>
            </Field>

            <Field label="Required Hours (SHS)">
              <input
                type="number"
                min="40"
                max="640"
                step="10"
                placeholder="e.g., 160"
                value={formState.totalHours || ""}
                onChange={(event) => handleFormField("totalHours", event.target.value)}
                className="tt-input"
              />
            </Field>

            <Field label="Pathway Cluster / Strand">
              <select
                value={formState.strand}
                onChange={(event) => handleFormField("strand", event.target.value)}
                className="tt-select"
                disabled={formState.subjectType === "Core"}
              >
                <option value="">{formState.subjectType === "Core" ? "Universal to All Learners (Core)" : "Select Target Cluster / Area"}</option>
                <optgroup label="Strengthened SHS: Academic Clusters">
                  <option value="Arts, Social Sciences & Humanities">Arts, Social Sciences & Humanities</option>
                  <option value="Business & Entrepreneurship">Business & Entrepreneurship</option>
                  <option value="STEM">Science, Technology, Engineering & Math (STEM)</option>
                  <option value="Sports, Health & Wellness">Sports, Health & Wellness</option>
                  <option value="Field Experience / Research">Field Experience / Research</option>
                </optgroup>
                <optgroup label="Strengthened SHS: TechPro Areas">
                  <option value="TechPro: ICT Support & Programming">ICT Support & Computer Programming</option>
                  <option value="TechPro: Hospitality & Tourism">Hospitality and Tourism</option>
                  <option value="TechPro: Industrial Technologies">Industrial Technologies</option>
                  <option value="TechPro: Agri-Fishery & Food">Agri-Fishery & Food Innovation</option>
                  <option value="TechPro: Creative Arts & Design">Creative Arts & Design Technology</option>
                  <option value="TechPro: Construction & Building">Construction & Building Technology</option>
                </optgroup>
                <optgroup label="Legacy SHS Strands (Grade 12)">
                  <option value="STEM">Legacy STEM</option>
                  <option value="ABM">Legacy ABM</option>
                  <option value="HUMSS">Legacy HUMSS</option>
                  <option value="TVL">Legacy TVL</option>
                  <option value="GAS">Legacy GAS</option>
                </optgroup>
              </select>
            </Field>

            <Field label="Teaching Mode">
              <select
                value={formState.teachingMode || "single"}
                onChange={(event) => {
                  const val = event.target.value;
                  if (val === "breakout") {
                    const count = Number(formState.requiredTeachers) >= 2 ? Number(formState.requiredTeachers) : 2;
                    const curStreams = Array.isArray(formState.breakoutStreams)
                      ? formState.breakoutStreams
                      : typeof formState.breakoutStreams === "string" && formState.breakoutStreams
                      ? formState.breakoutStreams.split(",").map((s) => s.trim())
                      : [];
                    const nextStreams = Array.from({ length: count }, (_, idx) => getStreamObj(curStreams[idx], idx));
                    setFormState((prev) => ({
                      ...prev,
                      teachingMode: "breakout",
                      requiredTeachers: String(count),
                      breakoutStreams: nextStreams,
                    }));
                  } else {
                    setFormState((prev) => ({
                      ...prev,
                      teachingMode: "single",
                      requiredTeachers: "1",
                      breakoutStreams: [],
                    }));
                  }
                }}
                className="tt-select"
              >
                <option value="single">Single Teacher (Default)</option>
                <option value="breakout">Multi-Teacher Breakout</option>
              </select>
            </Field>

            {formState.teachingMode === "breakout" ? (
              <Field label="Number of Teachers">
                <select
                  value={formState.requiredTeachers || "2"}
                  onChange={(event) => {
                    const newCount = Math.max(2, Math.min(6, Number(event.target.value) || 2));
                    setFormState((prev) => {
                      const cur = Array.isArray(prev.breakoutStreams)
                        ? prev.breakoutStreams
                        : typeof prev.breakoutStreams === "string" && prev.breakoutStreams
                        ? prev.breakoutStreams.split(",").map((s) => s.trim())
                        : [];
                      const nextStreams = Array.from({ length: newCount }, (_, idx) => getStreamObj(cur[idx], idx));
                      return {
                        ...prev,
                        requiredTeachers: String(newCount),
                        breakoutStreams: nextStreams,
                      };
                    });
                  }}
                  className="tt-select"
                >
                  <option value="2">2 Teachers</option>
                  <option value="3">3 Teachers</option>
                  <option value="4">4 Teachers</option>
                  <option value="5">5 Teachers</option>
                  <option value="6">6 Teachers</option>
                </select>
              </Field>
            ) : null}
          </div>
        )}

        {/* Individual Stream / Specialization Inputs & Qualification/Teacher Selector */}
        {formState.teachingMode === "breakout" ? (
          <div style={{ display: "grid", gap: 10, marginBottom: 14 }}>
            {Array.from({ length: Number(formState.requiredTeachers) || 2 }).map((_, idx) => {
              const streamObj = getStreamObj(formState.breakoutStreams?.[idx], idx);

              let currentSelectValue = "auto";
              if (streamObj.defaultTeacherId) {
                currentSelectValue = streamObj.defaultTeacherId;
              } else if (streamObj.requiredMajor) {
                currentSelectValue = `major:${streamObj.requiredMajor}`;
              }

              return (
                <div
                  key={idx}
                  style={{
                    display: "grid",
                    gridTemplateColumns: "minmax(180px, 1.2fr) minmax(240px, 1.8fr)",
                    gap: 10,
                  }}
                >
                  <Field label={`Stream / Specialization ${idx + 1}`}>
                    <input
                      type="text"
                      placeholder={`e.g., ${idx === 0 ? "Visual Arts" : idx === 1 ? "Dance Arts" : `Stream ${idx + 1}`}`}
                      value={streamObj.name}
                      onChange={(event) => {
                        const val = event.target.value;
                        setFormState((prev) => {
                          const count = Number(prev.requiredTeachers) || 2;
                          const cur = Array.isArray(prev.breakoutStreams) ? [...prev.breakoutStreams] : [];
                          while (cur.length < count) {
                            cur.push({ name: "", requiredMajor: "", defaultTeacherId: "" });
                          }
                          const curObj = getStreamObj(cur[idx], idx);
                          cur[idx] = { ...curObj, name: val };
                          return { ...prev, breakoutStreams: cur };
                        });
                      }}
                      className="tt-input"
                    />
                  </Field>

                  <Field label={`Stream ${idx + 1} Qualification / Teacher`}>
                    <select
                      value={currentSelectValue}
                      onChange={(event) => {
                        const val = event.target.value;
                        setFormState((prev) => {
                          const count = Number(prev.requiredTeachers) || 2;
                          const cur = Array.isArray(prev.breakoutStreams) ? [...prev.breakoutStreams] : [];
                          while (cur.length < count) {
                            cur.push({ name: "", requiredMajor: "", defaultTeacherId: "" });
                          }
                          const curObj = getStreamObj(cur[idx], idx);
                          if (val.startsWith("major:")) {
                            cur[idx] = {
                              ...curObj,
                              requiredMajor: val.replace("major:", ""),
                              defaultTeacherId: "",
                            };
                          } else if (val === "auto" || !val) {
                            cur[idx] = {
                              ...curObj,
                              requiredMajor: "",
                              defaultTeacherId: "",
                            };
                          } else {
                            cur[idx] = {
                              ...curObj,
                              requiredMajor: "",
                              defaultTeacherId: val,
                            };
                          }
                          return { ...prev, breakoutStreams: cur };
                        });
                      }}
                      className="tt-select"
                    >
                      <optgroup label="Auto-Match by Major (Any Free Specialist)">
                        <option value="auto">
                          Any Teacher with {streamObj.name ? `"${streamObj.name}"` : "Stream"} Major (Auto)
                        </option>
                        {availableMajors.map((major) => (
                          <option key={major} value={`major:${major}`}>
                            Any Teacher with Major: {major}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label="Lock Specific Teacher (Optional Override)">
                        {facultyMembers
                          .filter((t) => t.active !== false)
                          .map((t) => (
                            <option key={t.id} value={t.id}>
                              {t.name} {t.major ? `(${t.major})` : t.department ? `(${t.department})` : ""}
                            </option>
                          ))}
                      </optgroup>
                    </select>
                  </Field>
                </div>
              );
            })}
          </div>
        ) : null}

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
            gap: 10,
            alignItems: "end",
            marginBottom: 12,
            paddingTop: 10,
            borderTop: "1px dashed #e3e7ef",
          }}
        >
          <Field label="Preferred Day Placement">
            <select
              value={formState.preferredDay || "any"}
              onChange={(event) => handleFormField("preferredDay", event.target.value)}
              className="tt-select"
            >
              <option value="any">Any Day (Flexible)</option>
              <option value="Monday">Every Monday Only</option>
              <option value="Tuesday">Every Tuesday Only</option>
              <option value="Wednesday">Every Wednesday Only</option>
              <option value="Thursday">Every Thursday Only</option>
              <option value="Friday">Every Friday Only</option>
            </select>
          </Field>

          <Field label="Preferred Period / Time Slot">
            <select
              value={formState.preferredPeriodSlot || "any"}
              onChange={(event) => handleFormField("preferredPeriodSlot", event.target.value)}
              className="tt-select"
            >
              <option value="any">Any Period (Flexible)</option>
              {Array.from({ length: Math.min(10, Math.max(8, activeBellForForm.maxPeriodsPerDay || 8)) }, (_, idx) => {
                const pNum = idx + 1;
                const mod100 = pNum % 100;
                const mod10 = pNum % 10;
                const suffix = mod100 >= 11 && mod100 <= 13 ? "th" : mod10 === 1 ? "st" : mod10 === 2 ? "nd" : mod10 === 3 ? "rd" : "th";
                return (
                  <option key={pNum} value={String(pNum)}>
                    {pNum}{suffix} Period Only{pNum === 1 ? " (e.g., Flag / HGP)" : ""}
                  </option>
                );
              })}
              <option value="morning">Morning Periods Only (Before Lunch)</option>
              <option value="afternoon">Afternoon Periods Only (After Lunch)</option>
              <option value="last">Last Available Period (End of Day)</option>
            </select>
          </Field>

          <Field label="Period Block Mode">
            <select
              value={formState.isDoublePeriod ? "double" : "single"}
              onChange={(event) => handleFormField("isDoublePeriod", event.target.value === "double")}
              className="tt-select"
            >
              <option value="single">Standard Single Period (1 Slot/Day)</option>
              <option value="double">Double Period Block (2 Consecutive Slots)</option>
            </select>
          </Field>
        </div>

        <div
          style={{
            borderTop: "1px solid #eef2f7",
            paddingTop: 12,
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div style={{ flex: 1, minWidth: 260 }}>
            {activeFormPreview.isShortfall ? (
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  padding: "6px 10px",
                  borderRadius: 8,
                  background: "#fffbeb",
                  border: "1px solid #fde68a",
                  color: "#b45309",
                  fontSize: 11.5,
                  fontWeight: 600,
                  lineHeight: 1.4,
                }}
              >
                Weekly load: {activeFormPreview.weeklyLabel} — Below DepEd target ({activeFormPreview.targetMins}m/wk); consider increasing meetings/week.
              </span>
            ) : (
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  padding: "6px 10px",
                  borderRadius: 8,
                  background: "#f0fdf4",
                  border: "1px solid #bbf7d0",
                  color: "#166534",
                  fontSize: 11.5,
                  fontWeight: 600,
                }}
              >
                Weekly load: {activeFormPreview.weeklyLabel} • Meets DepEd target ({activeFormPreview.targetMins}m/wk)
              </span>
            )}
          </div>

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            {editingId ? (
              <button type="button" onClick={handleCancelEdit} className="tt-btn-secondary">
                Cancel
              </button>
            ) : null}

            <button
              type="button"
              onClick={handleSaveSubject}
              className="tt-btn-primary"
            >
              {editingId ? "Save Changes" : "Add Subject"}
            </button>
          </div>
        </div>
      </div>
      ) : null}

      {activeDrawer === "import" ? (
        <div style={{ background: "#ffffff", border: "1px solid #e3e7ef", borderRadius: 14, padding: 16, marginBottom: 16 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            <h2 style={{ margin: 0, color: "#1f2c6f", fontSize: 18 }}>Import & Export Subjects (Excel/CSV)</h2>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <button
                type="button"
                onClick={handleExportSubjectsCsv}
                disabled={subjects.length === 0}
                className="tt-btn-secondary" style={{ opacity: subjects.length === 0 ? 0.5 : 1,
                  cursor: subjects.length === 0 ? "not-allowed" : "pointer",
                }}
              >
                Export Subjects (CSV)
              </button>
              <button type="button" onClick={handleDownloadCsvTemplate} className="tt-btn-secondary">
                Download CSV Template
              </button>
              <button type="button" onClick={() => setActiveDrawer(null)} className="tt-btn-sm">
                Close
              </button>
            </div>
          </div>
          <p style={{ margin: "6px 0 0", color: "#5d698d", fontSize: 13, lineHeight: 1.5 }}>
            <strong style={{ color: "#1f2c6f" }}>Required Columns:</strong> Subject Name, Subject Code.
          </p>
          <p style={{ margin: "4px 0 0", color: "#64748b", fontSize: 12.5, lineHeight: 1.5 }}>
            <strong style={{ color: "#475569" }}>Optional Columns:</strong>{" "}
            {offeredLevels === "jhs_only"
              ? "Subject Type (defaults to Core), Daily Minutes (defaults to active bell duration), Classes per Week (defaults to 4), Grade Level (7-10, 7, 8, 9, or 10), Program Scope (Universal, Regular, SP-STEM, SPA, SPJ, Intervention), Preferred Day, Preferred Slot, Double Period, Teaching Mode, Breakout Streams."
              : "School Level (defaults to JHS), Subject Type (defaults to Core), Daily Minutes (defaults to bell duration), Classes per Week (defaults to 4), Grade Level (defaults to 7-10 for JHS), Program Scope (defaults to Universal), Term / Semester, Strand / Cluster, Preferred Day, Preferred Slot, Double Period, Teaching Mode, Breakout Streams."}
          </p>

          <div style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <input type="file" accept=".xlsx,.xls,.csv" onChange={handleImportFileChange} className="tt-input" style={{ paddingTop: 7, height: 38, maxWidth: 360 }} />
            <button
              type="button"
              onClick={handleImportValidRows}
              className="tt-btn-primary" style={{ opacity: !importPreviewRows.length || isParsingImport ? 0.5 : 1,
                cursor: !importPreviewRows.length || isParsingImport ? "not-allowed" : "pointer",
              }}
              disabled={!importPreviewRows.length || isParsingImport}
            >
              Import Valid Rows
            </button>
            {isParsingImport ? <span style={{ color: "#5a678d", fontSize: 12 }}>Parsing file...</span> : null}
          </div>

          {importFileName ? (
            <p style={{ margin: "10px 0 0", color: "#5a678d", fontSize: 12 }}>
              File: {importFileName} • Valid rows: {importPreviewRows.length} • Errors: {importErrors.length}
            </p>
          ) : null}

          {importErrors.length ? (
            <div style={{ marginTop: 10, border: "1px solid #f1d1d6", background: "#fff7f8", borderRadius: 10, padding: 10 }}>
              <p style={{ margin: 0, color: "#a44652", fontSize: 12, fontWeight: 700 }}>Import Errors</p>
              <ul style={{ margin: "8px 0 0", paddingLeft: 18, color: "#8a4a55", fontSize: 12, display: "grid", gap: 4 }}>
                {importErrors.slice(0, 8).map((error, index) => (
                  <li key={`${error}-${index}`}>{error}</li>
                ))}
              </ul>
              {importErrors.length > 8 ? <p style={{ margin: "8px 0 0", color: "#8a4a55", fontSize: 12 }}>+{importErrors.length - 8} more error(s)</p> : null}
            </div>
          ) : null}

          {importPreviewRows.length ? (
            <div style={{ marginTop: 10, border: "1px solid #dce3f2", background: "#fbfcff", borderRadius: 10, padding: 10 }}>
              <p style={{ margin: 0, color: "#334174", fontSize: 12, fontWeight: 700 }}>Preview (first 8 valid rows)</p>
              <div style={{ marginTop: 8, display: "grid", gap: 6 }}>
                {importPreviewRows.slice(0, 8).map((row, index) => {
                  const gradeText = row.schoolLevel === "shs"
                    ? `Grade ${row.gradeLevel}`
                    : String(row.gradeLevel || "7-10").includes("7-10")
                    ? "Grades 7–10"
                    : `Grade ${row.gradeLevel}`;
                  const classNum = Number(row.classesPerWeek) || 0;
                  return (
                    <div key={`${row.subjectCode}-${row.schoolLevel}-${index}`} style={{ display: "grid", gridTemplateColumns: "1.4fr 0.8fr 0.9fr 0.8fr 0.8fr 0.9fr", gap: 8, alignItems: "center", border: "1px solid #e5eaf4", background: "#fff", borderRadius: 8, padding: "7px 8px" }}>
                      <span style={{ color: "#27356f", fontSize: 12, fontWeight: 700 }}>{row.subjectName}</span>
                      <span className="tt-pill">{row.subjectCode}</span>
                      <span className="tt-pill">{gradeText}</span>
                      <span className={row.subjectType !== "Core" ? "tt-pill tt-pill--highlight" : "tt-pill"}>{row.subjectType}</span>
                      <span className="tt-pill">{row.dailyMinutes ? `${row.dailyMinutes} min` : "—"}</span>
                      <span className="tt-pill">{classNum ? `${classNum} ${classNum === 1 ? "class" : "classes"}` : "—"}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {offeredLevels !== "shs_only" ? (
        <>
          {(jhsBellAudit.shortfallSubjects.length > 0 ||
            jhsBellAudit.overallocatedSubjects.length > 0 ||
            jhsBellAudit.overflowingTracks.length > 0) ? (
            <div
              style={{
                background: jhsBellAudit.overflowingTracks.length > 0
                  ? "#fef2f2"
                  : jhsBellAudit.shortfallSubjects.length > 0
                    ? "#fffbeb"
                    : "#eef2ff",
                border: jhsBellAudit.overflowingTracks.length > 0
                  ? "1.5px solid #f87171"
                  : jhsBellAudit.shortfallSubjects.length > 0
                    ? "1.5px solid #f59e0b"
                    : "1.5px solid #818cf8",
                borderRadius: 12,
                padding: "10px 14px",
                marginBottom: 12,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <div style={{ fontSize: 12.5, color: "#1e293b", lineHeight: 1.45 }}>
                <strong style={{ color: "#1f2c6f" }}>
                  Whole-Week Bell Alignment ({jhsBell.bellSummaryLabel} • {jhsBell.weeklyBellCapacity} slots/wk):
                </strong>{" "}
                {jhsBellAudit.shortfallSubjects.length > 0 && (
                  <span>
                    <strong>{jhsBellAudit.shortfallSubjects.length}</strong> shortfall(s) ({jhsBellAudit.shortfallSubjects.slice(0, 4).map((s) => `${s.subjectCode}: ${s.weeklyLabel}`).join(", ")}).{" "}
                  </span>
                )}
                {jhsBellAudit.overallocatedSubjects.length > 0 && (
                  <span>
                    <strong>{jhsBellAudit.overallocatedSubjects.length}</strong> over-allocated ({jhsBellAudit.overallocatedSubjects.slice(0, 4).map((s) => `${s.subjectCode}: ${s.classes}×→${s.recommendedClasses}×`).join(", ")}).{" "}
                  </span>
                )}
                {jhsBellAudit.overflowingTracks.length > 0 && (
                  <span style={{ color: "#991b1b", fontWeight: 700 }}>
                    Track capacity exceeded: {jhsBellAudit.overflowingTracks.map((t) => `${t.trackName} (${t.slots}/${t.capacity})`).join(", ")}.
                  </span>
                )}
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {jhsBellAudit.shortfallSubjects.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleSyncLevelToBell("jhs", "shortfalls")}
                    style={{
                      border: "none",
                      background: "#b45309",
                      color: "#ffffff",
                      borderRadius: 8,
                      padding: "6px 12px",
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    Sync Shortfalls Up
                  </button>
                )}
                {jhsBellAudit.overallocatedSubjects.length > 0 && (
                  <button
                    type="button"
                    onClick={() => handleSyncLevelToBell("jhs", "optimize")}
                    style={{
                      border: "none",
                      background: "#1f2c6f",
                      color: "#ffffff",
                      borderRadius: 8,
                      padding: "6px 12px",
                      fontSize: 12,
                      fontWeight: 700,
                      cursor: "pointer",
                      whiteSpace: "nowrap",
                    }}
                  >
                    Optimize Meetings Down
                  </button>
                )}
              </div>
            </div>
          ) : null}

          <SubjectsLevelPanel
            title="Junior High School Subjects"
            subtitle="Grouped by grade level & special program targeting (SP-STEM, SPA, SPJ, Universal)."
            subjects={jhsSubjects}
            editingId={editingId}
            facultyMembers={facultyMembers}
            bellInfo={jhsBell}
            onEdit={handleEditSubject}
            onDelete={handleDeleteSubject}
          />
        </>
      ) : null}

      {offeredLevels !== "jhs_only" ? (
        <>
          {(shsBellAudit.shortfallSubjects.length > 0 || shsBellAudit.overallocatedSubjects.length > 0) ? (
            <div
              style={{
                background: shsBellAudit.shortfallSubjects.length > 0 ? "#fffbeb" : "#eef2ff",
                border: shsBellAudit.shortfallSubjects.length > 0 ? "1.5px solid #f59e0b" : "1.5px solid #818cf8",
                borderRadius: 12,
                padding: "10px 14px",
                marginBottom: 12,
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 12,
                flexWrap: "wrap",
              }}
            >
              <span style={{ fontSize: 12.5, color: "#1e293b", fontWeight: 600 }}>
                SHS Bell Alignment ({shsBell.bellSummaryLabel}): {shsBellAudit.shortfallSubjects.length} shortfall(s), {shsBellAudit.overallocatedSubjects.length} over-allocated.
              </span>
              <button
                type="button"
                onClick={() => handleSyncLevelToBell("shs", "both")}
                style={{
                  border: "none",
                  background: "#1f2c6f",
                  color: "#ffffff",
                  borderRadius: 8,
                  padding: "6px 12px",
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: "pointer",
                  whiteSpace: "nowrap",
                }}
              >
                One-Click Sync SHS to Bell
              </button>
            </div>
          ) : null}
          <SubjectsLevelPanel
            title="Senior High School Subjects"
            subtitle="Grouped by semester context, grade level, and elective cluster."
            subjects={shsSubjects}
            editingId={editingId}
            facultyMembers={facultyMembers}
            bellInfo={shsBell}
            onEdit={handleEditSubject}
            onDelete={handleDeleteSubject}
          />
        </>
      ) : null}

      <ConfirmationModal
        open={confirmModal.open}
        title={confirmModal.title}
        message={confirmModal.message}
        warningText={confirmModal.warningText}
        confirmLabel={confirmModal.confirmLabel}
        confirmTone={confirmModal.confirmTone}
        onConfirm={confirmModal.onConfirm}
        onCancel={confirmModal.onCancel}
      />
    </>
  );
}
