/**
 * @file features/dashboard/faculty/FacultyManagement.js
 * @module dashboard/faculty/FacultyManagement
 * @description Faculty Directory UI, workload KPI filter ribbon, Add/Edit drawer, and roster exporter.
 */

import { useEffect, useMemo, useRef, useState } from "react";
import * as XLSX from "xlsx";
import { readStoredBellInfo, getSlotMinutesForDay } from "../../../utils/bellScheduleMath";
import "../../../styles/faculty.css";
import {
  calculateTeacherLoads,
  FACULTY_STORAGE_KEY,
  SEX_OPTIONS,
  APPOINTMENT_STATUS_OPTIONS,
  WORKING_ARRANGEMENT_OPTIONS,
  DEPED_DESIGNATION_OPTIONS,
  GRADE_LEVEL_OPTIONS,
  DEGREE_SUGGESTIONS,
  MAJOR_SUGGESTIONS,
  MINOR_SUGGESTIONS,
  ANCILLARY_POOL,
  EMPTY_FORM,
  validateFacultyForm,
  normalizeFacultyRecord,
  sanitizeText,
  sanitizeInputValue,
  formatList,
  getSubjectFilterLabel,
  getSubjectOptions,
  getSectionOptions,
  getUnavailablePeriodOptions,
  getInitialFaculty,
  mapImportedFacultyRow,
  inputStyle,
  selectStyle,
  chipStyle,
  chipRemoveStyle
} from "./workloadUtils";
import {
  FacultyListRow,
  FacultyTableRow,
  Field,
  SearchableMultiSelectChips,
  ChipList,
  ConfirmationModal
} from "./FacultyCards";

