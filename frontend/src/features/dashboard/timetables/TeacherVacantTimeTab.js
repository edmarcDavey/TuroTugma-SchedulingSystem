/**
 * @file features/dashboard/timetables/TeacherVacantTimeTab.js
 * @module dashboard/timetables/TeacherVacantTimeTab
 * @description Weekly Teacher Vacant-Time Summary Table, clickable Day x Period availability matrix,
 * common department/LAC free-slot finder, 3-hour streak wellness verifier, and CSV/PDF export view.
 */

import React, { useMemo, useState } from "react";
import { detectHgpAssignment } from "../../../utils/teacherWorkloadEngine";

const DAY_ABBREV = {
  Monday: "Mon",
  Tuesday: "Tue",
  Wednesday: "Wed",
  Thursday: "Thu",
  Friday: "Fri",
  Saturday: "Sat",
  Sunday: "Sun",
};

function getDayShortLabel(day) {
  return DAY_ABBREV[day] || String(day || "").slice(0, 3);
}

function escapeCsvCell(value) {
  const str = String(value ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function parseUnavailableEntry(token, validDays) {
  const raw = String(token || "").trim();
  if (!raw) return null;
  const lower = raw.toLowerCase();

  let matchedDay = null;
  for (const d of validDays) {
    const dl = d.toLowerCase();
    const abbr = dl.slice(0, 3);
    if (
      lower.includes(dl) ||
      new RegExp(`\\b${abbr}\\b`, "i").test(raw) ||
      lower.startsWith(`${abbr}-`) ||
      lower.startsWith(`${abbr}_`)
    ) {
      matchedDay = d;
      break;
    }
  }

  const periodMatch = raw.match(/(?:^|[\s\-_])(?:P|Period\s*)(\d+)\b/i) || raw.match(/(\d+)/);
  const periodNum = periodMatch ? parseInt(periodMatch[1], 10) : null;
  if (!Number.isFinite(periodNum) || periodNum <= 0) return null;
  return { day: matchedDay, period: periodNum };
}

function resolveTeacherDepartment(tObj, days, activePeriodsByDay, teacherId, getTeacherCellAssignment, getSubjectName) {
  const explicitDept = String(tObj?.department || "").trim();
  if (explicitDept && explicitDept.toLowerCase() !== "general") {
    return explicitDept;
  }

  const rawExpertise =
    Array.isArray(tObj?.subjectExpertise) && tObj.subjectExpertise.length > 0
      ? tObj.subjectExpertise
      : Array.isArray(tObj?.primaryExpertise)
        ? tObj.primaryExpertise
        : [];
  if (rawExpertise.length > 0) {
    const first = String(rawExpertise[0] || "").trim();
    const parts = first.split("—");
    const clean = (parts.length > 1 ? parts.slice(1).join("—") : first).trim();
    if (clean) return clean;
  }

  const subjCounts = new Map();
  days.forEach((day) => {
    const dayPeriods = activePeriodsByDay.get(day) || [];
    dayPeriods.forEach((p) => {
      const found = getTeacherCellAssignment(teacherId, day, p);
      if (!found?.assignment) return;
      if (detectHgpAssignment(found.assignment)) return;
      const label = getSubjectName(found.assignment.subjectId);
      if (label) {
        subjCounts.set(label, (subjCounts.get(label) || 0) + 1);
      }
    });
  });

  if (subjCounts.size > 0) {
    let topName = "General";
    let topCount = -1;
    subjCounts.forEach((count, name) => {
      if (count > topCount) {
        topCount = count;
        topName = name;
      }
    });
    return topName;
  }

  return "General";
}

function isTeacherMarkedAdviser(tObj, hasHgpScheduled) {
  if (hasHgpScheduled) return true;
  if (!tObj) return false;
  if (tObj.isClassAdviser) return true;
  if (Array.isArray(tObj.ancillaryAssignments)) {
    return tObj.ancillaryAssignments.some((a) => String(a).toLowerCase().includes("adviser"));
  }
  return false;
}

function computeDayMaxStreak(occupiedPeriods, lunchAfterPeriod = 4) {
  if (!occupiedPeriods || occupiedPeriods.length === 0) return 0;
  const sorted = Array.from(new Set(occupiedPeriods.map(Number).filter(Boolean))).sort((a, b) => a - b);
  if (sorted.length === 0) return 0;
  let best = 1;
  let cur = 1;
  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    const crossesLunch = lunchAfterPeriod > 0 && prev <= lunchAfterPeriod && curr > lunchAfterPeriod;
    if (curr === prev + 1 && !crossesLunch) {
      cur += 1;
      if (cur > best) best = cur;
    } else {
      cur = 1;
    }
  }
  return best;
}

function buildCompactPeriodLabels(periodNumbers) {
  if (!Array.isArray(periodNumbers) || periodNumbers.length === 0) return [];
  const sorted = Array.from(new Set(periodNumbers.map(Number).filter(Boolean))).sort((a, b) => a - b);
  const tokens = [];
  let start = sorted[0];
  let end = sorted[0];

  for (let i = 1; i <= sorted.length; i += 1) {
    const val = sorted[i];
    if (val === end + 1) {
      end = val;
    } else {
      if (end - start >= 2) {
        tokens.push(`P${start}–P${end}`);
      } else if (end - start === 1) {
        tokens.push(`P${start}`);
        tokens.push(`P${end}`);
      } else {
        tokens.push(`P${start}`);
      }
      start = val;
      end = val;
    }
  }
  return tokens;
}

function getMatrixCellColors(ratio, isSelected) {
  if (isSelected) {
    return { bg: "#1d4ed8", border: "#1e3a8a", text: "#ffffff", sub: "#dbeafe" };
  }
  if (ratio >= 0.999) {
    return { bg: "#dcfce7", border: "#4ade80", text: "#14532d", sub: "#15803d" };
  }
  if (ratio >= 0.65) {
    return { bg: "#ecfdf5", border: "#86efac", text: "#166534", sub: "#16a34a" };
  }
  if (ratio >= 0.35) {
    return { bg: "#f0f9ff", border: "#bae6fd", text: "#0c4a6e", sub: "#0369a1" };
  }
  if (ratio > 0) {
    return { bg: "#f8fafc", border: "#e2e8f0", text: "#334155", sub: "#64748b" };
  }
  return { bg: "#fef2f2", border: "#fecaca", text: "#991b1b", sub: "#b91c1c" };
}

export default function TeacherVacantTimeTab({
  days = [],
  periods = [],
  slots = [],
  regularTimes = [],
  shortenedTimes = [],
  shortenedSessionDays = [],
  levelConfig = {},
  assignedTeacherIds = [],
  teachersById = new Map(),
  getTeacherCellAssignment,
  getTeacherName,
  getSubjectName,
  scheduleData = null,
  scheduleSourceType = "none",
  scheduleType = "jhs",
  schoolProfile = {},
  onSelectTeacherSchedule,
}) {
  const [selectedDepartment, setSelectedDepartment] = useState("all");
  const [selectedDay, setSelectedDay] = useState("all");
  const [selectedPeriod, setSelectedPeriod] = useState("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [sortBy, setSortBy] = useState("name-asc");
  const [matrixExpanded, setMatrixExpanded] = useState(true);

  const shortenedSet = useMemo(
    () => new Set(Array.isArray(shortenedSessionDays) ? shortenedSessionDays : []),
    [shortenedSessionDays]
  );

  const lunchAfterPeriod = useMemo(() => {
    if (levelConfig?.breaks?.lunch?.enabled === false) return -1;
    return Number(levelConfig?.breaks?.lunch?.afterPeriod) || 4;
  }, [levelConfig]);

  // Build exact active periods per day so shortened-day omitted periods (e.g. Fri P8) are N/A, not falsely vacant
  const activePeriodsByDay = useMemo(() => {
    const map = new Map();
    const configuredShortenedMax = Number(levelConfig?.periods?.shortened) || 0;

    days.forEach((day) => {
      const periodSet = new Set();
      (Array.isArray(slots) ? slots : []).forEach((s) => {
        if (s && s.day === day) {
          const p = Number(s.period);
          if (Number.isFinite(p) && p > 0) periodSet.add(p);
        }
      });

      // Union with any period actually assigned to any teacher on that day
      assignedTeacherIds.forEach((tid) => {
        periods.forEach((p) => {
          if (getTeacherCellAssignment && getTeacherCellAssignment(tid, day, p)) {
            periodSet.add(Number(p));
          }
        });
      });

      let dayPeriods = Array.from(periodSet).sort((a, b) => a - b);
      if (dayPeriods.length === 0) {
        if (shortenedSet.has(day) && configuredShortenedMax > 0) {
          dayPeriods = periods.filter((p) => Number(p) <= configuredShortenedMax);
        } else {
          dayPeriods = [...periods];
        }
      }
      map.set(day, dayPeriods);
    });

    return map;
  }, [days, periods, slots, levelConfig, assignedTeacherIds, getTeacherCellAssignment, shortenedSet]);

  const getSlotTimeLabel = useMemo(() => {
    return (day, periodNum) => {
      const idx = periods.indexOf(periodNum);
      if (idx < 0) return `Period ${periodNum}`;
      const isShort = shortenedSet.has(day);
      const timeStr = isShort ? shortenedTimes[idx] : regularTimes[idx];
      return timeStr || `Period ${periodNum}`;
    };
  }, [periods, shortenedSet, shortenedTimes, regularTimes]);

  // Compute full weekly vacant-time rows for all deployed teachers
  const allRows = useMemo(() => {
    return assignedTeacherIds.map((teacherId) => {
      const tObj = teachersById.get(teacherId) || teachersById.get(String(teacherId)) || null;
      const teacherName = String(getTeacherName ? getTeacherName(teacherId) : teacherId);

      // Parse profile unavailable periods into quick matcher
      const rawUnavailable = Array.isArray(tObj?.unavailablePeriods) ? tObj.unavailablePeriods : [];
      const anyDayUnavailable = new Set();
      const daySpecificUnavailable = new Set();
      rawUnavailable.forEach((token) => {
        const parsed = parseUnavailableEntry(token, days);
        if (!parsed) return;
        if (parsed.day) {
          daySpecificUnavailable.add(`${parsed.day}|${parsed.period}`);
        } else {
          anyDayUnavailable.add(parsed.period);
        }
      });

      const isSlotUnavailable = (day, p) =>
        anyDayUnavailable.has(p) || daySpecificUnavailable.has(`${day}|${p}`);

      let hasHgpScheduled = false;
      let totalActiveSlots = 0;
      let totalTeachingPeriods = 0;
      let totalOpenVacantPeriods = 0;
      let totalUnavailablePeriods = 0;
      let maxStreak = 0;
      let maxStreakDay = "";

      const dayBreakdown = {};

      days.forEach((day) => {
        const dayPeriods = activePeriodsByDay.get(day) || [];
        const occupied = [];
        const vacantSlots = [];
        let openVacantCount = 0;
        let unavailableCount = 0;

        dayPeriods.forEach((p) => {
          totalActiveSlots += 1;
          const assigned = getTeacherCellAssignment ? getTeacherCellAssignment(teacherId, day, p) : null;
          if (assigned) {
            occupied.push(p);
            totalTeachingPeriods += 1;
            if (assigned.assignment && detectHgpAssignment(assigned.assignment)) {
              hasHgpScheduled = true;
            }
          } else {
            const unavail = isSlotUnavailable(day, p);
            const timeLabel = getSlotTimeLabel(day, p);
            vacantSlots.push({
              period: p,
              timeLabel,
              isUnavailable: unavail,
            });
            if (unavail) {
              unavailableCount += 1;
              totalUnavailablePeriods += 1;
            } else {
              openVacantCount += 1;
              totalOpenVacantPeriods += 1;
            }
          }
        });

        const dayMaxStreak = computeDayMaxStreak(occupied, lunchAfterPeriod);
        if (dayMaxStreak > maxStreak) {
          maxStreak = dayMaxStreak;
          maxStreakDay = day;
        }

        dayBreakdown[day] = {
          activeCount: dayPeriods.length,
          teachingCount: occupied.length,
          vacantSlots,
          openVacantCount,
          unavailableCount,
          isAllFree: occupied.length === 0 && dayPeriods.length > 0 && unavailableCount === 0,
          dayMaxStreak,
        };
      });

      const department = resolveTeacherDepartment(
        tObj,
        days,
        activePeriodsByDay,
        teacherId,
        getTeacherCellAssignment,
        getSubjectName
      );

      const isAdviser = isTeacherMarkedAdviser(tObj, hasHgpScheduled);

      return {
        teacherId,
        teacherName,
        department,
        isAdviser,
        dayBreakdown,
        totalActiveSlots,
        totalTeachingPeriods,
        totalOpenVacantPeriods,
        totalUnavailablePeriods,
        maxStreak,
        maxStreakDay,
      };
    });
  }, [
    assignedTeacherIds,
    teachersById,
    getTeacherName,
    getTeacherCellAssignment,
    getSubjectName,
    days,
    activePeriodsByDay,
    getSlotTimeLabel,
    lunchAfterPeriod,
  ]);

  // Unique departments sorted alphabetically with teacher counts
  const departmentOptions = useMemo(() => {
    const counts = new Map();
    allRows.forEach((r) => {
      counts.set(r.department, (counts.get(r.department) || 0) + 1);
    });
    return Array.from(counts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [allRows]);

  // Teachers filtered by Department + Search (used as baseline for Heatmap & Common Free Slots)
  const deptAndSearchRows = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return allRows.filter((row) => {
      if (selectedDepartment !== "all" && row.department !== selectedDepartment) return false;
      if (q) {
        const matchName = row.teacherName.toLowerCase().includes(q);
        const matchDept = row.department.toLowerCase().includes(q);
        if (!matchName && !matchDept) return false;
      }
      return true;
    });
  }, [allRows, selectedDepartment, searchTerm]);

  // Helper: check if a row has an open vacant slot matching selectedDay / selectedPeriod
  const matchesSlotFilter = useMemo(() => {
    return (row, dayFilter, periodFilter) => {
      if (dayFilter === "all" && periodFilter === "all") return true;
      const targetDays = dayFilter === "all" ? days : [dayFilter];
      const targetPeriod = periodFilter === "all" ? null : Number(periodFilter);
      return targetDays.some((d) => {
        const dInfo = row.dayBreakdown[d];
        if (!dInfo) return false;
        return dInfo.vacantSlots.some(
          (vs) => !vs.isUnavailable && (targetPeriod === null || vs.period === targetPeriod)
        );
      });
    };
  }, [days]);

  // Final filtered & sorted rows for the table
  const filteredRows = useMemo(() => {
    const list = deptAndSearchRows.filter((row) =>
      matchesSlotFilter(row, selectedDay, selectedPeriod)
    );

    const sorted = [...list];
    sorted.sort((a, b) => {
      if (sortBy === "most-vacant") {
        if (b.totalOpenVacantPeriods !== a.totalOpenVacantPeriods) {
          return b.totalOpenVacantPeriods - a.totalOpenVacantPeriods;
        }
        return a.teacherName.localeCompare(b.teacherName);
      }
      if (sortBy === "fewest-vacant") {
        if (a.totalOpenVacantPeriods !== b.totalOpenVacantPeriods) {
          return a.totalOpenVacantPeriods - b.totalOpenVacantPeriods;
        }
        return a.teacherName.localeCompare(b.teacherName);
      }
      if (sortBy === "longest-streak") {
        if (b.maxStreak !== a.maxStreak) {
          return b.maxStreak - a.maxStreak;
        }
        return a.teacherName.localeCompare(b.teacherName);
      }
      return a.teacherName.localeCompare(b.teacherName);
    });
    return sorted;
  }, [deptAndSearchRows, matchesSlotFilter, selectedDay, selectedPeriod, sortBy]);

  // Compute Day x Period availability matrix across deptAndSearchRows
  const matrixData = useMemo(() => {
    const totalGroup = deptAndSearchRows.length;
    const grid = new Map();
    const allActiveSlots = [];

    periods.forEach((p) => {
      days.forEach((day) => {
        const activeOnDay = (activePeriodsByDay.get(day) || []).includes(Number(p));
        if (!activeOnDay) {
          grid.set(`${day}|${p}`, { active: false, freeCount: 0, totalCount: totalGroup, ratio: 0 });
          return;
        }
        let freeCount = 0;
        deptAndSearchRows.forEach((row) => {
          const dInfo = row.dayBreakdown[day];
          if (dInfo && dInfo.vacantSlots.some((vs) => !vs.isUnavailable && vs.period === Number(p))) {
            freeCount += 1;
          }
        });
        const ratio = totalGroup > 0 ? freeCount / totalGroup : 0;
        const cell = {
          day,
          period: Number(p),
          active: true,
          freeCount,
          totalCount: totalGroup,
          ratio,
          timeLabel: getSlotTimeLabel(day, p),
        };
        grid.set(`${day}|${p}`, cell);
        if (totalGroup > 0) allActiveSlots.push(cell);
      });
    });

    // Best common free slots for meeting/LAC discovery
    const fullMatches = allActiveSlots.filter((c) => c.freeCount === totalGroup && totalGroup > 0);
    let topCommonSlots = [];
    if (fullMatches.length > 0) {
      topCommonSlots = fullMatches.slice(0, 6);
    } else {
      topCommonSlots = [...allActiveSlots]
        .filter((c) => c.freeCount > 0)
        .sort((a, b) => {
          if (b.freeCount !== a.freeCount) return b.freeCount - a.freeCount;
          const dayDiff = days.indexOf(a.day) - days.indexOf(b.day);
          return dayDiff !== 0 ? dayDiff : a.period - b.period;
        })
        .slice(0, 3);
    }

    return { grid, totalGroup, fullMatchCount: fullMatches.length, topCommonSlots };
  }, [deptAndSearchRows, periods, days, activePeriodsByDay, getSlotTimeLabel]);

  // KPI aggregates on filteredRows
  const kpiStats = useMemo(() => {
    const count = filteredRows.length;
    if (count === 0) {
      return { avgVacant: "0.0", withinGuardCount: 0, withinGuardPct: 100 };
    }
    const sumVacant = filteredRows.reduce((acc, r) => acc + r.totalOpenVacantPeriods, 0);
    const withinGuardCount = filteredRows.filter((r) => r.maxStreak <= 3).length;
    const withinGuardPct = Math.round((withinGuardCount / count) * 100);
    return {
      avgVacant: (sumVacant / count).toFixed(1),
      withinGuardCount,
      withinGuardPct,
    };
  }, [filteredRows]);

  const hasSlotFilter = selectedDay !== "all" || selectedPeriod !== "all";
  const isAnyFilterActive =
    selectedDepartment !== "all" || hasSlotFilter || searchTerm.trim().length > 0;

  function handleToggleMatrixSlot(day, periodNum) {
    const isSame = selectedDay === day && String(selectedPeriod) === String(periodNum);
    if (isSame) {
      setSelectedDay("all");
      setSelectedPeriod("all");
    } else {
      setSelectedDay(day);
      setSelectedPeriod(String(periodNum));
    }
  }

  function handleResetFilters() {
    setSelectedDepartment("all");
    setSelectedDay("all");
    setSelectedPeriod("all");
    setSearchTerm("");
    setSortBy("name-asc");
  }

  function handleExportCsv() {
    const dayHeaders = days.map((d) => `${getDayShortLabel(d)} Vacant Periods`);
    const headerRow = [
      "No.",
      "Teacher Name",
      "Department / Subject Area",
      "Class Adviser",
      ...dayHeaders,
      "Teaching Periods / Wk",
      "Open Vacant Periods / Wk",
      "Unavailable Slots / Wk",
      "Max Back-to-Back (excl. Lunch)",
      "Max Block Day",
    ];

    const csvRows = [headerRow.map(escapeCsvCell).join(",")];

    filteredRows.forEach((row, index) => {
      const dayCells = days.map((day) => {
        const dInfo = row.dayBreakdown[day];
        if (!dInfo || dInfo.activeCount === 0) return "N/A";
        if (dInfo.isAllFree) return `All Free (${dInfo.activeCount} periods)`;
        if (dInfo.vacantSlots.length === 0) return "Full Day";
        return dInfo.vacantSlots
          .map((vs) => (vs.isUnavailable ? `P${vs.period}* (Unavailable)` : `P${vs.period}`))
          .join(" ");
      });

      const line = [
        index + 1,
        row.teacherName,
        row.department,
        row.isAdviser ? "Yes" : "No",
        ...dayCells,
        row.totalTeachingPeriods,
        row.totalOpenVacantPeriods,
        row.totalUnavailablePeriods,
        row.maxStreak,
        row.maxStreakDay || "-",
      ];
      csvRows.push(line.map(escapeCsvCell).join(","));
    });

    const csvContent = `\uFEFF${csvRows.join("\r\n")}`;
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    const safeName = (scheduleData?.name || "Schedule").replace(/[^a-zA-Z0-9_-]/g, "_");
    link.href = url;
    link.download = `Teacher-Vacant-Time-${safeName}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  const levelInfo =
    scheduleType === "shs" ? schoolProfile?.shs || schoolProfile : schoolProfile?.jhs || schoolProfile;
  const schoolName =
    levelInfo?.schoolName || schoolProfile?.schoolName || "Public Secondary School";

  return (
    <div className="vacant-summary-sheet" style={{ maxWidth: 1400, margin: "0 auto" }}>
      <style>{`
        @media print {
          .vacant-summary-sheet {
            max-width: 100% !important;
            width: 100% !important;
            margin: 0 !important;
            padding: 0 !important;
          }
          .vacant-summary-card {
            box-shadow: none !important;
            border: 1.5px solid #000 !important;
            border-radius: 0 !important;
            padding: 10px 12px !important;
          }
          .vacant-summary-table thead {
            display: table-header-group !important;
          }
          .vacant-summary-table tr {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
          }
        }
      `}</style>

      {/* Interactive Filter & Action Controls Bar (Hidden in Print & PDF) */}
      <div
        className="turotugma-no-print"
        style={{
          background: "#ffffff",
          border: "1px solid #e2e8f0",
          borderRadius: 14,
          padding: "14px 16px",
          marginBottom: 14,
          boxShadow: "0 1px 4px rgba(15, 23, 42, 0.04)",
          display: "flex",
          flexWrap: "wrap",
          gap: 10,
          alignItems: "flex-end",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end", flex: 1 }}>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <label htmlFor="vacant-dept-select" style={{ color: "#475569", fontWeight: 700, fontSize: 12, marginBottom: 4 }}>
              Department / Area
            </label>
            <select
              id="vacant-dept-select"
              value={selectedDepartment}
              onChange={(e) => setSelectedDepartment(e.target.value)}
              style={{
                width: 185,
                fontSize: 13.5,
                padding: "7px 9px",
                borderRadius: 8,
                border: "1.2px solid #cbd5e1",
                color: "#1e293b",
                background: "#f8fafc",
                fontWeight: 600,
              }}
            >
              <option value="all">All Departments ({allRows.length})</option>
              {departmentOptions.map((dept) => (
                <option key={dept.name} value={dept.name}>
                  {dept.name} ({dept.count})
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            <label htmlFor="vacant-day-select" style={{ color: "#475569", fontWeight: 700, fontSize: 12, marginBottom: 4 }}>
              Vacant Day
            </label>
            <select
              id="vacant-day-select"
              value={selectedDay}
              onChange={(e) => setSelectedDay(e.target.value)}
              style={{
                width: 118,
                fontSize: 13.5,
                padding: "7px 9px",
                borderRadius: 8,
                border: "1.2px solid #cbd5e1",
                color: "#1e293b",
                background: selectedDay !== "all" ? "#eff6ff" : "#f8fafc",
                fontWeight: selectedDay !== "all" ? 700 : 500,
              }}
            >
              <option value="all">All Days</option>
              {days.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            <label htmlFor="vacant-period-select" style={{ color: "#475569", fontWeight: 700, fontSize: 12, marginBottom: 4 }}>
              Vacant Period
            </label>
            <select
              id="vacant-period-select"
              value={selectedPeriod}
              onChange={(e) => setSelectedPeriod(e.target.value)}
              style={{
                width: 116,
                fontSize: 13.5,
                padding: "7px 9px",
                borderRadius: 8,
                border: "1.2px solid #cbd5e1",
                color: "#1e293b",
                background: selectedPeriod !== "all" ? "#eff6ff" : "#f8fafc",
                fontWeight: selectedPeriod !== "all" ? 700 : 500,
              }}
            >
              <option value="all">All Periods</option>
              {periods.map((p) => (
                <option key={p} value={String(p)}>
                  Period {p}
                </option>
              ))}
            </select>
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            <label htmlFor="vacant-teacher-search" style={{ color: "#475569", fontWeight: 700, fontSize: 12, marginBottom: 4 }}>
              Search Teacher
            </label>
            <input
              id="vacant-teacher-search"
              type="text"
              placeholder="Name or department..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                width: 165,
                fontSize: 13.5,
                padding: "7px 10px",
                borderRadius: 8,
                border: "1.2px solid #cbd5e1",
                color: "#1e293b",
                background: "#f8fafc",
                outline: "none",
              }}
            />
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            <label htmlFor="vacant-sort-select" style={{ color: "#475569", fontWeight: 700, fontSize: 12, marginBottom: 4 }}>
              Sort By
            </label>
            <select
              id="vacant-sort-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              style={{
                width: 160,
                fontSize: 13.5,
                padding: "7px 9px",
                borderRadius: 8,
                border: "1.2px solid #cbd5e1",
                color: "#1e293b",
                background: "#f8fafc",
                fontWeight: 500,
              }}
            >
              <option value="name-asc">Name (A–Z)</option>
              <option value="most-vacant">Most Vacant First</option>
              <option value="fewest-vacant">Fewest Vacant First</option>
              <option value="longest-streak">Longest Back-to-Back First</option>
            </select>
          </div>

          {isAnyFilterActive && (
            <button
              type="button"
              onClick={handleResetFilters}
              style={{
                padding: "7px 11px",
                borderRadius: 8,
                border: "1px solid #cbd5e1",
                background: "#f1f5f9",
                color: "#334155",
                fontWeight: 600,
                fontSize: 13,
                cursor: "pointer",
              }}
            >
              Clear Filters
            </button>
          )}
        </div>

        <button
          type="button"
          onClick={handleExportCsv}
          style={{
            padding: "8px 14px",
            borderRadius: 8,
            border: "1px solid #0f766e",
            background: "#0f766e",
            color: "#ffffff",
            fontWeight: 700,
            fontSize: 13,
            cursor: "pointer",
            whiteSpace: "nowrap",
          }}
        >
          Export Vacant CSV
        </button>
      </div>

      {/* 4 Summary KPI Cards (Hidden in Print & PDF) */}
      <div
        className="turotugma-no-print"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: 12,
          marginBottom: 16,
        }}
      >
        <div
          style={{
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: 12,
            padding: "13px 16px",
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
            Teachers Shown
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, color: "#1e293b", marginTop: 4 }}>
            {filteredRows.length}
            <span style={{ fontSize: 13, fontWeight: 600, color: "#64748b", marginLeft: 6 }}>
              of {allRows.length} deployed
            </span>
          </div>
        </div>

        <div
          style={{
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: 12,
            padding: "13px 16px",
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
            Avg Open Vacant / Week
          </div>
          <div style={{ fontSize: 24, fontWeight: 800, color: "#1d4ed8", marginTop: 4 }}>
            {kpiStats.avgVacant}
            <span style={{ fontSize: 13, fontWeight: 600, color: "#64748b", marginLeft: 6 }}>
              periods / teacher
            </span>
          </div>
        </div>

        <div
          style={{
            background: kpiStats.withinGuardPct === 100 ? "#f0fdf4" : "#fffbeb",
            border: `1px solid ${kpiStats.withinGuardPct === 100 ? "#bbf7d0" : "#fde68a"}`,
            borderRadius: 12,
            padding: "13px 16px",
          }}
        >
          <div
            style={{
              fontSize: 12,
              fontWeight: 700,
              color: kpiStats.withinGuardPct === 100 ? "#15803d" : "#b45309",
              textTransform: "uppercase",
            }}
          >
            Within 3-Hr Block Limit
          </div>
          <div
            style={{
              fontSize: 24,
              fontWeight: 800,
              color: kpiStats.withinGuardPct === 100 ? "#166534" : "#92400e",
              marginTop: 4,
            }}
          >
            {kpiStats.withinGuardCount}/{filteredRows.length}
            <span style={{ fontSize: 13, fontWeight: 700, marginLeft: 8 }}>
              ({kpiStats.withinGuardPct}%)
            </span>
          </div>
          <div style={{ fontSize: 11, fontWeight: 600, color: "#64748b", marginTop: 2 }}>
            Max 3 straight periods (excl. lunch break)
          </div>
        </div>

        <div
          style={{
            background: "#ffffff",
            border: "1px solid #e2e8f0",
            borderRadius: 12,
            padding: "13px 16px",
          }}
        >
          <div style={{ fontSize: 12, fontWeight: 700, color: "#64748b", textTransform: "uppercase" }}>
            {matrixData.fullMatchCount > 0
              ? `100% Common Free Slots (${matrixData.totalGroup} teachers)`
              : "Best Common Free Slots"}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
            {matrixData.topCommonSlots.length === 0 ? (
              <span style={{ fontSize: 12.5, color: "#64748b", fontWeight: 500 }}>
                No matching teachers
              </span>
            ) : (
              matrixData.topCommonSlots.map((slot) => {
                const isSelected =
                  selectedDay === slot.day && String(selectedPeriod) === String(slot.period);
                return (
                  <button
                    key={`${slot.day}-${slot.period}`}
                    type="button"
                    onClick={() => handleToggleMatrixSlot(slot.day, slot.period)}
                    title={`${slot.day} Period ${slot.period} (${slot.timeLabel}) — ${slot.freeCount}/${slot.totalCount} free. Click to filter.`}
                    style={{
                      padding: "3px 8px",
                      borderRadius: 99,
                      border: `1px solid ${isSelected ? "#1d4ed8" : "#86efac"}`,
                      background: isSelected ? "#1d4ed8" : "#dcfce7",
                      color: isSelected ? "#ffffff" : "#14532d",
                      fontSize: 11.5,
                      fontWeight: 700,
                      cursor: "pointer",
                    }}
                  >
                    {getDayShortLabel(slot.day)} P{slot.period} ({slot.freeCount}/{slot.totalCount})
                  </button>
                );
              })
            )}
          </div>
          {selectedDepartment === "all" && (
            <div style={{ fontSize: 11, color: "#64748b", marginTop: 6, fontWeight: 500 }}>
              Tip: Select a Department to find shared mid-day LAC / meeting slots.
            </div>
          )}
        </div>
      </div>

      {/* Clickable Day x Period Availability Heatmap Matrix (Hidden in Print & PDF) */}
      <div
        className="turotugma-no-print"
        style={{
          background: "#ffffff",
          border: "1px solid #e2e8f0",
          borderRadius: 14,
          marginBottom: 18,
          overflow: "hidden",
          boxShadow: "0 1px 4px rgba(15, 23, 42, 0.04)",
        }}
      >
        <div
          style={{
            padding: "11px 16px",
            background: "#f8fafc",
            borderBottom: matrixExpanded ? "1px solid #e2e8f0" : "none",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: 10,
          }}
        >
          <div>
            <span style={{ fontSize: 14, fontWeight: 800, color: "#1e293b" }}>
              Common Vacant-Slot Finder Matrix
            </span>
            <span style={{ fontSize: 12.5, color: "#64748b", marginLeft: 10 }}>
              Click any slot cell to filter the table below to teachers who are vacant at that time
              {selectedDepartment !== "all" ? ` (${selectedDepartment})` : ""}.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setMatrixExpanded((prev) => !prev)}
            style={{
              padding: "5px 12px",
              borderRadius: 7,
              border: "1px solid #cbd5e1",
              background: "#ffffff",
              color: "#334155",
              fontWeight: 600,
              fontSize: 12.5,
              cursor: "pointer",
            }}
          >
            {matrixExpanded ? "Hide Matrix" : "Show Matrix"}
          </button>
        </div>

        {matrixExpanded && (
          <div style={{ overflowX: "auto", padding: 12 }}>
            <table style={{ width: "100%", borderCollapse: "separate", borderSpacing: 4, minWidth: 640 }}>
              <thead>
                <tr>
                  <th
                    style={{
                      textAlign: "left",
                      padding: "6px 10px",
                      fontSize: 12,
                      fontWeight: 700,
                      color: "#475569",
                      width: 170,
                    }}
                  >
                    Period / Bell Time
                  </th>
                  {days.map((day) => (
                    <th
                      key={day}
                      style={{
                        textAlign: "center",
                        padding: "6px 8px",
                        fontSize: 12.5,
                        fontWeight: 800,
                        color: selectedDay === day ? "#1d4ed8" : "#1e293b",
                      }}
                    >
                      {day}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {periods.map((periodNum, idx) => (
                  <tr key={periodNum}>
                    <td
                      style={{
                        padding: "6px 10px",
                        fontSize: 12,
                        fontWeight: 700,
                        color: "#334155",
                        background: "#f8fafc",
                        borderRadius: 6,
                        whiteSpace: "nowrap",
                      }}
                    >
                      P{periodNum}{" "}
                      <span style={{ fontWeight: 500, color: "#64748b", fontSize: 11 }}>
                        ({regularTimes[idx] || ""})
                      </span>
                    </td>
                    {days.map((day) => {
                      const cell = matrixData.grid.get(`${day}|${periodNum}`);
                      if (!cell || !cell.active) {
                        return (
                          <td
                            key={day}
                            title={`Period ${periodNum} is not active on ${day}`}
                            style={{
                              textAlign: "center",
                              padding: "7px 6px",
                              borderRadius: 6,
                              background: "#f1f5f9",
                              color: "#94a3b8",
                              fontSize: 11.5,
                              fontWeight: 600,
                            }}
                          >
                            N/A
                          </td>
                        );
                      }

                      const isSelected =
                        selectedDay === day && String(selectedPeriod) === String(periodNum);
                      const colors = getMatrixCellColors(cell.ratio, isSelected);
                      return (
                        <td key={day} style={{ padding: 0 }}>
                          <button
                            type="button"
                            onClick={() => handleToggleMatrixSlot(day, periodNum)}
                            title={`${day} Period ${periodNum} (${cell.timeLabel}): ${cell.freeCount} of ${cell.totalCount} teachers vacant`}
                            style={{
                              width: "100%",
                              padding: "7px 6px",
                              borderRadius: 6,
                              border: `1.5px solid ${colors.border}`,
                              background: colors.bg,
                              color: colors.text,
                              fontWeight: 700,
                              fontSize: 12,
                              cursor: "pointer",
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "center",
                              gap: 4,
                            }}
                          >
                            <span>
                              {cell.freeCount}/{cell.totalCount}
                            </span>
                            <span style={{ fontSize: 10.5, fontWeight: 600, color: colors.sub }}>
                              free
                            </span>
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Printable All Teachers' Weekly Vacant-Time Summary Table */}
      <div
        className="vacant-summary-card"
        style={{
          background: "#ffffff",
          border: "1.5px solid #cbd5e1",
          borderRadius: 14,
          padding: "20px 22px",
          boxShadow: "0 2px 10px rgba(15, 23, 42, 0.05)",
        }}
      >
        {/* Summary Header Banner */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-start",
            flexWrap: "wrap",
            gap: 12,
            borderBottom: "2px solid #1e293b",
            paddingBottom: 12,
            marginBottom: 14,
          }}
        >
          <div>
            <div style={{ fontSize: 11.5, fontWeight: 700, color: "#475569", textTransform: "uppercase", letterSpacing: 0.6 }}>
              {schoolName} • {(scheduleType || "jhs").toUpperCase()} Faculty Availability Report
            </div>
            <h2 style={{ margin: "2px 0 0", fontSize: 20, fontWeight: 800, color: "#0f172a" }}>
              ALL TEACHERS&apos; WEEKLY VACANT-TIME SUMMARY
            </h2>
            <div style={{ fontSize: 12.5, color: "#475569", marginTop: 4 }}>
              <b>Source:</b> {scheduleData?.name || "Active Schedule"}
              {selectedDepartment !== "all" ? ` • Department: ${selectedDepartment}` : ""}
              {selectedDay !== "all" ? ` • Day: ${selectedDay}` : ""}
              {selectedPeriod !== "all" ? ` • Period: P${selectedPeriod}` : ""}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
            <span
              style={{
                padding: "3px 10px",
                borderRadius: 99,
                fontSize: 11.5,
                fontWeight: 800,
                background: scheduleSourceType === "published" ? "#dcfce7" : "#fef3c7",
                color: scheduleSourceType === "published" ? "#15803d" : "#b45309",
                border: `1px solid ${scheduleSourceType === "published" ? "#86efac" : "#fcd34d"}`,
              }}
            >
              {scheduleSourceType === "published" ? "PUBLISHED OFFICIAL" : "SAVED DRAFT"}
            </span>
            <span style={{ fontSize: 11.5, color: "#475569", fontWeight: 600 }}>
              Showing {filteredRows.length} teacher{filteredRows.length === 1 ? "" : "s"}
            </span>
          </div>
        </div>

        {/* Clear Visual Legend Strip */}
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "8px 18px",
            alignItems: "center",
            padding: "8px 12px",
            marginBottom: 12,
            borderRadius: 8,
            background: "#f8fafc",
            border: "1px solid #e2e8f0",
            fontSize: 12,
            color: "#334155",
          }}
        >
          <span style={{ fontWeight: 800, color: "#0f172a" }}>Legend:</span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span style={{ fontWeight: 700, color: "#047857" }}>P1–P3, P6</span>
            <span>Open Vacant / Prep Period (hover cell for exact times)</span>
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span
              style={{
                padding: "1px 5px",
                borderRadius: 5,
                fontSize: 11,
                fontWeight: 700,
                border: "1px dashed #d97706",
                background: "#fffbeb",
                color: "#b45309",
              }}
            >
              P1*
            </span>
            <span>Marked Unavailable in Faculty Profile</span>
          </span>
          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            <span
              style={{
                padding: "1px 7px",
                borderRadius: 99,
                fontSize: 11,
                fontWeight: 700,
                background: "#dcfce7",
                color: "#166534",
                border: "1px solid #86efac",
              }}
            >
              ≤ 3
            </span>
            <span>Max Back-to-Back excludes Lunch Break</span>
          </span>
          <span className="turotugma-no-print" style={{ color: "#1d4ed8", fontWeight: 600 }}>
            Click any teacher name to view weekly schedule
          </span>
        </div>

        {/* Summary Table */}
        <div style={{ overflowX: "auto" }}>
          <table
            className="vacant-summary-table"
            style={{
              width: "100%",
              borderCollapse: "collapse",
              fontSize: 12.5,
              border: "1.5px solid #334155",
            }}
          >
            <thead>
              <tr style={{ background: "#8fb6e5", color: "#000000" }}>
                <th style={{ border: "1px solid #334155", padding: "8px 6px", textAlign: "center", width: 38, fontWeight: 800 }}>
                  #
                </th>
                <th style={{ border: "1px solid #334155", padding: "8px 10px", textAlign: "left", minWidth: 195, fontWeight: 800 }}>
                  Teacher &amp; Department
                </th>
                {days.map((day) => (
                  <th
                    key={day}
                    style={{
                      border: "1px solid #334155",
                      padding: "8px 6px",
                      textAlign: "center",
                      minWidth: 115,
                      fontWeight: 800,
                    }}
                  >
                    {day}
                  </th>
                ))}
                <th style={{ border: "1px solid #334155", padding: "8px 6px", textAlign: "center", width: 78, fontWeight: 800 }}>
                  Teaching
                  <div style={{ fontSize: 10, fontWeight: 600 }}>Periods</div>
                </th>
                <th style={{ border: "1px solid #334155", padding: "8px 6px", textAlign: "center", width: 78, fontWeight: 800 }}>
                  Vacant
                  <div style={{ fontSize: 10, fontWeight: 600 }}>Periods</div>
                </th>
                <th style={{ border: "1px solid #334155", padding: "8px 6px", textAlign: "center", width: 108, fontWeight: 800 }}>
                  Max Back-to-Back
                  <div style={{ fontSize: 10, fontWeight: 600 }}>Excl. Lunch</div>
                </th>
              </tr>
            </thead>
            <tbody>
              {filteredRows.length === 0 ? (
                <tr>
                  <td
                    colSpan={days.length + 5}
                    style={{
                      padding: "28px 16px",
                      textAlign: "center",
                      color: "#64748b",
                      fontSize: 14,
                      fontWeight: 500,
                    }}
                  >
                    No teachers match the active Department, Day/Period, or Search filter.
                  </td>
                </tr>
              ) : (
                filteredRows.map((row, idx) => {
                  const streakBg =
                    row.maxStreak <= 3 ? "#dcfce7" : row.maxStreak === 4 ? "#fef3c7" : "#fee2e2";
                  const streakColor =
                    row.maxStreak <= 3 ? "#166534" : row.maxStreak === 4 ? "#92400e" : "#991b1b";
                  const streakBorder =
                    row.maxStreak <= 3 ? "#86efac" : row.maxStreak === 4 ? "#fcd34d" : "#fca5a5";

                  return (
                    <tr
                      key={row.teacherId}
                      style={{ background: idx % 2 === 0 ? "#ffffff" : "#f8fafc" }}
                    >
                      <td
                        style={{
                          border: "1px solid #cbd5e1",
                          padding: "7px 6px",
                          textAlign: "center",
                          fontWeight: 700,
                          color: "#475569",
                        }}
                      >
                        {idx + 1}
                      </td>
                      <td style={{ border: "1px solid #cbd5e1", padding: "7px 10px", textAlign: "left" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                          {onSelectTeacherSchedule ? (
                            <button
                              type="button"
                              onClick={() => onSelectTeacherSchedule(row.teacherId)}
                              title="Click to open this teacher's full weekly schedule grid"
                              style={{
                                background: "none",
                                border: "none",
                                padding: 0,
                                margin: 0,
                                color: "#1d4ed8",
                                fontWeight: 800,
                                fontSize: 13,
                                cursor: "pointer",
                                textAlign: "left",
                                textDecoration: "underline",
                                textUnderlineOffset: 2,
                              }}
                            >
                              {row.teacherName}
                            </button>
                          ) : (
                            <span style={{ fontWeight: 800, fontSize: 13, color: "#0f172a" }}>
                              {row.teacherName}
                            </span>
                          )}
                          {row.isAdviser && (
                            <span
                              style={{
                                fontSize: 10,
                                fontWeight: 700,
                                padding: "1px 6px",
                                borderRadius: 99,
                                background: "#eef2ff",
                                color: "#3730a3",
                                border: "1px solid #c7d2fe",
                              }}
                            >
                              Adviser
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: 11, color: "#64748b", fontWeight: 600, marginTop: 2 }}>
                          {row.department}
                        </div>
                      </td>

                      {days.map((day) => {
                        const dInfo = row.dayBreakdown[day];
                        const isHighlightDay = selectedDay === day;
                        const openSlots = dInfo ? dInfo.vacantSlots.filter((vs) => !vs.isUnavailable) : [];
                        const unavailSlots = dInfo ? dInfo.vacantSlots.filter((vs) => vs.isUnavailable) : [];
                        const openTokens = buildCompactPeriodLabels(openSlots.map((vs) => vs.period));
                        const cellTooltip = dInfo?.vacantSlots?.length
                          ? dInfo.vacantSlots
                              .map(
                                (vs) =>
                                  `P${vs.period} (${vs.timeLabel})${vs.isUnavailable ? " — Unavailable in Profile" : " — Open Vacant"}`
                              )
                              .join(" | ")
                          : "";
                        const highlightedOpenPeriod =
                          (selectedDay === "all" || selectedDay === day) && selectedPeriod !== "all"
                            ? Number(selectedPeriod)
                            : null;

                        return (
                          <td
                            key={day}
                            title={cellTooltip}
                            style={{
                              border: "1px solid #cbd5e1",
                              padding: "6px 7px",
                              textAlign: "center",
                              verticalAlign: "middle",
                              background: isHighlightDay ? "#eff6ff" : undefined,
                            }}
                          >
                            {!dInfo || dInfo.activeCount === 0 ? (
                              <span style={{ color: "#94a3b8", fontSize: 11 }}>N/A</span>
                            ) : dInfo.isAllFree ? (
                              <span
                                style={{
                                  display: "inline-block",
                                  padding: "2px 8px",
                                  borderRadius: 99,
                                  background: "#ecfdf5",
                                  color: "#047857",
                                  border: "1px solid #a7f3d0",
                                  fontSize: 11,
                                  fontWeight: 700,
                                }}
                              >
                                All Free
                              </span>
                            ) : dInfo.vacantSlots.length === 0 ? (
                              <span style={{ fontSize: 11, fontWeight: 600, color: "#94a3b8" }}>
                                Full Day
                              </span>
                            ) : (
                              <div
                                style={{
                                  display: "flex",
                                  flexWrap: "wrap",
                                  gap: 4,
                                  alignItems: "center",
                                  justifyContent: "center",
                                  lineHeight: 1.35,
                                }}
                              >
                                {openTokens.length > 0 && (
                                  <span style={{ fontSize: 12, fontWeight: 700, color: "#047857" }}>
                                    {openTokens.join(", ")}
                                  </span>
                                )}
                                {highlightedOpenPeriod !== null &&
                                  openSlots.some((vs) => vs.period === highlightedOpenPeriod) && (
                                    <span
                                      style={{
                                        display: "inline-block",
                                        padding: "1px 5px",
                                        borderRadius: 5,
                                        fontSize: 10.5,
                                        fontWeight: 800,
                                        background: "#1d4ed8",
                                        color: "#ffffff",
                                      }}
                                    >
                                      P{highlightedOpenPeriod} match
                                    </span>
                                  )}
                                {unavailSlots.map((vs) => (
                                  <span
                                    key={vs.period}
                                    style={{
                                      display: "inline-block",
                                      padding: "1px 5px",
                                      borderRadius: 5,
                                      fontSize: 10.5,
                                      fontWeight: 700,
                                      border: "1px dashed #d97706",
                                      background: "#fffbeb",
                                      color: "#b45309",
                                    }}
                                  >
                                    P{vs.period}*
                                  </span>
                                ))}
                              </div>
                            )}
                          </td>
                        );
                      })}

                      <td
                        style={{
                          border: "1px solid #cbd5e1",
                          padding: "7px 6px",
                          textAlign: "center",
                          fontWeight: 700,
                          color: "#1e293b",
                        }}
                      >
                        {row.totalTeachingPeriods}
                      </td>

                      <td
                        style={{
                          border: "1px solid #cbd5e1",
                          padding: "7px 6px",
                          textAlign: "center",
                          fontWeight: 800,
                          color: "#0f766e",
                        }}
                      >
                        {row.totalOpenVacantPeriods}
                        {row.totalUnavailablePeriods > 0 && (
                          <div style={{ fontSize: 10, fontWeight: 600, color: "#b45309" }}>
                            +{row.totalUnavailablePeriods} unavail
                          </div>
                        )}
                      </td>

                      <td
                        style={{
                          border: "1px solid #cbd5e1",
                          padding: "7px 6px",
                          textAlign: "center",
                        }}
                      >
                        <span
                          title={
                            row.maxStreak > 0
                              ? `Longest continuous back-to-back teaching block (excluding Lunch): ${row.maxStreak} period(s) on ${row.maxStreakDay}`
                              : "No assigned periods"
                          }
                          style={{
                            display: "inline-block",
                            padding: "2px 9px",
                            borderRadius: 99,
                            fontSize: 11.5,
                            fontWeight: 800,
                            background: streakBg,
                            color: streakColor,
                            border: `1px solid ${streakBorder}`,
                          }}
                        >
                          {row.maxStreak}
                        </span>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