export default function FacultyManagement() {
  const [facultyMembers, setFacultyMembers] = useState(() => getInitialFaculty());
  const [formState, setFormState] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [viewMode, setViewMode] = useState("grid");
  const [notice, setNotice] = useState("");
  const [noticeType, setNoticeType] = useState("success");
  const [touched, setTouched] = useState({});
  const [showImportPanel, setShowImportPanel] = useState(false);
  const [importFileName, setImportFileName] = useState("");
  const [importPreviewRows, setImportPreviewRows] = useState([]);
  const [importErrors, setImportErrors] = useState([]);
  const [isParsingImport, setIsParsingImport] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [gradeFilters, setGradeFilters] = useState([]);
  const [positionFilters, setPositionFilters] = useState([]);
  const [workloadFilter, setWorkloadFilter] = useState("all");
  const [subjectFilters, setSubjectFilters] = useState([]);
  const [confirmModal, setConfirmModal] = useState({ open: false, title: "", message: "", confirmLabel: "Confirm", onConfirm: null, onCancel: null });
  const noticeTimerRef = useRef(null);
  const formCardRef = useRef(null);
  const drawerBodyRef = useRef(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef(null);

  useEffect(() => {
    if (!exportMenuOpen) return;
    const handleClickOutside = (e) => {
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target)) {
        setExportMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [exportMenuOpen]);

  const subjectOptions = useMemo(() => getSubjectOptions(), []);
  const unavailablePeriodOptions = useMemo(() => getUnavailablePeriodOptions(), []);
  const sectionOptions = useMemo(() => getSectionOptions(), []);
  const [facultyWithLoad, setFacultyWithLoad] = useState([]);

  // Summary KPI statistics: Balanced vs Underload vs Overload vs Unassigned
  const loadKpis = useMemo(() => {
    let balanced = 0;
    let underload = 0;
    let overload = 0;
    let unassigned = 0;
    let full = 0;
    let part = 0;
    let totalContactHours = 0;

    facultyWithLoad.forEach((m) => {
      const status = m.assignedLoadStatus || "Unassigned";
      if (status === "Balanced") balanced += 1;
      else if (status === "Underload") underload += 1;
      else if (status === "Overload") overload += 1;
      else unassigned += 1;

      if (m.statutoryTier === "Full load" || status === "Full load") full += 1;
      else if (m.statutoryTier === "Part load" || status === "Part load") part += 1;

      totalContactHours += Number(m.assignedLoadHours) || 0;
    });

    const activeFacultyCount = facultyWithLoad.filter((m) => m.active !== false).length;
    const avgHours = activeFacultyCount > 0 ? (totalContactHours / activeFacultyCount).toFixed(1) : "0.0";

    return { balanced, underload, overload, unassigned, full, part, avgHours, total: facultyWithLoad.length };
  }, [facultyWithLoad]);

  // Helper to reliably trigger file download across Chromium, Edge, and Firefox
  const triggerDownloadFile = (content, filename, mimeType) => {
    try {
      const blob = content instanceof Blob ? content : new Blob([content], { type: mimeType });

      if (typeof window.navigator !== "undefined" && window.navigator.msSaveBlob) {
        window.navigator.msSaveBlob(blob, filename);
        return;
      }

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.style.display = "none";
      link.href = url;
      link.download = filename;
      link.setAttribute("download", filename);
      link.rel = "noopener";
      document.body.appendChild(link);

      try {
        const mouseEvent = new MouseEvent("click", {
          bubbles: true,
          cancelable: true,
          view: window,
        });
        link.dispatchEvent(mouseEvent);
      } catch (e) {
        link.click();
      }

      // Retain blob URL for 60s so browser download manager finishes saving with custom filename
      setTimeout(() => {
        try {
          if (link.parentNode) {
            document.body.removeChild(link);
          }
          window.URL.revokeObjectURL(url);
        } catch (_) { }
      }, 60000);
    } catch (err) {
      console.error("Download trigger failed:", err);
      throw err;
    }
  };

  // Send to server-side endpoint with official Content-Disposition & Content-Type headers
  const triggerServerDownload = (filename, contentType, content, base64) => {
    try {
      const form = document.createElement("form");
      form.method = "POST";
      form.action = `${window.location.origin}/SchedulingSystem/api/export.php`;
      form.style.display = "none";

      const fileInput = document.createElement("input");
      fileInput.type = "hidden";
      fileInput.name = "filename";
      fileInput.value = filename;
      form.appendChild(fileInput);

      const typeInput = document.createElement("input");
      typeInput.type = "hidden";
      typeInput.name = "contentType";
      typeInput.value = contentType;
      form.appendChild(typeInput);

      if (base64) {
        const b64Input = document.createElement("input");
        b64Input.type = "hidden";
        b64Input.name = "base64";
        b64Input.value = base64;
        form.appendChild(b64Input);
      } else if (content) {
        const contentInput = document.createElement("input");
        contentInput.type = "hidden";
        contentInput.name = "content";
        contentInput.value = content;
        form.appendChild(contentInput);
      }

      document.body.appendChild(form);
      form.submit();
      setTimeout(() => {
        if (form.parentNode) document.body.removeChild(form);
      }, 3000);
      return true;
    } catch (err) {
      console.warn("Server download submission failed:", err);
      return false;
    }
  };

  // Export DepEd Teacher Load Tracker spreadsheet (Excel or CSV)
  const handleExportRoster = (format = "xlsx") => {
    try {
      const rowsToExport = filteredFacultyMembers.map((member) => ({
        "Teacher Name": member.name,
        "Employee ID": member.employeeId,
        "Position / Designation": member.position,
        "Appointment Category": member.appointmentStatus || member.employmentStatus || "Permanent",
        "Working Arrangement": member.workingArrangement || (String(member.employmentStatus).toLowerCase().includes("part") ? "Part-Time" : "Full-Time"),
        "Active Status": member.active ? "Active" : "Inactive",
        "Distinct Preparations Count": member.distinctPrepsCount || 0,
        "Distinct Preparations": member.distinctPrepsSummary || "None",
        "Subject Expertise": Array.isArray(member.subjectExpertise) ? member.subjectExpertise.join(", ") : "",
        "Degree / Major": member.major ? `${member.degree || "BSED"} - ${member.major}` : (member.degree || ""),
        "Grade / Sections Assigned": member.assignedSectionsSummary || "None assigned",
        "Assigned Subjects": member.assignedSubjectsSummary || "None assigned",
        "Daily Contact Hours": `${member.dailyContactHours || 0} hrs/day`,
        "Weekly Contact Hours": `${member.assignedLoadHours || 0} hrs/wk`,
        "Weekly Periods (60 min)": member.assignedPeriods || 0,
        "Workload Status": member.assignedLoadStatus || "Unassigned",
        "Balanced Target Range": `${member.minBalancedHours || 20} - ${member.maxTeachingContactHours || 30} hrs/wk`,
        "Statutory Standard": "30.0 contact hrs/wk (6.0 hrs/day)",
        "Statutory Tier": member.statutoryTier || "Unassigned",
        "Class Adviser": member.isClassAdviser ? "Class Adviser (5h ancillary credit)" : "No",
        "Advisory HGP Credit": member.hasAdvisoryHGP ? "Absorbed in 5.0h advising credit" : "N/A",
        "Ancillary Duties": Array.isArray(member.ancillaryAssignments) ? member.ancillaryAssignments.join(", ") : "None",
      }));

      const dateStr = new Date().toISOString().slice(0, 10);
      const baseName = `DepEd_Teacher_Load_Tracker_${dateStr}`;
      const ws = XLSX.utils.json_to_sheet(rowsToExport);

      if (format === "csv") {
        const csvContent = XLSX.utils.sheet_to_csv(ws);
        const filename = `${baseName}.csv`;
        const contentType = "text/csv;charset=utf-8;";
        const submitted = triggerServerDownload(filename, contentType, "\uFEFF" + csvContent, null);

        if (!submitted) {
          const encodedUri = "data:text/csv;charset=utf-8," + encodeURIComponent("\uFEFF" + csvContent);
          const link = document.createElement("a");
          link.style.display = "none";
          link.href = encodedUri;
          link.download = filename;
          link.setAttribute("download", filename);
          document.body.appendChild(link);
          link.click();
          setTimeout(() => {
            if (link.parentNode) link.parentNode.removeChild(link);
          }, 2000);
        }
        showNotice("DepEd Teacher Load Tracker CSV (.csv) exported successfully!", "success");
        return;
      }

      // Default: Excel .xlsx
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Teacher Load Tracker");
      const base64Data = XLSX.write(wb, { bookType: "xlsx", type: "base64" });
      const filename = `${baseName}.xlsx`;
      const contentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
      const submitted = triggerServerDownload(filename, contentType, null, base64Data);

      if (!submitted) {
        const dataUri = `data:${contentType};base64,` + base64Data;
        const link = document.createElement("a");
        link.style.display = "none";
        link.href = dataUri;
        link.download = filename;
        link.setAttribute("download", filename);
        document.body.appendChild(link);
        link.click();
        setTimeout(() => {
          if (link.parentNode) link.parentNode.removeChild(link);
        }, 2000);
      }
      showNotice("DepEd Teacher Load Tracker spreadsheet (.xlsx) exported successfully!", "success");
    } catch (e) {
      console.error("Export error:", e);
      showNotice("Failed to export faculty roster", "error");
    }
  };

  const handleExportLoadTracker = handleExportRoster;

  // Whenever faculty list, schedule, or config changes, recalculate loads
  useEffect(() => {
    function recalcLoads() {
      const loaded = calculateTeacherLoads(facultyMembers);
      setFacultyWithLoad(loaded);
    }
    recalcLoads();
    window.addEventListener("turotugma:faculty-updated", recalcLoads);
    window.addEventListener("turotugma_faculty_updated", recalcLoads);
    window.addEventListener("turotugma:schedule-updated", recalcLoads);
    window.addEventListener("storage", recalcLoads);
    return () => {
      window.removeEventListener("turotugma:faculty-updated", recalcLoads);
      window.removeEventListener("turotugma_faculty_updated", recalcLoads);
      window.removeEventListener("turotugma:schedule-updated", recalcLoads);
      window.removeEventListener("storage", recalcLoads);
    };
  }, [facultyMembers]);

  const validationErrors = useMemo(
    () => validateFacultyForm(formState, facultyMembers, editingId),
    [formState, facultyMembers, editingId]
  );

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

  const persistFaculty = (nextFaculty) => {
    setFacultyMembers(nextFaculty);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(FACULTY_STORAGE_KEY, JSON.stringify(nextFaculty));

      // Dynamically sync updated teacher metadata into existing Schedule Drafts and Published Schedules
      try {
        const byId = new Map();
        if (Array.isArray(nextFaculty)) {
          nextFaculty.forEach((t) => {
            if (!t) return;
            if (t.id) byId.set(String(t.id), t);
            if (t.employeeId) byId.set(String(t.employeeId), t);
          });
        }

        const syncScheduleTeachers = (sched) => {
          if (!sched || typeof sched !== "object") return false;
          let changed = false;
          if (Array.isArray(sched.teachers)) {
            sched.teachers = sched.teachers.map((oldT) => {
              if (!oldT) return oldT;
              const match = byId.get(String(oldT.id)) || byId.get(String(oldT.employeeId));
              if (!match) return oldT;
              changed = true;
              return {
                ...oldT,
                ...match,
              };
            });
          }
          if (sched.assignments && typeof sched.assignments === "object") {
            Object.values(sched.assignments).forEach((asgn) => {
              if (!asgn || typeof asgn !== "object") return;
              if (asgn.teacherId && byId.has(String(asgn.teacherId))) {
                const match = byId.get(String(asgn.teacherId));
                if (asgn.teacherName && match.name && asgn.teacherName !== match.name) {
                  asgn.teacherName = match.name;
                  changed = true;
                }
              }
              if (Array.isArray(asgn.breakoutAssignments)) {
                asgn.breakoutAssignments.forEach((b) => {
                  if (b && b.teacherId && byId.has(String(b.teacherId))) {
                    const match = byId.get(String(b.teacherId));
                    if (match.name && b.teacherName !== match.name) {
                      b.teacherName = match.name;
                      changed = true;
                    }
                  }
                });
              }
            });
          }
          return changed;
        };

        const draftsRaw = window.localStorage.getItem("turotugma_schedule_drafts");
        if (draftsRaw) {
          const parsedDrafts = JSON.parse(draftsRaw);
          if (Array.isArray(parsedDrafts)) {
            let anyDraftChanged = false;
            parsedDrafts.forEach((d) => {
              const sched = d?.schedule || d;
              if (syncScheduleTeachers(sched)) {
                anyDraftChanged = true;
              }
            });
            if (anyDraftChanged) {
              window.localStorage.setItem("turotugma_schedule_drafts", JSON.stringify(parsedDrafts));
            }
          }
        }

        const pubRaw = window.localStorage.getItem("turotugma_published_schedules");
        if (pubRaw) {
          const parsedPub = JSON.parse(pubRaw);
          if (parsedPub && typeof parsedPub === "object") {
            let anyPubChanged = false;
            Object.values(parsedPub).forEach((sched) => {
              if (syncScheduleTeachers(sched)) {
                anyPubChanged = true;
              }
            });
            if (anyPubChanged) {
              window.localStorage.setItem("turotugma_published_schedules", JSON.stringify(parsedPub));
            }
          }
        }
      } catch {
        // Ignore schedule sync errors
      }

      window.dispatchEvent(new Event("turotugma:faculty-updated"));
      window.dispatchEvent(new Event("turotugma_faculty_updated"));
      window.dispatchEvent(new CustomEvent("turotugma:schedule-updated", { detail: { type: "faculty-sync" } }));
    }
  };

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    const syncFromStorage = () => {
      const latestFaculty = getInitialFaculty();
      setFacultyMembers(latestFaculty);

      if (!editingId) {
        return;
      }

      const latestEditingMember = latestFaculty.find((member) => member.id === editingId);
      if (!latestEditingMember) {
        return;
      }

      setFormState((prev) => ({
        ...prev,
        unavailablePeriods: touched.unavailablePeriods ? prev.unavailablePeriods : latestEditingMember.unavailablePeriods,
      }));
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        syncFromStorage();
      }
    };

    window.addEventListener("focus", syncFromStorage);
    window.addEventListener("turotugma:faculty-updated", syncFromStorage);
    window.addEventListener("turotugma_faculty_updated", syncFromStorage);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.removeEventListener("focus", syncFromStorage);
      window.removeEventListener("turotugma:faculty-updated", syncFromStorage);
      window.removeEventListener("turotugma_faculty_updated", syncFromStorage);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [editingId, touched.unavailablePeriods]);

  const markTouched = (field) => {
    setTouched((prev) => ({ ...prev, [field]: true }));
  };

  const handleFormField = (field, value) => {
    const sanitizedValue = typeof value === "string" ? sanitizeInputValue(value) : value;

    setFormState((prev) => ({
      ...prev,
      [field]: sanitizedValue,
    }));
  };

  const addAncillaryAssignment = () => {
    const value = sanitizeText(formState.ancillaryInput);
    if (!value) {
      return;
    }

    const currentAssignments = Array.isArray(formState.ancillaryAssignments) ? formState.ancillaryAssignments : [];
    const exists = currentAssignments.some((item) => item.toLowerCase() === value.toLowerCase());
    if (exists) {
      handleFormField("ancillaryInput", "");
      return;
    }

    const isAdviser = value.toLowerCase().includes("adviser");
    setFormState((prev) => ({
      ...prev,
      isClassAdviser: isAdviser ? true : prev.isClassAdviser,
      ancillaryAssignments: [...(prev.ancillaryAssignments || []), value],
      ancillaryInput: "",
    }));
  };

  const removeAncillaryAssignment = (assignment) => {
    const isAdviserRole = String(assignment).toLowerCase().includes("adviser");
    setFormState((prev) => ({
      ...prev,
      isClassAdviser: isAdviserRole ? false : prev.isClassAdviser,
      advisorySection: isAdviserRole ? "" : prev.advisorySection,
      ancillaryAssignments: (prev.ancillaryAssignments || []).filter((item) => item !== assignment),
    }));
  };

  const toggleMultiSelect = (field, option) => {
    setFormState((prev) => {
      const current = prev[field] || [];
      const next = current.includes(option) ? current.filter((item) => item !== option) : [...current, option];
      return { ...prev, [field]: next };
    });
    markTouched(field);
  };

  const handleFacultyImportFileChange = async (event) => {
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
        showNotice("File is empty. Please provide at least one teacher row.", "error");
        return;
      }

      const existingEmployeeIds = new Set(facultyMembers.map((member) => sanitizeText(member.employeeId).toLowerCase()));
      const existingEmails = new Set(facultyMembers.map((member) => sanitizeText(member.email).toLowerCase()));
      const importEmployeeIds = new Set();
      const importEmails = new Set();
      const nextPreviewRows = [];
      const nextErrors = [];

      rows.forEach((row, index) => {
        const lineNumber = index + 2;
        const mapped = mapImportedFacultyRow(row, subjectOptions, unavailablePeriodOptions);

        if (!mapped) {
          return;
        }

        const basicValidationErrors = validateFacultyForm(mapped, [], null);
        const normalizedEmployeeId = sanitizeText(mapped.employeeId).toLowerCase();
        const normalizedEmail = sanitizeText(mapped.email).toLowerCase();

        if (normalizedEmployeeId && (existingEmployeeIds.has(normalizedEmployeeId) || importEmployeeIds.has(normalizedEmployeeId))) {
          basicValidationErrors.employeeId = "Employee ID must be unique.";
        }

        if (normalizedEmail && (existingEmails.has(normalizedEmail) || importEmails.has(normalizedEmail))) {
          basicValidationErrors.email = "Email must be unique.";
        }

        const allRowErrors = Object.values(basicValidationErrors);
        if (allRowErrors.length > 0) {
          nextErrors.push(`Row ${lineNumber}: ${allRowErrors.join(" • ")}`);
          return;
        }

        importEmployeeIds.add(normalizedEmployeeId);
        importEmails.add(normalizedEmail);
        nextPreviewRows.push(mapped);
      });

      setImportPreviewRows(nextPreviewRows);
      setImportErrors(nextErrors);

      if (!nextPreviewRows.length) {
        showNotice("No valid teacher rows found. Please check your file.", "error");
      } else {
        showNotice(`Parsed ${nextPreviewRows.length} valid teacher row(s).`, "success");
      }
    } catch {
      showNotice("Failed to parse file. Use .xlsx, .xls, or .csv format.", "error");
      setImportPreviewRows([]);
      setImportErrors([]);
    } finally {
      setIsParsingImport(false);
      event.target.value = "";
    }
  };

  const handleImportFacultyRows = () => {
    if (!importPreviewRows.length) {
      showNotice("No valid rows ready to import.", "error");
      return;
    }

    const existingEmployeeIds = new Set(facultyMembers.map((member) => sanitizeText(member.employeeId).toLowerCase()));
    const existingEmails = new Set(facultyMembers.map((member) => sanitizeText(member.email).toLowerCase()));
    const newFaculty = [];

    importPreviewRows.forEach((row) => {
      const employeeId = sanitizeText(row.employeeId).toLowerCase();
      const email = sanitizeText(row.email).toLowerCase();

      if (existingEmployeeIds.has(employeeId) || existingEmails.has(email)) {
        return;
      }

      existingEmployeeIds.add(employeeId);
      existingEmails.add(email);
      newFaculty.push(normalizeFacultyRecord(row, null));
    });

    if (!newFaculty.length) {
      showNotice("All parsed rows already exist in the faculty list.", "error");
      return;
    }

    persistFaculty([...facultyMembers, ...newFaculty]);
    setImportPreviewRows([]);
    setImportErrors([]);
    setImportFileName("");
    showNotice(`Imported ${newFaculty.length} teacher(s) successfully.`, "success");
  };

  const handleLoad64Dataset = async () => {
    try {
      const text = `Name,Sex,Employee ID,Position,Employment Status,Email,Contact,Degree,Major,Minor,Ancillary Assignments,Unavailable Periods,Subject Expertise,Grade Level Assignments
Jose B. Reyes,Male,EMP-2026-001,Teacher II,Regular,jose.reyes1@deped.gov.ph,09171008765,Bachelor of Secondary Education,Mathematics,Education,Grade Level Chairman,,Mathematics,Grade 7; Grade 8; Grade 9; Grade 10
Cristina C. Cruz,Female,EMP-2026-002,Teacher III,Regular,cristina.cruz2@deped.gov.ph,09171017530,Bachelor of Secondary Education,Mathematics,Education,ICT Coordinator,,Mathematics,Grade 7; Grade 8; Grade 9; Grade 10
Gabriel D. Bautista,Male,EMP-2026-003,Master Teacher I,Regular,gabriel.bautista3@deped.gov.ph,09171026295,Bachelor of Secondary Education,Mathematics,Education,School Registrar Assistant,,Mathematics,Grade 7; Grade 8; Grade 9; Grade 10
Angelica E. Ocampo,Female,EMP-2026-004,Master Teacher II,Regular,angelica.ocampo4@deped.gov.ph,09171035060,Bachelor of Secondary Education,Mathematics,Education,Property Custodian Assistant,,Mathematics,Grade 7; Grade 8; Grade 9; Grade 10
Angelo F. Garcia,Male,EMP-2026-005,Teacher I,Regular,angelo.garcia5@deped.gov.ph,09171043825,Bachelor of Secondary Education,Mathematics,Education,DRRM Coordinator,,Mathematics,Grade 7; Grade 8; Grade 9; Grade 10
Jennifer G. Mendoza,Female,EMP-2026-006,Teacher II,Regular,jennifer.mendoza6@deped.gov.ph,09171052590,Bachelor of Secondary Education,Mathematics,Education,Canteen Coordinator,,Mathematics,Grade 7; Grade 8; Grade 9; Grade 10
Rafael H. Torres,Male,EMP-2026-007,Teacher III,Regular,rafael.torres7@deped.gov.ph,09171061355,Bachelor of Secondary Education,Mathematics,Education,,P1,Mathematics,Grade 7; Grade 8; Grade 9; Grade 10
Joshua L. Ramos,Male,EMP-2026-008,Teacher II,Regular,joshua.ramos8@deped.gov.ph,09171096415,Bachelor of Secondary Education,Mathematics,Education,Property Custodian Assistant,,Elementary Algebra,Grade 7; Grade 8; Grade 9; Grade 10
Stephanie I. Tomas,Female,EMP-2026-009,Master Teacher I,Probationary,stephanie.tomas9@deped.gov.ph,09171070120,Bachelor of Secondary Education,TLE / ICT,Education,Grade Level Chairman,,Technology and Livelihood Education (TLE),Grade 7; Grade 8; Grade 9; Grade 10
Francis J. Andrada,Male,EMP-2026-010,Master Teacher II,Regular,francis.andrada10@deped.gov.ph,09171078885,Bachelor of Secondary Education,TLE / ICT,Education,ICT Coordinator,P8,Technology and Livelihood Education (TLE),Grade 7; Grade 8; Grade 9; Grade 10
Rosemary K. Gonzales,Female,EMP-2026-011,Teacher I,Regular,rosemary.gonzales11@deped.gov.ph,09171087650,Bachelor of Secondary Education,Values / Guidance,Education,School Registrar Assistant,,Values Education,Grade 7; Grade 8; Grade 9; Grade 10
Teresa M. Aquino,Female,EMP-2026-012,Teacher III,Regular,teresa.aquino12@deped.gov.ph,09171105180,Bachelor of Secondary Education,Science,Education,DRRM Coordinator,,Science,Grade 7; Grade 8; Grade 9; Grade 10
Eduardo N. Villanueva,Male,EMP-2026-013,Master Teacher I,Regular,eduardo.villanueva13@deped.gov.ph,09171113945,Bachelor of Secondary Education,Science,Education,Canteen Coordinator,,Science,Grade 7; Grade 8; Grade 9; Grade 10
Veronica O. Castillo,Female,EMP-2026-014,Master Teacher II,Regular,veronica.castillo14@deped.gov.ph,09171122710,Bachelor of Secondary Education,Science,Education,,P1,Science,Grade 7; Grade 8; Grade 9; Grade 10
Ferdinand P. Flores,Male,EMP-2026-015,Teacher I,Regular,ferdinand.flores15@deped.gov.ph,09171131475,Bachelor of Secondary Education,Science,Education,Grade Level Chairman,,Science,Grade 7; Grade 8; Grade 9; Grade 10
Corazon Q. Navarro,Female,EMP-2026-016,Teacher II,Probationary,corazon.navarro16@deped.gov.ph,09171140240,Bachelor of Secondary Education,Science,Education,ICT Coordinator,,Science,Grade 7; Grade 8; Grade 9; Grade 10
Dominic R. Mercado,Male,EMP-2026-017,Teacher III,Regular,dominic.mercado17@deped.gov.ph,09171149005,Bachelor of Secondary Education,Science,Education,School Registrar Assistant,,Science,Grade 7; Grade 8; Grade 9; Grade 10
Rowena S. Aguilar,Female,EMP-2026-018,Master Teacher I,Regular,rowena.aguilar18@deped.gov.ph,09171157770,Bachelor of Secondary Education,Science,Education,Property Custodian Assistant,P8,Science,Grade 7; Grade 8; Grade 9; Grade 10
Ricardo X. Santiago,Male,EMP-2026-019,Master Teacher I,Regular,ricardo.santiago19@deped.gov.ph,09171201595,Bachelor of Secondary Education,Science,Education,ICT Coordinator,,Environmental Science,Grade 7; Grade 8; Grade 9; Grade 10
Victor T. Valenzuela,Male,EMP-2026-020,Master Teacher II,Regular,victor.valenzuela20@deped.gov.ph,09171166535,Bachelor of Secondary Education,TLE / ICT,Education,DRRM Coordinator,,Technology and Livelihood Education (TLE),Grade 7; Grade 8; Grade 9; Grade 10
Jasmine U. Del Rosario,Female,EMP-2026-021,Teacher I,Regular,jasmine.delrosario21@deped.gov.ph,09171175300,Bachelor of Secondary Education,TLE / ICT,Education,Canteen Coordinator,,Technology and Livelihood Education (TLE),Grade 7; Grade 8; Grade 9; Grade 10
Vicente V. De Leon,Male,EMP-2026-022,Teacher II,Regular,vicente.deleon22@deped.gov.ph,09171184065,Bachelor of Secondary Education,Values / Guidance,Education,,P1,Values Education,Grade 7; Grade 8; Grade 9; Grade 10
Gwendolyn W. Perez,Female,EMP-2026-023,Teacher III,Regular,gwendolyn.perez23@deped.gov.ph,09171192830,Bachelor of Secondary Education,Values / Guidance,Education,Grade Level Chairman,,Values Education,Grade 7; Grade 8; Grade 9; Grade 10
Maricel Y. Soriano,Female,EMP-2026-024,Master Teacher II,Probationary,maricel.soriano24@deped.gov.ph,09171210360,Bachelor of Secondary Education,English,Education,School Registrar Assistant,,English,Grade 7; Grade 8; Grade 9; Grade 10
Edgardo Z. Corpuz,Male,EMP-2026-025,Teacher I,Regular,edgardo.corpuz25@deped.gov.ph,09171219125,Bachelor of Secondary Education,English,Education,Property Custodian Assistant,,English,Grade 7; Grade 8; Grade 9; Grade 10
Josefina A. Manalo,Female,EMP-2026-026,Teacher II,Regular,josefina.manalo26@deped.gov.ph,09171227890,Bachelor of Secondary Education,English,Education,DRRM Coordinator,,English,Grade 7; Grade 8; Grade 9; Grade 10
Roderick B. Dela Rosa,Male,EMP-2026-027,Teacher III,Regular,roderick.delarosa27@deped.gov.ph,09171236655,Bachelor of Secondary Education,English,Education,Canteen Coordinator,P8,English,Grade 7; Grade 8; Grade 9; Grade 10
Consuelo C. Pineda,Female,EMP-2026-028,Master Teacher I,Regular,consuelo.pineda28@deped.gov.ph,09171245420,Bachelor of Secondary Education,English,Education,,P1,English,Grade 7; Grade 8; Grade 9; Grade 10
Stephen D. Valdez,Male,EMP-2026-029,Master Teacher II,Regular,stephen.valdez29@deped.gov.ph,09171254185,Bachelor of Secondary Education,English,Education,Grade Level Chairman,,English,Grade 7; Grade 8; Grade 9; Grade 10
Maria E. Fernandez,Female,EMP-2026-030,Teacher I,Regular,maria.fernandez30@deped.gov.ph,09171262950,Bachelor of Secondary Education,MAPEH,Education,ICT Coordinator,,MAPEH,Grade 7; Grade 8; Grade 9; Grade 10
Nathaniel F. Sison,Male,EMP-2026-031,Teacher II,Regular,nathaniel.sison31@deped.gov.ph,09171271715,Bachelor of Secondary Education,MAPEH,Education,School Registrar Assistant,,MAPEH,Grade 7; Grade 8; Grade 9; Grade 10
Cristina G. Tiongson,Female,EMP-2026-032,Teacher III,Probationary,cristina.tiongson32@deped.gov.ph,09171280480,Bachelor of Secondary Education,Values / Guidance,Education,Property Custodian Assistant,,Values Education,Grade 7; Grade 8; Grade 9; Grade 10
Christopher H. Dizon,Male,EMP-2026-033,Master Teacher I,Regular,christopher.dizon33@deped.gov.ph,09171289245,Bachelor of Secondary Education,English,Education,DRRM Coordinator,,Developmental Reading,Grade 7; Grade 8; Grade 9; Grade 10
Angelica I. Guerrero,Female,EMP-2026-034,Master Teacher II,Regular,angelica.guerrero34@deped.gov.ph,09171298010,Bachelor of Secondary Education,English,Education,Canteen Coordinator,,Aral Program,Grade 7; Grade 8; Grade 9; Grade 10
Matthew J. Marquez,Male,EMP-2026-035,Teacher I,Regular,matthew.marquez35@deped.gov.ph,09171306775,Bachelor of Secondary Education,Filipino,Education,,P1,Filipino,Grade 7; Grade 8; Grade 9; Grade 10
Jennifer K. Pascual,Female,EMP-2026-036,Teacher II,Regular,jennifer.pascual36@deped.gov.ph,09171315540,Bachelor of Secondary Education,Filipino,Education,Grade Level Chairman,P8,Filipino,Grade 7; Grade 8; Grade 9; Grade 10
Nicholas L. Salvador,Male,EMP-2026-037,Teacher III,Regular,nicholas.salvador37@deped.gov.ph,09171324305,Bachelor of Secondary Education,Filipino,Education,ICT Coordinator,,Filipino,Grade 7; Grade 8; Grade 9; Grade 10
Stephanie M. Ventura,Female,EMP-2026-038,Master Teacher I,Regular,stephanie.ventura38@deped.gov.ph,09171333070,Bachelor of Secondary Education,Filipino,Education,School Registrar Assistant,,Filipino,Grade 7; Grade 8; Grade 9; Grade 10
Patrick N. Cabrera,Male,EMP-2026-039,Master Teacher II,Regular,patrick.cabrera39@deped.gov.ph,09171341835,Bachelor of Secondary Education,Filipino,Education,Property Custodian Assistant,,Filipino,Grade 7; Grade 8; Grade 9; Grade 10
Rosemary O. Serrano,Female,EMP-2026-040,Teacher I,Probationary,rosemary.serrano40@deped.gov.ph,09171350600,Bachelor of Secondary Education,Filipino,Education,DRRM Coordinator,,Filipino,Grade 7; Grade 8; Grade 9; Grade 10
Jose P. Morales,Male,EMP-2026-041,Teacher II,Regular,jose.morales41@deped.gov.ph,09171359365,Bachelor of Secondary Education,Filipino,Education,Canteen Coordinator,,Filipino,Grade 7; Grade 8; Grade 9; Grade 10
Teresa Q. Cordero,Female,EMP-2026-042,Teacher III,Regular,teresa.cordero42@deped.gov.ph,09171368130,Bachelor of Secondary Education,Filipino,Education,,P1,Filipino,Grade 7; Grade 8; Grade 9; Grade 10
Gabriel R. Miranda,Male,EMP-2026-043,Master Teacher I,Regular,gabriel.miranda43@deped.gov.ph,09171376895,Bachelor of Secondary Education,Araling Panlipunan,Education,Grade Level Chairman,,Araling Panlipunan,Grade 7; Grade 8; Grade 9; Grade 10
Veronica S. Padilla,Female,EMP-2026-044,Master Teacher II,Regular,veronica.padilla44@deped.gov.ph,09171385660,Bachelor of Secondary Education,Araling Panlipunan,Education,ICT Coordinator,,Araling Panlipunan,Grade 7; Grade 8; Grade 9; Grade 10
Angelo T. Rosales,Male,EMP-2026-045,Teacher I,Regular,angelo.rosales45@deped.gov.ph,09171394425,Bachelor of Secondary Education,Araling Panlipunan,Education,School Registrar Assistant,P8,Araling Panlipunan,Grade 7; Grade 8; Grade 9; Grade 10
Corazon U. Velasco,Female,EMP-2026-046,Teacher II,Regular,corazon.velasco46@deped.gov.ph,09171403190,Bachelor of Secondary Education,Araling Panlipunan,Education,Property Custodian Assistant,,Araling Panlipunan,Grade 7; Grade 8; Grade 9; Grade 10
Rafael V. Zapata,Male,EMP-2026-047,Teacher III,Regular,rafael.zapata47@deped.gov.ph,09171411955,Bachelor of Secondary Education,Araling Panlipunan,Education,DRRM Coordinator,,Araling Panlipunan,Grade 7; Grade 8; Grade 9; Grade 10
Rowena W. Gutierrez,Female,EMP-2026-048,Master Teacher I,Probationary,rowena.gutierrez48@deped.gov.ph,09171420720,Bachelor of Secondary Education,Araling Panlipunan,Education,Canteen Coordinator,,Araling Panlipunan,Grade 7; Grade 8; Grade 9; Grade 10
Francis X. Alvarez,Male,EMP-2026-049,Master Teacher II,Regular,francis.alvarez49@deped.gov.ph,09171429485,Bachelor of Secondary Education,Araling Panlipunan,Education,,P1,Araling Panlipunan,Grade 7; Grade 8; Grade 9; Grade 10
Jasmine Y. Santos,Female,EMP-2026-050,Teacher I,Regular,jasmine.santos50@deped.gov.ph,09171438250,Bachelor of Secondary Education,Araling Panlipunan,Education,Grade Level Chairman,,Araling Panlipunan,Grade 7; Grade 8; Grade 9; Grade 10
Cherry Mae Garing,Female,EMP-2026-051,Teacher I,Regular,cherry.garing@deped.gov.ph,09171447015,Bachelor of Secondary Education,MAPEH (SPA Media Arts),Education,ICT Coordinator,,SPA Specialization (Media Arts),Grade 7; Grade 8; Grade 9; Grade 10
Alpha Mae Ambatali,Female,EMP-2026-052,Teacher II,Regular,alpha.ambatali@deped.gov.ph,09171455780,Bachelor of Secondary Education,MAPEH (SPA Dance Arts),Education,School Registrar Assistant,,SPA Specialization (Dance Arts),Grade 7; Grade 8; Grade 9; Grade 10
May Bitla,Female,EMP-2026-053,Teacher III,Regular,may.bitla@deped.gov.ph,09171464545,Bachelor of Secondary Education,MAPEH (SPA Instrumental Music),Education,Property Custodian Assistant,,SPA Specialization (Instrumental Music),Grade 7; Grade 8; Grade 9; Grade 10
Joshua Z. Reyes,Male,EMP-2026-054,Master Teacher I,Regular,joshua.reyes@deped.gov.ph,09171473310,Bachelor of Secondary Education,MAPEH (SPA Visual Arts),Education,DRRM Coordinator,P8,SPA Specialization (Visual Arts),Grade 7; Grade 8; Grade 9; Grade 10
Gwendolyn A. Cruz,Female,EMP-2026-055,Teacher II,Regular,gwendolyn.cruz@deped.gov.ph,09171482075,Bachelor of Secondary Education,MAPEH,Education,Canteen Coordinator,,MAPEH,Grade 7; Grade 8; Grade 9; Grade 10
Eduardo B. Bautista,Male,EMP-2026-056,Master Teacher II,Probationary,eduardo.bautista@deped.gov.ph,09171490840,Bachelor of Secondary Education,MAPEH,Education,,P1,MAPEH,Grade 7; Grade 8; Grade 9; Grade 10
Dominic F. Torres,Male,EMP-2026-057,Teacher III,Regular,dominic.torres57@deped.gov.ph,09171499605,Bachelor of Secondary Education,TLE / ICT,Education,Grade Level Chairman,,Technology and Livelihood Education (TLE),Grade 7; Grade 8; Grade 9; Grade 10
Consuelo G. Tomas,Female,EMP-2026-058,Master Teacher I,Regular,consuelo.tomas58@deped.gov.ph,09171508370,Bachelor of Secondary Education,TLE / ICT,Education,ICT Coordinator,,Technology and Livelihood Education (TLE),Grade 7; Grade 8; Grade 9; Grade 10
Victor H. Andrada,Male,EMP-2026-059,Master Teacher II,Regular,victor.andrada59@deped.gov.ph,09171517135,Bachelor of Secondary Education,TLE / ICT,Education,School Registrar Assistant,,ICT (SPJ),Grade 7; Grade 8; Grade 9; Grade 10
Maria I. Gonzales,Female,EMP-2026-060,Teacher I,Regular,maria.gonzales60@deped.gov.ph,09171525900,Bachelor of Secondary Education,TLE / ICT,Education,Property Custodian Assistant,,ICT (SP-STEM),Grade 7; Grade 8; Grade 9; Grade 10
Vicente J. Ramos,Male,EMP-2026-061,Teacher II,Regular,vicente.ramos61@deped.gov.ph,09171534665,Bachelor of Secondary Education,Values / Guidance,Education,DRRM Coordinator,,Values Education,Grade 7; Grade 8; Grade 9; Grade 10
Cristina K. Aquino,Female,EMP-2026-062,Teacher III,Regular,cristina.aquino62@deped.gov.ph,09171543430,Bachelor of Secondary Education,Values / Guidance,Education,Canteen Coordinator,,Values Education,Grade 7; Grade 8; Grade 9; Grade 10
Ricardo L. Villanueva,Male,EMP-2026-063,Master Teacher I,Regular,ricardo.villanueva63@deped.gov.ph,09171552195,Bachelor of Secondary Education,Values / Guidance,Education,,P1,Values Education,Grade 7; Grade 8; Grade 9; Grade 10
Angelica M. Castillo,Female,EMP-2026-064,Master Teacher II,Probationary,angelica.castillo64@deped.gov.ph,09171560960,Bachelor of Secondary Education,Values / Guidance,Education,Grade Level Chairman,,Values Education,Grade 7; Grade 8; Grade 9; Grade 10`;

      const workbook = XLSX.read(text, { type: "string" });
      const sheetName = workbook.SheetNames[0];
      const rawRows = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], { defval: "" }).slice(0, 64);
      const mapped = rawRows
        .map((row) => {
          const item = mapImportedFacultyRow(row, subjectOptions, unavailablePeriodOptions);
          if (!item) return null;
          // Enforce strictly 1 subject per teacher while keeping multiple grade levels
          const singleSubject = Array.isArray(item.subjectExpertise) && item.subjectExpertise.length > 0
            ? [item.subjectExpertise[0]]
            : [];
          return {
            ...item,
            subjectExpertise: singleSubject,
            primaryExpertise: singleSubject,
            secondaryExpertise: [],
          };
        })
        .filter(Boolean);
      persistFaculty(mapped);
      showNotice(`Successfully loaded ${mapped.length} DepEd Faculty Profiles (1 Subject per Teacher, Multi-Grade Levels & SPA Specializations)!`, "success");
    } catch {
      showNotice("Failed to load 64 faculty dataset.", "error");
    }
  };

  const handleClearAllFaculty = () => {
    setConfirmModal({
      open: true,
      title: "Clear All Faculty",
      message: "Are you sure you want to clear ALL faculty members? This action cannot be undone.",
      confirmLabel: "Clear All",
      onConfirm: () => {
        persistFaculty([]);
        showNotice("All faculty members cleared.", "success");
        setConfirmModal({ open: false });
      },
      onCancel: () => setConfirmModal({ open: false }),
    });
  };

  const handleSaveFaculty = () => {
    // 1. Auto-commit any pending ancillary input text first!
    let nextAncillaryAssignments = Array.isArray(formState.ancillaryAssignments) ? [...formState.ancillaryAssignments] : [];
    const pendingAncillary = sanitizeText(formState.ancillaryInput);
    if (pendingAncillary && !nextAncillaryAssignments.some((item) => item.toLowerCase() === pendingAncillary.toLowerCase())) {
      nextAncillaryAssignments.push(pendingAncillary);
    }

    const stateToValidate = {
      ...formState,
      ancillaryAssignments: nextAncillaryAssignments,
      ancillaryInput: "",
    };

    const liveValidationErrors = validateFacultyForm(stateToValidate, facultyMembers, editingId);
    const hasErrors = Object.keys(liveValidationErrors).length > 0;
    if (hasErrors) {
      setTouched({
        name: true,
        sex: true,
        employeeId: true,
        position: true,
        employmentStatus: true,
        appointmentStatus: true,
        email: true,
        contact: true,
        subjectExpertise: true,
        gradeLevelAssignments: true,
      });
      const allErrorMsgs = Object.values(liveValidationErrors);
      const summaryMsg = allErrorMsgs.length > 0 ? allErrorMsgs.join(" • ") : "Please fix highlighted fields.";
      showNotice(summaryMsg, "error");
      return;
    }

    const normalized = normalizeFacultyRecord(stateToValidate, editingId);

    if (editingId) {
      const existing = facultyMembers.find((member) => member.id === editingId);
      if (!existing) {
        showNotice("Selected faculty record was not found.", "error");
        return;
      }

      const nextFaculty = facultyMembers.map((member) =>
        member.id === editingId
          ? {
            ...member,
            ...normalized,
            active: typeof member.active === "boolean" ? member.active : true,
            assignedLoadPercent: Number.isFinite(member.assignedLoadPercent) ? member.assignedLoadPercent : 0,
            createdAt: member.createdAt || normalized.createdAt,
            updatedAt: new Date().toISOString(),
          }
          : member
      );

      persistFaculty(nextFaculty);
      setEditingId(null);
      setFormState(EMPTY_FORM);
      setTouched({});
      setIsDrawerOpen(false);
      showNotice("Faculty record updated successfully.", "success");
      return;
    }

    persistFaculty([...facultyMembers, normalized]);
    setFormState(EMPTY_FORM);
    setTouched({});
    setIsDrawerOpen(false);
    showNotice("Faculty record added successfully.", "success");
  };

  const handleAddNewFaculty = () => {
    setEditingId(null);
    setFormState(EMPTY_FORM);
    setTouched({});
    setIsDrawerOpen(true);
    if (drawerBodyRef.current) {
      drawerBodyRef.current.scrollTop = 0;
    }
  };

  const handleCloseDrawer = () => {
    setIsDrawerOpen(false);
    setEditingId(null);
    setFormState(EMPTY_FORM);
    setTouched({});
  };

  const handleEditFaculty = (member) => {
    setEditingId(member.id);
    const hasAdviserAncillary = Array.isArray(member.ancillaryAssignments) &&
      member.ancillaryAssignments.some((a) => String(a).toLowerCase().includes("adviser"));
    const isAdviser = Boolean(member.isClassAdviser || hasAdviserAncillary);

    setFormState({
      name: member.name || "",
      sex: member.sex || "",
      employeeId: member.employeeId || "",
      position: member.position || "Teacher I",
      appointmentStatus: member.appointmentStatus || member.employmentStatus || "Permanent",
      workingArrangement: member.workingArrangement || (String(member.employmentStatus).toLowerCase().includes("part") ? "Part-Time" : "Full-Time"),
      employmentStatus: member.appointmentStatus || member.employmentStatus || "Permanent",
      email: member.email || "",
      contact: member.contact || "",
      degree: member.degree || "",
      major: member.major || "",
      minor: member.minor || "",
      isClassAdviser: isAdviser,
      advisorySection: member.advisorySection || "",
      ancillaryCreditHours: Number(member.ancillaryCreditHours) || 0,
      ancillaryAssignments: Array.isArray(member.ancillaryAssignments) ? [...member.ancillaryAssignments] : [],
      ancillaryInput: "",
      unavailablePeriods: Array.isArray(member.unavailablePeriods) ? [...member.unavailablePeriods] : [],
      subjectExpertise: Array.isArray(member.subjectExpertise) ? [...member.subjectExpertise] : (Array.isArray(member.primaryExpertise) ? [...member.primaryExpertise] : []),
      primaryExpertise: Array.isArray(member.primaryExpertise) ? [...member.primaryExpertise] : (Array.isArray(member.subjectExpertise) ? [...member.subjectExpertise] : []),
      secondaryExpertise: Array.isArray(member.secondaryExpertise) ? [...member.secondaryExpertise] : [],
      gradeLevelAssignments: Array.isArray(member.gradeLevelAssignments) ? [...member.gradeLevelAssignments] : [],
    });
    setTouched({});
    setIsDrawerOpen(true);

    if (drawerBodyRef.current) {
      drawerBodyRef.current.scrollTop = 0;
    }
    showNotice("Edit mode enabled.", "success");
  };

  const handleCancelEdit = () => {
    handleCloseDrawer();
    showNotice("Edit cancelled.", "success");
  };

  // Close drawer on Escape key and lock background scroll
  useEffect(() => {
    if (!isDrawerOpen) return;

    const handleKeyDown = (e) => {
      if (e.key === "Escape") {
        handleCloseDrawer();
      }
    };

    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isDrawerOpen]);

  const handleDeleteFaculty = (memberId) => {
    const targetMember = facultyMembers.find((m) => m.id === memberId);
    const memberName = targetMember?.name || "this faculty member";

    setConfirmModal({
      open: true,
      title: "Delete Faculty Member",
      message: `Are you sure you want to delete "${memberName}"?`,
      confirmLabel: "Delete",
      onConfirm: () => {
        const nextFaculty = facultyMembers.filter((member) => member.id !== memberId);
        persistFaculty(nextFaculty);

        if (editingId === memberId) {
          setEditingId(null);
          setFormState(EMPTY_FORM);
          setTouched({});
          setIsDrawerOpen(false);
        }

        showNotice("Faculty record deleted.", "success");
        setConfirmModal({ open: false });
      },
      onCancel: () => setConfirmModal({ open: false }),
    });
  };

  const handleToggleRetired = (memberId) => {
    const nextFaculty = facultyMembers.map((member) => {
      if (member.id !== memberId) {
        return member;
      }

      return {
        ...member,
        active: !member.active,
        updatedAt: new Date().toISOString(),
      };
    });

    persistFaculty(nextFaculty);
    showNotice("Faculty status updated.", "success");
  };

  const activeCount = facultyMembers.filter((member) => member.active).length;
  const editingMember = editingId ? facultyMembers.find((member) => member.id === editingId) : null;
  const positionFilterOptions = useMemo(() => {
    const knownPositions = DEPED_DESIGNATION_OPTIONS.slice();
    const knownSet = new Set(knownPositions.map((value) => value.toLowerCase()));

    const customPositions = Array.from(
      new Set(
        facultyMembers
          .map((member) => sanitizeText(member.position))
          .filter(Boolean)
          .filter((value) => !knownSet.has(value.toLowerCase()))
      )
    );

    return [...knownPositions, ...customPositions];
  }, [facultyMembers]);
  const subjectFilterOptions = useMemo(() => {
    const catalogSubjects = subjectOptions.map((subject) => getSubjectFilterLabel(subject));
    const facultySubjects = facultyMembers
      .flatMap((member) => (Array.isArray(member.subjectExpertise) ? member.subjectExpertise : []))
      .map((subject) => getSubjectFilterLabel(subject));

    return Array.from(new Set([...catalogSubjects, ...facultySubjects].filter(Boolean))).sort((left, right) => left.localeCompare(right));
  }, [facultyMembers, subjectOptions]);
  const selectedMultiFilterChips = useMemo(
    () => [
      ...subjectFilters.map((value) => ({ key: `subject:${value}`, label: value, type: "subject", value })),
      ...gradeFilters.map((value) => ({ key: `grade:${value}`, label: value, type: "grade", value })),
      ...positionFilters.map((value) => ({ key: `position:${value}`, label: value, type: "position", value })),
    ],
    [subjectFilters, gradeFilters, positionFilters]
  );
  const sortedFacultyMembers = useMemo(
    () =>
      facultyWithLoad
        .slice()
        .sort((left, right) => left.name.localeCompare(right.name)),
    [facultyWithLoad]
  );
  const filteredFacultyMembers = useMemo(() => {
    const normalizedSearch = searchQuery.trim().toLowerCase();

    return sortedFacultyMembers.filter((member) => {
      if (statusFilter === "active" && !member.active) {
        return false;
      }

      if (statusFilter === "inactive" && member.active) {
        return false;
      }

      if (gradeFilters.length) {
        const memberGrades = Array.isArray(member.gradeLevelAssignments) ? member.gradeLevelAssignments.map((grade) => String(grade)) : [];
        const hasAnySelectedGrade = gradeFilters.some((selectedGrade) => memberGrades.includes(selectedGrade));
        if (!hasAnySelectedGrade) {
          return false;
        }
      }

      if (positionFilters.length) {
        const memberPosition = sanitizeText(member.position);
        const hasMatchingPosition = positionFilters.includes(memberPosition);
        if (!hasMatchingPosition) {
          return false;
        }
      }

      if (workloadFilter !== "all") {
        const memberLoadStatus = (member.assignedLoadStatus || "Unassigned").toLowerCase();
        const target = workloadFilter.toLowerCase();
        if (target === "balanced") {
          if (memberLoadStatus !== "balanced") return false;
        } else if (target === "underload") {
          if (memberLoadStatus !== "underload") return false;
        } else if (target === "overload") {
          if (memberLoadStatus !== "overload") return false;
        } else if (target === "unassigned") {
          if (memberLoadStatus !== "unassigned") return false;
        } else if (target === "full load") {
          if (memberLoadStatus !== "balanced" && member.statutoryTier !== "Full load") return false;
        } else if (target === "part load") {
          if (memberLoadStatus !== "underload" && member.statutoryTier !== "Part load") return false;
        } else if (memberLoadStatus !== target) {
          return false;
        }
      }

      if (subjectFilters.length) {
        const memberSubjects = Array.isArray(member.subjectExpertise)
          ? member.subjectExpertise.map((subject) => getSubjectFilterLabel(subject).toLowerCase())
          : [];

        const hasAllSelectedSubjects = subjectFilters.every((selectedSubject) => {
          const selected = selectedSubject.toLowerCase();
          return memberSubjects.some((subject) => subject.includes(selected));
        });

        if (!hasAllSelectedSubjects) {
          return false;
        }
      }

      if (!normalizedSearch) {
        return true;
      }

      const searchable = [
        member.name,
        member.employeeId,
        member.email,
        member.position,
        member.degree,
        member.major,
        member.assignedSectionsSummary,
        member.assignedSubjectsSummary,
      ].map((item) => String(item || "").toLowerCase()).join(" ");
      return searchable.includes(normalizedSearch);
    });
  }, [sortedFacultyMembers, searchQuery, statusFilter, gradeFilters, positionFilters, workloadFilter, subjectFilters]);

  const removeSelectedMultiFilterChip = (type, value) => {
    if (type === "subject") {
      setSubjectFilters((prev) => prev.filter((item) => item !== value));
      return;
    }

    if (type === "grade") {
      setGradeFilters((prev) => prev.filter((item) => item !== value));
      return;
    }

    if (type === "position") {
      setPositionFilters((prev) => prev.filter((item) => item !== value));
    }
  };
  const maxLoadMinutes = useMemo(() => {
    if (!facultyWithLoad || facultyWithLoad.length === 0) return 0;
    return Math.max(...facultyWithLoad.map((m) => m.assignedLoadMinutes || 0), 0);
  }, [facultyWithLoad]);

  return (
    <>
      <datalist id="degree-options">
        {DEGREE_SUGGESTIONS.map((item) => (
          <option key={item} value={item} />
        ))}
      </datalist>
      <datalist id="major-options">
        {MAJOR_SUGGESTIONS.map((item) => (
          <option key={item} value={item} />
        ))}
      </datalist>
      <datalist id="minor-options">
        {MINOR_SUGGESTIONS.map((item) => (
          <option key={item} value={item} />
        ))}
      </datalist>

      <div className="faculty-header" style={{ marginBottom: 18, display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 16 }}>
        <div>
          <h1 style={{ margin: 0, color: "#1f2c6f", fontSize: 28, fontWeight: 800, letterSpacing: "-0.02em" }}>Faculty Management</h1>
          <p style={{ margin: "6px 0 0", color: "#5b6787", fontSize: 13.5 }}>
            Manage teacher profiles, DepEd contact hours, subject expertise, and section assignments.
          </p>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 6, fontSize: 12, color: "#64748b", flexWrap: "wrap" }}>
            <span>Total Profiled: <strong style={{ color: "#1f2c6f" }}>{facultyMembers.length}</strong></span>
            <span>•</span>
            <span>Active: <strong style={{ color: "#047857" }}>{activeCount}</strong></span>
            <span>•</span>
            <span>Benchmark: <strong style={{ color: "#1f2c6f" }}>30.0 contact hrs/wk</strong> (DepEd DO 005, s. 2024 &amp; RA 4670)</span>
          </div>
        </div>

        <div className="faculty-header-actions" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <button
            type="button"
            onClick={handleAddNewFaculty}
            className="tt-btn-primary" style={{ display: "inline-flex",
              alignItems: "center",
              gap: 6,
              fontWeight: 700,
            }}
          >
            <span style={{ fontSize: 16, lineHeight: 1 }}>+</span>
            <span>Add Faculty</span>
          </button>
          <div style={{ position: "relative" }} ref={exportMenuRef}>
            <button
              type="button"
              onClick={() => setExportMenuOpen((prev) => !prev)}
              className="tt-btn-secondary" style={{ display: "inline-flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <span>Export Roster</span>
              <span style={{ fontSize: 10 }}>▾</span>
            </button>
            {exportMenuOpen && (
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  position: "absolute",
                  top: "100%",
                  right: 0,
                  marginTop: 4,
                  background: "#ffffff",
                  border: "1px solid #e2e8f0",
                  borderRadius: 8,
                  boxShadow: "0 10px 15px -3px rgba(0, 0, 0, 0.1), 0 4px 6px -4px rgba(0, 0, 0, 0.1)",
                  zIndex: 100,
                  minWidth: 200,
                  padding: "4px 0",
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    handleExportRoster("xlsx");
                  }}
                  style={{
                    width: "100%",
                    padding: "9px 14px",
                    textAlign: "left",
                    background: "none",
                    border: "none",
                    fontSize: 12.5,
                    fontWeight: 500,
                    color: "#1e293b",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "#f8fafc")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
                >
                  <span>Excel Spreadsheet</span>
                  <span style={{ fontSize: 11, color: "#3B4197", fontWeight: 700, background: "#eef2ff", padding: "2px 6px", borderRadius: 4 }}>.xlsx</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setExportMenuOpen(false);
                    handleExportRoster("csv");
                  }}
                  style={{
                    width: "100%",
                    padding: "9px 14px",
                    textAlign: "left",
                    background: "none",
                    border: "none",
                    fontSize: 12.5,
                    fontWeight: 500,
                    color: "#1e293b",
                    cursor: "pointer",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                  }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "#f8fafc")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "none")}
                >
                  <span>CSV Document</span>
                  <span style={{ fontSize: 11, color: "#475569", fontWeight: 700, background: "#f1f5f9", padding: "2px 6px", borderRadius: 4 }}>.csv</span>
                </button>
              </div>
            )}
          </div>
          <button type="button" onClick={() => setShowImportPanel((prev) => !prev)} className="tt-btn-secondary">
            {showImportPanel ? "Hide Import" : "Import Teachers"}
          </button>
          {false && (
            <button
              type="button"
              onClick={handleLoad64Dataset}
              className="tt-btn-secondary" style={{ background: "#eef2ff",
                color: "#3B4197",
                border: "1px solid #c7d2fe",
              }}
            >
              Load 64 Teachers
            </button>
          )}
          <button type="button" onClick={handleClearAllFaculty} className="tt-btn-danger">
            Clear All Faculty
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
                background: noticeType === "error" ? "#dc2626" : "#3B4197",
                color: "#ffffff",
                borderRadius: 10,
                padding: "12px 18px",
                fontSize: 13,
                fontWeight: 600,
                boxShadow: "0 10px 30px rgba(15, 23, 42, 0.25)",
                maxWidth: 420,
                display: "flex",
                alignItems: "center",
                gap: 10,
                pointerEvents: "none",
              }}
            >
              <span
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  width: 20,
                  height: 20,
                  borderRadius: "50%",
                  background: "rgba(255,255,255,0.2)",
                  fontSize: 11,
                  fontWeight: 800,
                }}
              >
                {noticeType === "error" ? "!" : "i"}
              </span>
              <span>{notice}</span>
            </div>
          ) : null}
        </div>
      </div>

      {showImportPanel ? (
        <div style={{ background: "#ffffff", border: "1px solid #e3e7ef", borderRadius: 14, padding: 16, marginBottom: 16 }}>
          <h2 style={{ margin: 0, color: "#1f2c6f", fontSize: 18 }}>Import Teachers (Excel/CSV)</h2>
          <p style={{ margin: "6px 0 0", color: "#5d698d", fontSize: 13, lineHeight: 1.5 }}>
            <strong style={{ color: "#1f2c6f" }}>Required Columns:</strong> Name, Sex (Male/Female or M/F), Employee ID (unique), Position, Email (unique), Contact (09XXXXXXXXX or +639XXXXXXXXX), Subject Expertise, and Grade Level Assignments (e.g., Grade 7, Grade 8).
          </p>
          <p style={{ margin: "4px 0 0", color: "#64748b", fontSize: 12.5, lineHeight: 1.5 }}>
            <strong style={{ color: "#475569" }}>Optional Columns:</strong> Employment Status (defaults to Permanent), Working Arrangement (defaults to Full-Time), Degree, Major, Minor, Ancillary Assignments, Unavailable Periods.
          </p>

          <div style={{ marginTop: 12, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <input type="file" accept=".xlsx,.xls,.csv" onChange={handleFacultyImportFileChange} className="tt-input" style={{ paddingTop: 7, height: 38 }} />
            <button type="button" onClick={handleImportFacultyRows} className="tt-btn-primary" disabled={!importPreviewRows.length || isParsingImport}>
              Import Valid Rows
            </button>
            {false && (
              <button
                type="button"
                onClick={handleLoad64Dataset}
                className="tt-btn-secondary" style={{ background: "#eef2ff",
                  color: "#3B4197",
                  border: "1px solid #c7d2fe",
                }}
              >
                Load 64 Teachers Dataset
              </button>
            )}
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
              <p style={{ margin: 0, color: "#334174", fontSize: 12, fontWeight: 700 }}>Preview (first 6 valid rows)</p>
              <div style={{ marginTop: 8, display: "grid", gap: 6 }}>
                {importPreviewRows.slice(0, 6).map((member, index) => (
                  <div
                    key={`${member.employeeId}-${index}`}
                    style={{
                      border: "1px solid #e5eaf4",
                      borderRadius: 8,
                      background: "#fff",
                      padding: "7px 8px",
                      display: "grid",
                      gridTemplateColumns: "1.1fr 0.9fr 1fr 1.5fr 1.2fr",
                      gap: 8,
                      alignItems: "center",
                    }}
                  >
                    <span style={{ color: "#27356f", fontSize: 12, fontWeight: 700 }}>{member.name}</span>
                    <span style={chipStyle()}>{member.employeeId}</span>
                    <span style={chipStyle()}>{member.position}</span>
                    <span style={chipStyle()}>{formatList(member.subjectExpertise)}</span>
                    <span style={chipStyle()}>{formatList(member.gradeLevelAssignments)}</span>
                  </div>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Executive Workload Distribution Ribbon & Quick-Filter Strip */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
          gap: 12,
          marginBottom: 16,
        }}
      >
        {/* Card 1: Total Profiled */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setWorkloadFilter("all")}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setWorkloadFilter("all"); } }}
          style={{
            background: workloadFilter === "all" ? "#f0f4ff" : "#ffffff",
            border: workloadFilter === "all" ? "2px solid #3B4197" : "1px solid #e2e8f0",
            borderRadius: 12,
            padding: "12px 16px",
            cursor: "pointer",
            transition: "all 0.15s ease",
            boxShadow: "0 1px 3px rgba(15,23,42,0.03)",
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em" }}>
            Total Faculty
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginTop: 4 }}>
            <span style={{ fontSize: 24, fontWeight: 800, color: "#1f2c6f", lineHeight: 1 }}>{facultyWithLoad.length}</span>
            <span style={{ fontSize: 12, color: "#64748b" }}>profiled</span>
          </div>
          <div style={{ fontSize: 11, color: "#047857", marginTop: 4, fontWeight: 600 }}>
            {activeCount} active · avg {loadKpis.avgHours}h/wk
          </div>
        </div>

        {/* Card 2: Balanced Target Load */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setWorkloadFilter("balanced")}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setWorkloadFilter("balanced"); } }}
          style={{
            background: workloadFilter === "balanced" ? "#f0f4ff" : "#ffffff",
            border: workloadFilter === "balanced" ? "2px solid #3B4197" : "1px solid #e2e8f0",
            borderRadius: 12,
            padding: "12px 16px",
            cursor: "pointer",
            transition: "all 0.15s ease",
            boxShadow: "0 1px 3px rgba(15,23,42,0.03)",
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, color: "#3B4197", textTransform: "uppercase", letterSpacing: "0.04em" }}>
            Balanced (Target Load)
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginTop: 4 }}>
            <span style={{ fontSize: 24, fontWeight: 800, color: "#3B4197", lineHeight: 1 }}>{loadKpis.balanced}</span>
            <span style={{ fontSize: 12, color: "#64748b" }}>teachers</span>
          </div>
          <div style={{ fontSize: 11, color: "#475569", marginTop: 4 }}>
            15–30 contact hrs/wk
          </div>
        </div>

        {/* Card 3: Underload */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setWorkloadFilter("underload")}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setWorkloadFilter("underload"); } }}
          style={{
            background: workloadFilter === "underload" ? "#f0f4ff" : "#ffffff",
            border: workloadFilter === "underload" ? "2px solid #3B4197" : "1px solid #e2e8f0",
            borderRadius: 12,
            padding: "12px 16px",
            cursor: "pointer",
            transition: "all 0.15s ease",
            boxShadow: "0 1px 3px rgba(15,23,42,0.03)",
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, color: "#4f46e5", textTransform: "uppercase", letterSpacing: "0.04em" }}>
            Underload
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginTop: 4 }}>
            <span style={{ fontSize: 24, fontWeight: 800, color: "#4f46e5", lineHeight: 1 }}>{loadKpis.underload}</span>
            <span style={{ fontSize: 12, color: "#64748b" }}>teachers</span>
          </div>
          <div style={{ fontSize: 11, color: "#475569", marginTop: 4 }}>
            Needs assignment (&lt; 15h)
          </div>
        </div>

        {/* Card 4: Overload */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setWorkloadFilter("overload")}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setWorkloadFilter("overload"); } }}
          style={{
            background: workloadFilter === "overload" ? "#fef2f2" : "#ffffff",
            border: workloadFilter === "overload" ? "2px solid #dc2626" : "1px solid #e2e8f0",
            borderRadius: 12,
            padding: "12px 16px",
            cursor: "pointer",
            transition: "all 0.15s ease",
            boxShadow: "0 1px 3px rgba(15,23,42,0.03)",
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, color: "#dc2626", textTransform: "uppercase", letterSpacing: "0.04em" }}>
            Overload
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginTop: 4 }}>
            <span style={{ fontSize: 24, fontWeight: 800, color: "#dc2626", lineHeight: 1 }}>{loadKpis.overload}</span>
            <span style={{ fontSize: 12, color: "#64748b" }}>teachers</span>
          </div>
          <div style={{ fontSize: 11, color: "#dc2626", marginTop: 4, fontWeight: 600 }}>
            Exceeds DepEd limit (&gt; 30h)
          </div>
        </div>

        {/* Card 5: Unassigned */}
        <div
          role="button"
          tabIndex={0}
          onClick={() => setWorkloadFilter("unassigned")}
          onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setWorkloadFilter("unassigned"); } }}
          style={{
            background: workloadFilter === "unassigned" ? "#f8fafc" : "#ffffff",
            border: workloadFilter === "unassigned" ? "2px solid #64748b" : "1px solid #e2e8f0",
            borderRadius: 12,
            padding: "12px 16px",
            cursor: "pointer",
            transition: "all 0.15s ease",
            boxShadow: "0 1px 3px rgba(15,23,42,0.03)",
          }}
        >
          <div style={{ fontSize: 11, fontWeight: 700, color: "#64748b", textTransform: "uppercase", letterSpacing: "0.04em" }}>
            Unassigned
          </div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 6, marginTop: 4 }}>
            <span style={{ fontSize: 24, fontWeight: 800, color: "#64748b", lineHeight: 1 }}>{loadKpis.unassigned}</span>
            <span style={{ fontSize: 12, color: "#64748b" }}>teachers</span>
          </div>
          <div style={{ fontSize: 11, color: "#64748b", marginTop: 4 }}>
            0 contact hrs scheduled
          </div>
        </div>
      </div>

      {/* Faculty Directory Main Container (Full Width) */}
      <div style={{ background: "#ffffff", border: "1px solid #e3e7ef", borderRadius: 14, padding: "20px 24px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <h2 style={{ margin: 0, color: "#1f2c6f", fontSize: 20, fontWeight: 700 }}>Faculty Directory</h2>
              <span style={{ fontSize: 12, fontWeight: 600, color: "#3B4197", background: "#f0f4ff", padding: "3px 12px", borderRadius: 99, border: "1px solid #dce4f8" }}>
                {filteredFacultyMembers.length} of {facultyMembers.length} teachers
              </span>
            </div>
            <p style={{ margin: "4px 0 0", color: "#5d698d", fontSize: 13 }}>
              Identity, weekly contact hours, sections &amp; assignments.
            </p>
          </div>
          {/* Grid / List View Switcher */}
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              background: "#f1f5f9",
              borderRadius: 8,
              padding: 3,
              border: "1px solid #e2e8f0",
            }}
          >
            <button
              type="button"
              onClick={() => setViewMode("grid")}
              style={{
                padding: "6px 12px",
                borderRadius: 6,
                border: "none",
                background: viewMode === "grid" ? "#ffffff" : "transparent",
                color: viewMode === "grid" ? "#1f2c6f" : "#64748b",
                fontWeight: viewMode === "grid" ? 700 : 500,
                fontSize: 12.5,
                cursor: "pointer",
                boxShadow: viewMode === "grid" ? "0 1px 3px rgba(15,23,42,0.08)" : "none",
                transition: "all 0.15s ease",
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor">
                <rect x="1" y="1" width="6" height="6" rx="1.5" />
                <rect x="9" y="1" width="6" height="6" rx="1.5" />
                <rect x="1" y="9" width="6" height="6" rx="1.5" />
                <rect x="9" y="9" width="6" height="6" rx="1.5" />
              </svg>
              <span>Grid View</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode("list")}
              style={{
                padding: "6px 12px",
                borderRadius: 6,
                border: "none",
                background: viewMode === "list" ? "#ffffff" : "transparent",
                color: viewMode === "list" ? "#1f2c6f" : "#64748b",
                fontWeight: viewMode === "list" ? 700 : 500,
                fontSize: 12.5,
                cursor: "pointer",
                boxShadow: viewMode === "list" ? "0 1px 3px rgba(15,23,42,0.08)" : "none",
                transition: "all 0.15s ease",
                display: "flex",
                alignItems: "center",
                gap: 6,
              }}
            >
              <svg width="13" height="13" viewBox="0 0 16 16" fill="currentColor">
                <rect x="1.5" y="2" width="13" height="3" rx="1" />
                <rect x="1.5" y="6.5" width="13" height="3" rx="1" />
                <rect x="1.5" y="11" width="13" height="3" rx="1" />
              </svg>
              <span>List View</span>
            </button>
          </div>
        </div>

        <div className="faculty-filter-row-primary" style={{ marginTop: 12, display: "grid", gridTemplateColumns: "minmax(0, 2fr) repeat(2, minmax(0, 1fr)) auto", gap: 8, alignItems: "end" }}>
          <Field label="Search">
            <input
              type="text"
              value={searchQuery}
              onChange={(event) => {
                setSearchQuery(event.target.value);
              }}
              placeholder="Search name, ID, email"
              style={inputStyle(false)}
            />
          </Field>

          <Field label="Status">
            <select
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value);
              }}
              style={selectStyle(false)}
            >
              <option value="all">All</option>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          </Field>

          <Field label="Workload">
            <select
              value={workloadFilter}
              onChange={(event) => {
                setWorkloadFilter(event.target.value);
              }}
              style={selectStyle(false)}
            >
              <option value="all">All Workloads</option>
              <option value="balanced">Balanced (Target Load)</option>
              <option value="underload">Underload (Needs More Load)</option>
              <option value="overload">Overload (Exceeds Limit)</option>
              <option value="unassigned">Unassigned (0 hrs)</option>
            </select>
          </Field>

          <button
            type="button"
            onClick={() => {
              setSearchQuery("");
              setStatusFilter("all");
              setGradeFilters([]);
              setPositionFilters([]);
              setWorkloadFilter("all");
              setSubjectFilters([]);
            }}
            className="tt-btn-secondary" style={{ height: 36 }}
          >
            Reset
          </button>
        </div>

        <div className="faculty-filter-row-secondary" style={{ marginTop: 8, display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 2fr) minmax(0, 1fr)", gap: 8, alignItems: "end" }}>
          <Field label="Position">
            <SearchableMultiSelectChips
              options={positionFilterOptions}
              selected={positionFilters}
              onToggle={(option) => {
                setPositionFilters((prev) =>
                  prev.includes(option) ? prev.filter((item) => item !== option) : [...prev, option]
                );
              }}
              emptyLabel="No position options available."
              placeholder="Search and select positions"
              showSelectedChips={false}
              showEmptySelectionText={false}
            />
          </Field>

          <Field label="Subjects">
            <SearchableMultiSelectChips
              options={subjectFilterOptions}
              selected={subjectFilters}
              onToggle={(option) => {
                setSubjectFilters((prev) =>
                  prev.includes(option) ? prev.filter((item) => item !== option) : [...prev, option]
                );
              }}
              emptyLabel="No subject options available."
              placeholder="Search and select subject filters"
              showSelectedChips={false}
              showEmptySelectionText={false}
            />
          </Field>

          <Field label="Grade Level">
            <SearchableMultiSelectChips
              options={GRADE_LEVEL_OPTIONS}
              selected={gradeFilters}
              onToggle={(option) => {
                setGradeFilters((prev) => (prev.includes(option) ? prev.filter((item) => item !== option) : [...prev, option]));
              }}
              emptyLabel="No grade level options available."
              placeholder="Search and select grade levels"
              showSelectedChips={false}
              showEmptySelectionText={false}
            />
          </Field>
        </div>

        {selectedMultiFilterChips.length ? (
          <div style={{ marginTop: 8, display: "flex", flexWrap: "wrap", gap: 6 }}>
            {selectedMultiFilterChips.map((chip) => (
              <span key={chip.key} style={chipStyle()}>
                {chip.label}
                <button type="button" onClick={() => removeSelectedMultiFilterChip(chip.type, chip.value)} style={chipRemoveStyle()}>
                  ×
                </button>
              </span>
            ))}
          </div>
        ) : null}

        <p style={{ margin: "10px 0 0", color: "#5d698d", fontSize: 12 }}>
          Showing {filteredFacultyMembers.length} of {facultyMembers.length} teacher{facultyMembers.length === 1 ? "" : "s"}
        </p>

        {facultyMembers.length === 0 ? (
          <p style={{ margin: "14px 0 0", color: "#7a86a7", fontSize: 13 }}>No faculty records added yet.</p>
        ) : filteredFacultyMembers.length === 0 ? (
          <p style={{ margin: "14px 0 0", color: "#7a86a7", fontSize: 13 }}>No teachers match the current search or filters.</p>
        ) : viewMode === "grid" ? (
          <div
            className="faculty-scroll-list"
            style={{
              marginTop: 12,
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(360px, 1fr))",
              gap: 12,
              maxHeight: 740,
              overflowY: "auto",
              scrollbarWidth: "none",
              msOverflowStyle: "none",
              padding: 2,
            }}
          >
            {filteredFacultyMembers.map((member) => (
              <FacultyListRow
                key={member.id}
                member={member}
                isEditing={editingId === member.id && isDrawerOpen}
                onEdit={handleEditFaculty}
                onDelete={handleDeleteFaculty}
                onToggleActive={handleToggleRetired}
              />
            ))}
          </div>
        ) : (
          <div
            className="faculty-scroll-list"
            style={{
              marginTop: 12,
              maxHeight: 740,
              overflowY: "auto",
              overflowX: "auto",
              border: "1px solid #e2e8f0",
              borderRadius: 12,
              background: "#ffffff",
            }}
          >
            <table style={{ width: "100%", borderCollapse: "collapse", textAlign: "left", fontSize: 13 }}>
              <thead>
                <tr style={{ background: "#f8fafc", borderBottom: "1px solid #e2e8f0", position: "sticky", top: 0, zIndex: 10 }}>
                  <th style={{ padding: "12px 16px", color: "#475569", fontWeight: 700, fontSize: 12, textTransform: "uppercase", letterSpacing: "0.03em" }}>Teacher</th>
                  <th style={{ padding: "12px 16px", color: "#475569", fontWeight: 700, fontSize: 12, textTransform: "uppercase", letterSpacing: "0.03em" }}>Position &amp; Status</th>
                  <th style={{ padding: "12px 16px", color: "#475569", fontWeight: 700, fontSize: 12, textTransform: "uppercase", letterSpacing: "0.03em", minWidth: 200 }}>Weekly Load</th>
                  <th style={{ padding: "12px 16px", color: "#475569", fontWeight: 700, fontSize: 12, textTransform: "uppercase", letterSpacing: "0.03em" }}>Sections</th>
                  <th style={{ padding: "12px 16px", color: "#475569", fontWeight: 700, fontSize: 12, textTransform: "uppercase", letterSpacing: "0.03em" }}>Ancillaries</th>
                  <th style={{ padding: "12px 16px", color: "#475569", fontWeight: 700, fontSize: 12, textAlign: "right", textTransform: "uppercase", letterSpacing: "0.03em" }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {filteredFacultyMembers.map((member) => (
                  <FacultyTableRow
                    key={member.id}
                    member={member}
                    isEditing={editingId === member.id && isDrawerOpen}
                    onEdit={handleEditFaculty}
                    onDelete={handleDeleteFaculty}
                    onToggleActive={handleToggleRetired}
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Slide-over Backdrop Overlay */}
      <div
        onClick={handleCloseDrawer}
        aria-hidden="true"
        style={{
          position: "fixed",
          inset: 0,
          backgroundColor: "rgba(15, 23, 42, 0.45)",
          backdropFilter: "blur(3px)",
          WebkitBackdropFilter: "blur(3px)",
          zIndex: 99990,
          opacity: isDrawerOpen ? 1 : 0,
          pointerEvents: isDrawerOpen ? "auto" : "none",
          transition: "opacity 0.28s cubic-bezier(0.4, 0, 0.2, 1)",
        }}
      />

      {/* Slide-over Editing Sidebar Drawer (Moving right-to-left smoothly) */}
      <aside
        ref={formCardRef}
        role="dialog"
        aria-modal="true"
        aria-label={editingId ? "Edit Faculty Profile" : "Add Faculty Profile"}
        style={{
          position: "fixed",
          top: 0,
          right: 0,
          bottom: 0,
          width: 580,
          maxWidth: "92vw",
          height: "100vh",
          backgroundColor: "#ffffff",
          zIndex: 99995,
          boxShadow: isDrawerOpen ? "-12px 0 36px rgba(15, 23, 42, 0.2)" : "none",
          transform: isDrawerOpen ? "translateX(0)" : "translateX(100%)",
          transition: "transform 0.32s cubic-bezier(0.16, 1, 0.3, 1), box-shadow 0.32s ease",
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          pointerEvents: isDrawerOpen ? "auto" : "none",
        }}
      >
        {/* Drawer Header (Fixed at top) */}
        <div
          style={{
            padding: "18px 24px",
            borderBottom: "1px solid #e2e8f0",
            background: "#f8faff",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexShrink: 0,
          }}
        >
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: "50%",
                  background: editingId ? "#3B4197" : "#10b981",
                  display: "inline-block",
                }}
              />
              <h2 style={{ margin: 0, color: "#1f2c6f", fontSize: 18, fontWeight: 800 }}>
                {editingId ? "Edit Faculty Profile" : "Add Faculty Profile"}
              </h2>
            </div>
            <p style={{ margin: "4px 0 0", color: "#64748b", fontSize: 12.5 }}>
              {editingId
                ? `Updating profile for ${editingMember?.name || "faculty member"}${editingMember?.employeeId ? ` (${editingMember.employeeId})` : ""}`
                : "Enter credentials, subject expertise, and advisory designation"}
            </p>
          </div>

          <button
            type="button"
            onClick={handleCloseDrawer}
            aria-label="Close editing panel"
            style={{
              background: "transparent",
              border: "1px solid #cbd5e1",
              borderRadius: 8,
              width: 34,
              height: 34,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: "pointer",
              color: "#64748b",
              fontSize: 18,
              fontWeight: 600,
              lineHeight: 1,
              transition: "all 0.15s ease",
            }}
            onMouseEnter={(e) => {
              e.currentTarget.style.background = "#eef2ff";
              e.currentTarget.style.color = "#3B4197";
              e.currentTarget.style.borderColor = "#3B4197";
            }}
            onMouseLeave={(e) => {
              e.currentTarget.style.background = "transparent";
              e.currentTarget.style.color = "#64748b";
              e.currentTarget.style.borderColor = "#cbd5e1";
            }}
          >
            ×
          </button>
        </div>

        {/* Drawer Scrollable Body */}
        <div
          ref={drawerBodyRef}
          className="faculty-drawer-scroll"
          style={{
            flex: 1,
            overflowY: "auto",
            padding: "20px 24px",
            display: "flex",
            flexDirection: "column",
            gap: 14,
          }}
        >
          <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
            <Field label="Name" required error={touched.name ? validationErrors.name : ""}>
              <input
                type="text"
                value={formState.name}
                onChange={(event) => handleFormField("name", event.target.value)}
                onBlur={() => markTouched("name")}
                style={inputStyle(!!(touched.name && validationErrors.name))}
              />
            </Field>

            <Field label="Sex" required error={touched.sex ? validationErrors.sex : ""}>
              <select
                value={formState.sex}
                onChange={(event) => handleFormField("sex", event.target.value)}
                onBlur={() => markTouched("sex")}
                style={selectStyle(!!(touched.sex && validationErrors.sex))}
              >
                <option value="">Select Sex</option>
                {SEX_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Employee ID" required error={touched.employeeId ? validationErrors.employeeId : ""}>
              <input
                type="text"
                value={formState.employeeId}
                onChange={(event) => handleFormField("employeeId", event.target.value.toUpperCase())}
                onBlur={() => markTouched("employeeId")}
                style={inputStyle(!!(touched.employeeId && validationErrors.employeeId))}
              />
            </Field>

            <Field label="Position / Designation" required error={touched.position ? validationErrors.position : ""}>
              <select
                value={formState.position}
                onChange={(event) => handleFormField("position", event.target.value)}
                onBlur={() => markTouched("position")}
                style={selectStyle(!!(touched.position && validationErrors.position))}
              >
                <option value="">Select Designation</option>
                {DEPED_DESIGNATION_OPTIONS.map((designation) => (
                  <option key={designation} value={designation}>
                    {designation}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Appointment Category" required error={touched.appointmentStatus ? validationErrors.appointmentStatus : ""}>
              <select
                value={formState.appointmentStatus || formState.employmentStatus || "Permanent"}
                onChange={(event) => {
                  handleFormField("appointmentStatus", event.target.value);
                  handleFormField("employmentStatus", event.target.value);
                }}
                onBlur={() => markTouched("appointmentStatus")}
                style={selectStyle(!!(touched.appointmentStatus && validationErrors.appointmentStatus))}
              >
                {APPOINTMENT_STATUS_OPTIONS.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Working Arrangement" required>
              <select
                value={formState.workingArrangement || "Full-Time"}
                onChange={(event) => handleFormField("workingArrangement", event.target.value)}
                style={selectStyle(false)}
              >
                {WORKING_ARRANGEMENT_OPTIONS.map((arr) => (
                  <option key={arr} value={arr}>
                    {arr}
                  </option>
                ))}
              </select>
            </Field>

            <Field label="Email" required error={touched.email ? validationErrors.email : ""}>
              <input
                type="email"
                value={formState.email}
                onChange={(event) => handleFormField("email", event.target.value.toLowerCase())}
                onBlur={() => markTouched("email")}
                style={inputStyle(!!(touched.email && validationErrors.email))}
              />
            </Field>

            <Field label="Contact" required error={touched.contact ? validationErrors.contact : ""}>
              <input
                type="text"
                value={formState.contact}
                onChange={(event) => handleFormField("contact", event.target.value)}
                onBlur={() => markTouched("contact")}
                placeholder="+639XXXXXXXXX or 09XXXXXXXXX"
                style={inputStyle(!!(touched.contact && validationErrors.contact))}
              />
            </Field>

            <Field label="Degree" error={touched.degree ? validationErrors.degree : ""}>
              <input
                type="text"
                list="degree-options"
                value={formState.degree}
                onChange={(event) => handleFormField("degree", event.target.value)}
                onBlur={() => markTouched("degree")}
                style={inputStyle(!!(touched.degree && validationErrors.degree))}
              />
            </Field>

            <Field label="Major" error={touched.major ? validationErrors.major : ""}>
              <input
                type="text"
                list="major-options"
                value={formState.major}
                onChange={(event) => handleFormField("major", event.target.value)}
                onBlur={() => markTouched("major")}
                style={inputStyle(!!(touched.major && validationErrors.major))}
              />
            </Field>

            <Field label="Minor" error={touched.minor ? validationErrors.minor : ""}>
              <input
                type="text"
                list="minor-options"
                value={formState.minor}
                onChange={(event) => handleFormField("minor", event.target.value)}
                onBlur={() => markTouched("minor")}
                style={inputStyle(!!(touched.minor && validationErrors.minor))}
              />
            </Field>
          </div>

          <div style={{ marginTop: 6 }}>
            <Field label="Ancillary Assignments (input)">
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  type="text"
                  list="deped-ancillary-pool"
                  placeholder="e.g. DRRM Coordinator, ICT Coordinator, Custodian..."
                  value={formState.ancillaryInput}
                  onChange={(event) => handleFormField("ancillaryInput", event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addAncillaryAssignment();
                    }
                  }}
                  style={inputStyle(false)}
                />
                <datalist id="deped-ancillary-pool">
                  {ANCILLARY_POOL.map((role) => (
                    <option key={role} value={role} />
                  ))}
                </datalist>
                <button type="button" onClick={addAncillaryAssignment} className="tt-btn-sm">
                  Add
                </button>
              </div>
            </Field>

            {/* Quick add popular DepEd ancillary tags */}
            <div style={{ marginTop: 6, display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
              <span style={{ fontSize: 11, color: "#64748b", fontWeight: 600 }}>Quick Add Role:</span>
              {[
                "School DRRM Coordinator",
                "School ICT Coordinator",
                "School Property Custodian",
                "School Guidance Coordinator",
                "Grade Level Coordinator",
                "Subject Area Coordinator",
              ].map((role) => {
                const isPresent = (formState.ancillaryAssignments || []).some(
                  (item) => item.toLowerCase() === role.toLowerCase()
                );
                return (
                  <button
                    key={role}
                    type="button"
                    onClick={() => {
                      if (!isPresent) {
                        setFormState((prev) => ({
                          ...prev,
                          ancillaryAssignments: [...(prev.ancillaryAssignments || []), role],
                        }));
                        showNotice(`Added ${role}.`, "success");
                      }
                    }}
                    style={{
                      fontSize: 11,
                      background: isPresent ? "#f1f5f9" : "#eef2ff",
                      color: isPresent ? "#94a3b8" : "#3730a3",
                      border: isPresent ? "1px solid #e2e8f0" : "1px solid #c7d2fe",
                      borderRadius: 6,
                      padding: "2px 7px",
                      cursor: isPresent ? "default" : "pointer",
                      fontWeight: 600,
                    }}
                    disabled={isPresent}
                  >
                    {isPresent ? "✓ " : "+"} {role.replace(/^School\s*/i, "")}
                  </button>
                );
              })}
            </div>

            <div style={{ marginTop: 8 }}>
              <ChipList items={formState.ancillaryAssignments || []} onRemove={removeAncillaryAssignment} emptyText="No ancillary assignments added." />
            </div>
          </div>

          <div style={{ marginTop: 6 }}>
            <Field label="Unavailable Periods" error={touched.unavailablePeriods ? validationErrors.unavailablePeriods : ""}>
              <SearchableMultiSelectChips
                options={unavailablePeriodOptions}
                selected={formState.unavailablePeriods}
                onToggle={(option) => toggleMultiSelect("unavailablePeriods", option)}
                placeholder="Search periods..."
              />
            </Field>
          </div>

          <div style={{ marginTop: 6 }}>
            <Field label="Subject Expertise" required error={touched.subjectExpertise ? validationErrors.subjectExpertise : ""}>
              <SearchableMultiSelectChips
                options={subjectOptions}
                selected={formState.primaryExpertise && formState.primaryExpertise.length ? formState.primaryExpertise : formState.subjectExpertise}
                onToggle={(option) => {
                  const currentPrimary = formState.primaryExpertise && formState.primaryExpertise.length ? formState.primaryExpertise : formState.subjectExpertise;
                  const nextPrimary = currentPrimary.includes(option) ? currentPrimary.filter((i) => i !== option) : [...currentPrimary, option];
                  setFormState((prev) => ({ ...prev, primaryExpertise: nextPrimary, subjectExpertise: nextPrimary, secondaryExpertise: [] }));
                }}
                emptyLabel="No subjects available yet. Create subjects first."
                placeholder="Search and select subject expertise..."
              />
            </Field>
          </div>

          <div style={{ marginTop: 6 }}>
            <Field label="Grade Level Assignments" required error={touched.gradeLevelAssignments ? validationErrors.gradeLevelAssignments : ""}>
              <SearchableMultiSelectChips
                options={GRADE_LEVEL_OPTIONS}
                selected={formState.gradeLevelAssignments}
                onToggle={(option) => toggleMultiSelect("gradeLevelAssignments", option)}
                placeholder="Search grade levels..."
              />
            </Field>
          </div>
        </div>

        {/* Drawer Sticky Footer Actions */}
        <div
          style={{
            padding: "16px 24px",
            borderTop: "1px solid #e2e8f0",
            background: "#ffffff",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            flexShrink: 0,
            boxShadow: "0 -4px 12px rgba(15,23,42,0.04)",
            gap: 10,
          }}
        >
          {editingId ? (
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <button
                type="button"
                onClick={() => handleToggleRetired(editingId)}
                className="tt-btn-secondary" style={{ padding: "8px 12px",
                  fontSize: 12,
                }}
              >
                {editingMember?.active ? "Deactivate" : "Activate"}
              </button>
              <button
                type="button"
                onClick={() => handleDeleteFaculty(editingId)}
                className="tt-btn-danger" style={{ padding: "8px 12px",
                  fontSize: 12,
                }}
              >
                Delete Member
              </button>
            </div>
          ) : (
            <div />
          )}

          <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
            <button
              type="button"
              onClick={handleCloseDrawer}
              className="tt-btn-secondary" style={{ padding: "8px 16px",
                fontSize: 13,
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSaveFaculty}
              className="tt-btn-primary" style={{ padding: "8px 20px",
                fontSize: 13,
                fontWeight: 700,
              }}
            >
              {editingId ? "Save Changes" : "Add Faculty"}
            </button>
          </div>
        </div>
      </aside>

      <ConfirmationModal
        open={confirmModal.open}
        title={confirmModal.title}
        message={confirmModal.message}
        confirmLabel={confirmModal.confirmLabel}
        onConfirm={confirmModal.onConfirm}
        onCancel={confirmModal.onCancel}
      />
    </>
  );
}
